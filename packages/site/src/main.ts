import { analyze, parseImport, samplePurchases, toggleDismissal, type Purchase, type Report } from '@shrinkwatch/core';
import { defaultShare, downloadCanvas, drawShareCard, headlineHTML, initTheme, renderList } from '@shrinkwatch/core/ui';

// Same core as the extension. State lives in memory; dismissals persist in this browser only.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('card');
const status = $('status');
let purchases: Purchase[] = [];
let share: Set<string> | undefined;
let report: Report;

const KEY = 'sw-dismissed';
const loadDismissed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};
let dismissed = loadDismissed();
const saveDismissed = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(dismissed));
  } catch {
    /* private mode: dismissals last for this visit */
  }
};

initTheme($('theme'));

function say(text: string, kind: '' | 'ok' | 'err' = '') {
  status.hidden = false;
  status.className = `notice ${kind}`;
  status.textContent = text;
}

function render() {
  report = analyze(purchases, dismissed);
  share ??= defaultShare(report);
  for (const id of share) if (!report.flags.some((f) => f.id === id)) share.delete(id);
  $('results').hidden = !purchases.length;
  $('reset').hidden = !purchases.length;
  $('headline').innerHTML = headlineHTML(report);
  renderList($('list'), report, {
    share,
    onShare: (id, on) => {
      if (on && share!.size >= 3) {
        say('The share card fits three items. Untick one first.', 'err');
        return render();
      }
      on ? share!.add(id) : share!.delete(id);
      drawShareCard(canvas, report, share!);
    },
    onDismiss: (id) => {
      dismissed = toggleDismissal(dismissed, id);
      saveDismissed();
      render();
    },
  });
  drawShareCard(canvas, report, share);
}

function show(ps: Purchase[], note: string) {
  purchases = ps;
  share = undefined;
  render();
  say(note, ps.length ? 'ok' : 'err');
  if (ps.length) $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

$('sample').onclick = () => {
  const ps = samplePurchases();
  show(ps, `Loaded ${ps.length} sample purchases.`);
};

function runImport(text: string) {
  const res = parseImport(text);
  show(
    res.purchases,
    res.purchases.length
      ? `Read ${res.purchases.length} purchases from ${res.format === 'csv' ? 'CSV' : 'text'}${res.skipped ? `, skipped ${res.skipped} without a date or price` : ''}.`
      : 'No purchases found. Each item needs a price, and a date somewhere above it (like "Order placed March 4, 2025").',
  );
}

$('analyze').onclick = () => runImport($<HTMLTextAreaElement>('paste').value);
$<HTMLInputElement>('file').onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) runImport(await file.text());
};
$('reset').onclick = () => {
  purchases = [];
  $<HTMLTextAreaElement>('paste').value = '';
  status.hidden = true;
  render();
};
$('download').onclick = () => downloadCanvas(canvas, 'shrinkwatch.png');
