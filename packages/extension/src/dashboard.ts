import { analyze, parseImport, toggleDismissal, type Report } from '@shrinkwatch/core';
import {
  copyCanvas,
  defaultShare,
  downloadCanvas,
  drawShareCard,
  esc,
  fontsReady,
  headlineHTML,
  initTheme,
  renderReceipt,
  renderSharePicks,
  retailerName,
} from '@shrinkwatch/core/ui';
import type { Health } from './adapters.ts';
import { addPurchases, clearAll, getState, setDismissed } from './store.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('card');
const open = new Set<string>();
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
  return `<div class="log">
    <div class="log-head">${esc(retailerName(h.site))} <span>${esc(h.path)} · ${new Date(h.at).toLocaleString()}</span></div>
    <p class="log-stats">mode ${h.mode} · product links ${h.productLinks} · item blocks ${h.cards} · date labels ${h.dateAnchors} · <b>captured: ${h.captured}${h.added !== undefined ? ` (${h.added} new)` : ''}</b><br>
      missing price ${miss(h.missingPrice)} · missing date ${miss(h.missingDate)} · no size found ${miss(h.missingSize)}</p>
    ${rows ? `<table><thead><tr><th>Title seen</th><th>Product id</th><th>Price</th><th>Size text</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
  </div>`;
}

const drawCard = () => drawShareCard(canvas, report, share ?? []);

async function render() {
  const { purchases, dismissed, health } = await getState();
  report = analyze(purchases, dismissed);
  share ??= defaultShare(report);
  for (const id of share) if (!report.flags.some((f) => f.id === id)) share.delete(id);

  $('headline').innerHTML = purchases.length
    ? headlineHTML(report, { label: `Captured from your orders, ${purchases.length} purchases`, subject: 'you' })
    : `<div class="sw-headline zero"><span class="label">Nothing captured yet</span><p class="sw-figure fig" data-testid="headline">$0<span class="per">a year</span></p>
       <p class="sw-story">Open your order history on Amazon, Walmart, Instacart, Target, or Kroger, or paste orders below.</p></div>`;
  renderReceipt($('list'), report, {
    title: 'Your orders',
    purchases,
    open,
    onDismiss: async (id) => setDismissed(toggleDismissal((await getState()).dismissed, id)),
  });
  renderSharePicks($('sharePicks'), report, share, drawCard);
  drawCard();

  const stores = new Map<string, number>();
  for (const p of purchases) stores.set(p.retailer, (stores.get(p.retailer) ?? 0) + 1);
  $('counts').textContent = purchases.length
    ? `${purchases.length} purchases: ${[...stores].map(([r, n]) => `${retailerName(r)} ${n}`).join(', ')}. ${dismissed.length} taken off the receipt.`
    : 'No purchases stored yet.';
  $('healthList').innerHTML = health.length
    ? health.map(healthHTML).join('')
    : '<p class="log-empty">No captures yet. Open an order history page on a supported store.</p>';
}

const shareNote = $('shareNote');
$('download').onclick = async () => {
  await downloadCanvas(canvas, 'shrinkwatch.png');
  shareNote.textContent = 'Saved as shrinkwatch.png.';
};
$('copy').onclick = async () => {
  shareNote.textContent = (await copyCanvas(canvas)) ? 'Copied. Paste it into a post or a message.' : 'Copying images is blocked here. Use Download instead.';
};

async function runImport(text: string) {
  const st = $('importStatus');
  const res = parseImport(text, $<HTMLSelectElement>('retailer').value);
  const added = await addPurchases(res.purchases);
  st.className = `note ${res.purchases.length ? 'ok' : 'err'}`;
  st.textContent = res.purchases.length
    ? `Read ${res.purchases.length} purchases (${res.format.toUpperCase()}), ${added} new${res.skipped ? `, ${res.skipped} skipped without a date or price` : ''}.`
    : 'No purchases found. Each item needs a price, and a date somewhere above it, like "Order placed March 4, 2025".';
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
  if (confirm('Delete all captured purchases, removed items, and capture logs from this browser?')) await clearAll();
};

chrome.storage.onChanged.addListener(render);
render();
fontsReady().then(() => report && drawCard());
