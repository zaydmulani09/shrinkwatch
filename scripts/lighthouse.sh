#!/usr/bin/env bash
# Headless Lighthouse on the built site (or a URL). Usage: scripts/lighthouse.sh [url] [outdir]
set -e
URL="${1:-http://127.0.0.1:4173/}"
OUT="${2:-.lighthouse}"
mkdir -p "$OUT"
if [[ "$URL" == http://127.0.0.1* ]]; then node packages/site/e2e/serve.mjs & SRV=$!; sleep 1; fi
for mode in mobile desktop; do
  PRESET=""; [ "$mode" = desktop ] && PRESET="--preset=desktop"
  npx -y lighthouse@13.5.0 "$URL" $PRESET ${SW_CHROMIUM:+--chrome-path="$SW_CHROMIUM"} --chrome-flags="--headless=new --no-sandbox" \
    --only-categories=performance,accessibility,best-practices,seo --output=json --output-path="$OUT/$mode.json" --quiet
  node -e "const r=require(require('path').resolve('$OUT/$mode.json'));const a=r.audits;console.log('$mode', Object.values(r.categories).map(c=>c.id+'='+Math.round(c.score*100)).join(' '), '| FCP', a['first-contentful-paint'].displayValue, 'LCP', a['largest-contentful-paint'].displayValue, 'TBT', a['total-blocking-time'].displayValue, 'CLS', a['cumulative-layout-shift'].displayValue)"
done
[ -n "$SRV" ] && kill $SRV
