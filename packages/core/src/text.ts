const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = String.raw`(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?`;

const ISO_RE = /\b(\d{4})-(\d{2})-(\d{2})/;
const US_RE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/;
const MDY_RE = new RegExp(String.raw`\b${MON}\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b`, 'i');
const DMY_RE = new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?\s+${MON},?\s+(\d{4})\b`, 'i');
const MD_RE = new RegExp(String.raw`\b${MON}\s+(\d{1,2})(?:st|nd|rd|th)?\b(?!,?\s*\d)`, 'i');

const pad = (n: number) => String(n).padStart(2, '0');

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * First date in the text as YYYY-MM-DD. A date without a year ("Delivered Mar 3")
 * is taken as the latest such date not after `now`.
 */
export function findDate(text: string, now = new Date()): string | null {
  let m = text.match(ISO_RE);
  if (m) return iso(+m[1], +m[2], +m[3]);
  if ((m = text.match(MDY_RE))) return iso(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
  if ((m = text.match(DMY_RE))) return iso(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
  if ((m = text.match(US_RE))) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return iso(y, +m[1], +m[2]);
  }
  if ((m = text.match(MD_RE))) {
    const month = MONTHS.indexOf(m[1].toLowerCase()) + 1;
    let y = now.getFullYear();
    const candidate = iso(y, month, +m[2]);
    if (candidate && candidate > now.toISOString().slice(0, 10)) y -= 1;
    return iso(y, month, +m[2]);
  }
  return null;
}

const PRICE_RE = /\$\s?(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)(?!\d)/g;

export function findPrices(text: string): number[] {
  return [...text.matchAll(PRICE_RE)].map((m) => parseFloat(m[1].replace(/,/g, '')));
}

export function stripPrices(text: string): string {
  return text.replace(PRICE_RE, ' ').replace(/\s+/g, ' ').trim();
}

export function daysBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 86_400_000;
}
