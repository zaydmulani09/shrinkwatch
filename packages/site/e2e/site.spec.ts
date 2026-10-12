// Headless check of the built demo site: a real result on arrival, the receipt, dismissals, the
// paste flow with its preview and errors, the share card, accessibility, no outside requests, and
// a CSP that really blocks network calls from scripts.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ORIGIN = 'http://127.0.0.1:4173';
const ACTIVE = '#receiptBody .receipt > .lines > .line';

function watch(page: Page) {
  const external: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    if (!/^(http:\/\/127\.0\.0\.1:4173|data:|blob:)/.test(r.url())) external.push(r.url());
  });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return { external, errors };
}

test('first screen shows a real result and one way to your own orders', async ({ page }) => {
  const seen = watch(page);
  await page.goto(`${ORIGIN}/`);
  await expect(page.locator('#headline .sw-figure .visually-hidden')).toHaveText('$148');
  await expect(page.locator('#headline .sw-figure .n')).toHaveText('$148');
  await expect(page.locator('#headline .sw-story')).toContainText('8 things it keeps buying');
  await expect(page.locator('#heroPack svg')).toBeVisible();
  const cta = page.getByRole('link', { name: 'Check my own orders' });
  await expect(cta).toBeInViewport();
  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test('receipt, dismissals, and the share card', async ({ page }) => {
  const seen = watch(page);
  await page.goto(`${ORIGIN}/`);
  await page.locator('#receipt').scrollIntoViewIfNeeded();
  const lines = page.locator(ACTIVE);
  await expect(lines).toHaveCount(8);
  await expect(lines.first().locator('.line-name')).toHaveText('Tropicana Pure Premium No Pulp Orange Juice');

  const toggle = lines.first().locator('.line-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(lines.first().locator('.pack svg')).toBeVisible();
  await expect(lines.first().locator('.timeline svg')).toBeVisible();
  await expect(lines.first().locator('.confidence')).toContainText('Sure.');

  await lines.first().getByRole('button', { name: 'Not the same product' }).click();
  await expect(lines).toHaveCount(7);
  await expect(page.getByTestId('total')).toHaveText('$113.48');
  await page.reload();
  await page.locator('#receipt').scrollIntoViewIfNeeded();
  await expect(lines).toHaveCount(7);
  await page.locator('details.removed summary').click();
  const removed = page.locator('details.removed .line').first();
  await removed.locator('.line-toggle').click();
  await removed.getByRole('button', { name: 'Put it back' }).click();
  await expect(lines).toHaveCount(8);

  await expect(page.locator('#sharePicks input:checked')).toHaveCount(3);
  await expect(page.locator('#sharePicks input:not(:checked)').first()).toBeDisabled();
  await page.locator('#card').scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('#card').evaluate((c: HTMLCanvasElement) => c.toDataURL().length)).toBeGreaterThan(20_000);
  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test('paste flow: preview, plain errors, and your own receipt', async ({ page }) => {
  const seen = watch(page);
  await page.goto(`${ORIGIN}/`);
  await page.getByRole('link', { name: 'Paste orders' }).click();
  await expect(page.locator('#pasteBox')).toBeFocused();
  await expect(page.locator('#run')).toBeDisabled();

  await page.fill('#pasteBox', 'Doritos 9.75 oz and some chips, no prices here');
  await expect(page.locator('#previewBody')).toContainText('We could not find any prices.');
  await page.fill('#pasteBox', 'Chips 9 oz $3.00\nChips 9 oz $3.00');
  await expect(page.locator('#previewBody')).toContainText('no order date above them');
  await expect(page.locator('#run')).toBeDisabled();

  await page.click('#example');
  await expect(page.locator('.pv-sum')).toHaveText('10 purchases on 3 dates.');
  await expect(page.locator('.pv-warn')).toContainText('Organic Bananas');
  await page.click('#run');
  await expect(page.locator('#receipt-title')).toHaveText('Your receipt');
  await expect(page.locator(ACTIVE)).toHaveCount(3);
  await expect(page.locator('#yourHeadline .sw-story')).toContainText('3 things you keep buying');
  await page.click('#backToSample');
  await expect(page.locator(ACTIVE)).toHaveCount(8);
  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
});

test('accessible, fits a phone, and the CSP blocks network calls', async ({ page }) => {
  const seen = watch(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${ORIGIN}/`);
  await page.locator('#receipt').scrollIntoViewIfNeeded();
  await page.locator(`${ACTIVE} .line-toggle`).first().click();
  await page.click('#example');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);

  // Dark paper on a desktop screen gets the same check.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1440, height: 900 });
  const dark = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(dark.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });

  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
  const blocked = await page.evaluate(() => fetch('https://example.com/').then(() => false, () => true));
  expect(blocked).toBe(true);
  expect(seen.external).toEqual([]);
});
