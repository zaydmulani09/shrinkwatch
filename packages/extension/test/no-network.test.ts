import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs build helper
import { findNetworkCalls } from '../no-network.mjs';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

describe('no network calls with user data', () => {
  it('extension and core source contain no network APIs', () => {
    expect(findNetworkCalls([here('../src'), here('../static'), here('../../core/src'), here('../../core/ui')])).toEqual([]);
  });

  it('the guard catches each banned API', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-'));
    const lines = ['fetch("x")', 'new XMLHttpRequest()', 'navigator.sendBeacon(u, d)', 'new WebSocket(u)', 'new EventSource(u)'];
    writeFileSync(join(dir, 'bad.ts'), lines.join('\n'));
    expect(findNetworkCalls([dir])).toHaveLength(lines.length);
  });

  it('permissions stay minimal', () => {
    const manifest = JSON.parse(readFileSync(here('../static/manifest.json'), 'utf8'));
    expect(manifest.permissions).toEqual(['storage']);
    expect(manifest.host_permissions).toBeUndefined();
    const hosts = manifest.content_scripts.flatMap((c: { matches: string[] }) => c.matches);
    for (const h of hosts) expect(h).toMatch(/^https:\/\/\*\.(amazon|walmart|instacart|target|kroger)\.com\/\*$/);
    expect(manifest.content_security_policy.extension_pages).toContain("connect-src 'none'");
  });
});
