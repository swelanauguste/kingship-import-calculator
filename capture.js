// Runs only after an explicit extension action. No requests, cookies, or checkout access.
// Keep this function self-contained: Chrome serializes it into the active tab.
export function captureProduct() {
  const text = selector => document.querySelector(selector)?.textContent?.trim() || '';
  const meta = selector => document.querySelector(selector)?.getAttribute('content') || '';
  const cleanPrice = raw => {
    // Accept USD-style decimal/group separators only, never guess another currency.
    const match = String(raw).trim().match(/^(?:US\s*\$|USD\s*|\$)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:USD)?$/i);
    return match ? Number(match[1].replaceAll(',', '') + (match[2] ? `.${match[2]}` : '')) : null;
  };
  const isAmazon = /(^|\.)amazon\.com$/i.test(location.hostname);
  const isBH = /(^|\.)bhphotovideo\.com$/i.test(location.hostname);
  let title = text(isAmazon ? '#productTitle' : 'h1') || meta('meta[property="og:title"]') || document.title;
  let price = null;
  let currency = '';
  let priceSource = '';
  // Prefer a single Product offer in structured data, avoiding unrelated recommendations.
  const products = [];
  const visit = value => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if ([value['@type']].flat().includes('Product')) products.push(value);
    if (value['@graph']) visit(value['@graph']);
  };
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { visit(JSON.parse(script.textContent)); } catch { /* Malformed retailer data is optional. */ }
  }
  if (products.length === 1) {
    const product = products[0];
    const offers = [product.offers].flat().filter(Boolean);
    if (offers.length === 1 && offers[0].priceCurrency === 'USD') {
      price = cleanPrice(offers[0].price);
      if (price !== null) { currency = 'USD'; priceSource = 'Product structured data'; }
    }
    title = product.name || title;
  }
  if (price === null) {
    const raw = meta('meta[property="product:price:amount"]');
    const code = meta('meta[property="product:price:currency"]');
    if (code === 'USD') { price = cleanPrice(raw); if (price !== null) { currency = code; priceSource = 'Product metadata'; } }
  }
  if (price === null && (isAmazon || isBH)) {
    const raw = isAmazon
      ? text('#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen') || text('#corePrice_feature_div .a-price:not(.a-text-price) .a-offscreen')
      : text('[data-selenium="pricingPrice"]');
    // Amazon's currency selector can confirm a bare dollar amount as USD.
    const currencyLabel = text('#icp-currency-dropdown-selected-item-prompt') || text('#icp-touch-link-cop');
    if (isBH || /US\s*\$|USD/i.test(raw) || (isAmazon && /\bUSD\b/.test(currencyLabel))) {
      price = cleanPrice(raw);
      if (price !== null) { currency = 'USD'; priceSource = 'Displayed product price'; }
    }
  }
  const safeUrl = new URL(location.href);
  safeUrl.search = '';
  safeUrl.hash = '';
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title: String(title).slice(0, 300), url: safeUrl.href,
    price, currency, priceSource,
    note: price === null ? 'No unambiguous USD price found. Enter the price manually.' : 'Check the selected variant and currency. Checkout shipping and tax are not captured.'
  };
}
