import { analyze } from '@shrinkwatch/core';
import { getState } from './store.ts';

// Badge with the number of active flags. No other background work.
async function badge() {
  const { purchases, dismissed } = await getState();
  const n = analyze(purchases, dismissed).flags.length;
  await chrome.action.setBadgeBackgroundColor({ color: '#e0383e' });
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
}

chrome.storage.onChanged.addListener((changes) => {
  if (changes.purchases || changes.dismissed) badge();
});
chrome.runtime.onInstalled.addListener(badge);
chrome.runtime.onStartup.addListener(badge);
