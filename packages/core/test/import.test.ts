import { describe, expect, it } from 'vitest';
import { analyze } from '../src/detect.ts';
import { parseCsv, parseCsvRows, parseImport, parseOrderText } from '../src/import.ts';
import { findDate, findPrices } from '../src/text.ts';

const NOW = new Date('2026-10-01T12:00:00Z');

describe('dates and prices', () => {
  it('reads common date formats', () => {
    expect(findDate('2025-03-04T10:00:00Z')).toBe('2025-03-04');
    expect(findDate('Order placed March 4, 2025')).toBe('2025-03-04');
    expect(findDate('Delivered Mar. 4th 2025')).toBe('2025-03-04');
    expect(findDate('4 March 2025')).toBe('2025-03-04');
    expect(findDate('03/04/2025')).toBe('2025-03-04');
    expect(findDate('3/4/25')).toBe('2025-03-04');
    expect(findDate('nothing here')).toBeNull();
    expect(findDate('13/45/2025')).toBeNull();
  });

  it('infers the year for month-day dates', () => {
    expect(findDate('Delivered Sep 28', NOW)).toBe('2026-09-28');
    expect(findDate('Delivered Dec 3', NOW)).toBe('2025-12-03');
  });

  it('finds prices', () => {
    expect(findPrices('Was $5.99 now $4.49')).toEqual([5.99, 4.49]);
    expect(findPrices('$1,299.00')).toEqual([1299]);
    expect(findPrices('no price')).toEqual([]);
  });
});

describe('CSV import', () => {
  it('parses quoted fields', () => {
    expect(parseCsvRows('a,"b, c","d ""q"""\r\n1,2,3\n')).toEqual([
      ['a', 'b, c', 'd "q"'],
      ['1', '2', '3'],
    ]);
  });

  it('reads an Amazon order history export', () => {
    const csv = [
      '"Website","Order ID","Order Date","Unit Price","Unit Price Tax","Total Owed","Quantity","ASIN","Product Name"',
      '"Amazon.com","111-1","2025-01-10T15:00:00Z","16.99","1.10","18.09","1","B07MZ8RCVF","Charmin Ultra Soft, 12 Mega Rolls, 264 Sheets Per Roll"',
      '"Amazon.com","111-2","2025-11-02T15:00:00Z","16.99","1.10","18.09","1","B07MZ8RCVF","Charmin Ultra Soft, 12 Mega Rolls, 244 Sheets Per Roll"',
    ].join('\n');
    const r = parseCsv(csv);
    expect(r.purchases).toHaveLength(2);
    expect(r.purchases[0]).toMatchObject({ retailer: 'amazon', productId: 'B07MZ8RCVF', price: 16.99, date: '2025-01-10', orderId: '111-1' });
    const report = analyze(r.purchases);
    expect(report.flags).toHaveLength(1);
    expect(report.flags[0]).toMatchObject({ confidence: 'high', stealth: true });
  });

  it('reads a generic CSV with a size column and line totals', () => {
    const csv = 'date,item,size,qty,total\n1/5/2025,Skippy Creamy,16.3 oz,2,$5.98\n6/5/2025,Skippy Creamy,15 oz,1,$2.99\n,No date,1 oz,1,$1\n';
    const r = parseImport(csv);
    expect(r.format).toBe('csv');
    expect(r.purchases.map((p) => p.price)).toEqual([2.99, 2.99]);
    expect(r.purchases[0].quantity).toBe(2);
    expect(r.skipped).toBe(1);
    expect(analyze(r.purchases).flags).toHaveLength(1);
  });

  it('gives up cleanly without a product column', () => {
    expect(parseCsv('a,b\n1,2').purchases).toEqual([]);
  });
});

describe('pasted order text', () => {
  const text = `
Your orders
Order placed January 12, 2025
Order # 112-555
Gatorade Thirst Quencher Fruit Punch 32 fl oz
Qty: 2
$4.96
Doritos Nacho Cheese Party Size 9.75 oz   $5.29
Subtotal $10.25
Tax $0.80

Order placed September 3, 2025
Gatorade Thirst Quencher Fruit Punch 28 fl oz  Qty 2  $4.96
Doritos Nacho Cheese Party Size
9.25 oz
$5.49
Delivery fee $3.99
Total $14.44
`;

  it('extracts items, quantities, and dates', () => {
    const r = parseOrderText(text, 'amazon', NOW);
    expect(r.purchases).toEqual([
      { retailer: 'amazon', name: 'Gatorade Thirst Quencher Fruit Punch 32 fl oz', price: 2.48, quantity: 2, date: '2025-01-12' },
      { retailer: 'amazon', name: 'Doritos Nacho Cheese Party Size 9.75 oz', price: 5.29, quantity: 1, date: '2025-01-12' },
      { retailer: 'amazon', name: 'Gatorade Thirst Quencher Fruit Punch 28 fl oz', price: 2.48, quantity: 2, date: '2025-09-03' },
      { retailer: 'amazon', name: 'Doritos Nacho Cheese Party Size 9.25 oz', price: 5.49, quantity: 1, date: '2025-09-03' },
    ]);
    const report = analyze(r.purchases);
    expect(report.flags).toHaveLength(2);
    expect(report.flags.every((f) => f.confidence === 'medium')).toBe(true);
  });

  it('auto-detects text and counts undated items as skipped', () => {
    const r = parseImport('Chips 9 oz $3.00\nOrder placed Jan 2, 2025\nChips 9 oz $3.00', 'import', NOW);
    expect(r.format).toBe('text');
    expect(r.purchases).toHaveLength(1);
    expect(r.skipped).toBe(1);
  });

  it('keeps per-item prices marked each', () => {
    const r = parseOrderText('Order placed Jan 2, 2025\nYogurt 5.3 oz  2 x  $1.25 each', 'import', NOW);
    expect(r.purchases[0]).toMatchObject({ price: 1.25, quantity: 2 });
  });
});
