import { captureProduct } from './capture.js';

async function capture(tab) {
  if (!tab?.id || !/^https?:\/\//.test(tab.url || '')) throw new Error('Open a product on a regular website, then click the extension icon.');
  const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: captureProduct });
  const product = results[0]?.result;
  if (!product) throw new Error('This page could not be read. You can still enter the details manually.');
  await chrome.storage.local.set({ pendingCapture: product });
  return product;
}

chrome.action.onClicked.addListener(tab => {
  // Open directly in the gesture handler, before asynchronous work.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  capture(tab).catch(error => chrome.storage.local.set({ captureError: { message: error.message, time: Date.now() } }));
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'CAPTURE_ACTIVE_TAB') return;
  (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return capture(tab);
  })().then(product => respond({ product }), () => respond({ error: 'Page access is unavailable. Click the extension toolbar icon on the product page to grant access, or enter the details manually.' }));
  return true;
});
