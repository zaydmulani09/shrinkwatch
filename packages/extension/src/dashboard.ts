import { analyze, parseImport, toggleDismissal, type Report } from '@shrinkwatch/core';
import { defaultShare, downloadCanvas, drawShareCard, esc, headlineHTML, initTheme, renderList, retailerName } from '@shrinkwatch/core/ui';
import type { Health } from './adapters.ts';
import { addPurchases, clearAll, getState, setDismissed } from './store.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('card');
let share: Set<string> | undefined;
let report: Report;

initTheme($('theme'));

function healthHTML(h: Health): string {
  const miss = (n: number) => (n ? `<span class="miss">${n}</span>` : '0');
  const rows = h.samples
    .map(
      (s) => `<tr><td>${esc(s.name)}</td><td>${s.productId ? esc(s.productId) : '<span class="miss">none</span>'}</td>
        <td>${s.price !== undefined ? `$${s.price.toFixed(2)}` : '<span class="miss">missing</span>'}</td>
        <td>${s.size ? esc(s.size) : ''}</td><td>${s.date ?? '<span class="miss">missing</span>'}</td></tr>`,
    )
    .join('');
  return `<div class="card health">
    <div class="row between"><b>${esc(retailerName(h.site))} <span class="muted">${esc(h.path)}</span></b><span class="muted">${new Date(h.at).toLocaleString()}</span></div>
    <div class="row">
      <span class="chip">mode: ${h.mode}</span>
      <span class="chip">product links: ${h.productLinks}</span>
      <span class="chip">item blocks: ${h.cards}</span>
      <span class="chip">date labels: ${h.dateAnchors}</span>
      <span class="chip ${h.captured ? 'chip-good' : 'chip-accent'}">captured: ${h.captured}${h.added !== undefined ? ` (${h.added} new)` : ''}</span>
    </div>
    <div class="muted">Missing price ${miss(h.missingPrice)} · missing date ${miss(h.missingDate)} · no size found ${miss(h.missingSize)}</div>
    ${rows ? `<table><thead><tr><th>Title seen</th><th>Product id</th><th>Price</th><th>Size text</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
  </div>`;
}

async function render() {
  const { purchases, dismissed, health } = await getState();
  report = analyze(purchases, dismissed);
  share ??= defaultShare(report);
  for (const id of share) if (!report.flags.some((f) => f.id === id)) share.delete(id);

  $('headline').innerHTML = headlineHTML(report);
  renderList($('list'), report, {
    share,
    onShare: (id, on) => {
      if (on && share!.size >= 3) {
        alert('The share card fits three items. Untick one first.');
        return render();
      }
      on ? share!.add(id) : share!.delete(id);
      drawShareCard(canvas, report, share!);
    },
    onDismiss: async (id) => setDismissed(toggleDismissal((await getState()).dismissed, id)),
  });
  drawShareCard(canvas, report, share);

  const stores = new Map<string, number>();
  for (const p of purchases) stores.set(p.retailer, (stores.get(p.retailer) ?? 0) + 1);
  $('counts').textContent = purchases.length
    ? `${purchases.length} purchases: ${[...stores].map(([r, n]) => `${retailerName(r)} ${n}`).join(', ')}. ${dismissed.length} dismissed.`
    : 'No purchases stored yet.';
  $('healthList').innerHTML = health.length
    ? health.map(healthHTML).join('')
    : '<div class="card pad muted">No captures yet. Open an order history page on a supported store.</div>';
}

$('download').onclick = () => downloadCanvas(canvas, 'shrinkwatch.png');

async function runImport(text: string) {
  const st = $('importStatus');
  const res = parseImport(text, $<HTMLSelectElement>('retailer').value);
  const added = await addPurchases(res.purchases);
  st.hidden = false;
  st.className = `notice ${res.purchases.length ? 'ok' : 'err'}`;
  st.textContent = res.purchases.length
    ? `Read ${res.purchases.length} purchases (${res.format.toUpperCase()}), ${added} new${res.skipped ? `, ${res.skipped} skipped without a date or price` : ''}.`
    : `No purchases found. Each item needs a price, and a date somewhere above it.`;
}

$('doImport').onclick = () => runImport($<HTMLTextAreaElement>('paste').value);
$<HTMLInputElement>('file').onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) await runImport(await file.text());
};

$('export').onclick = async () => {
  const blob = new Blob([JSON.stringify(await getState(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'shrinkwatch-data.json';
  a.click();
};

$('clear').onclick = async () => {
  if (confirm('Delete all captured purchases, dismissals, and capture logs from this browser?')) await clearAll();
};

chrome.storage.onChanged.addListener(render);
render();
