import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { findNetworkCalls } from './no-network.mjs';

const dist = 'dist';
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

await build({
  entryPoints: ['src/content.ts', 'src/popup.ts', 'src/dashboard.ts', 'src/background.ts'],
  bundle: true,
  outdir: dist,
  format: 'iife',
  target: 'chrome110',
  legalComments: 'none',
  logLevel: 'warning',
});

cpSync('static', dist, { recursive: true });
// Fonts ship inside the extension, so there is no network wait: block briefly instead of the site's optional.
writeFileSync(`${dist}/styles.css`, readFileSync('../core/ui/styles.css', 'utf8').replaceAll('font-display: optional', 'font-display: block'));
cpSync('../core/ui/fonts', `${dist}/fonts`, { recursive: true });
const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8'));
manifest.version = JSON.parse(readFileSync('../../package.json', 'utf8')).version;
writeFileSync(`${dist}/manifest.json`, JSON.stringify(manifest, null, 2));

const hits = findNetworkCalls(['src', '../core/src', '../core/ui', dist]);
if (hits.length) {
  console.error(`Build failed: network APIs in extension code:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`extension built to ${dist}/ (no-network check passed)`);
