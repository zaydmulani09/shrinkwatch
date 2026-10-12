import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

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

cpSync('index.html', `${dist}/index.html`);
cpSync('site.css', `${dist}/site.css`);
cpSync('../core/ui/styles.css', `${dist}/styles.css`);
cpSync('public', dist, { recursive: true });
console.log(`site built to ${dist}/`);
