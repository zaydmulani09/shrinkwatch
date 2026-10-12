// Shared DOM rendering for the extension dashboard and the demo site. The core logic in src/ stays DOM free.
import type { Flag, Report } from '../src/detect.ts';
import { matchPurchases, type Line, type Purchase } from '../src/match.ts';
import { unitPriceLabel, type Size } from '../src/size.ts';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** $1,234.56 without Intl, whose first use is slow enough to show up as a long task on phones. */
export const money = (n: number, cents = true) => {
  const [whole, frac] = Math.abs(n).toFixed(cents ? 2 : 0).split('.');
  return `${n < 0 ? '-' : ''}$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${frac ? `.${frac}` : ''}`;
};

const pct = (n: number, sign = true) => `${sign && n > 0 ? '+' : ''}${n.toFixed(1)}%`;

const RETAILERS: Record<string, string> = {
  amazon: 'Amazon',
  walmart: 'Walmart',
  instacart: 'Instacart',
  target: 'Target',
  kroger: 'Kroger',
  import: 'Pasted',
};
export const retailerName = (r: string) => RETAILERS[r] ?? r;

export const fmtDate = (iso: string, day = true) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', day ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', year: 'numeric' });

/** Product name without the package size, for tight spots. */
export const shortName = (name: string) =>
  name
    .split(/,| - /)[0]
    .replace(/\s+\d[\d./ ]*\s*(fl\.? ?oz|oz|ounces?|qt|lbs?|ct|count|kg|g|ml|l|gal|pk|pack)\b.*$/i, '')
    .trim();

/** "per fl oz", "per oz", "each", "per sheet": the unit the hidden increase applies to. */
export const perUnit = (s: Size) =>
  s.dimension === 'mass' ? 'per oz' : s.dimension === 'volume' ? 'per fl oz' : s.unit === 'ct' ? 'each' : `per ${s.unit.replace(/s$/, '')}`;

const unitFactor = (s: Size) => (s.dimension === 'mass' ? 28.3495 : s.dimension === 'volume' ? 29.5735 : 1);

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Headline ---------------------------------------------------------------------------------- */

export interface HeadlineOptions {
  /** Small caps line above the figure, e.g. "Sample household, 723 purchases". */
  label: string;
  /** Who the story is about. */
  subject: 'household' | 'you';
}

export function headlineHTML(r: Report, o: HeadlineOptions): string {
  const n = r.flags.length;
  const you = o.subject === 'you';
  if (!n) {
    return `<div class="sw-headline zero">
      <span class="label">${esc(o.label)}</span>
      <p class="sw-figure fig" data-testid="headline">$0<span class="per">a year</span></p>
      <p class="sw-story">${
        r.purchases
          ? `Nothing ${you ? 'you rebuy' : 'this household rebuys'} got smaller in these ${r.purchases} purchases.`
          : 'No purchases yet.'
      }</p>
    </div>`;
  }
  const stealth = r.flags.filter((f) => f.stealth).length;
  const things = n === 1 ? '1 thing' : `${n} things`;
  const who = you ? 'you pay' : 'this household pays';
  const keep = you ? 'you keep buying' : 'it keeps buying';
  const avg = n === 1 ? `by <em>${r.shrinkPct.toFixed(1)}%</em>` : `by <em>${r.shrinkPct.toFixed(1)}%</em> on average`;
  const same = stealth
    ? ` ${stealth === n ? (n === 1 ? 'It' : 'All of them') : stealth === 1 ? 'One of them' : `${stealth} of them`} kept the exact same price.`
    : '';
  const whole = money(r.annualExtra, false);
  return `<div class="sw-headline">
    <span class="label">${esc(o.label)}</span>
    <p class="sw-figure fig" data-testid="headline" data-value="${r.annualExtra}"><span class="n" aria-hidden="true">${whole}</span><span class="visually-hidden">${whole}</span><span class="per">a year</span></p>
    <p class="sw-story">That is the extra ${who} because ${things} ${keep} got smaller, ${avg}.${same}</p>
  </div>`;
}

/** Count the headline figure up from zero once. Screen readers get the final value immediately. */
export function countUp(root: ParentNode, ms = 1100): void {
  const fig = root.querySelector<HTMLElement>('.sw-figure[data-value]');
  const n = fig?.querySelector<HTMLElement>('.n');
  if (!fig || !n || reduceMotion() || typeof requestAnimationFrame !== 'function') return;
  const to = Number(fig.dataset.value);
  const start = performance.now();
  const tick = (t: number) => {
    const k = Math.min(1, (t - start) / ms);
    n.textContent = money(to * (1 - (1 - k) ** 3), false);
    if (k < 1) requestAnimationFrame(tick);
  };
  n.textContent = money(0, false);
  requestAnimationFrame(tick);
}

/* Pack drawing and timeline ----------------------------------------------------------------- */

let uid = 0;

function packShape(x: number, top: number, w: number, base: number, dim: Size['dimension']): string {
  // Body plus a cap that hints at the pack type: a gable for cartons, a crimp for bags, flat for boxes.
  if (dim === 'volume') return `M${x} ${base}V${top + 16}L${x + w / 2} ${top}L${x + w} ${top + 16}V${base}Z`;
  if (dim === 'mass') {
    const step = w / 6;
    let d = `M${x} ${base}V${top + 5}`;
    for (let i = 0; i < 6; i++) d += `L${x + step * (i + 0.5)} ${top}L${x + step * (i + 1)} ${top + 5}`;
    return `${d}V${base}Z`;
  }
  return `M${x} ${base}V${top}H${x + w}V${base}Z`;
}

/** Short label for tight spots: "28 fl oz", "12x244 sh". */
function sizeShort(s: Size): string {
  return s.label.replace(/ rolls x /, 'x').replace(/ sheets$/, ' sh').replace(/ tissues$/, '').replace(/ x /, 'x');
}

/** Old pack next to new pack on one baseline; the new one is shorter by the exact size ratio. */
export function packSVG(f: Flag): string {
  const id = `hatch${++uid}`;
  const ratio = Math.max(0.05, f.newSize.value / f.oldSize.value);
  const base = 178;
  const H = 150;
  const w = 78;
  const dim = f.newSize.dimension;
  const oldTop = base - H;
  const newTop = base - H * ratio;
  const label = (x: number, top: number, text: string) => {
    const y = top + Math.min(70, (base - top) * 0.45);
    return `<text x="${x + w / 2}" y="${y + 2}" text-anchor="middle" style="fill:var(--paper);font:500 11.5px var(--mono)">${esc(text)}</text>`;
  };
  return `<svg viewBox="0 0 240 210" role="img" aria-label="Before: ${esc(f.oldSize.label)}. After: ${esc(f.newSize.label)}, ${Math.abs(f.sizeChangePct).toFixed(1)}% less.">
    <defs><pattern id="${id}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--loss);stroke-width:1.6"/></pattern></defs>
    <path d="${packShape(14, oldTop, w, base, dim)}" style="fill:var(--ink)"/>
    ${label(14, oldTop, sizeShort(f.oldSize))}
    <path d="${packShape(144, oldTop, w, base, dim)}" style="fill:url(#${id});stroke:var(--loss);stroke-width:1.2;stroke-dasharray:4 3"/>
    <g class="new-body" style="--from:${(1 / ratio).toFixed(3)}"><path d="${packShape(144, newTop, w, base, dim)}" style="fill:var(--ink)"/>${label(144, newTop, sizeShort(f.newSize))}</g>
    <line x1="0" y1="${base}" x2="240" y2="${base}" style="stroke:var(--ink);stroke-width:1"/>
    <text x="${14 + w / 2}" y="${base + 20}" text-anchor="middle" style="fill:var(--ink-2);font:500 11px var(--mono);letter-spacing:.08em">BEFORE</text>
    <text x="${144 + w / 2}" y="${base + 20}" text-anchor="middle" style="fill:var(--ink-2);font:500 11px var(--mono);letter-spacing:.08em">AFTER</text>
    <text x="${144 + w / 2}" y="${oldTop - 8}" text-anchor="middle" style="fill:var(--loss);font:600 13px var(--mono)">${pct(f.sizeChangePct, false)}</text>
  </svg>`;
}

/** Price per unit at every purchase of this product, with the size change marked. */
export function timelineSVG(f: Flag, line: Line): string {
  const ps = line.purchases.filter((p) => p.parsed.unit === f.newSize.unit);
  if (ps.length < 2) return '';
  const W = 420;
  const H = 160;
  const L = 62;
  const R = 14;
  const T = 26;
  const B = 30;
  const t0 = Date.parse(ps[0].date);
  const t1 = Date.parse(ps[ps.length - 1].date);
  const vs = ps.map((p) => (p.price / p.parsed.value) * unitFactor(p.parsed));
  const top = Math.max(...vs);
  const bottom = Math.min(...vs);
  const lo = bottom * 0.94;
  const hi = top * 1.04;
  const x = (d: string) => L + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let d = `M${x(ps[0].date).toFixed(1)} ${y(vs[0]).toFixed(1)}`;
  for (let i = 1; i < ps.length; i++) d += `H${x(ps[i].date).toFixed(1)}V${y(vs[i]).toFixed(1)}`;
  const mx = x(f.newDate);
  const anchor = mx > W * 0.55 ? 'end' : 'start';
  const lx = anchor === 'end' ? mx - 6 : mx + 6;
  const fmtV = (v: number) => `$${v.toFixed(v < 0.1 ? 3 : 2)}`;
  const dots = ps
    .map((p, i) => `<circle cx="${x(p.date).toFixed(1)}" cy="${y(vs[i]).toFixed(1)}" r="2.6" style="fill:${p.date >= f.newDate ? 'var(--loss)' : 'var(--ink)'}"/>`)
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Price ${perUnit(f.newSize)} went from ${unitPriceLabel(f.oldUnitPrice, f.oldSize)} to ${unitPriceLabel(f.newUnitPrice, f.newSize)} when the size changed on ${fmtDate(f.newDate)}.">
    <line x1="${L}" x2="${W - R}" y1="${y(top)}" y2="${y(top)}" style="stroke:var(--rule)"/>
    <line x1="${L}" x2="${W - R}" y1="${y(bottom)}" y2="${y(bottom)}" style="stroke:var(--rule)"/>
    <text x="${L - 8}" y="${y(top) + 4}" text-anchor="end" style="fill:var(--ink-2);font:13px var(--mono)">${fmtV(top)}</text>
    <text x="${L - 8}" y="${y(bottom) + 4}" text-anchor="end" style="fill:var(--ink-2);font:13px var(--mono)">${fmtV(bottom)}</text>
    <line x1="${mx}" x2="${mx}" y1="${T - 12}" y2="${H - B}" style="stroke:var(--loss);stroke-dasharray:3 3"/>
    <text x="${lx}" y="${T - 2}" text-anchor="${anchor}" style="fill:var(--loss);font:600 13px var(--mono)">${esc(f.newSize.label)} from here</text>
    <path d="${d}" style="fill:none;stroke:var(--ink);stroke-width:1.5"/>
    ${dots}
    <text x="${L}" y="${H - 8}" style="fill:var(--ink-2);font:13px var(--mono)">${fmtDate(ps[0].date, false)}</text>
    <text x="${W - R}" y="${H - 8}" text-anchor="end" style="fill:var(--ink-2);font:13px var(--mono)">${fmtDate(ps[ps.length - 1].date, false)}</text>
  </svg>`;
}

/* Confidence, in words ---------------------------------------------------------------------- */

export function confidence(f: Flag, line?: Line): { word: string; sentence: string } {
  if (f.confidence === 'high') {
    return {
      word: 'Sure',
      sentence: `${retailerName(f.retailer)} used the same product number before and after the change, so this is the same item.`,
    };
  }
  const first = line?.purchases[0]?.name;
  const names = first && first !== f.name ? ` Before: "${shortName(first)}". After: "${shortName(f.name)}".` : '';
  return {
    word: 'Likely',
    sentence: `Matched by name, because the product number changed or was missing.${names} If these are different products, take it off the receipt.`,
  };
}

/* The receipt ------------------------------------------------------------------------------- */

export interface ReceiptOptions {
  /** Second line of the receipt header, e.g. "Sample household". */
  title: string;
  /** Purchases behind the report, for the timelines and date range. */
  purchases?: Purchase[];
  onDismiss?: (id: string) => void;
  /** Flag ids whose details are open; kept across re-renders. */
  open?: Set<string>;
}

const span = (a: string, b: string) => `<span class="nw">${a}</span> → <span class="nw">${b}</span>`;

function lineHTML(f: Flag, i: number, dismissed: boolean, line: Line | undefined, open: boolean): string {
  const bodyId = `line-${i}-${dismissed ? 'x' : 'a'}`;
  const samePrice = Math.abs(f.newPrice - f.oldPrice) < 0.005;
  const priceNote = samePrice ? 'same price' : f.hiddenIncreasePct <= 0 ? 'price fell to match' : `${money(f.oldPrice)} to ${money(f.newPrice)}`;
  return `<li class="line${dismissed ? ' dismissed' : ''}" data-flag="${esc(f.id)}">
    <button class="line-toggle" type="button" aria-expanded="${open}" aria-controls="${bodyId}">
      <span class="line-rank">${String(i + 1).padStart(2, '0')}</span>
      <span class="line-main">
        <span class="line-name">${esc(shortName(f.name) || f.name)}</span>
        <span class="line-sub">${esc(sizeShort(f.oldSize))} → ${esc(sizeShort(f.newSize))} <span class="loss">${pct(f.sizeChangePct)}</span> · ${priceNote}</span>
      </span>
      <span class="line-cost">${f.annualExtra > 0 ? `+${money(f.annualExtra)}` : money(0)}<small>a year</small></span>
    </button>
    <div class="line-body" id="${bodyId}" ${open ? '' : 'hidden'}>${open ? bodyHTML(f, dismissed, line) : ''}</div>
  </li>`;
}

/** The expanded part of a line. Built on first open: the SVGs are the costly bit. */
function bodyHTML(f: Flag, dismissed: boolean, line: Line | undefined): string {
  const c = confidence(f, line);
  const timeline = line ? timelineSVG(f, line) : '';
  return `<div class="pack-row">
        <figure class="pack">${packSVG(f)}<figcaption>Drawn to scale. The hatched part is what is gone.</figcaption></figure>
        <dl class="facts">
          <div><dt>Size</dt><dd>${span(esc(f.oldSize.label), esc(f.newSize.label))}</dd></div>
          <div><dt>Shelf price</dt><dd>${span(money(f.oldPrice), money(f.newPrice))}</dd></div>
          <div><dt>Unit price</dt><dd>${span(unitPriceLabel(f.oldUnitPrice, f.oldSize), unitPriceLabel(f.newUnitPrice, f.newSize))}</dd></div>
          <div><dt>Hidden increase</dt><dd class="${f.hiddenIncreasePct > 0 ? 'loss' : ''}"><span class="nw">${pct(f.hiddenIncreasePct)}</span> <span class="nw">${perUnit(f.newSize)}</span></dd></div>
          <div><dt>Last at old size</dt><dd>${fmtDate(f.oldDate)}</dd></div>
          <div><dt>First at new size</dt><dd>${fmtDate(f.newDate)}</dd></div>
        </dl>
      </div>
      ${timeline ? `<figure class="timeline">${timeline}<figcaption>Price ${perUnit(f.newSize)} at each purchase. Dips are sales. Red dots are the smaller size.</figcaption></figure>` : ''}
      <p class="confidence"><b>${c.word}.</b>${esc(c.sentence)}</p>
      <div class="line-actions">
        <button class="btn" type="button" data-dismiss="${esc(f.id)}">${dismissed ? 'Put it back' : 'Not the same product'}</button>
        <span class="quiet mono" style="font-size:13px">Bought about ${Math.max(1, Math.round(f.annualQty))} times a year</span>
      </div>`;
}

const linesCache = new WeakMap<Purchase[], Map<string, Line>>();

export function renderReceipt(el: HTMLElement, r: Report, o: ReceiptOptions): void {
  let lines = o.purchases ? linesCache.get(o.purchases) : undefined;
  if (o.purchases && !lines) linesCache.set(o.purchases, (lines = new Map(matchPurchases(o.purchases).map((l) => [l.key, l] as const))));
  lines ??= new Map();
  const open = o.open ?? new Set<string>();
  const dates = (o.purchases ?? []).map((p) => p.date).sort();
  const range = dates.length ? `${fmtDate(dates[0], false)} to ${fmtDate(dates[dates.length - 1], false)}` : '';
  const active = r.flags.map((f, i) => lineHTML(f, i, false, lines.get(f.lineKey), open.has(f.id))).join('');
  const empty = r.dismissed.length
    ? `<div class="empty"><h3>Nothing left on the receipt.</h3><p>You took every item off as a different product. Put one back below if that was a mistake.</p></div>`
    : `<div class="empty"><h3>No shrink found.</h3><p>A shrink shows up when the same item appears at two sizes on different dates. Give it a longer stretch of history, at least a few months, to compare.</p></div>`;
  el.innerHTML = `<div class="receipt">
    <div class="receipt-head"><b>SHRINKWATCH</b>${esc(o.title)}${range ? `<br>${range}` : ''}</div>
    <hr class="cut">
    ${r.flags.length ? `<div class="receipt-sub"><span>ITEM</span><span>EXTRA</span></div><ol class="lines">${active}</ol>` : empty}
    <hr class="cut">
    <div class="receipt-total"><span>Extra per year</span><span class="fig" data-testid="total">${money(r.annualExtra)}</span></div>
    <div class="receipt-sub"><span>Average size lost</span><span>${r.flags.length ? `${r.shrinkPct.toFixed(1)}%` : '0%'}</span></div>
    <div class="receipt-sub"><span>Purchases read</span><span>${r.purchases}</span></div>
    <div class="receipt-sub"><span>Items bought more than once</span><span>${r.rebought}</span></div>
    ${
      r.dismissed.length
        ? `<details class="removed"><summary>Taken off by you (${r.dismissed.length})</summary><ol class="lines">${r.dismissed
            .map((f, i) => lineHTML(f, i, true, lines.get(f.lineKey), open.has(f.id)))
            .join('')}</ol></details>`
        : ''
    }
    <p class="receipt-foot">CHECKED ON THIS DEVICE. NOTHING UPLOADED.</p>
  </div>`;

  el.querySelectorAll<HTMLButtonElement>('.line-toggle').forEach((b) => {
    b.onclick = () => {
      const li = b.closest<HTMLElement>('.line')!;
      const body = li.querySelector<HTMLElement>('.line-body')!;
      const show = body.hidden === true;
      const id = li.dataset.flag!;
      if (show && !body.firstElementChild) {
        const f = [...r.flags, ...r.dismissed].find((x) => x.id === id)!;
        body.innerHTML = bodyHTML(f, li.classList.contains('dismissed'), lines.get(f.lineKey));
      }
      body.hidden = !show;
      b.setAttribute('aria-expanded', String(show));
      show ? open.add(id) : open.delete(id);
      li.classList.toggle('opening', show);
    };
  });
  el.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-dismiss]');
    if (b) o.onDismiss?.(b.dataset.dismiss!);
  };
}

/* Share card -------------------------------------------------------------------------------- */

export const SHARE_MAX = 3;

/** Default share selection: the three costliest flags. */
export const defaultShare = (r: Report) => new Set(r.flags.slice(0, SHARE_MAX).map((f) => f.id));

export function renderSharePicks(el: HTMLElement, r: Report, share: Set<string>, onChange: () => void): void {
  const full = share.size >= SHARE_MAX;
  el.innerHTML = r.flags.length
    ? `<ul class="share-picks">${r.flags
        .map(
          (f) => `<li><label><input type="checkbox" value="${esc(f.id)}" ${share.has(f.id) ? 'checked' : full ? 'disabled' : ''}>
            <span>${esc(shortName(f.name) || f.name)}</span><span class="fig">${pct(f.hiddenIncreasePct)}</span></label></li>`,
        )
        .join('')}</ul>`
    : '<p class="note">Nothing to share yet.</p>';
  el.querySelectorAll<HTMLInputElement>('input').forEach(
    (c) =>
      (c.onchange = () => {
        c.checked ? share.add(c.value) : share.delete(c.value);
        renderSharePicks(el, r, share, onChange);
        el.querySelector<HTMLInputElement>(`input[value="${CSS.escape(c.value)}"]`)?.focus();
        onChange();
      }),
  );
}

/** Wait for the faces the share card draws with. */
// The card draws with its own copies of the faces. The page faces use font-display: optional,
// and a face that missed its window stays unused for the page's lifetime, canvas included.
const CARD_FACES: [string, string, FontFaceDescriptors][] = [
  ['SW Card Mono', 'ibm-plex-mono-400.woff2', { weight: '400' }],
  ['SW Card Mono', 'ibm-plex-mono-600.woff2', { weight: '600' }],
  ['SW Card Serif', 'newsreader.woff2', { weight: '400 700' }],
  ['SW Card Serif', 'newsreader-italic.woff2', { weight: '400 600', style: 'italic' }],
  ['SW Card Sans', 'libre-franklin.woff2', { weight: '400 700' }],
];
let cardFaces: Promise<void> | undefined;

export function fontsReady(): Promise<void> {
  if (typeof FontFace === 'undefined' || !('fonts' in document)) return Promise.resolve();
  cardFaces ??= Promise.all(
    CARD_FACES.map(([family, file, desc]) =>
      new FontFace(family, `url(fonts/${file})`, desc)
        .load()
        .then((f) => void document.fonts.add(f))
        .catch(() => undefined),
    ),
  ).then(() => undefined);
  return cardFaces;
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > max && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/**
 * 1200x630 PNG card. Holds the headline and the ticked items' names, sizes, and hidden increase.
 * No store, dates, prices paid, or order details go on the card.
 */
export function drawShareCard(canvas: HTMLCanvasElement, r: Report, ids: Iterable<string>): void {
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const [paper, slip, ink, ink2, loss, rule] = ['#f3eee3', '#fbf8f1', '#1b1813', '#5e5646', '#b8321b', '#cfc5b0'];
  const mono = (w: number, s: number) => `${w} ${s}px "SW Card Mono", "IBM Plex Mono", "Courier New", monospace`;
  const serif = (s: number, italic = false) => `${italic ? 'italic ' : ''}500 ${s}px "SW Card Serif", Newsreader, Georgia, serif`;
  const sans = (w: number, s: number) => `${w} ${s}px "SW Card Sans", "Libre Franklin", Arial, sans-serif`;
  const picked = new Set(ids);
  const items = r.flags.filter((f) => picked.has(f.id)).slice(0, SHARE_MAX);

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = ink2;
  ctx.font = mono(500, 19);
  ctx.fillText('MY GROCERY ORDERS, CHECKED', 72, 100);

  ctx.fillStyle = loss;
  ctx.font = mono(600, 150);
  const big = money(r.annualExtra, false);
  ctx.fillText(big, 64, 250);
  const bw = ctx.measureText(big).width;
  ctx.fillStyle = ink;
  ctx.font = serif(40, true);
  ctx.fillText('a year', 64 + bw + 18, 250);

  ctx.font = serif(38);
  const n = r.flags.length;
  const story = n
    ? `extra, because ${n === 1 ? '1 thing' : `${n} things`} I keep buying got smaller, by ${r.shrinkPct.toFixed(1)}%${n === 1 ? '' : ' on average'}.`
    : 'Nothing I rebuy got smaller. For now.';
  wrap(ctx, story, 540).forEach((l, i) => ctx.fillText(l, 72, 330 + i * 48));

  ctx.fillStyle = ink2;
  ctx.font = mono(400, 17);
  ctx.fillText('Checked on my own device with Shrinkwatch. Nothing uploaded.', 72, H - 60);

  // The slip, with torn edges top and bottom.
  const sx = 700;
  const sw = 430;
  const sy = 56;
  const sh = H - 112;
  ctx.fillStyle = slip;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  for (let x = sx; x < sx + sw; x += 16) ctx.lineTo(x + 8, sy - 9), ctx.lineTo(Math.min(x + 16, sx + sw), sy);
  ctx.lineTo(sx + sw, sy + sh);
  for (let x = sx + sw; x > sx; x -= 16) ctx.lineTo(x - 8, sy + sh + 9), ctx.lineTo(Math.max(x - 16, sx), sy + sh);
  ctx.closePath();
  ctx.fill();

  const cx = sx + sw / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = ink;
  ctx.font = mono(600, 24);
  ctx.fillText('S H R I N K W A T C H', cx, sy + 52);
  ctx.fillStyle = ink2;
  ctx.font = mono(400, 15);
  ctx.fillText('WHAT GOT SMALLER, PRICE PER UNIT', cx, sy + 78);
  ctx.textAlign = 'left';

  const rulerAt = (y: number, color: string, pattern: number[]) => {
    ctx.strokeStyle = color;
    ctx.setLineDash(pattern);
    ctx.beginPath();
    ctx.moveTo(sx + 28, y);
    ctx.lineTo(sx + sw - 28, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  rulerAt(sy + 100, ink2, [5, 5]);

  let y = sy + 142;
  for (const f of items) {
    ctx.fillStyle = ink;
    ctx.font = sans(600, 21);
    ctx.fillText(fit(ctx, shortName(f.name) || f.name, sw - 56), sx + 28, y);
    ctx.font = mono(400, 18);
    ctx.fillStyle = ink2;
    ctx.fillText(fit(ctx, `${sizeShort(f.oldSize)} → ${sizeShort(f.newSize)}`, 270), sx + 28, y + 30);
    ctx.fillStyle = loss;
    ctx.font = mono(600, 18);
    ctx.textAlign = 'right';
    ctx.fillText(pct(f.hiddenIncreasePct), sx + sw - 28, y + 30);
    ctx.textAlign = 'left';
    rulerAt(y + 50, rule, [2, 4]);
    y += 84;
  }
  if (!items.length) {
    ctx.fillStyle = ink2;
    ctx.font = mono(400, 17);
    ctx.fillText('Tick items to add them here.', sx + 28, y);
  }

  rulerAt(sy + sh - 74, ink2, [5, 5]);
  ctx.fillStyle = ink;
  ctx.font = mono(600, 18);
  ctx.fillText('EXTRA PER YEAR', sx + 28, sy + sh - 36);
  ctx.textAlign = 'right';
  ctx.fillStyle = loss;
  ctx.font = mono(600, 26);
  ctx.fillText(money(r.annualExtra), sx + sw - 28, sy + sh - 34);
  ctx.textAlign = 'left';
}

const pngBlob = (canvas: HTMLCanvasElement) => new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));

export async function downloadCanvas(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await pngBlob(canvas);
  if (!blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Copy the card as an image. Resolves false where the browser does not allow it. */
export async function copyCanvas(canvas: HTMLCanvasElement): Promise<boolean> {
  try {
    const blob = await pngBlob(canvas);
    if (!blob || typeof ClipboardItem === 'undefined') return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/** Native share sheet with the PNG attached (phones). Resolves false if cancelled or unsupported. */
export async function shareCanvas(canvas: HTMLCanvasElement, text: string): Promise<boolean> {
  try {
    const blob = await pngBlob(canvas);
    if (!blob) return false;
    await navigator.share({ files: [new File([blob], 'shrinkwatch.png', { type: 'image/png' })], text });
    return true;
  } catch {
    return false;
  }
}

/* Theme ------------------------------------------------------------------------------------- */

/** Light or dark override on top of the system setting; remembered per browser. */
export function initTheme(button: HTMLElement | null, labels = { dark: 'Dark paper', light: 'Light paper' }): void {
  const root = document.documentElement;
  const get = () => {
    try {
      return localStorage.getItem('sw-theme');
    } catch {
      return null;
    }
  };
  const set = (v: string) => {
    root.dataset.theme = v;
    try {
      localStorage.setItem('sw-theme', v);
    } catch {
      /* private mode */
    }
  };
  const saved = get();
  if (saved) root.dataset.theme = saved;
  const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const label = () => {
    const text = isDark() ? labels.light : labels.dark;
    if (button && button.textContent !== text) button.textContent = text;
  };
  label();
  if (button) button.onclick = () => (set(isDark() ? 'light' : 'dark'), label());
}
