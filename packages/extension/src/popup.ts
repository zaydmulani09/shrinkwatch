import { analyze } from '@shrinkwatch/core';
import { initTheme, money } from '@shrinkwatch/core/ui';
import { getState, setScan } from './store.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status');
const scanBtn = $<HTMLButtonElement>('scan');

initTheme(null);

function say(text: string, kind: '' | 'ok' | 'err' = '') {
  status.hidden = false;
  status.className = `note ${kind}`;
  status.textContent = text;
}

async function render() {
  const { purchases, dismissed, scan } = await getState();
  const r = analyze(purchases, dismissed);
  const mini = $('mini');
  mini.className = `mini${r.flags.length ? '' : ' zero'}`;
  mini.innerHTML = r.flags.length
    ? `<p class="sw-figure fig">${money(r.annualExtra, false)}<span class="per">a year</span></p>
       <p class="mini-story">That is the extra you pay because ${r.flags.length === 1 ? '1 thing' : `${r.flags.length} things`} you keep buying got smaller, by ${r.shrinkPct.toFixed(1)}%${r.flags.length === 1 ? '' : ' on average'}.</p>`
    : `<p class="sw-figure fig">$0<span class="per">a year</span></p><p class="mini-story">${purchases.length ? `No shrink in ${purchases.length} captured purchases yet.` : 'Nothing captured yet. Open your order history to start.'}</p>`;
  scanBtn.textContent = scan?.active ? `Stop scan (page ${scan.pagesDone + 1})` : 'Scan older orders';
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

const NOT_HERE = 'Open your order history on Amazon, Walmart, Instacart, Target, or Kroger first.';

$('capture').onclick = async () => {
  const id = await activeTab();
  if (id === undefined) return say(NOT_HERE, 'err');
  try {
    const res = await chrome.tabs.sendMessage(id, { type: 'capture' });
    if (!res.captured) say('Nothing captured on this page. Check Selector health in the dashboard, or paste the order text there.', 'err');
    else say(`Captured ${res.captured} items, ${res.added} new.`, 'ok');
  } catch {
    say(NOT_HERE, 'err');
  }
  render();
};

scanBtn.onclick = async () => {
  const { scan } = await getState();
  if (scan?.active) {
    await setScan(null);
    say('Scan stopped.');
    return render();
  }
  const id = await activeTab();
  try {
    if (id === undefined) throw new Error();
    const ping = await chrome.tabs.sendMessage(id, { type: 'ping' });
    if (!ping.orderPage) return say('Open the first page of your order history, then start the scan.', 'err');
    await chrome.tabs.sendMessage(id, { type: 'scan', pages: 10 });
    say('Scanning up to 10 older pages, one every few seconds. Keep this tab open.', 'ok');
  } catch {
    say(NOT_HERE, 'err');
  }
  render();
};

$('open').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });

chrome.storage.onChanged.addListener(render);
render();
