import type { Purchase } from './match.ts';
import { parseSize } from './size.ts';
import { findDate, findPrices, stripPrices } from './text.ts';

export interface ImportResult {
  purchases: Purchase[];
  /** Lines or rows that looked like items but could not be used (no date or price). */
  skipped: number;
  format: 'csv' | 'text';
}

/** RFC 4180-ish CSV: quoted fields, doubled quotes, CRLF. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\t') row.push(field), (field = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row);
      (row = []), (field = '');
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

// Earlier patterns win, so "unit price" beats a plain "price" or "total" column.
const COLUMNS: Record<string, RegExp[]> = {
  date: [/^order date$/, /date/, /ordered|purchased/],
  id: [/^asin$/, /product.?id|item.?id|^sku$|^upc$|^tcin$|^asin/],
  order: [/order.?(id|number|#)/],
  name: [/product name|item name|^title$|^product$|^item$|^name$|description/, /product|item|name/],
  size: [/^size$|unit size|package size|^weight$/],
  price: [/^unit price$|item price|price per|^price$/, /price|cost/],
  total: [/item total|line total|^total$|amount|subtotal/],
  qty: [/^qty$|quantity|^count$/],
  retailer: [/retailer|store|website|merchant|seller/],
};

function columnMap(header: string[]): Record<string, number> {
  const h = header.map((c) => c.trim().toLowerCase());
  const used = new Set<number>();
  const out: Record<string, number> = {};
  for (const [field, patterns] of Object.entries(COLUMNS)) {
    for (const re of patterns) {
      const i = h.findIndex((c, j) => !used.has(j) && re.test(c));
      if (i >= 0) {
        out[field] = i;
        used.add(i);
        break;
      }
    }
  }
  return out;
}

const money = (s: string | undefined) => {
  if (!s) return NaN;
  const n = parseFloat(s.replace(/[^0-9.\-]/g, ''));
  return n;
};

function retailerName(s: string | undefined, fallback: string): string {
  const v = (s ?? '').toLowerCase();
  for (const r of ['amazon', 'walmart', 'instacart', 'target', 'kroger']) if (v.includes(r)) return r;
  return v.trim() || fallback;
}

export function parseCsv(text: string, retailer = 'import'): ImportResult {
  const rows = parseCsvRows(text);
  const col = columnMap(rows[0] ?? []);
  const purchases: Purchase[] = [];
  let skipped = 0;
  if (col.name === undefined) return { purchases, skipped: Math.max(0, rows.length - 1), format: 'csv' };
  const defaultRetailer = col.id !== undefined && /asin/i.test(rows[0][col.id]) ? 'amazon' : retailer;
  for (const r of rows.slice(1)) {
    const get = (f: string) => (col[f] === undefined ? undefined : r[col[f]]?.trim());
    const name = get('name');
    const date = findDate(get('date') ?? '');
    const quantity = Math.max(1, parseInt(get('qty') ?? '1', 10) || 1);
    let price = money(get('price'));
    if (!(price > 0)) price = money(get('total')) / quantity;
    if (!name || !date || !(price > 0)) {
      skipped++;
      continue;
    }
    purchases.push({
      retailer: retailerName(get('retailer'), defaultRetailer),
      productId: get('id') || undefined,
      name,
      size: get('size') || undefined,
      price: Math.round(price * 100) / 100,
      quantity,
      date,
      orderId: get('order') || undefined,
    });
  }
  return { purchases, skipped, format: 'csv' };
}

const NOT_ITEM = /^(order|sub ?total|total|tax|tip|fees?|delivery|service|bag fee|savings|discount|coupon|promo|refund|payment|shipping|estimated|items?|qty|quantity|you saved|grand total|balance|card)\b/i;
const DATE_LINE = /\b(order(ed)?|placed|delivered|purchased|picked up|date|receipt)\b/i;
const QTY_RE = /\b(?:qty|quantity)\s*[:x]?\s*(\d+)\b|^\s*(\d+)\s*[x×]\s+(?!\d)|\s(\d+)\s*[x×]\s*(?=\$)|\s[x×]\s*(\d+)\s*$/i;

/**
 * Free text copied from an order page or receipt. Item lines carry a price; a name on one
 * line and the price on the next also works. Dates anywhere apply to the items after them.
 */
export function parseOrderText(text: string, retailer = 'import', now = new Date()): ImportResult {
  const purchases: Purchase[] = [];
  let skipped = 0;
  let date: string | null = null;
  let pending: string | null = null;
  let pendingQty = 1;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const prices = findPrices(line);
    const d = findDate(line, now);
    if (d && (DATE_LINE.test(line) || (!prices.length && line.length < 40))) {
      date = d;
      pending = null;
      pendingQty = 1;
      continue;
    }
    const q = line.match(QTY_RE);
    const quantity = q ? +(q[1] ?? q[2] ?? q[3] ?? q[4]) : pendingQty;
    const name = stripPrices(line.replace(QTY_RE, ' ')).replace(/\b(each|ea)\b\.?/gi, '').trim();
    const nameOk = /[a-z]{3}/i.test(name) && !NOT_ITEM.test(name);
    if (prices.length) {
      const itemName = nameOk ? name : pending;
      pending = null;
      pendingQty = 1;
      if (!itemName || NOT_ITEM.test(line)) continue;
      if (!date) {
        skipped++;
        continue;
      }
      // A line total for qty > 1 is divided back to one unit unless the line says "each".
      const each = /\b(each|ea)\b|\/\s*ea/i.test(line);
      const price = quantity > 1 && !each ? prices[prices.length - 1] / quantity : prices[prices.length - 1];
      purchases.push({ retailer, name: itemName, price: Math.round(price * 100) / 100, quantity, date });
    } else if (q && !nameOk) {
      pendingQty = quantity;
    } else if (pending && parseSize(line) && !parseSize(pending)) {
      pending = `${pending} ${line}`;
    } else if (nameOk) {
      pending = line;
    }
  }
  return { purchases, skipped, format: 'text' };
}

/** CSV if the first line looks like a header with a product column, otherwise free text. */
export function parseImport(text: string, retailer = 'import', now = new Date()): ImportResult {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const isCsv = /[,\t]/.test(first) && /product|item|title|name|description/i.test(first) && !/\$\d/.test(first);
  return isCsv ? parseCsv(text, retailer) : parseOrderText(text, retailer, now);
}
