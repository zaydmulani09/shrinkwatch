import { extract, findNextPage, siteFor } from './adapters.ts';
import { addHealth, addPurchases, getState, setScan } from './store.ts';

const site = siteFor(location.hostname);
const SCAN_DELAY_MS = 5000;
const PASSIVE_WINDOW_MS = 120_000;

const onOrderPage = () => !!site && site.orderPage.test(location.pathname + location.search);

async function capture() {
  if (!site) return { added: 0, captured: 0 };
  const { items, health } = extract(document, site);
  const added = await addPurchases(items);
  await addHealth({ ...health, added });
  return { added, captured: items.length, health };
}

/** Continue a scan the user started from the popup: capture, then step to the next page slowly. */
async function continueScan() {
  const { scan } = await getState();
  if (!site || !scan?.active || scan.site !== site.id) return;
  await new Promise((r) => setTimeout(r, 2500)); // let the order list render
  await capture();
  const next = scan.pagesLeft > 0 ? findNextPage(document) : null;
  if (!next) return setScan({ ...scan, active: false });
  await setScan({ ...scan, pagesLeft: scan.pagesLeft - 1, pagesDone: scan.pagesDone + 1 });
  setTimeout(async () => {
    // The user can stop the scan during the wait.
    if (!(await getState()).scan?.active) return;
    if (next instanceof HTMLAnchorElement && next.href) location.href = next.href;
    else next.click();
    // Single-page apps swap content without a navigation; pick it up from here.
    setTimeout(continueScan, SCAN_DELAY_MS);
  }, SCAN_DELAY_MS + Math.random() * 3000);
}

if (site) {
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'capture') {
      capture().then(reply);
      return true;
    }
    if (msg?.type === 'scan') {
      setScan({ active: true, site: site.id, pagesLeft: msg.pages ?? 10, pagesDone: 0 }).then(continueScan);
      reply({ ok: true });
    }
    if (msg?.type === 'ping') reply({ site: site.id, orderPage: onOrderPage() });
    return false;
  });

  // Passive capture: order pages render late and paginate in place, so watch for a while.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => onOrderPage() && capture(), 1500);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), PASSIVE_WINDOW_MS);
  schedule();
  continueScan();
}
