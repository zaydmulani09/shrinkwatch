import { build, transform } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { analyze, samplePurchases } from '../core/src/index.ts';
import { heroHTML } from './src/hero.ts';

const dist = 'dist';
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

await build({
  entryPoints: { app: 'src/main.ts' },
  bundle: true,
  outdir: dist,
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});

// Shared tokens and components, then the site layout, inlined so first paint needs no extra request.
const css = await transform(readFileSync('../core/ui/styles.css', 'utf8') + readFileSync('site.css', 'utf8'), { loader: 'css', minify: true });

// Prerender the sample result so the first screen paints before any script runs.
const sample = samplePurchases();
const hero = heroHTML(analyze(sample), sample.length);
const html = readFileSync('index.html', 'utf8')
  .replace('<link rel="stylesheet" href="site.css">', `<style>${css.code}</style>`)
  .replace('<div id="headline"></div>', `<div id="headline">${hero.headline}</div>`)
  .replace('<figure class="hero-pack" id="heroPack"></figure>', `<figure class="hero-pack" id="heroPack">${hero.pack}</figure>`);
if (!html.includes('data-value=') || !html.includes('<style>')) throw new Error('prerender or CSS inlining failed');
writeFileSync(`${dist}/index.html`, html);

cpSync('public', dist, { recursive: true });
cpSync('../core/ui/fonts', `${dist}/fonts`, { recursive: true });
console.log(`site built to ${dist}/`);
