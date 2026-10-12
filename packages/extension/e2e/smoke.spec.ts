// Loads the built extension unpacked in a fresh headless Chromium profile and drives it against
// fixture order pages served on the real store URLs. Nothing leaves the machine: every request
// that is not a fixture is aborted and recorded, and the test fails if any were made.
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const fixture = (name: string) => readFileSync(fileURLToPath(new URL(`../test/fixtures/${name}.html`, import.meta.url)), 'utf8');

const PAGES: Record<string, string> = {
  'https://www.amazon.com/your-orders/orders': 'amazon-orders',
  'https://www.walmart.com/orders': 'walmart-orders',
  'https://www.instacart.com/store/account/orders': 'instacart-orders',
};

let context: BrowserContext;
let id: string;
const external: string[] = [];
const errors: string[] = [];

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sw-profile-')), {
    channel: 'chromium',
    executablePath: process.env.SW_CHROMIUM || undefined,
    headless: true,
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  await context.route((url) => url.protocol.startsWith('http'), (route) => {
    const url = route.request().url();
    const page = PAGES[url.split('?')[0]];
    if (page) return route.fulfill({ contentType: 'text/html', body: fixture(page) });
    external.push(url);
    return route.abort();
  });
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  id = new URL(sw.url()).host;
});

test.afterAll(async () => {
  await context?.close();
});

async function extPage(path: string): Promise<Page> {
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`${path}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
  await page.goto(`chrome-extension://${id}/${path}`);
  return page;
}

const ACTIVE = '#list .receipt > .lines > .line';
const ACTIVE_NAMES = `${ACTIVE} .line-name`;

const stored = (page: Page) => page.evaluate(async () => (((await chrome.storage.local.get('purchases')).purchases as unknown[]) ?? []).length);

test('captures order pages passively and shows the shrink', async () => {
  for (const url of Object.keys(PAGES)) {
    const shop = await context.newPage();
    await shop.goto(url);
    await shop.waitForTimeout(2500); // passive capture debounces DOM changes for 1.5s
    await shop.close();
  }
  const dash = await extPage('dashboard.html');
  await expect.poll(() => stored(dash)).toBe(11);

  await expect(dash.getByTestId('headline')).toContainText('a year');
  const titles = await dash.locator(ACTIVE_NAMES).allTextContents();
  expect(titles.some((t) => t.includes('Charmin'))).toBe(true);
  expect(titles.some((t) => t.includes('Gatorade'))).toBe(true);
  expect(titles.some((t) => t.includes('Doritos'))).toBe(true);
  expect(titles).toHaveLength(5);
  await expect(dash.locator('#healthList')).toContainText('captured: 4');

  // Share card renders pixels.
  const png = await dash.locator('#card').evaluate((c: HTMLCanvasElement) => c.toDataURL('image/png').length);
  expect(png).toBeGreaterThan(20_000);

  // The background badge counts active flags.
  const sw = context.serviceWorkers()[0];
  await expect.poll(() => sw.evaluate(() => chrome.action.getBadgeText({}))).toBe('5');
});

test('dismissals persist across reloads', async () => {
  const dash = await extPage('dashboard.html');
  const first = dash.locator(ACTIVE).first();
  const name = await first.locator('.line-name').textContent();
  await first.locator('.line-toggle').click();
  await first.getByRole('button', { name: 'Not the same product' }).click();
  await expect(dash.locator(ACTIVE)).toHaveCount(4);
  await dash.reload();
  await expect(dash.locator(ACTIVE)).toHaveCount(4);
  await expect(dash.locator('details.removed summary')).toContainText('Taken off by you (1)');
  expect(await dash.locator(ACTIVE_NAMES).allTextContents()).not.toContain(name);
});

test('manual capture, paste import, and the popup work', async () => {
  const dash = await extPage('dashboard.html');
  const shop = await context.newPage();
  await shop.goto('https://www.walmart.com/orders');
  const res = await dash.evaluate(async () => {
    // No "tabs" permission, so tab URLs are hidden; ask each tab's content script instead.
    for (const tab of await chrome.tabs.query({})) {
      const ping = await chrome.tabs.sendMessage(tab.id!, { type: 'ping' }).catch(() => null);
      if (ping?.site === 'walmart') return chrome.tabs.sendMessage(tab.id!, { type: 'capture' });
    }
  });
  expect(res).toMatchObject({ captured: 3, added: 0 });

  await dash.fill('#paste', 'Order placed March 4, 2025\nSkippy Creamy Peanut Butter 16.3 oz $2.99\nOrder placed August 9, 2025\nSkippy Creamy Peanut Butter 15 oz $2.99');
  await dash.click('#doImport');
  await expect(dash.locator('#importStatus')).toContainText('Read 2 purchases (TEXT), 2 new');
  await expect(dash.locator(ACTIVE_NAMES).filter({ hasText: 'Skippy' })).toHaveCount(1);

  const popup = await extPage('popup.html');
  await expect(popup.locator('#mini .sw-figure')).toContainText('a year');
  await expect(popup.locator('#mini')).toContainText('5 things you keep buying got smaller');
});

test('makes no external requests and logs no errors', async () => {
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
