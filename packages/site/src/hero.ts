// First-screen markup, shared by the build (prerender) and the page (re-render after dismissals).
import type { Report } from '../../core/src/detect.ts';
import { esc, headlineHTML, money, packSVG, shortName } from '../../core/ui/index.ts';

export function heroHTML(r: Report, purchases: number): { headline: string; pack: string } {
  const top = r.flags[0];
  const mono = (s: string) => `<span class="mono">${esc(s)}</span>`;
  const pack = top
    ? `<span class="label">Biggest line on the receipt</span>${packSVG(top)}
       <figcaption><b>${esc(shortName(top.name))}</b> went from ${mono(top.oldSize.label)} to ${mono(top.newSize.label)}, ${
         Math.abs(top.newPrice - top.oldPrice) < 0.005
           ? 'at the same price'
           : `while the price went from ${mono(money(top.oldPrice))} to ${mono(money(top.newPrice))}`
       }. That one change costs this household <b class="loss mono">${money(top.annualExtra)}</b> a year.</figcaption>`
    : '';
  return { headline: headlineHTML(r, { label: `Sample household, ${purchases} purchases, five stores`, subject: 'household' }), pack };
}
