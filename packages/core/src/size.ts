export type Dimension = 'mass' | 'volume' | 'count';
/** Base units: grams, millilitres, or a counted thing. Counts only compare with the same unit. */
export type BaseUnit = 'g' | 'ml' | 'ct' | 'sheets' | 'rolls' | 'pack';

export interface Size {
  value: number;
  dimension: Dimension;
  unit: BaseUnit;
  label: string;
}

interface UnitDef {
  re: string;
  dimension: Dimension;
  unit: BaseUnit;
  factor: number;
}

// Order matters: longer spellings first so "fl oz" never reads as "oz".
const UNITS: UnitDef[] = [
  { re: 'fl oz', dimension: 'volume', unit: 'ml', factor: 29.5735 },
  { re: 'oz|ounces?', dimension: 'mass', unit: 'g', factor: 28.3495 },
  { re: 'lbs?|pounds?', dimension: 'mass', unit: 'g', factor: 453.592 },
  { re: 'kg|kilograms?|kilos?', dimension: 'mass', unit: 'g', factor: 1000 },
  { re: 'mg|milligrams?', dimension: 'mass', unit: 'g', factor: 0.001 },
  { re: 'g|gr|grams?', dimension: 'mass', unit: 'g', factor: 1 },
  { re: 'ml|milliliters?|millilitres?', dimension: 'volume', unit: 'ml', factor: 1 },
  { re: 'cl', dimension: 'volume', unit: 'ml', factor: 10 },
  { re: 'l|ltr|liters?|litres?', dimension: 'volume', unit: 'ml', factor: 1000 },
  { re: 'gal|gallons?', dimension: 'volume', unit: 'ml', factor: 3785.41 },
  { re: 'qt|quarts?', dimension: 'volume', unit: 'ml', factor: 946.353 },
  { re: 'pt|pints?', dimension: 'volume', unit: 'ml', factor: 473.176 },
  { re: 'sheets?|shts?', dimension: 'count', unit: 'sheets', factor: 1 },
  { re: 'rolls?', dimension: 'count', unit: 'rolls', factor: 1 },
  { re: 'pk|pks|packs?|pck|multipack|boxes|box', dimension: 'count', unit: 'pack', factor: 1 },
  { re: 'dozen|doz', dimension: 'count', unit: 'ct', factor: 12 },
  {
    re: 'ct|cnt|count|ea|each|pcs|pieces?|pods?|tablets?|capsules?|bags?|cans?|bottles?|tissues?|wipes?|eggs?|k-cups?|bars?|pouches?',
    dimension: 'count',
    unit: 'ct',
    factor: 1,
  },
];

const NUM = String.raw`(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`;
const UNIT_RE = UNITS.map((u) => `(${u.re})`).join('|');
const MEASURE_RE = new RegExp(String.raw`(?<![a-wyz0-9.\/$])${NUM}\s*(?:${UNIT_RE})(?![a-z])`, 'g');
const PER_ITEM_RE = /^\s*\.?\s*(?:each|ea\b|per\s+[a-z]+|\/\s*[a-z]+)/;
const X_BEFORE_RE = new RegExp(String.raw`(?<![a-z0-9.])${NUM}\s*x\s*$`);
const X_AFTER_RE = /^\s*x\s*(\d+)(?![\d.]*\s*[a-z])/;
const PACK_OF_RE = /\b(?:pack|case|box|set) of\s+(\d+)\b/;

const FRACTIONS: Record<string, string> = { '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8' };

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[½⅓⅔¼¾⅛]/g, (m) => ` ${FRACTIONS[m]}`)
    .replace(/×/g, 'x')
    .replace(/fl\.?\s*oz\.?|fluid\s+ounces?|fl\.?\s*ounces?/g, 'fl oz')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/(\d)\s*-\s*(?=[a-z])/g, '$1 ')
    .replace(/(\d)\s+(?:mega|double|triple|family|super|huge|giant|jumbo|regular|xl)\s+(?=rolls?\b)/g, '$1 ')
    .replace(/\s+/g, ' ');
}

export function parseNumber(s: string): number {
  const t = s.trim();
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return +mixed[1] + +mixed[2] / +mixed[3];
  const frac = t.match(/^(\d+)\/(\d+)$/);
  if (frac) return +frac[1] / +frac[2];
  return parseFloat(t);
}

interface Measure {
  num: number;
  def: UnitDef;
  text: string;
  start: number;
  end: number;
  perItem: boolean;
  mult?: number;
}

function measures(norm: string): Measure[] {
  const out: Measure[] = [];
  for (const m of norm.matchAll(MEASURE_RE)) {
    const idx = m.slice(2).findIndex((g) => g !== undefined);
    const def = UNITS[idx];
    const num = parseNumber(m[1]);
    if (!(num > 0) || !def) continue;
    const start = m.index!;
    const end = start + m[0].length;
    const before = norm.slice(Math.max(0, start - 12), start).match(X_BEFORE_RE);
    const after = norm.slice(end).match(X_AFTER_RE);
    out.push({
      num,
      def,
      text: m[0].trim(),
      start,
      end,
      perItem: PER_ITEM_RE.test(norm.slice(end)),
      mult: before ? parseNumber(before[1]) : after ? +after[1] : undefined,
    });
  }
  return out;
}

const fmt = (n: number) => String(+n.toFixed(2));

/** Parse a package size out of free text ("Doritos 9.25 oz", "6 x 12 fl oz", "12 rolls, 244 sheets per roll"). */
export function parseSize(text: string | undefined | null): Size | null {
  if (!text) return null;
  const norm = normalizeText(text);
  const all = measures(norm);
  const packOf = norm.match(PACK_OF_RE);
  if (!all.length) return packOf ? { value: +packOf[1], dimension: 'count', unit: 'pack', label: packOf[0] } : null;
  const packs = all.filter((m) => m.def.unit === 'pack');
  const packMult = packOf ? +packOf[1] : packs[0]?.num;

  const amount = all.find((m) => m.def.dimension !== 'count');
  if (amount) {
    const counts = all.filter((m) => m.def.dimension === 'count' && m.def.unit !== 'pack');
    // ponytail: "1 oz, 40 ct" without "each" is read as 1 oz total; multiply only on explicit multipack wording.
    const mult = amount.mult ?? packMult ?? (amount.perItem && counts[0] ? counts[0].num * counts[0].def.factor : undefined) ?? 1;
    const value = amount.num * amount.def.factor * mult;
    return {
      value,
      dimension: amount.def.dimension,
      unit: amount.def.unit,
      label: mult > 1 ? `${fmt(mult)} x ${amount.text}` : amount.text,
    };
  }

  const of = (u: BaseUnit) => all.find((m) => m.def.unit === u);
  const sheets = of('sheets');
  const rolls = of('rolls');
  const ct = of('ct');
  if (sheets) {
    const per = sheets.perItem || sheets.mult !== undefined;
    const holders = rolls?.num ?? sheets.mult ?? packMult;
    if (per && holders) {
      const label = rolls ? `${fmt(rolls.num)} rolls x ${fmt(sheets.num)} sheets` : `${fmt(holders)} x ${sheets.text}`;
      return { value: sheets.num * holders, dimension: 'count', unit: 'sheets', label };
    }
    return { value: sheets.num, dimension: 'count', unit: 'sheets', label: sheets.text };
  }
  if (ct) {
    const n = ct.num * ct.def.factor;
    const mult = ct.mult ?? packMult ?? (ct.perItem && rolls ? rolls.num : 1);
    return { value: n * mult, dimension: 'count', unit: 'ct', label: mult > 1 ? `${fmt(mult)} x ${ct.text}` : ct.text };
  }
  if (rolls) {
    const mult = rolls.mult ?? packMult ?? 1;
    return { value: rolls.num * mult, dimension: 'count', unit: 'rolls', label: mult > 1 ? `${fmt(mult)} x ${rolls.text}` : rolls.text };
  }
  const p = packs[0] ?? null;
  if (p) return { value: p.num, dimension: 'count', unit: 'pack', label: p.text };
  return null;
}

/** Remove size wording from a product name so "Doritos 9.75 oz" and "Doritos 9.25 oz" read the same. */
export function stripSize(text: string): string {
  let norm = normalizeText(text).replace(PACK_OF_RE, ' ');
  const ms = measures(norm).sort((a, b) => b.start - a.start);
  for (const m of ms) norm = norm.slice(0, m.start) + ' ' + norm.slice(m.end);
  return norm
    .replace(new RegExp(String.raw`(?<![a-z0-9.])${NUM}\s*x(?![a-z])`, 'g'), ' ')
    .replace(/\b(?:per|each)\s+(?:roll|box|pack|bag|can|bottle|pouch)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function comparable(a: Size, b: Size): boolean {
  return a.dimension === b.dimension && a.unit === b.unit;
}

/** Unit price display: per oz for mass, per fl oz for volume, per item otherwise. */
export function unitPriceLabel(pricePerBase: number, size: Size): string {
  if (size.dimension === 'mass') return `$${(pricePerBase * 28.3495).toFixed(3)}/oz`;
  if (size.dimension === 'volume') return `$${(pricePerBase * 29.5735).toFixed(3)}/fl oz`;
  const unit = size.unit === 'ct' ? 'ea' : size.unit.replace(/s$/, '');
  return `$${pricePerBase.toFixed(pricePerBase < 0.01 ? 4 : 3)}/${unit}`;
}
