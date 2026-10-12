import type { Purchase } from '@shrinkwatch/core';
import type { Health } from './adapters.ts';

// Everything lives in chrome.storage.local on this device. Nothing is synced or sent anywhere.
export interface Scan {
  active: boolean;
  site: string;
  pagesLeft: number;
  pagesDone: number;
}

export interface State {
  purchases: Purchase[];
  dismissed: string[];
  health: Health[];
  scan?: Scan;
}

const MAX_HEALTH = 25;

export async function getState(): Promise<State> {
  const s = await chrome.storage.local.get(['purchases', 'dismissed', 'health', 'scan']);
  return {
    purchases: (s.purchases as Purchase[]) ?? [],
    dismissed: (s.dismissed as string[]) ?? [],
    health: (s.health as Health[]) ?? [],
    scan: s.scan as Scan | undefined,
  };
}

export const purchaseKey = (p: Purchase) =>
  [p.retailer, p.productId ?? p.name.toLowerCase(), p.date, p.price.toFixed(2), p.orderId ?? ''].join('|');

/** Merge new purchases, skipping ones already stored. Returns how many were new. */
// ponytail: read-modify-write without a lock; two tabs capturing in the same instant can drop one batch, re-capture fixes it.
export async function addPurchases(ps: Purchase[]): Promise<number> {
  const { purchases } = await getState();
  const seen = new Set(purchases.map(purchaseKey));
  const fresh = ps.filter((p) => {
    const k = purchaseKey(p);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (fresh.length) await chrome.storage.local.set({ purchases: [...purchases, ...fresh] });
  return fresh.length;
}

export async function addHealth(h: Health): Promise<void> {
  const { health } = await getState();
  await chrome.storage.local.set({ health: [h, ...health].slice(0, MAX_HEALTH) });
}

export const setDismissed = (dismissed: string[]) => chrome.storage.local.set({ dismissed });
export const setScan = (scan: Scan | null) => (scan ? chrome.storage.local.set({ scan }) : chrome.storage.local.remove('scan'));
export const clearAll = () => chrome.storage.local.clear();
