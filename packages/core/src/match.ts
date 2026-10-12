import { comparable, parseSize, stripSize, type Size } from './size.ts';

export interface Purchase {
  retailer: string;
  /** Retailer product id: ASIN, Walmart item id, Instacart product id, Target TCIN, Kroger UPC. */
  productId?: string;
  name: string;
  /** Size text when the page shows it apart from the title. */
  size?: string;
  /** Price paid for one unit of the item, in dollars. */
  price: number;
  quantity?: number;
  /** YYYY-MM-DD */
  date: string;
  orderId?: string;
}

export interface SizedPurchase extends Purchase {
  parsed: Size;
}

/** One product at one sequence of sizes over time. Concurrent size variants get separate lines. */
export interface Line {
  key: string;
  retailer: string;
  name: string;
  purchases: SizedPurchase[];
  /** Purchases grouped by size, in time order; each bucket ends before the next starts. */
  buckets: SizedPurchase[][];
}

const STOP = new Set(
  'the and with of a an for in by to from new size value pack bag box jar can bottle tub carton pouch container count ct oz each per'.split(' '),
);

// Order histories repeat the same few hundred titles, so tokenizing is memoized.
// ponytail: unbounded cache, fine for one page's history; bound it if this runs over huge imports.
const tokenCache = new Map<string, string[]>();

export function nameTokens(name: string): string[] {
  let tokens = tokenCache.get(name);
  if (!tokens) {
    const words = stripSize(name)
      .replace(/[^a-z0-9%]+/g, ' ')
      .split(' ')
      .filter((w) => w && !STOP.has(w));
    tokens = [...new Set(words.map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)))];
    tokenCache.set(name, tokens);
  }
  return [...tokens];
}

function closeWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  // One edit apart: flavored/flavoured, chocolate/choclate.
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = a.length >= b.length ? [a, b] : [b, a];
  return x.slice(i + 1) === y.slice(i + (x.length === y.length ? 1 : 0));
}

/** Fuzzy token-set similarity in [0, 1]. */
export function similarity(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  let hits = 0;
  for (const t of a) if (b.some((u) => closeWord(t, u))) hits++;
  return hits / (a.length + b.length - hits);
}

export const NAME_MATCH = 0.75;

class UnionFind {
  parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(i: number): number {
    while (this.parent[i] !== i) i = this.parent[i] = this.parent[this.parent[i]];
    return i;
  }
  union(a: number, b: number) {
    this.parent[this.find(a)] = this.find(b);
  }
}

const sizeKey = (s: Size) => `${s.unit}:${s.value.toPrecision(4)}`;

/**
 * Split one product's purchases into lines. A size that was bought while another size
 * was still being bought is a concurrent variant (12 oz and 18 oz box), never a shrink.
 */
function splitVariants(purchases: SizedPurchase[]): SizedPurchase[][][] {
  const byKey = new Map<string, SizedPurchase[]>();
  for (const p of purchases) {
    const k = sizeKey(p.parsed);
    byKey.set(k, [...(byKey.get(k) ?? []), p]);
  }
  const buckets = [...byKey.values()]
    .map((b) => b.sort((x, y) => x.date.localeCompare(y.date)))
    .sort((a, b) => a[0].date.localeCompare(b[0].date));
  const chains: SizedPurchase[][][] = [];
  for (const b of buckets) {
    let best: SizedPurchase[][] | undefined;
    let bestScore = Infinity;
    for (const chain of chains) {
      const last = chain[chain.length - 1];
      if (!comparable(last[0].parsed, b[0].parsed)) continue;
      if (last[last.length - 1].date >= b[0].date) continue;
      const ratio = b[0].parsed.value / last[0].parsed.value;
      if (ratio < 0.5 || ratio > 1.5) continue;
      const score = Math.abs(Math.log(ratio));
      if (score < bestScore) [best, bestScore] = [chain, score];
    }
    if (best) best.push(b);
    else chains.push([b]);
  }
  return chains;
}

/** Group purchases into product lines: same retailer id, else fuzzy name match within a retailer. */
export function matchPurchases(all: Purchase[]): Line[] {
  const sized: SizedPurchase[] = [];
  for (const p of all) {
    const parsed = parseSize(p.size) ?? parseSize(p.name);
    if (parsed && p.price > 0 && /^\d{4}-\d{2}-\d{2}$/.test(p.date)) sized.push({ ...p, parsed });
  }
  const uf = new UnionFind(sized.length);
  const byId = new Map<string, number>();
  const byName = new Map<string, number>();
  const tokens = sized.map((p) => nameTokens(p.name));
  sized.forEach((p, i) => {
    if (p.productId) {
      const k = `${p.retailer}|${p.productId}`;
      if (byId.has(k)) uf.union(i, byId.get(k)!);
      else byId.set(k, i);
    }
    const nk = `${p.retailer}|${tokens[i].slice().sort().join(' ')}`;
    if (byName.has(nk)) uf.union(i, byName.get(nk)!);
    else byName.set(nk, i);
  });
  // ponytail: O(n^2) over distinct names per retailer; fine for a few thousand products, index tokens if it grows.
  const reps = [...byName.entries()];
  for (let a = 0; a < reps.length; a++) {
    for (let b = a + 1; b < reps.length; b++) {
      const [ka, ia] = reps[a];
      const [kb, ib] = reps[b];
      if (ka.split('|')[0] !== kb.split('|')[0]) continue;
      if (similarity(tokens[ia], tokens[ib]) >= NAME_MATCH) uf.union(ia, ib);
    }
  }

  const groups = new Map<number, SizedPurchase[]>();
  sized.forEach((p, i) => {
    const r = uf.find(i);
    groups.set(r, [...(groups.get(r) ?? []), p]);
  });

  const lines: Line[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.date.localeCompare(b.date));
    const first = group[0];
    const base = `${first.retailer}|${first.productId ? `id:${first.productId}` : `n:${nameTokens(first.name).sort().join(' ')}`}`;
    splitVariants(group).forEach((buckets) => {
      const purchases = buckets.flat().sort((a, b) => a.date.localeCompare(b.date));
      lines.push({
        key: `${base}|${sizeKey(buckets[0][0].parsed)}`,
        retailer: first.retailer,
        name: purchases[purchases.length - 1].name,
        purchases,
        buckets,
      });
    });
  }
  return lines;
}
