// Renders the SVG logo to the PNG sizes Chrome wants. Run once after changing logo.svg.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const svg = readFileSync('packages/extension/static/logo.svg', 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}</style>${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: `packages/extension/static/icon${size}.png`, omitBackground: true });
}
await page.setViewportSize({ width: 256, height: 256 });
await page.setContent(`<style>*{margin:0}</style>${svg.replace('<svg ', '<svg width="256" height="256" ')}`);
await page.screenshot({ path: 'packages/site/public/icon.png', omitBackground: true });
await browser.close();
console.log('icons written');
