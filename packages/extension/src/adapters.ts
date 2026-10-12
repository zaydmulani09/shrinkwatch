import { findDate, findPrices, parseSize, stripPrices, type Purchase } from '@shrinkwatch/core';

/**
 * Per-site hints. Extraction itself is generic (product links, price text, title text, date
 * text), so a redesign that keeps product URLs working keeps capture working. Class names are
 * never used.
 */
export interface Site {
  id: 'amazon' | 'walmart' | 'instacart' | 'target' | 'kroger';
  host: RegExp;
  /** Paths where passive capture runs. "Capture this page" works anywhere on the host. */
  orderPage: RegExp;
  /** Product URL; the first capture group that matched is the retailer product id. */
  productLink: RegExp;
}

export const SITES: Site[] = [
  {
    id: 'amazon',
    host: /(^|\.)amazon\.com$/,
    orderPage: /order-history|your-orders|order-details|\/gp\/css\/order|\/gp\/your-account\/order|\/fresh\/.*order|\/alm\/.*order/i,
    productLink: /\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?#]|$)/,
  },
  {
    id: 'walmart',
    host: /(^|\.)walmart\.com$/,
    orderPage: /^\/orders|\/account\/.*orders|purchase-history/i,
    productLink: /\/ip\/(?:[^/?#]+\/)?(\d{5,})(?:[/?#]|$)/,
  },
  {
    id: 'instacart',
    host: /(^|\.)instacart\.com$/,
    orderPage: /\/orders|\/account\/.*orders/i,
    productLink: /\/products\/(\d+)|\/items\/item_(\d+)/,
  },
  {
    id: 'target',
    host: /(^|\.)target\.com$/,
    orderPage: /^\/orders|order-details|\/account\/.*orders|\/circle\/.*purchases/i,
    productLink: /\/A-(\d{6,})(?:[/?#]|$)/,
  },
  {
    id: 'kroger',
    host: /(^|\.)kroger\.com$/,
    orderPage: /mypurchases|purchase-history|\/orders|\/receipt/i,
    productLink: /\/p\/[^/?#]+\/(\d{10,14})(?:[/?#]|$)/,
  },
];

export const siteFor = (hostname: string) => SITES.find((s) => s.host.test(hostname));

export interface Sample {
  name: string;
  price?: number;
  size?: string;
  date?: string;
  productId?: string;
}

/** What one capture saw, so breakage on a live page is visible instead of silent. */
export interface Health {
  site: string;
  path: string;
  at: string;
  mode: 'links' | 'text' | 'none';
  productLinks: number;
  cards: number;
  captured: number;
  missingPrice: number;
  missingDate: number;
  missingSize: number;
  dateAnchors: number;
  samples: Sample[];
  added?: number;
}

const TOTAL_WORDS = /\b(sub ?total|order total|total|tax|shipping|delivery|service fee|fee|tip|savings|saved|you save|discount|coupon|refund|credit|deposit|was|list price|reg\.?|compare)\b/i;
const DATE_WORDS = /\b(order(ed)?|placed|delivered|purchased|arrived|picked up|shopped|receipt|date)\b/i;
const NOT_ORDER_DATE = /\b(return|refund|warranty|expires?|eligible|window|until|arriving|expected)\b/i;
const QTY_RE = /\b(?:qty|quantity)\s*:?\s*(\d+)\b|\b(\d+)\s*[x×]\s*\$/i;

function textNodes(root: Node): Text[] {
  const doc = root.ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const out: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(p.tagName)) continue;
    if (n.textContent!.trim()) out.push(n as Text);
  }
  return out;
}

/** innerText-like: text nodes joined with spaces (works in jsdom too). */
export const textOf = (el: Node) =>
  textNodes(el)
    .map((t) => t.textContent!.trim())
    .join(' ')
    .replace(/\s+/g, ' ');

const ctxText = (t: Text) => {
  const p = t.parentElement!;
  const prev = p.previousElementSibling;
  return `${prev ? textOf(prev).slice(-60) : ''} ${(p.parentElement ? textOf(p.parentElement) : textOf(p)).slice(0, 160)}`;
};

/** Prices in the element that are not totals, fees, or crossed-out "was" prices. */
function itemPrices(el: Element): { price: number; each: boolean }[] {
  const out: { price: number; each: boolean }[] = [];
  for (const t of textNodes(el)) {
    const own = t.textContent!;
    const prices = findPrices(own);
    if (!prices.length) continue;
    if (t.parentElement!.closest('s, del, strike')) continue;
    const near = `${t.parentElement!.previousElementSibling ? textOf(t.parentElement!.previousElementSibling) : ''} ${own}`;
    if (TOTAL_WORDS.test(near)) continue;
    const each = /\b(each|ea)\b|\/\s*ea/i.test(own);
    for (const price of prices) out.push({ price, each });
  }
  return out;
}

function unitPrice(prices: { price: number; each: boolean }[], qty: number): number | undefined {
  if (!prices.length) return undefined;
  if (qty <= 1) return prices[0].price;
  const each = prices.find((p) => p.each);
  if (each) return each.price;
  // "2 x $2.99   $5.98": a price that times qty equals another price is the unit price.
  const pair = prices.find((p) => prices.some((q) => Math.abs(q.price - p.price * qty) < 0.015));
  if (pair) return pair.price;
  return Math.round((prices[0].price / qty) * 100) / 100;
}

function quantity(el: Element): number {
  const field = el.querySelector<HTMLInputElement | HTMLSelectElement>('input[name*="qty" i], input[aria-label*="quantity" i], select[name*="qty" i], select[aria-label*="quantity" i]');
  const fromField = field ? parseInt(field.value, 10) : NaN;
  if (fromField > 0) return fromField;
  const m = textOf(el).match(QTY_RE);
  return m ? +(m[1] ?? m[2]) : 1;
}

interface DateAnchor {
  node: Text;
  date: string;
}

function dateAnchors(doc: Document, now: Date): DateAnchor[] {
  const out: DateAnchor[] = [];
  let lastFull: string | undefined;
  for (const t of textNodes(doc.body)) {
    const own = t.textContent!.trim();
    if (own.length > 80) continue;
    let date = findDate(own, now);
    if (!date) continue;
    // "Delivered on Jun 3" takes its year from the full date above it, not from today.
    if (/\b\d{4}\b|\/\d{2}\b/.test(own)) lastFull = date;
    else if (lastFull) {
      date = `${lastFull.slice(0, 4)}${date.slice(4)}`;
      if (date < lastFull) date = `${+lastFull.slice(0, 4) + 1}${date.slice(4)}`;
    }
    const ctx = ctxText(t);
    if (NOT_ORDER_DATE.test(own)) continue;
    if (DATE_WORDS.test(ctx) || own.length <= 24) out.push({ node: t, date });
  }
  return out;
}

function dateFor(card: Element, anchors: DateAnchor[]): string | undefined {
  let preceding: string | undefined;
  for (const a of anchors) {
    const pos = card.compareDocumentPosition(a.node);
    if (pos & 16 /* CONTAINED_BY */) return a.date;
    if (pos & 2 /* PRECEDING */) preceding = a.date;
  }
  return preceding;
}

function sizeText(card: Element, title: string): string | undefined {
  if (parseSize(title)) return undefined;
  for (const t of textNodes(card)) {
    const s = t.textContent!.trim();
    if (s.length <= 40 && !findPrices(s).length && parseSize(s)) return s;
  }
  return undefined;
}

const idFrom = (href: string, site: Site) => {
  const m = href.match(site.productLink);
  return m ? m.slice(1).find(Boolean) : undefined;
};

function titleFor(links: HTMLAnchorElement[]): string {
  const options = links.flatMap((a) => [
    textOf(a),
    a.getAttribute('aria-label') ?? '',
    a.getAttribute('title') ?? '',
    a.querySelector('img')?.getAttribute('alt') ?? '',
  ]);
  return options
    .map((s) => s.trim())
    .filter((s) => /[a-z]{3}/i.test(s) && !/^(buy it again|view|write a review|track|return|details)/i.test(s))
    .sort((a, b) => b.length - a.length)[0] ?? '';
}

const PROMO = /recommend|sponsored|you may also|you might|inspired by|customers also|related items|similar items|deals for you|top picks|trending/i;

/** Links inside recommendation rails are not purchases. */
function inPromo(link: Element): boolean {
  for (let el: Element | null = link.parentElement, depth = 0; el && depth < 12; el = el.parentElement, depth++) {
    const heading = el.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > header');
    if (PROMO.test(el.getAttribute('aria-label') ?? '') || (heading && PROMO.test(heading.textContent ?? ''))) return true;
  }
  return false;
}

export interface Extraction {
  items: Purchase[];
  health: Health;
}

export function extract(doc: Document, site: Site, now = new Date()): Extraction {
  const anchors = dateAnchors(doc, now);
  const byId = new Map<string, HTMLAnchorElement[]>();
  for (const a of doc.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const id = idFrom(a.getAttribute('href')!, site);
    if (id && !inPromo(a)) byId.set(id, [...(byId.get(id) ?? []), a]);
  }
  // A product linked from several orders on one page shows up once per card, so walk per link.
  const linkOf = new Map<Element, string>();
  for (const [id, links] of byId) for (const a of links) linkOf.set(a, id);
  const otherProduct = (el: Element, id: string) =>
    [...el.querySelectorAll('a[href]')].some((a) => linkOf.has(a) && linkOf.get(a) !== id);

  const health: Health = {
    site: site.id,
    path: doc.location?.pathname ?? '',
    at: now.toISOString(),
    mode: 'none',
    productLinks: linkOf.size,
    cards: 0,
    captured: 0,
    missingPrice: 0,
    missingDate: 0,
    missingSize: 0,
    dateAnchors: anchors.length,
    samples: [],
  };

  const items: Purchase[] = [];
  const seenCards = new Set<Element>();
  const push = (card: Element, name: string, productId?: string) => {
    const qty = quantity(card);
    const price = unitPrice(itemPrices(card), qty);
    const date = dateFor(card, anchors);
    const size = sizeText(card, name);
    const sample: Sample = { name, price, size, date, productId };
    if (health.samples.length < 8) health.samples.push(sample);
    if (price === undefined) health.missingPrice++;
    if (!date) health.missingDate++;
    if (!parseSize(size) && !parseSize(name)) health.missingSize++;
    if (price === undefined || !date) return;
    items.push({ retailer: site.id, productId, name, size, price, quantity: qty, date });
  };

  const found: { card: Element; id: string }[] = [];
  for (const [id, links] of byId) {
    for (const link of links) {
      let el: Element = link;
      let card: Element | undefined;
      while (el.parentElement && el.parentElement !== doc.body) {
        const parent = el.parentElement;
        if (otherProduct(parent, id)) break;
        el = parent;
        if (itemPrices(el).length) {
          card = el;
          break;
        }
      }
      card ??= el;
      if (seenCards.has(card)) continue;
      seenCards.add(card);
      found.push({ card, id });
    }
  }
  // Image link and title link of one item can land on nested blocks; keep the outer one.
  for (const f of found) {
    if (found.some((o) => o !== f && o.id === f.id && o.card.contains(f.card))) continue;
    // Title from this card's own links: the same product in another order may carry the old size.
    const name = titleFor(byId.get(f.id)!.filter((a) => f.card.contains(a))) || titleFor(byId.get(f.id)!);
    if (!name) continue;
    health.cards++;
    push(f.card, name, f.id);
  }
  if (health.cards) health.mode = 'links';

  // Fallback for pages without product links (receipts, some order details): the smallest
  // blocks that hold one item price and a package size.
  if (!items.length) {
    const blocks = [...doc.body.querySelectorAll('li, tr, article, div, section')].filter((el) => {
      if (el.textContent!.length > 600) return false;
      const text = textOf(el);
      return text.length < 300 && itemPrices(el).length >= 1 && parseSize(stripPrices(text)) && /[a-z]{3}/i.test(text);
    });
    const smallest = blocks.filter((el) => !blocks.some((o) => o !== el && el.contains(o)));
    for (const el of smallest) {
      const name = textNodes(el)
        .map((t) => t.textContent!.trim())
        .filter((s) => /[a-z]{3}/i.test(s) && !findPrices(s).length && !QTY_RE.test(s) && !findDate(s, now))
        .sort((a, b) => b.length - a.length)[0];
      if (!name) continue;
      health.cards++;
      push(el, name);
    }
    if (health.cards && health.mode === 'none') health.mode = 'text';
  }

  health.captured = items.length;
  return { items, health };
}

/** "Next page" control in an order history list, for the user-started scan. */
export function findNextPage(doc: Document): HTMLElement | null {
  const rel = doc.querySelector<HTMLElement>('a[rel="next"], link[rel="next"]');
  if (rel?.tagName === 'A') return rel;
  const candidates = [...doc.querySelectorAll<HTMLElement>('a[href], button')];
  const label = (el: HTMLElement) => `${textOf(el)} ${el.getAttribute('aria-label') ?? ''}`.trim();
  return (
    candidates.find((el) => /^(next|next page|older orders?|show more orders|load more orders|›|»|→)\b/i.test(label(el)) && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true') ??
    null
  );
}
