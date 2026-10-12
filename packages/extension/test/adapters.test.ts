import { readFileSync } from 'node:fs';
import { analyze, type Purchase } from '@shrinkwatch/core';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { extract, findNextPage, siteFor, SITES, type Site } from '../src/adapters.ts';

const NOW = new Date('2026-10-01T12:00:00Z');
const site = (id: string) => SITES.find((s) => s.id === id)!;

function load(name: string, mutate?: (doc: Document) => void) {
  const dom = new JSDOM(readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8'), {
    url: 'https://www.example.com/orders',
  });
  mutate?.(dom.window.document);
  return dom.window.document;
}

const brief = (ps: Purchase[]) => ps.map((p) => [p.productId ?? '', p.name, p.size ?? '', p.price, p.quantity, p.date]);

const cases: [string, Site, (string | number)[][], number][] = [
  [
    'amazon-orders',
    site('amazon'),
    [
      ['B07MZ8RCVF', 'Charmin Ultra Soft Toilet Paper, 12 Mega Rolls, 264 Sheets Per Roll', '', 16.99, 1, '2025-01-13'],
      ['B07MZ8RCVF', 'Charmin Ultra Soft Toilet Paper, 12 Mega Rolls, 244 Sheets Per Roll', '', 16.99, 1, '2025-11-05'],
      ['B000GW67UC', 'Folgers Classic Roast Ground Coffee, 51 Ounce Canister', '', 12.97, 1, '2025-01-13'],
      ['B000GW67UC', 'Folgers Classic Roast Ground Coffee, 43.5 Ounce Canister', '', 12.97, 1, '2025-11-05'],
    ],
    2,
  ],
  [
    'walmart-orders',
    site('walmart'),
    [
      ['10450114', 'Gatorade Thirst Quencher Fruit Punch, 32 fl oz Bottle', '', 2.48, 2, '2025-06-03'],
      ['10450114', 'Gatorade Thirst Quencher Fruit Punch, 28 fl oz Bottle', '', 2.48, 2, '2025-09-09'],
      ['145051970', 'Great Value Large White Eggs, 12 Count', '', 3.27, 1, '2025-06-03'],
    ],
    1,
  ],
  [
    'instacart-orders',
    site('instacart'),
    [
      ['2118604', 'Doritos Nacho Cheese Flavored Tortilla Chips Party Size', '9.75 oz', 5.29, 2, '2025-02-04'],
      ['2118604', 'Doritos Nacho Cheese Flavored Tortilla Chips Party Size', '9.25 oz', 5.49, 1, '2025-09-03'],
      ['88342211', 'Tillamook Vanilla Bean Ice Cream', '1.75 qt', 6.49, 1, '2025-02-04'],
      ['88342219', 'Tillamook Vanilla Bean Premium Ice Cream', '1.5 qt', 5.99, 1, '2025-09-03'],
    ],
    2,
  ],
  [
    'target-orders',
    site('target'),
    [
      ['16934051', 'Kleenex Ultra Soft Facial Tissue, 3 Boxes, 65 Tissues per Box', '', 6.49, 1, '2025-03-10'],
      ['16934051', 'Kleenex Ultra Soft Facial Tissue, 3 Boxes, 60 Tissues per Box', '', 6.79, 1, '2025-10-01'],
      ['13304924', 'Cheerios Original Breakfast Cereal, 18oz, General Mills', '', 5.19, 2, '2025-03-10'],
    ],
    1,
  ],
  [
    'kroger-orders',
    site('kroger'),
    [
      ['0003760000126', 'Skippy Creamy Peanut Butter', '16.3 oz', 2.99, 1, '2025-05-14'],
      ['0003760000126', 'Skippy Creamy Peanut Butter', '15 oz', 2.99, 1, '2025-06-04'],
      ['0004850020273', 'Tropicana Pure Premium No Pulp Orange Juice', '52 fl oz', 4.79, 2, '2025-05-14'],
    ],
    1,
  ],
];

describe('store adapters on fixture pages', () => {
  for (const [name, s, expected, flags] of cases) {
    describe(name, () => {
      it('captures every purchased item and nothing else', () => {
        const { items, health } = extract(load(name), s, NOW);
        expect(brief(items)).toEqual(expected);
        expect(health).toMatchObject({ mode: 'links', captured: expected.length, missingPrice: 0, missingDate: 0, missingSize: 0 });
      });

      it('does not depend on class names', () => {
        const stripped = load(name, (doc) => doc.querySelectorAll('[class]').forEach((el) => el.removeAttribute('class')));
        expect(brief(extract(stripped, s, NOW).items)).toEqual(expected);
      });

      it('feeds the detector', () => {
        expect(analyze(extract(load(name), s, NOW).items).flags).toHaveLength(flags);
      });
    });
  }

  it('reads a link-free receipt with the text fallback', () => {
    const { items, health } = extract(load('kroger-receipt'), site('kroger'), NOW);
    expect(brief(items)).toEqual([
      ['', 'KROGER WHOLE MILK 1 GAL', '', 3.49, 1, '2025-07-20'],
      ['', 'SKIPPY CREAMY PNT BTR 15 OZ', '', 2.99, 1, '2025-07-20'],
    ]);
    expect(health.mode).toBe('text');
  });

  it('ignores recommendation rails', () => {
    const { items } = extract(load('amazon-orders'), site('amazon'), NOW);
    expect(items.some((p) => /Bounty|Cottonelle/.test(p.name))).toBe(false);
  });

  it('reports breakage through selector health', () => {
    const noPrices = load('target-orders', (doc) =>
      doc.querySelectorAll('p').forEach((p) => {
        if (p.textContent?.startsWith('$')) p.remove();
      }),
    );
    const { items, health } = extract(noPrices, site('target'), NOW);
    expect(items).toEqual([]);
    expect(health.productLinks).toBeGreaterThan(0);
    expect(health.missingPrice).toBe(3);
    expect(health.samples[0].name).toMatch(/Kleenex/);
  });

  it('finds the next page for the older-orders scan', () => {
    expect(findNextPage(load('amazon-orders'))?.getAttribute('href')).toBe('/your-orders/orders?startIndex=10');
    expect(findNextPage(load('target-orders'))?.getAttribute('href')).toBe('/orders?page=2');
    expect(findNextPage(load('kroger-receipt'))).toBeNull();
  });

  it('maps hosts and order paths', () => {
    expect(siteFor('www.amazon.com')?.id).toBe('amazon');
    expect(siteFor('fresh.amazon.com')?.id).toBe('amazon');
    expect(siteFor('www.instacart.com')?.id).toBe('instacart');
    expect(siteFor('amazon.com.evil.example')).toBeUndefined();
    expect(site('amazon').orderPage.test('/gp/css/order-history?ref_=nav')).toBe(true);
    expect(site('amazon').orderPage.test('/your-orders/orders')).toBe(true);
    expect(site('walmart').orderPage.test('/orders')).toBe(true);
    expect(site('kroger').orderPage.test('/mypurchases')).toBe(true);
    expect(site('target').orderPage.test('/p/some-product/-/A-123456')).toBe(false);
  });
});
