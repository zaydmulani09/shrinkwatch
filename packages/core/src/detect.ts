import { matchPurchases, type Line, type Purchase, type SizedPurchase } from './match.ts';
import type { Size } from './size.ts';
import { daysBetween } from './text.ts';

export const SHRINK_THRESHOLD = 0.02;
/** Prices within 1% count as "the same price". */
const SAME_PRICE = 0.01;

export interface Flag {
  /** Stable id used for dismissals. */
  id: string;
  lineKey: string;
  retailer: string;
  name: string;
  productId?: string;
  oldSize: Size;
  newSize: Size;
  /** Negative, e.g. -12.5 */
  sizeChangePct: number;
  oldPrice: number;
  newPrice: number;
  priceChange: number;
  /** Price per base unit (g, ml, or item). */
  oldUnitPrice: number;
  newUnitPrice: number;
  hiddenIncreasePct: number;
  /** Last purchase at the old size, first at the new one. */
  oldDate: string;
  newDate: string;
  confidence: 'high' | 'medium';
  /** Same price, smaller size. */
  stealth: boolean;
  /** Units bought per year (never more than were actually bought). */
  annualQty: number;
  /** Extra dollars per year versus the old unit price. Never negative. */
  annualExtra: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const qty = (p: Purchase) => (p.quantity && p.quantity > 0 ? p.quantity : 1);

function annualQty(line: Line): number {
  const total = line.purchases.reduce((s, p) => s + qty(p), 0);
  const span = daysBetween(line.purchases[0].date, line.purchases[line.purchases.length - 1].date);
  // Annualize only spans longer than a year; a short history is not extrapolated upward.
  return total / Math.max(span / 365, 1);
}

function sameId(ps: SizedPurchase[]): string | undefined {
  const id = ps[0].productId;
  return id && ps.every((p) => p.productId === id) ? id : undefined;
}

export function detectLine(line: Line): Flag[] {
  const flags: Flag[] = [];
  const perYear = annualQty(line);
  for (let i = 1; i < line.buckets.length; i++) {
    const before = line.buckets[i - 1];
    const after = line.buckets[i];
    const oldSize = before[0].parsed;
    const newSize = after[0].parsed;
    if (newSize.value > oldSize.value * (1 - SHRINK_THRESHOLD)) continue;
    const oldPrice = median(before.map((p) => p.price));
    const newPrice = median(after.map((p) => p.price));
    const oldUnitPrice = oldPrice / oldSize.value;
    const newUnitPrice = newPrice / newSize.value;
    const productId = sameId([...before, ...after]);
    const extraPerUnit = Math.max(0, newPrice - oldUnitPrice * newSize.value);
    flags.push({
      id: `${line.key}|${oldSize.value.toPrecision(4)}>${newSize.value.toPrecision(4)}`,
      lineKey: line.key,
      retailer: line.retailer,
      name: line.name,
      productId,
      oldSize,
      newSize,
      sizeChangePct: round((newSize.value / oldSize.value - 1) * 100, 1),
      oldPrice,
      newPrice,
      priceChange: round(newPrice - oldPrice),
      oldUnitPrice,
      newUnitPrice,
      hiddenIncreasePct: round((newUnitPrice / oldUnitPrice - 1) * 100, 1),
      oldDate: before[before.length - 1].date,
      newDate: after[0].date,
      confidence: productId ? 'high' : 'medium',
      stealth: Math.abs(newPrice - oldPrice) <= oldPrice * SAME_PRICE,
      annualQty: round(perYear, 1),
      annualExtra: round(extraPerUnit * perYear),
    });
  }
  return flags;
}

export interface Report {
  /** Active flags, biggest yearly cost first. */
  flags: Flag[];
  dismissed: Flag[];
  /** Headline: extra dollars per year across all active flags. */
  annualExtra: number;
  /** Spend-weighted average size drop across active flags, as a positive percent. */
  shrinkPct: number;
  /** Product lines bought at least twice. */
  rebought: number;
  purchases: number;
}

export function analyze(purchases: Purchase[], dismissed: Iterable<string> = []): Report {
  const gone = new Set(dismissed);
  const lines = matchPurchases(purchases);
  const all = lines.flatMap(detectLine).sort((a, b) => b.annualExtra - a.annualExtra || a.sizeChangePct - b.sizeChangePct);
  const flags = all.filter((f) => !gone.has(f.id));
  const spend = flags.map((f) => f.newPrice * f.annualQty);
  const totalSpend = spend.reduce((s, x) => s + x, 0);
  return {
    flags,
    dismissed: all.filter((f) => gone.has(f.id)),
    annualExtra: round(flags.reduce((s, f) => s + f.annualExtra, 0)),
    shrinkPct: totalSpend ? round(flags.reduce((s, f, i) => s - f.sizeChangePct * spend[i], 0) / totalSpend, 1) : 0,
    rebought: lines.filter((l) => l.purchases.length > 1).length,
    purchases: purchases.length,
  };
}

/** Add or remove a "different product" dismissal; returns the new list to persist. */
export function toggleDismissal(dismissed: string[], id: string): string[] {
  return dismissed.includes(id) ? dismissed.filter((d) => d !== id) : [...dismissed, id];
}
