import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { captureProduct } from '../capture.js';

function capture({ url = 'https://example.com/item?tracking=abc#details', selectors = {}, scripts = [] } = {}) {
  const context = {
    location: new URL(url), URL,
    document: {
      title: 'Fallback product',
      querySelector: selector => selectors[selector] == null ? null : { textContent: selectors[selector], getAttribute: () => selectors[selector] },
      querySelectorAll: () => scripts.map(value => ({ textContent: typeof value === 'string' ? value : JSON.stringify(value) }))
    }
  };
  return vm.runInNewContext(`(${captureProduct.toString()})()`, context);
}

test('captures a single USD product offer and strips tracking', () => {
  const result = capture({ scripts: [{ '@type': 'Product', name: 'Camera', offers: { price: '108.55', priceCurrency: 'USD' } }] });
  assert.equal(result.price, 108.55);
  assert.equal(result.currency, 'USD');
  assert.equal(result.title, 'Camera');
  assert.equal(result.url, 'https://example.com/item');
});

test('supports Product in a JSON-LD graph and tolerates invalid JSON', () => {
  const result = capture({ scripts: ['invalid json', { '@graph': [{ '@type': ['Product'], name: 'Laptop', offers: { price: '1,234.50', priceCurrency: 'USD' } }] }] });
  assert.equal(result.price, 1234.5);
});

test('does not silently treat non-USD or ambiguous multiple offers as USD', () => {
  for (const offers of [{ price: '100', priceCurrency: 'CAD' }, [{ price: 99, priceCurrency: 'USD' }, { price: 108, priceCurrency: 'USD' }], { lowPrice: 20, highPrice: 50, priceCurrency: 'USD' }]) {
    assert.equal(capture({ scripts: [{ '@type': 'Product', offers }] }).price, null);
  }
});

test('avoids choosing an unrelated product when multiple products are present', () => {
  assert.equal(capture({ scripts: [{ '@type': 'Product', offers: { price: 12, priceCurrency: 'USD' } }, { '@type': 'Product', offers: { price: 40, priceCurrency: 'USD' } }] }).price, null);
});

test('uses USD product metadata as a fallback', () => {
  const result = capture({ selectors: { 'meta[property="product:price:amount"]': '99.00', 'meta[property="product:price:currency"]': 'USD', 'meta[property="og:title"]': 'Document camera' } });
  assert.equal(result.price, 99);
  assert.equal(result.title, 'Document camera');
});

test('reads B&H displayed prices and refuses malformed prices', () => {
  assert.equal(capture({ url: 'https://www.bhphotovideo.com/c/product/item', selectors: { '[data-selenium="pricingPrice"]': '$108.55' } }).price, 108.55);
  for (const raw of ['$108.55 – $200', '€108.55', '1.234,50', '$99/month']) {
    assert.equal(capture({ url: 'https://www.bhphotovideo.com/item', selectors: { '[data-selenium="pricingPrice"]': raw } }).price, null);
  }
});

test('Amazon extraction requires an unambiguous USD price', () => {
  const selector = '#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen';
  assert.equal(capture({ url: 'https://www.amazon.com/dp/B123', selectors: { [selector]: 'US$108.55', '#productTitle': 'Document camera' } }).price, 108.55);
  assert.equal(capture({ url: 'https://www.amazon.com/dp/B123', selectors: { [selector]: '$108.55' } }).price, null);
  assert.equal(capture({ url: 'https://www.amazon.com/dp/B123', selectors: { [selector]: '$108.55', '#icp-touch-link-cop': '$ USD - U.S. Dollar' } }).price, 108.55);
  assert.equal(capture({ url: 'https://www.amazon.com/dp/B123', selectors: { [selector]: '$108.55', '#icp-touch-link-cop': '$ CAD - Canadian Dollar' } }).price, null);
});

test('does not run retailer-specific selectors on lookalike domains', () => {
  assert.equal(capture({ url: 'https://bhphotovideo.com.fake.example/item', selectors: { '[data-selenium="pricingPrice"]': '$108.55' } }).price, null);
});
