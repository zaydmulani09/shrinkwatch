# Chrome Web Store listing (copy and paste)

Everything the developer dashboard asks for, ready to paste.

## Package

Upload `shrinkwatch-extension.zip` from the latest GitHub release.

## Store listing

**Name:** Shrinkwatch

**Summary (132 characters max):**
Finds groceries you rebuy that got smaller, from your own order history, and shows what it costs you. Runs fully on your device.

**Category:** Shopping

**Language:** English

**Description:**

Your groceries got smaller. Shrinkwatch shows you how much that costs.

Open your order history on Amazon (including Fresh), Walmart, Instacart, Target, or Kroger. Shrinkwatch reads the items you bought, finds the ones you keep rebuying that quietly shrank, and turns it into one number, like: "Your groceries shrank 10.4%. You pay $148 more a year for the same amount."

For each item that shrank you see the old and new size, price, unit price, dates, the hidden price increase, and how confident the match is. Same price, smaller package is flagged as stealth shrinkflation.

Also included:
- Capture the page you are on, or scan older order pages at a slow pace you start yourself
- Paste order text or import a CSV (Amazon's order history export works)
- Dismiss anything that is really a different product
- Download a share card with your headline and up to three items you pick
- A selector health view that shows exactly what each capture saw

Private by design: everything stays in your browser. No servers, no accounts, no analytics, no network requests. The only permission is storage, and it runs only on the five supported stores. Open source: https://github.com/zaydmulani09/shrinkwatch

Store page support is best effort: stores change their pages without notice, and the paste import is there as a fallback.

**Screenshots (1280x800):** take from `docs/dashboard-light.png` and `docs/dashboard-dark.png`, or capture the dashboard after loading the demo data.

**Small promo tile (440x280):** optional.

## Privacy practices tab

**Single purpose:** Show the user which groceries in their own order history got smaller over time and what that costs them.

**Permission justification, storage:** Saves the purchases the user captures from their own order pages, their "different product" dismissals, and a capture log, locally on their device.

**Host permission justification (content scripts on amazon.com, walmart.com, instacart.com, target.com, kroger.com):** Reads the user's own order history pages on these grocery stores to extract item titles, sizes, prices, quantities, and order dates. It does not run on any other site.

**Remote code:** No, I am not using remote code.

**Data usage:** Check "Website content" only if the form insists (order page content is read locally). Certify all three statements: data is not sold to third parties, not used or transferred for purposes unrelated to the single purpose, and not used for creditworthiness or lending.

**Privacy policy URL:** https://github.com/zaydmulani09/shrinkwatch/blob/main/PRIVACY.md
