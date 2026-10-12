# Shrinkwatch privacy policy

Last updated: October 11, 2026

Shrinkwatch is a Chrome extension and a demo website. Both run entirely on your device. This page says exactly what they touch.

## What the extension reads

On Amazon, Walmart, Instacart, Target, and Kroger, and only there, the extension reads order pages you open (or that you ask it to scan) and pulls out, per item: the product title, the store's product id from the product link, the price shown, the quantity, the package size, and the order date.

It does not read your name, address, payment details, or order totals, and it does nothing on any other website.

## Where it goes

Into `chrome.storage.local` in your browser profile, on your device. That is the only place. Shrinkwatch:

- has no server, account system, analytics, crash reporting, or ads;
- makes no network requests at all (extension pages enforce `connect-src 'none'`, and the build fails if network APIs appear in the code);
- does not use Chrome sync storage;
- does not sell, share, or transfer any data, because it never has any off your device.

The share card you can download contains only the headline numbers and the item names and sizes you tick. You decide whether to post it.

## Permissions

- `storage`: to keep your captured purchases, dismissals, and the capture log on your device.
- Content scripts on `amazon.com`, `walmart.com`, `instacart.com`, `target.com`, and `kroger.com`: to read order pages on those stores. No other sites.

## The demo website

The demo at https://zaydmulani09.github.io/shrinkwatch/ runs the same code in your browser. Pasted text and opened files are processed in the page and never uploaded. The page's Content Security Policy blocks all network requests from its scripts. Dismissals you make in the demo are kept in your browser's local storage. The site is hosted on GitHub Pages, which, like any web host, receives standard request logs when you load the page; Shrinkwatch adds no tracking of its own.

## Deleting your data

Dashboard, "Your data", "Delete everything". Removing the extension also deletes its storage.

## Contact

Questions or concerns: open an issue at https://github.com/zaydmulani09/shrinkwatch/issues.
