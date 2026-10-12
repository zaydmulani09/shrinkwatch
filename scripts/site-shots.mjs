// Headless screenshots of the built demo site at phone and desktop widths.
// Usage: node scripts/site-shots.mjs <outDir> [prefix]
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const [out = 'docs/screens', prefix = 'after'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const srv = spawn('node', ['packages/site/e2e/serve.mjs'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch({ executablePath: process.env.SW_CHROMIUM || undefined });
try {
  for (const w of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: w === 390 ? 844 : 900 }, deviceScaleFactor: 1 });
    await page.goto('http://127.0.0.1:4173/');
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${out}/${prefix}-${w}-fold.png` });
    await page.locator('#receipt').scrollIntoViewIfNeeded();
    await page.click('#receipt .line-toggle');
    await page.locator('#share').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#example');
    await page.waitForTimeout(400);
    // Full-page captures do not scroll, so render the content-visibility sections up front.
    await page.addStyleTag({ content: '.sec{content-visibility:visible!important}' });
    await page.screenshot({ path: `${out}/${prefix}-${w}.png`, fullPage: true });
    await page.locator('#paste').screenshot({ path: `${out}/${prefix}-${w}-paste.png` });
    await page.locator('#receipt .line').first().screenshot({ path: `${out}/${prefix}-${w}-line.png` });
    await page.close();
  }
  const dark = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  await dark.goto('http://127.0.0.1:4173/');
  await dark.waitForTimeout(1600);
  await dark.screenshot({ path: `${out}/${prefix}-1440-dark-fold.png` });
} finally {
  await browser.close();
  srv.kill();
}
console.log(`screens in ${out}`);
