# Shrinkwatch

**Your groceries got smaller. Shrinkwatch tells you how much that costs you.**

A Chrome extension that reads your own grocery order history from Amazon (including Fresh), Walmart, Instacart, Target, and Kroger, finds the things you keep rebuying that quietly shrank, and turns it into one number:

> Your groceries shrank 10.4%. You pay $148 more a year for the same amount.

Everything runs on your device. No servers, no accounts, no analytics, and the build fails if network code shows up in the extension.

**Live demo:** https://zaydmulani09.github.io/shrinkwatch/ (sample data, paste box, share card; same code as the extension)
**Download:** [latest release](https://github.com/zaydmulani09/shrinkwatch/releases/latest) (`shrinkwatch-extension.zip`)

![The demo site: a sample household's yearly loss, with the biggest offender drawn to scale](docs/screens/after-1440-fold.png)

## What it does

- **Captures your orders as you browse them.** Open an order history or order details page on a supported store and the extension reads the items, prices, quantities, and order dates. There is also a "Capture this page" button and an optional, slow "Scan older orders" button that you start yourself.
- **Matches what you rebought.** Purchases are grouped by the store's product id (ASIN, Walmart item id, Instacart product id, Target TCIN, Kroger UPC), or by product name with the size stripped and a fuzzy token match.
- **Flags shrinks.** Any size drop of 2% or more between purchases of the same product is flagged with the old and new size, price, unit price, dates, the hidden price increase, and a confidence level. Same price, smaller size is marked **stealth**.
- **Puts a dollar figure on it.** Your own purchase frequency turns each shrink into extra dollars per year, plus one headline number for the whole cart.
- **Lets you overrule it.** Dismiss any flag as "different product". Dismissals are saved and taken out of the headline.
- **Makes a share card.** A PNG with the headline and up to three items you tick. Nothing else goes on it: no store, dates, prices paid, or order numbers.
- **Takes pasted orders too.** Paste order text from any store or a receipt, or load a CSV (Amazon's "Request your data" order history export works). The same core parses it.

| Extension dashboard | Popup | Share card |
| --- | --- | --- |
| ![Dashboard](docs/dashboard-light.png) | ![Popup](docs/popup.png) | ![Share card](docs/share-card.png) |

## Privacy

Short version: your order data never leaves your browser. Long version: [PRIVACY.md](PRIVACY.md).

- Storage is `chrome.storage.local` on your device. Nothing is synced.
- The only permission is `storage`. Content scripts run only on `amazon.com`, `walmart.com`, `instacart.com`, `target.com`, and `kroger.com`.
- Extension pages ship with a Content Security Policy of `connect-src 'none'`.
- `packages/extension/no-network.mjs` scans the extension source and the built bundle, and the build fails if `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, or `EventSource` appear. A unit test runs the same check.
- The headless smoke test loads the built extension, aborts and records every request that is not a local fixture, and fails if any happened.
- The demo site sets `connect-src 'none'` too, and its smoke test confirms that a deliberate `fetch` from the page is refused.

## Install (load unpacked)

1. Download `shrinkwatch-extension.zip` from the [latest release](https://github.com/zaydmulani09/shrinkwatch/releases/latest) and unzip it. Or build it yourself (see Development) and use `packages/extension/dist`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder.
4. Pin Shrinkwatch, then open your order history on a supported store. Click the icon to see the result, or **Open dashboard** for the full view.

## Using it

- **Passive capture:** on order pages the extension watches the page for two minutes (stores render lists late) and saves what it finds. Duplicates are skipped.
- **Capture this page:** popup button, for any page on a supported store.
- **Scan older orders:** start it from the first page of your order history. It captures the page, waits 5 to 8 seconds, clicks the store's "Next" link, and repeats for up to 10 pages. Stop it any time from the popup.
- **Paste or import:** dashboard, "Paste or import orders". Each item needs a price, and a date somewhere above it ("Order placed March 4, 2025").
- **Selector health:** dashboard, bottom. Each capture logs what it saw: product links, item blocks, date labels, how many items lacked a price, date, or size, and the first few titles with their parsed fields. If a store changes its pages, this is where you see it.
- **Your data:** export everything as JSON or delete it all from the dashboard.

## How detection works

All of this lives in `packages/core` as pure, DOM-free TypeScript with unit tests.

1. **Size parser** (`size.ts`): oz, fl oz, lb, g, kg, mg, ml, cl, l, gal, qt, pt, ct, count, dozen, pack, sheets, rolls, and nouns like pods, tissues, cans. Handles `6 x 12 fl oz`, `12 fl oz, 8 pack`, `Pack of 4`, `2 pk`, `12 Mega Rolls, 264 Sheets Per Roll`, `3 Boxes, 60 Tissues per Box`, fractions (`1 1/2 lb`, `½ gal`), and `16.3-oz`. Everything becomes grams, millilitres, or a count with its unit, and only like compares with like.
2. **Matcher** (`match.ts`): same retailer product id, or same retailer plus a fuzzy token match (at least 0.75 similarity) on the name with sizes and filler words removed. Purchases at different stores are never compared.
3. **Variant rule:** within a product, a size that was bought while another size was still being bought is a concurrent variant (the 12 oz and 18 oz box) and gets its own line. A shrink is only a size that replaced the old one in time.
4. **Detector** (`detect.ts`): for each line, sorted by date, a drop of 2% or more is flagged. Old and new prices are medians of each size's purchases, so one sale does not fake an increase. Confidence is **high** when every purchase on both sides has the same product id, **medium** when the match relied on names.
5. **Annual impact:** `extra per unit = new price - old unit price x new size`, times units bought per year. A history shorter than a year is not extrapolated upward. The headline is the sum over active flags; the shrink percent is the spend-weighted average size drop across them.

## Supported stores

| Store | Product links it looks for | Passive capture paths | Status |
| --- | --- | --- | --- |
| Amazon (incl. Fresh) | `/dp/ASIN`, `/gp/product/ASIN` | order history, order details | fixture-tested |
| Walmart | `/ip/.../ITEMID` | `/orders`, purchase history | fixture-tested |
| Instacart | `/products/ID`, `/items/item_ID` | `/orders` | fixture-tested |
| Target | `/p/.../-/A-TCIN` | `/orders`, order details | fixture-tested |
| Kroger | `/p/.../UPC` | `/mypurchases`, receipts | fixture-tested |

**Adapters are best effort until verified on live pages.** I cannot log into these stores, so every adapter is tested against realistic fixture HTML I wrote (`packages/extension/test/fixtures`), not against real accounts. The extractor is built to survive redesigns: it never uses class names (a test strips every `class` attribute and expects identical output), and it keys off product URLs, price text, title text, and date labels. Expect some stores to need a fix after real-world testing. If one does, the Selector health view shows what broke, and the paste import works as a fallback.

## Adding a retailer adapter

1. Add an entry to `SITES` in `packages/extension/src/adapters.ts`: an `id`, a `host` regex, an `orderPage` regex for passive capture, and a `productLink` regex whose first capture group is the store's product id.
2. Add the store's domain to `content_scripts.matches` in `packages/extension/static/manifest.json` (and to the allowed list in `test/no-network.test.ts`).
3. Save a fixture of the order page in `packages/extension/test/fixtures/`. Use a real page with personal details replaced, or write one that mirrors the real markup.
4. Add a case to `test/adapters.test.ts` listing the exact purchases you expect. The class-stripping and detector checks come for free.
5. Add a display name in `RETAILERS` in `packages/core/ui/index.ts`, then run `npm test`.

If the generic extractor gets a store wrong, prefer a better hint (product link pattern, date wording, a promo heading to skip) over store-specific DOM code.

## Design

The site and extension share one look: an editorial data story printed on a receipt. Warm paper, ink, and one red that only ever means money or size lost. Type is Newsreader, Libre Franklin, and IBM Plex Mono, subset and served from this repo, so there are still no third-party requests. The reasoning, the AI-template tells it avoids, and the full token set are in [docs/design-brief.md](docs/design-brief.md). Before and after screenshots are in [docs/screens](docs/screens).

Checks that keep it honest: axe-core runs in the site smoke test (phone width, light, and dark paper), and `scripts/lighthouse.sh` runs Lighthouse headlessly on the built site or a URL.

## Development

```bash
npm install
npm test            # vitest: core, adapters, no-network guard
npm run typecheck
npm run build       # extension to packages/extension/dist, site to packages/site/dist
npx playwright install chromium
npm run smoke       # headless: extension in its own profile, then the demo site
npm run zip         # shrinkwatch-extension.zip for the Chrome Web Store
```

`node --experimental-strip-types scripts/screens.mjs` regenerates the screenshots in `docs/` headlessly. If Playwright's bundled Chromium will not start on your machine, point `SW_CHROMIUM` at another Chromium build.

Layout:

```
packages/core        size parser, matcher, detector, importers, sample data (+ ui/: shared rendering)
packages/extension   MV3 extension: adapters, content script, popup, dashboard, smoke test
packages/site        GitHub Pages landing page and demo
```

## Known limits

- Store adapters are unverified on live accounts (see above).
- Amazon's order list does not always show item prices. Open an order's details page, or import Amazon's order history CSV.
- Prices are what the page shows for the item. Depending on the store that can be before or after coupons, and never includes tax.
- "oz" means weight unless written "fl oz". A store that labels the same drink "64 oz" one month and "59 fl oz" the next will not be compared.
- `1 oz, 40 ct` without "each" is read as 1 oz. Multipacks multiply only on explicit wording (`x`, `pack`, `pk`, `pack of`, `each`, `per`).
- If old and new sizes interleave (old stock bought after the new size appeared), the two sizes are treated as variants and not flagged. This misses some real shrinks on purpose rather than invent false ones.
- The same product at two stores is never compared, because store prices differ.
- Yearly figures come from purchases you actually made. An item bought twice gets a small number, not a projection.

## License

MIT
