// Fails the build if anything that can send data off the device shows up in extension code.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BANNED = [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /RTCPeerConnection/, /importScripts/];

export function findNetworkCalls(dirs) {
  const hits = [];
  const walk = (p) => {
    if (statSync(p).isDirectory()) return readdirSync(p).forEach((f) => walk(join(p, f)));
    if (!/\.(m?js|ts|html)$/.test(p)) return;
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      for (const re of BANNED) if (re.test(line)) hits.push(`${p}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  };
  dirs.forEach(walk);
  return hits;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hits = findNetworkCalls(process.argv.slice(2));
  if (hits.length) {
    console.error(`Network APIs found in extension code:\n${hits.join('\n')}`);
    process.exit(1);
  }
  console.log('no-network check passed');
}
