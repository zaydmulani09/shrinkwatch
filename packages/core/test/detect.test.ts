import { describe, expect, it } from 'vitest';
import { analyze, detectLine, toggleDismissal } from '../src/detect.ts';
import { matchPurchases, nameTokens, similarity, type Purchase } from '../src/match.ts';
import { samplePurchases } from '../src/sample.ts';

const buy = (name: string, date: string, price: number, extra: Partial<Purchase> = {}): Purchase => ({
  retailer: 'walmart',
  name,
  price,
  date,
  ...extra,
});

describe('matchPurchases', () => {
  it('groups by retailer product id even when the title changes', () => {
    const lines = matchPurchases([
      buy('Chips 10 oz', '2025-01-01', 4, { productId: 'A1' }),
      buy('Totally renamed snack 9 oz', '2025-03-01', 4, { productId: 'A1' }),
    ]);
    expect(lines).toHaveLength(1);
    expect(lines[0].buckets).toHaveLength(2);
  });

  it('fuzzy matches names with the size stripped', () => {
    const lines = matchPurchases([
      buy('Doritos Nacho Cheese Tortilla Chips, 9.75 oz', '2025-01-01', 5),
      buy('Doritos Nacho Cheese Flavored Tortilla Chips 9.25 Oz Bag', '2025-04-01', 5),
    ]);
    expect(lines).toHaveLength(1);
  });

  it('keeps different flavors and retailers apart', () => {
    const lines = matchPurchases([
      buy('Doritos Nacho Cheese Tortilla Chips, 9.75 oz', '2025-01-01', 5),
      buy('Doritos Cool Ranch Tortilla Chips, 9.25 oz', '2025-04-01', 5),
      buy('Doritos Nacho Cheese Tortilla Chips, 9.25 oz', '2025-04-01', 5, { retailer: 'target' }),
    ]);
    expect(lines).toHaveLength(3);
  });

  it('never merges size variants bought in the same period', () => {
    const ps: Purchase[] = [];
    for (const m of ['01', '03', '05', '07', '09']) {
      ps.push(buy('Cheerios Original Cereal, 18 oz', `2025-${m}-02`, 5.19));
      ps.push(buy('Cheerios Original Cereal, 12 oz', `2025-${m}-20`, 3.99));
    }
    const lines = matchPurchases(ps);
    expect(lines).toHaveLength(2);
    expect(lines.flatMap(detectLine)).toEqual([]);
  });

  it('still finds a shrink next to a concurrent variant', () => {
    const ps: Purchase[] = [
      buy('Cheerios 18 oz', '2025-01-02', 5),
      buy('Cheerios 18 oz', '2025-04-02', 5),
      buy('Cheerios 12 oz', '2025-02-01', 4),
      buy('Cheerios 12 oz', '2025-12-01', 4),
      buy('Cheerios 16 oz', '2025-06-02', 5),
      buy('Cheerios 16 oz', '2025-09-02', 5),
    ];
    const flags = matchPurchases(ps).flatMap(detectLine);
    expect(flags).toHaveLength(1);
    expect(flags[0].oldSize.label).toBe('18 oz');
    expect(flags[0].newSize.label).toBe('16 oz');
  });

  it('ignores purchases without a parseable size, price, or date', () => {
    expect(
      matchPurchases([buy('Organic bananas', '2025-01-01', 2), buy('Chips 9 oz', 'yesterday', 3), buy('Chips 9 oz', '2025-01-01', 0)]),
    ).toEqual([]);
  });

  it('tokenizes and scores names', () => {
    expect(nameTokens('The Doritos, Nacho Cheese Chips 9.25 oz Bag')).toEqual(['dorito', 'nacho', 'cheese', 'chip']);
    expect(similarity(['flavored', 'chip'], ['flavoured', 'chip'])).toBe(1);
    expect(similarity(['a'], [])).toBe(0);
  });
});

describe('detectLine', () => {
  const flagsFor = (ps: Purchase[]) => matchPurchases(ps).flatMap(detectLine);

  it('flags a stealth shrink with prices and dates', () => {
    const [f] = flagsFor([
      buy('Gatorade 32 fl oz', '2025-01-01', 2.48, { productId: 'G' }),
      buy('Gatorade 32 fl oz', '2025-02-01', 2.48, { productId: 'G' }),
      buy('Gatorade 28 fl oz', '2025-03-01', 2.48, { productId: 'G' }),
    ]);
    expect(f.sizeChangePct).toBe(-12.5);
    expect(f.oldDate).toBe('2025-02-01');
    expect(f.newDate).toBe('2025-03-01');
    expect(f.hiddenIncreasePct).toBe(14.3);
    expect(f.priceChange).toBe(0);
    expect(f.stealth).toBe(true);
    expect(f.confidence).toBe('high');
  });

  it('uses median prices so one sale does not fake an increase', () => {
    const [f] = flagsFor([
      buy('Chips 10 oz', '2025-01-01', 5),
      buy('Chips 10 oz', '2025-02-01', 4),
      buy('Chips 10 oz', '2025-03-01', 5),
      buy('Chips 9 oz', '2025-04-01', 5),
    ]);
    expect(f.oldPrice).toBe(5);
    expect(f.stealth).toBe(true);
    expect(f.confidence).toBe('medium');
  });

  it('respects the 2% threshold', () => {
    expect(flagsFor([buy('Chips 10 oz', '2025-01-01', 5), buy('Chips 9.85 oz', '2025-02-01', 5)])).toEqual([]);
    expect(flagsFor([buy('Chips 10 oz', '2025-01-01', 5), buy('Chips 9.8 oz', '2025-02-01', 5)])).toHaveLength(1);
  });

  it('does not flag growth or a pure price change', () => {
    expect(flagsFor([buy('Chips 9 oz', '2025-01-01', 5), buy('Chips 10 oz', '2025-02-01', 5)])).toEqual([]);
    expect(flagsFor([buy('Milk 1 gal', '2025-01-01', 3.49), buy('Milk 1 gal', '2025-02-01', 3.99)])).toEqual([]);
  });

  it('marks fair shrinks as costing nothing', () => {
    const [f] = flagsFor([buy('Chips 10 oz', '2025-01-01', 5), buy('Chips 8 oz', '2025-02-01', 4)]);
    expect(f.hiddenIncreasePct).toBe(0);
    expect(f.annualExtra).toBe(0);
    expect(f.stealth).toBe(false);
  });

  it('annualizes from real purchase frequency without extrapolating short histories', () => {
    const ps: Purchase[] = [];
    // Monthly for two years, size drops halfway: 24 purchases over ~2 years = 12/yr.
    for (let i = 0; i < 24; i++) {
      const d = new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 10);
      ps.push(buy(i < 12 ? 'Coffee 51 oz' : 'Coffee 43.5 oz', d, 12.97));
    }
    const [f] = flagsFor(ps);
    expect(f.annualQty).toBeCloseTo(12.5, 0);
    // Extra per can: 12.97 - (12.97/51)*43.5 = 1.909
    expect(f.annualExtra).toBeCloseTo(1.909 * f.annualQty, 1);

    const [short] = flagsFor([buy('Coffee 51 oz', '2025-01-01', 12.97), buy('Coffee 43.5 oz', '2025-02-01', 12.97)]);
    expect(short.annualQty).toBe(2);
  });

  it('counts quantities', () => {
    const [f] = flagsFor([buy('Soda 32 fl oz', '2025-01-01', 2, { quantity: 3 }), buy('Soda 28 fl oz', '2025-02-01', 2, { quantity: 3 })]);
    expect(f.annualQty).toBe(6);
  });
});

describe('analyze', () => {
  it('produces the sample headline and leaves controls alone', () => {
    const r = analyze(samplePurchases());
    expect(r.flags.map((f) => f.name.split(' ')[0]).sort()).toEqual(
      ['Charmin', 'Doritos', 'Folgers', 'Gatorade', 'Kleenex', 'Skippy', 'Tillamook', 'Tropicana'].sort(),
    );
    expect(r.annualExtra).toBeGreaterThan(100);
    expect(r.shrinkPct).toBeGreaterThan(5);
    expect(r.flags[0].annualExtra).toBeGreaterThanOrEqual(r.flags[1].annualExtra);
    const folgers = r.flags.find((f) => f.name.startsWith('Folgers'))!;
    expect(folgers.confidence).toBe('medium');
    const tillamook = r.flags.find((f) => f.name.startsWith('Tillamook'))!;
    expect(tillamook.confidence).toBe('medium');
  });

  it('excludes dismissed flags from the headline and keeps ids stable', () => {
    const before = analyze(samplePurchases());
    const top = before.flags[0];
    const after = analyze(samplePurchases(), toggleDismissal([], top.id));
    expect(after.flags.find((f) => f.id === top.id)).toBeUndefined();
    expect(after.dismissed.map((f) => f.id)).toEqual([top.id]);
    expect(after.annualExtra).toBeCloseTo(before.annualExtra - top.annualExtra, 2);
    expect(toggleDismissal([top.id], top.id)).toEqual([]);
  });

  it('handles an empty history', () => {
    expect(analyze([])).toMatchObject({ flags: [], annualExtra: 0, shrinkPct: 0, rebought: 0, purchases: 0 });
  });
});
