import { analyze, parseImport, parseSize, samplePurchases, toggleDismissal, type Purchase, type Report } from '@shrinkwatch/core';
import {
  canShareFiles,
  copyCanvas,
  countUp,
  defaultShare,
  downloadCanvas,
  drawShareCard,
  esc,
  fmtDate,
  fontsReady,
  headlineHTML,
  initTheme,
  money,
  renderReceipt,
  renderSharePicks,
  shareCanvas,
  shortName,
} from '@shrinkwatch/core/ui';
import { heroHTML } from './hero.ts';

// Same core as the extension. Orders live in memory only; dismissals persist in this browser.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('card');
const box = $<HTMLTextAreaElement>('pasteBox');
const runBtn = $<HTMLButtonElement>('run');
const shareNote = $('shareNote');

// Built on first need: the first screen is prerendered and does not need it.
let sampleCache: Purchase[] | undefined;
const sample = () => (sampleCache ??= samplePurchases());
let mode: 'sample' | 'you' = 'sample';
let purchases: Purchase[] = [];
let pending: Purchase[] = [];
let share: Set<string> | undefined;
let report!: Report;
const open = new Set<string>();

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

const EXAMPLE = `Your orders

Order placed January 12, 2025
Doritos Nacho Cheese Tortilla Chips, Party Size, 9.75 oz    $5.29
Skippy Creamy Peanut Butter, 16.3 oz    $2.99
Organic Bananas    $1.99
Gatorade Fruit Punch 32 fl oz    Qty 2    $4.96
Subtotal $15.23

Order placed April 3, 2025
Doritos Nacho Cheese Tortilla Chips, Party Size, 9.75 oz    $5.29
Skippy Creamy Peanut Butter, 16.3 oz    $2.99
Gatorade Fruit Punch 32 fl oz    Qty 2    $4.96

Order placed September 18, 2025
Doritos Nacho Cheese Tortilla Chips, Party Size, 9.25 oz    $5.49
Skippy Creamy Peanut Butter, 15 oz    $2.99
Gatorade Fruit Punch 28 fl oz    Qty 2    $4.96
Delivery fee $3.99`;

/* Results ----------------------------------------------------------------------------------- */

function renderHero(r: Report) {
  const hero = heroHTML(r, sample().length);
  $('headline').innerHTML = hero.headline;
  $('heroPack').innerHTML = hero.pack;
}

// The receipt and share picks are built when they come near the screen, not at startup.
let belowLive = false;

function render() {
  if (mode === 'sample') purchases = sample();
  report = analyze(purchases, dismissed);
  share ??= defaultShare(report);
  for (const id of share) if (!report.flags.some((f) => f.id === id)) share.delete(id);

  const you = mode === 'you';
  $('receipt-title').textContent = you ? 'Your receipt' : 'The receipt';
  $('receiptIntro').textContent = you
    ? 'Everything you rebuy that got smaller, ranked by what the change costs you a year. Open a line for the details. Take anything that is really a different product off the receipt.'
    : 'Every item this household rebuys that got smaller, ranked by what the change costs a year. Open a line to see the packs side by side, the price history, and how sure the match is.';
  $('backToSample').hidden = !you;
  const yh = $('yourHeadline');
  yh.hidden = !you;
  if (you) yh.innerHTML = headlineHTML(report, { label: `Your orders, ${purchases.length} purchases`, subject: 'you' });
  if (!belowLive) return;

  renderReceipt($('receiptBody'), report, {
    title: you ? 'Your orders' : 'Sample household',
    purchases,
    open,
    onDismiss: (id) => {
      dismissed = toggleDismissal(dismissed, id);
      saveDismissed();
      render();
      if (mode === 'sample') renderHero(report);
      // Keep focus near where the user was.
      $('receiptBody').querySelector<HTMLElement>(`[data-flag="${CSS.escape(id)}"] .line-toggle`)?.focus();
    },
  });
  renderSharePicks($('sharePicks'), report, share, drawCard);
  drawCard();
}

// The card is drawn once its section comes near, with the self-hosted faces loaded.
let cardLive = false;
function drawCard() {
  if (cardLive) drawShareCard(canvas, report, share ?? []);
}

/* Paste flow -------------------------------------------------------------------------------- */

const preview = $('previewBody');

function previewEmpty() {
  preview.innerHTML = `<p class="pv-hint">Paste on the left and this panel shows each item we read: its date, name, size, and price. Nothing is sent anywhere; the page reads it right here.</p>
    <p class="pv-hint">Not sure what to paste? Press <b>Fill in an example</b> to see the format.</p>`;
  runBtn.disabled = true;
  pending = [];
}

function explainNothing(text: string, skipped: number, format: string): string {
  if (format === 'csv') {
    return `<p class="pv-msg"><b>This looks like a CSV, but we could not find a product name column.</b> Name the columns <span class="mono">date</span>, <span class="mono">item</span>, and <span class="mono">price</span>. <span class="mono">size</span> and <span class="mono">qty</span> are optional.</p>`;
  }
  if (skipped) {
    return `<p class="pv-msg"><b>We found ${skipped} item${skipped === 1 ? '' : 's'} with a price, but no order date above ${skipped === 1 ? 'it' : 'them'}.</b> Add a line such as <span class="mono">Order placed March 4, 2025</span> above each order, then the items below it count.</p>`;
  }
  if (!/\$\s?\d/.test(text)) {
    return `<p class="pv-msg"><b>We could not find any prices.</b> Each item needs a price like <span class="mono">$4.99</span> on its line or the line after. Copy the whole orders page, not only the item names.</p>`;
  }
  return `<p class="pv-msg"><b>We could not match any lines to items.</b> Put each item on its own line with its price, under the date of its order. The example shows the shape that works.</p>`;
}

function updatePreview() {
  const text = box.value.trim();
  if (!text) return previewEmpty();
  const res = parseImport(text);
  pending = res.purchases;
  runBtn.disabled = !pending.length;
  if (!pending.length) {
    preview.innerHTML = explainNothing(text, res.skipped, res.format);
    return;
  }
  const dates = new Set(pending.map((p) => p.date));
  const noSize = pending.filter((p) => !parseSize(p.size) && !parseSize(p.name));
  const rows = pending
    .slice(0, 10)
    .map((p) => {
      const s = parseSize(p.size) ?? parseSize(p.name);
      return `<tr><td>${fmtDate(p.date)}</td><td>${esc(shortName(p.name) || p.name)}</td><td class="${s ? '' : 'nosize'}">${s ? esc(s.label) : 'no size'}</td><td>${money(p.price)}${p.quantity && p.quantity > 1 ? ` x${p.quantity}` : ''}</td></tr>`;
    })
    .join('');
  const warns = [
    res.skipped ? `${res.skipped} line${res.skipped === 1 ? '' : 's'} had a price but no date above, so ${res.skipped === 1 ? 'it was' : 'they were'} left out.` : '',
    noSize.length
      ? `${noSize.length} item${noSize.length === 1 ? ' has' : 's have'} no package size, so ${noSize.length === 1 ? 'it' : 'they'} cannot be compared${noSize.length <= 3 ? `: ${noSize.map((p) => esc(shortName(p.name) || p.name)).join(', ')}` : ''}.`
      : '',
    dates.size < 2 ? 'Everything is from one date. A shrink needs the same item on at least two dates.' : '',
  ].filter(Boolean);
  preview.innerHTML = `<p class="pv-sum">${pending.length} purchase${pending.length === 1 ? '' : 's'} on ${dates.size} date${dates.size === 1 ? '' : 's'}${res.format === 'csv' ? ', read as CSV' : ''}.</p>
    <table class="pv-table"><thead><tr><th scope="col">Date</th><th scope="col">Item</th><th scope="col">Size</th><th scope="col">Price</th></tr></thead><tbody>${rows}</tbody></table>
    ${pending.length > 10 ? `<p class="pv-more">and ${pending.length - 10} more</p>` : ''}
    ${warns.length ? `<ul class="pv-warn">${warns.map((w) => `<li>${w}</li>`).join('')}</ul>` : ''}`;
}

let timer: ReturnType<typeof setTimeout> | undefined;
box.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(updatePreview, 200);
});

$('example').onclick = () => {
  box.value = EXAMPLE;
  updatePreview();
  box.focus();
};
$('clearPaste').onclick = () => {
  box.value = '';
  previewEmpty();
  box.focus();
};
$<HTMLInputElement>('file').onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  preview.innerHTML = `<p class="pv-hint">Reading ${esc(file.name)}…</p>`;
  try {
    box.value = await file.text();
    updatePreview();
  } catch {
    preview.innerHTML = `<p class="pv-msg"><b>We could not read that file.</b> Save it as .csv or .txt and try again, or open it and paste the text instead.</p>`;
  }
  input.value = '';
};
$('goPaste').onclick = (e) => {
  e.preventDefault();
  $('paste').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  box.focus({ preventScroll: true });
};

runBtn.onclick = () => {
  if (!pending.length) return;
  belowLive = true;
  mode = 'you';
  purchases = pending;
  share = undefined;
  open.clear();
  render();
  countUp($('yourHeadline'));
  $('receipt').scrollIntoView({ block: 'start' });
  $('receipt-title').setAttribute('tabindex', '-1');
  $('receipt-title').focus({ preventScroll: true });
};

$('backToSample').onclick = () => {
  mode = 'sample';
  purchases = sample();
  share = undefined;
  open.clear();
  render();
};

/* Share ------------------------------------------------------------------------------------- */

const say = (text: string, kind: '' | 'ok' | 'err' = '') => {
  shareNote.className = `note ${kind}`;
  shareNote.textContent = text;
};

$('download').onclick = async () => {
  await wakeCard();
  await downloadCanvas(canvas, 'shrinkwatch.png');
  say('Saved as shrinkwatch.png.', 'ok');
};
$('copy').onclick = async () => {
  await wakeCard();
  say((await copyCanvas(canvas)) ? 'Copied. Paste it into a post or a message.' : 'This browser does not allow copying images. Use Download instead.', 'ok');
};
const nativeShare = $<HTMLButtonElement>('nativeShare');
nativeShare.onclick = async () => {
  await wakeCard();
  const text = `My groceries shrank. ${money(report.annualExtra, false)} a year extra for the same amount. Checked on my own device with Shrinkwatch.`;
  if (!(await shareCanvas(canvas, text))) say('Sharing was cancelled or is not available here. Download works everywhere.');
};

/* Start ------------------------------------------------------------------------------------- */

const wakeBelow = () => {
  if (belowLive) return;
  belowLive = true;
  render();
};
// Draw the card once the self-hosted faces are in, so the PNG never uses fallbacks.
const wakeCard = () =>
  fontsReady().then(() => {
    wakeBelow();
    cardLive = true;
    drawCard();
  });
const onceNear = (el: HTMLElement, margin: string, run: () => void) =>
  new IntersectionObserver((entries, io) => {
    if (entries.some((e) => e.isIntersecting)) {
      io.disconnect();
      run();
    }
  }, { rootMargin: margin }).observe(el);

// The build prerendered the first screen. Touch the DOM only after it has painted, so the
// first full layout is part of the paint and not a long task in a script.
function start() {
  nativeShare.hidden = !canShareFiles();
  countUp($('headline'));
  // Earlier dismissals change the numbers, so only then is the hero redone.
  if (dismissed.length) {
    render();
    renderHero(report);
  }
  onceNear($('receipt'), '1200px 0px', wakeBelow);
  onceNear($('share'), '800px 0px', wakeCard);
}
requestAnimationFrame(() => setTimeout(start, 0));
