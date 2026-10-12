// Shared DOM rendering for the extension dashboard and the demo site. The core logic in src/ stays DOM free.
import type { Flag, Report } from '../src/detect.ts';
import { unitPriceLabel } from '../src/size.ts';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const money = (n: number, cents = true) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });

const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;

const RETAILERS: Record<string, string> = {
  amazon: 'Amazon',
  walmart: 'Walmart',
  instacart: 'Instacart',
  target: 'Target',
  kroger: 'Kroger',
  import: 'Imported',
};
export const retailerName = (r: string) => RETAILERS[r] ?? r;

const fmtDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function headlineHTML(r: Report): string {
  if (!r.flags.length) {
    return `<section class="card sw-headline empty">
      <div class="eyebrow">Shrinkwatch</div>
      <div class="big">0%</div>
      <h1>No shrink found ${r.purchases ? 'yet' : ''}.</h1>
      <p>${
        r.purchases
          ? `Checked ${r.purchases} purchases across ${r.rebought} items you bought more than once.`
          : 'Open your order history on a supported store, or paste orders below.'
      }</p>
    </section>`;
  }
  const n = r.flags.length;
  return `<section class="card sw-headline">
    <div class="eyebrow">Shrinkflation in your cart</div>
    <div class="big" data-testid="headline">${money(r.annualExtra, false)}<small>/yr</small></div>
    <h1>Your groceries shrank ${r.shrinkPct.toFixed(1)}%.</h1>
    <p>You pay ${money(r.annualExtra, false)} more a year for the same amount, across ${n} item${n === 1 ? '' : 's'} you rebuy.</p>
  </section>`;
}

export interface ListOptions {
  onDismiss?: (id: string) => void;
  /** Ids ticked for the share card; omit to hide the checkboxes. */
  share?: Set<string>;
  onShare?: (id: string, on: boolean) => void;
}

function itemHTML(f: Flag, dismissed: boolean, opts: ListOptions): string {
  const ratio = Math.max(0.04, f.newSize.value / f.oldSize.value);
  const chips = [
    `<span class="chip">${esc(retailerName(f.retailer))}</span>`,
    f.stealth ? `<span class="chip chip-accent">Stealth: same price</span>` : '',
    f.hiddenIncreasePct <= 0 ? `<span class="chip chip-good">Price dropped to match</span>` : '',
    f.confidence === 'high'
      ? `<span class="chip" title="Same retailer product id before and after">High confidence</span>`
      : `<span class="chip chip-warn" title="Matched by product name">Medium confidence</span>`,
  ].join('');
  const share = opts.share && !dismissed
    ? `<label><input type="checkbox" data-share="${esc(f.id)}" ${opts.share.has(f.id) ? 'checked' : ''}> Add to share card</label>`
    : '<span></span>';
  const dismiss = opts.onDismiss
    ? `<button class="btn-ghost" data-dismiss="${esc(f.id)}">${dismissed ? 'Restore' : 'Different product'}</button>`
    : '';
  return `<article class="card sw-item${dismissed ? ' dismissed' : ''}" data-flag="${esc(f.id)}">
    <div class="sw-item-top">
      <div>
        <h3>${esc(f.name)}</h3>
        <div class="sw-meta">${chips}</div>
      </div>
      <div class="sw-cost"><b>${f.annualExtra > 0 ? `+${money(f.annualExtra)}` : money(0)}</b><span>per year</span></div>
    </div>
    <div class="sw-bars" aria-label="Size went from ${esc(f.oldSize.label)} to ${esc(f.newSize.label)}">
      <div class="sw-bar"><div class="track"><div class="fill" style="width:100%"></div></div><div class="lbl">${esc(f.oldSize.label)}<em>${fmtDate(f.oldDate)}</em></div></div>
      <div class="sw-bar new"><div class="track"><div class="fill" style="width:${(ratio * 100).toFixed(1)}%"></div></div><div class="lbl">${esc(f.newSize.label)}<em>${fmtDate(f.newDate)}</em></div></div>
    </div>
    <dl class="sw-facts">
      <div><dt>Size</dt><dd class="up">${pct(f.sizeChangePct)}</dd></div>
      <div><dt>Price</dt><dd>${money(f.oldPrice)} → ${money(f.newPrice)}</dd></div>
      <div><dt>Unit price</dt><dd>${unitPriceLabel(f.oldUnitPrice, f.oldSize)} → ${unitPriceLabel(f.newUnitPrice, f.newSize)}</dd></div>
      <div><dt>Hidden increase</dt><dd class="${f.hiddenIncreasePct > 0 ? 'up' : ''}">${pct(f.hiddenIncreasePct)}</dd></div>
    </dl>
    <div class="sw-actions">${share}${dismiss}</div>
  </article>`;
}

export function renderList(el: HTMLElement, r: Report, opts: ListOptions = {}): void {
  const active = r.flags.map((f) => itemHTML(f, false, opts)).join('');
  const gone = r.dismissed.length
    ? `<details><summary class="section-title">Dismissed as different products (${r.dismissed.length})</summary>
        <div class="sw-list" style="margin-top:12px">${r.dismissed.map((f) => itemHTML(f, true, opts)).join('')}</div></details>`
    : '';
  el.innerHTML = `<div class="sw-list">${active || '<div class="card sw-empty">Nothing flagged.</div>'}</div>${gone}`;
  el.querySelectorAll<HTMLButtonElement>('[data-dismiss]').forEach((b) => (b.onclick = () => opts.onDismiss?.(b.dataset.dismiss!)));
  el.querySelectorAll<HTMLInputElement>('[data-share]').forEach((c) => (c.onchange = () => opts.onShare?.(c.dataset.share!, c.checked)));
}

/** Product name without the package size, for tight spots like the share card. */
export const shortName = (name: string) =>
  name
    .split(/,| - /)[0]
    .replace(/\s+\d[\d./ ]*\s*(fl\.? ?oz|oz|ounces?|qt|lbs?|ct|count|kg|g|ml|l|gal|pk|pack)\b.*$/i, '')
    .trim();

const perUnit = (f: Flag) =>
  f.newSize.dimension === 'mass' ? 'per oz' : f.newSize.dimension === 'volume' ? 'per fl oz' : f.newSize.unit === 'ct' ? 'each' : `per ${f.newSize.unit.replace(/s$/, '')}`;

/** Default share selection: the three costliest flags. */
export const defaultShare = (r: Report) => new Set(r.flags.slice(0, 3).map((f) => f.id));

function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/**
 * 1200x630 PNG card. Shows only the headline and the ticked items' names, sizes, and hidden
 * increase. No retailer, dates, prices paid, or order details go on the card.
 */
export function drawShareCard(canvas: HTMLCanvasElement, r: Report, ids: Iterable<string>): void {
  const W = 1200;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const picked = new Set(ids);
  const items = r.flags.filter((f) => picked.has(f.id)).slice(0, 3);
  const font = (w: number, s: number) => `${w} ${s}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;

  ctx.fillStyle = '#0f1013';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ff5f63';
  ctx.fillRect(0, 0, 14, H);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ff5f63';
  ctx.font = font(800, 22);
  ctx.fillText('SHRINKWATCH', 72, 84);

  ctx.fillStyle = '#f1f0ec';
  ctx.font = font(850, 128);
  const big = money(r.annualExtra, false);
  ctx.fillText(big, 66, 222);
  const bw = ctx.measureText(big).width;
  ctx.font = font(700, 40);
  ctx.fillStyle = '#9b9ba6';
  ctx.fillText('/yr', 66 + bw + 10, 222);

  ctx.fillStyle = '#f1f0ec';
  ctx.font = font(700, 38);
  ctx.fillText(`My groceries shrank ${r.shrinkPct.toFixed(1)}%.`, 72, 286);
  ctx.fillStyle = '#9b9ba6';
  ctx.font = font(500, 26);
  ctx.fillText('Same shelf, less stuff. Found in my own order history.', 72, 328);

  let y = 400;
  for (const f of items) {
    ctx.fillStyle = '#1d2025';
    ctx.beginPath();
    ctx.roundRect(72, y - 38, W - 144, 60, 12);
    ctx.fill();
    ctx.fillStyle = '#f1f0ec';
    ctx.font = font(650, 24);
    ctx.fillText(fit(ctx, shortName(f.name), 540), 96, y);
    ctx.fillStyle = '#9b9ba6';
    ctx.font = font(600, 24);
    const sizes = `${f.oldSize.label} → ${f.newSize.label}`;
    ctx.fillText(fit(ctx, sizes, 250), 660, y);
    ctx.fillStyle = '#ff5f63';
    ctx.font = font(800, 24);
    const inc = `${pct(f.hiddenIncreasePct)} ${perUnit(f)}`;
    ctx.fillText(inc, W - 96 - ctx.measureText(inc).width, y);
    y += 72;
  }

  ctx.fillStyle = '#5d5e66';
  ctx.font = font(500, 18);
  ctx.fillText('Checked locally in my browser. No data left my device.', 72, H - 34);
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}

/** Light or dark override on top of the system setting; remembered per browser. */
export function initTheme(button: HTMLElement | null): void {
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
  const label = () => button && (button.textContent = isDark() ? 'Light mode' : 'Dark mode');
  label();
  if (button) button.onclick = () => (set(isDark() ? 'light' : 'dark'), label());
}
