import type { Purchase } from './match.ts';

/*
 * Demo order history. Brands and size changes mirror publicly reported shrinkflation;
 * every date, price, and order here is invented for the demo.
 */
interface Spec {
  retailer: string;
  ids?: [string, string];
  names: [string, string];
  every: number;
  first: string;
  change?: string;
  prices: [number, number];
  qty?: number;
}

const SPECS: Spec[] = [
  { retailer: 'walmart', ids: ['10450114', '10450114'], names: ['Gatorade Thirst Quencher Fruit Punch, 32 fl oz Bottle', 'Gatorade Thirst Quencher Fruit Punch, 28 fl oz Bottle'], every: 9, first: '2025-01-03', change: '2025-08-14', prices: [2.48, 2.48], qty: 2 },
  { retailer: 'instacart', ids: ['2118604', '2118604'], names: ['Doritos Nacho Cheese Flavored Tortilla Chips Party Size, 9.75 oz', 'Doritos Nacho Cheese Flavored Tortilla Chips Party Size, 9.25 oz'], every: 12, first: '2025-01-06', change: '2025-06-02', prices: [5.29, 5.49] },
  { retailer: 'amazon', ids: ['B07MZ8RCVF', 'B07MZ8RCVF'], names: ['Charmin Ultra Soft Toilet Paper, 12 Mega Rolls, 264 Sheets Per Roll', 'Charmin Ultra Soft Toilet Paper, 12 Mega Rolls, 244 Sheets Per Roll'], every: 24, first: '2025-01-11', change: '2025-10-20', prices: [16.99, 16.99] },
  { retailer: 'walmart', ids: ['10535171', '561120854'], names: ['Folgers Classic Roast Ground Coffee, 51 oz Canister', 'Folgers Classic Roast Medium Roast Ground Coffee, 43.5 oz Canister'], every: 26, first: '2025-01-15', change: '2025-07-09', prices: [12.97, 12.97] },
  { retailer: 'target', ids: ['16934051', '16934051'], names: ['Kleenex Ultra Soft Facial Tissue, 3 Boxes, 65 Tissues per Box', 'Kleenex Ultra Soft Facial Tissue, 3 Boxes, 60 Tissues per Box'], every: 30, first: '2025-01-19', change: '2025-09-05', prices: [6.49, 6.79] },
  { retailer: 'kroger', ids: ['0003760000126', '0003760000126'], names: ['Skippy Creamy Peanut Butter, 16.3 oz', 'Skippy Creamy Peanut Butter, 15 oz'], every: 18, first: '2025-01-08', change: '2025-05-21', prices: [2.99, 2.99] },
  { retailer: 'instacart', names: ['Tillamook Vanilla Bean Ice Cream 1.75 qt', 'Tillamook Vanilla Bean Premium Ice Cream 1.5 qt'], every: 16, first: '2025-03-02', change: '2025-07-18', prices: [6.49, 5.99] },
  { retailer: 'kroger', ids: ['0004850020273', '0004850020273'], names: ['Tropicana Pure Premium No Pulp Orange Juice, 52 fl oz', 'Tropicana Pure Premium No Pulp Orange Juice, 46 fl oz'], every: 8, first: '2025-01-04', change: '2026-02-11', prices: [4.79, 4.99] },
  // Controls: these should never be flagged.
  { retailer: 'kroger', ids: ['0001111040101', '0001111040101'], names: ['Kroger Whole Milk, 1 gal', 'Kroger Whole Milk, 1 gal'], every: 6, first: '2025-01-02', change: '2025-09-01', prices: [3.49, 3.79] },
  { retailer: 'target', ids: ['13304924', '13304924'], names: ['Cheerios Original Cereal, 18 oz', 'Cheerios Original Cereal, 18 oz'], every: 21, first: '2025-01-05', prices: [5.19, 5.19] },
  { retailer: 'target', ids: ['13304906', '13304906'], names: ['Cheerios Original Cereal, 12 oz', 'Cheerios Original Cereal, 12 oz'], every: 33, first: '2025-02-12', prices: [3.99, 3.99] },
  { retailer: 'walmart', ids: ['145051970', '145051970'], names: ['Great Value Large White Eggs, 12 Count', 'Great Value Large White Eggs, 12 Count'], every: 10, first: '2025-01-07', change: '2025-04-01', prices: [4.12, 3.27] },
  { retailer: 'walmart', ids: ['10535118', '10535118'], names: ['Coca-Cola Classic Soda, 12 x 12 fl oz Cans', 'Coca-Cola Classic Soda, 12 x 12 fl oz Cans'], every: 14, first: '2025-01-10', prices: [7.48, 7.48] },
  { retailer: 'amazon', ids: ['B07MHJFRBJ', 'B07MHJFRBJ'], names: ['Bounty Select-A-Size Paper Towels, 6 Double Rolls', 'Bounty Select-A-Size Paper Towels, 6 Double Rolls'], every: 35, first: '2025-01-20', prices: [17.49, 17.49] },
  { retailer: 'instacart', names: ['Organic Bananas', 'Organic Bananas'], every: 7, first: '2025-01-06', prices: [1.99, 1.99] },
];

const END = '2026-09-30';
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

export function samplePurchases(): Purchase[] {
  const out: Purchase[] = [];
  for (const s of SPECS) {
    let n = 0;
    for (let d = s.first; d <= END; d = addDays(d, s.every + (n % 3) - 1)) {
      const after = s.change !== undefined && d >= s.change ? 1 : 0;
      // Every fifth trip lands on a 10% sale, which the median price shrugs off.
      const sale = n % 5 === 4 ? 0.9 : 1;
      out.push({
        retailer: s.retailer,
        productId: s.ids?.[after],
        name: s.names[after],
        price: Math.round(s.prices[after] * sale * 100) / 100,
        quantity: s.qty ?? 1,
        date: d,
        orderId: `${s.retailer.slice(0, 2).toUpperCase()}-${d.replace(/-/g, '')}`,
      });
      n++;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
