// Headless screenshots of the extension with the demo data, for the README and store listing.
import { chromium } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { samplePurchases } from '../packages/core/src/sample.ts';

const dist = resolve('packages/extension/dist');
const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'sw-shots-')), {
  channel: 'chromium',
  headless: true,
  executablePath: process.env.SW_CHROMIUM || undefined,
  args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  viewport: { width: 1100, height: 1500 },
  deviceScaleFactor: 1,
});
const sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker'));
const id = new URL(sw.url()).host;
const page = await ctx.newPage();
await page.goto(`chrome-extension://${id}/dashboard.html`);
await page.evaluate((purchases) => chrome.storage.local.set({ purchases }), samplePurchases());
for (const theme of ['light', 'dark']) {
  await page.evaluate((t) => localStorage.setItem('sw-theme', t), theme);
  await page.reload();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `docs/dashboard-${theme}.png` });
}
const popup = await ctx.newPage();
await popup.setViewportSize({ width: 360, height: 460 });
await popup.goto(`chrome-extension://${id}/popup.html`);
await popup.waitForTimeout(300);
await popup.screenshot({ path: 'docs/popup.png' });
await page.locator('#list .line-toggle').first().click();
await page.screenshot({ path: 'docs/dashboard-open.png', fullPage: false });
await page.locator('#card').scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
await page.locator('#card').screenshot({ path: 'docs/share-card.png' });
const og = await page.locator('#card').evaluate((c) => c.toDataURL('image/png').split(',')[1]);
writeFileSync('packages/site/public/og.png', Buffer.from(og, 'base64'));
await ctx.close();
console.log('screens written to docs/');
