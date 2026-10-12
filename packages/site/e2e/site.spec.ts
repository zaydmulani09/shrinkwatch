// Headless check of the built demo site: the sample runs, dismissals persist, paste import works,
// the page makes no outside requests, and its CSP really blocks network calls from scripts.
import { expect, test } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';

test('demo works offline-only and stays inside the page', async ({ page }) => {
  const external: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/127\.0\.0\.1:4173|data:|blob:)/.test(r.url())) external.push(r.url());
  });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(`${ORIGIN}/`);
  await expect(page.locator('#results')).toBeHidden();
  await page.click('#sample');
  await expect(page.getByTestId('headline')).toHaveText('$148/yr');
  await expect(page.locator('#headline h1')).toHaveText('Your groceries shrank 10.4%.');
  const active = page.locator('.sw-list').first().locator('.sw-item');
  await expect(active).toHaveCount(8);
  await expect(active.first().locator('h3')).toContainText('Tropicana');

  await active.first().getByRole('button', { name: 'Different product' }).click();
  await expect(active).toHaveCount(7);
  await expect(page.getByTestId('headline')).toHaveText('$113/yr');
  await page.reload();
  await page.click('#sample');
  await expect(active).toHaveCount(7);
  await page.locator('details summary').click();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(active).toHaveCount(8);

  const png = await page.locator('#card').evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
  expect(png).toBeGreaterThan(20_000);

  await page.fill('#paste', 'Order placed January 12, 2025\nDoritos Nacho Cheese 9.75 oz $5.29\nOrder placed June 3, 2025\nDoritos Nacho Cheese 9.25 oz $5.49');
  await page.click('#analyze');
  await expect(page.locator('#status')).toHaveText('Read 2 purchases from text.');
  await expect(active).toHaveCount(1);

  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  expect(external).toEqual([]);
  expect(errors).toEqual([]);

  // The CSP is the promise: even a deliberate fetch from page script is refused.
  const blocked = await page.evaluate(() => fetch('https://example.com/').then(() => false, () => true));
  expect(blocked).toBe(true);
  expect(external).toEqual([]);
});
