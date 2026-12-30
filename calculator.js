// Calculation rules are deliberately separate from Chrome and the interface.
// Categories and combined rates supplied by the user.
export const CATEGORY_REVISION = 2;
const serviceCategory = { id: 'service-vat-health', name: 'Service charge, VAT & health levy', rate: 25 };

export function rateDescription(category) {
  if (category.id === serviceCategory.id && category.rate === serviceCategory.rate) {
    return '25% (10% service charge + 12.5% VAT + 2.5% health levy)';
  }
  return `${category.rate}%`;
}

export const IMPORT_CATEGORIES = [
  { id: 'laptops', name: 'Laptops', rate: 6 },
  { id: 'tablets', name: 'Tablets', rate: 6 },
  { id: 'computer-parts', name: 'Computer parts', rate: 6 },
  { id: 'books', name: 'Books', rate: 6 },
  { id: 'printers', name: 'Printers', rate: 22.06 },
  { id: 'wireless-routers', name: 'Wireless routers', rate: 22.06 },
  { id: 'laptop-chargers', name: 'Laptop chargers', rate: 22.06 },
  { id: 'camera', name: 'Digital cameras', rate: 44.56 },
  { id: 'video-cameras', name: 'Video cameras', rate: 44.56 },
  { id: 'cell-phones', name: 'Cell phones', rate: 44.56 },
  { id: 'brake-pads', name: 'Brake pads', rate: 55.81 },
  { id: 'vehicle-wheels', name: 'Vehicle wheels', rate: 55.81 },
  { id: 'stoves', name: 'Stoves', rate: 55.81 },
  { id: 'webcams', name: 'Webcams', rate: 21.75 },
  { id: 'scanners', name: 'Scanners', rate: 21.75 },
  { id: 'servers', name: 'Servers', rate: 21.75 },
  { id: 'network-switches', name: 'Network switches', rate: 21.75 },
  { id: 'solar-panels', name: 'Solar panels', rate: 21.75 },
  { id: 'air-fryers', name: 'Air fryers', rate: 21.75 },
  { id: 'incubators', name: 'Incubators', rate: 21.75 },
  { id: 'blood-pressure-monitors', name: 'Blood pressure monitors', rate: 34 },
  { id: 'nebulizers', name: 'Nebulizers', rate: 34 },
  { id: 'security-cameras', name: 'Security cameras', rate: 44.25 },
  { id: 'refrigerators', name: 'Refrigerators', rate: 44.25 },
  { id: 'air-conditioners', name: 'Air conditioners', rate: 44.25 },
  serviceCategory
];

export const DEFAULT_SETTINGS = {
  exchangeRate: 2.7169,
  freightPerLb: 10,
  minimumLb: 1,
  weightIncrement: 1,
  fixedFees: 6,
  insurancePercent: 0,
  taxBase: 'goods-freight-fees',
  source: 'User-provided West Tech example; assumptions require confirmation',
  checkedDate: '',
  categoryRevision: CATEGORY_REVISION,
  categories: [
    ...structuredClone(IMPORT_CATEGORIES),
    { id: 'custom', name: 'Custom / other — edit rate in Settings', rate: 0 }
  ]
};

export function upgradeCategories(settings) {
  validateSettings(settings);
  if (settings.categoryRevision >= CATEGORY_REVISION) return settings;
  const next = structuredClone(settings);
  const existingIds = new Set(next.categories.map(category => category.id));
  const additions = settings.categoryRevision === 1 ? [serviceCategory] : IMPORT_CATEGORIES;
  const camera = next.categories.find(category => category.id === 'camera');
  if (!settings.categoryRevision && camera?.name === 'Digital Camera (example)') camera.name = 'Digital cameras';
  // Keep existing rates, custom categories, and stable IDs used by saved drafts.
  next.categories.push(...structuredClone(additions.filter(category => !existingIds.has(category.id))));
  next.categoryRevision = CATEGORY_REVISION;
  return next;
}

export function validateSettings(settings) {
  for (const key of ['exchangeRate', 'freightPerLb', 'minimumLb', 'weightIncrement', 'fixedFees', 'insurancePercent']) {
    if (typeof settings[key] !== 'number' || !Number.isFinite(settings[key]) || settings[key] < 0) throw new Error('Rates must be finite, non-negative numbers.');
  }
  if (settings.exchangeRate <= 0 || settings.weightIncrement <= 0) throw new Error('Exchange rate and weight increment must be greater than zero.');
  if (!['goods', 'goods-freight', 'goods-freight-fees'].includes(settings.taxBase)) throw new Error('Choose a valid tax calculation base.');
  if (!Array.isArray(settings.categories) || !settings.categories.length) throw new Error('Keep at least one import category.');
  const ids = new Set();
  for (const category of settings.categories) {
    if (!category.id || ids.has(category.id) || !category.name?.trim() || typeof category.rate !== 'number' || !Number.isFinite(category.rate) || category.rate < 0) throw new Error('Each category needs a unique ID, a name, and a non-negative rate.');
    ids.add(category.id);
  }
  return settings;
}

export const money = value => `EC$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const roundMoney = value => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculatePricing(total, quantity, type = 'none', rawValue = 0) {
  if (!['none', 'amount', 'percent'].includes(type)) throw new Error('Choose a valid markup type.');
  const value = type === 'none' ? 0 : Number(rawValue ?? 0);
  const precision = type === 'amount' ? 2 : 4;
  if (!Number.isFinite(value) || value < 0 || value > 1e9 || Number(value.toFixed(precision)) !== value) {
    throw new Error(`Markup must be a non-negative number with up to ${precision} decimal places (maximum 1 billion).`);
  }
  const cents = Math.round(total * 100);
  if (!Number.isSafeInteger(cents) || cents < 0 || !Number.isSafeInteger(quantity) || quantity < 1) throw new Error('These pricing values are too large to calculate.');
  // Integer cents keep half-cent rounding consistent with the invoices app's Decimal arithmetic.
  const roundedDivide = (amount, divisor) => (amount + divisor / 2n) / divisor;
  const count = BigInt(quantity);
  const unitCents = roundedDivide(BigInt(cents), count);
  const markupCents = type === 'percent'
    ? roundedDivide(unitCents * BigInt(value.toFixed(4).replace('.', '')), 1000000n)
    : type === 'amount' ? BigInt(value.toFixed(2).replace('.', '')) : 0n;
  const sellingCents = unitCents + markupCents;
  const revenueCents = sellingCents * count;
  const asMoney = amount => {
    if (amount > 99999999999999n || amount < -99999999999999n) throw new Error('This selling total exceeds the supported pricing limit.');
    return Number(amount) / 100;
  };
  return {
    type, value: type === 'none' ? 0 : value,
    unitCost: asMoney(unitCents), markupPerUnit: asMoney(markupCents),
    sellingPrice: asMoney(sellingCents), sellingTotal: asMoney(revenueCents),
    profit: asMoney(revenueCents - BigInt(cents))
  };
}

export function isAmazonUS(link) {
  try {
    const url = new URL(link);
    return ['http:', 'https:'].includes(url.protocol) &&
      (url.hostname === 'amazon.com' || url.hostname.endsWith('.amazon.com'));
  } catch { return false; }
}

export function calculate(input, settings) {
  validateSettings(settings);
  const number = (key, optional = false) => {
    const raw = input[key];
    if (optional && (raw === '' || raw == null)) return 0;
    const value = Number(raw);
    if (raw === '' || raw == null || !Number.isFinite(value) || value < 0) throw new Error(`Enter a valid ${key}.`);
    return value;
  };
  const price = number('price');
  const quantity = number('quantity');
  const weight = number('weight');
  if (price <= 0 || weight <= 0) throw new Error('Enter a price and packaged weight greater than zero.');
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Quantity must be a whole number of at least one.');
  const category = settings.categories.find(item => item.id === input.category);
  if (!category) throw new Error('Choose an import category to estimate duties and taxes.');
  const shipping = number('shipping', true);
  const usTax = number('usTax', true);
  const goodsUsd = price * quantity + shipping + usTax;
  // Round each displayed charge to cents, then sum those exact charges.
  const goods = roundMoney(goodsUsd * settings.exchangeRate);
  const exchangeFee = input.amazonFee ? roundMoney(goods / 100) : 0;
  const weightLb = input.weightUnit === 'kg' ? weight * 2.2046226218 : weight;
  const billedLb = Math.ceil(Math.max(weightLb, settings.minimumLb) / settings.weightIncrement - 1e-10) * settings.weightIncrement;
  const freight = roundMoney(billedLb * settings.freightPerLb);
  const fees = roundMoney(settings.fixedFees + goods * settings.insurancePercent / 100);
  const taxBase = roundMoney(goods + (settings.taxBase !== 'goods' ? freight : 0) + (settings.taxBase === 'goods-freight-fees' ? fees : 0));
  const duties = roundMoney(taxBase * category.rate / 100);
  const total = roundMoney(goods + freight + fees + duties + exchangeFee);
  if (![goodsUsd, weightLb, billedLb, goods, freight, fees, duties, total].every(Number.isFinite)) throw new Error('These values are too large to calculate.');
  const warnings = [];
  if (input.shipping === '' || input.shipping == null) warnings.push('U.S. shipping is unknown; US$0 included.');
  if (input.usTax === '' || input.usTax == null) warnings.push('U.S. sales tax is unknown; US$0 included.');
  if (!settings.checkedDate) warnings.push('Rate settings have no confirmation date. The starting rates are illustrative.');
  if (category.rate === 0) warnings.push('This category has a 0% tax estimate. Confirm that this applies.');
  const pricing = calculatePricing(total, quantity, input.markupType || 'none', input.markupValue || 0);
  return { goodsUsd, goods, exchangeFee, weightLb, billedLb, freight, fees, taxBase, duties, total, pricing, category: { ...category }, warnings };
}

export function summary(input, result, settings) {
  return [
    `Budget about EC$${Math.ceil(result.total)} landed for ${input.title || 'this item'}.`,
    '',
    `Merchandise + U.S. shipping/tax (US$${result.goodsUsd.toFixed(2)}): ${money(result.goods)}`,
    ...(result.exchangeFee != null && input.amazonFee ? [`Amazon US exchange fee (1%): ${money(result.exchangeFee)}`] : []),
    `Freight (${result.billedLb.toFixed(2)} lb billed): ${money(result.freight)}`,
    `Handling and insurance: ${money(result.fees)}`,
    `Estimated duties and taxes (${result.category.name}, ${rateDescription(result.category)}): ${money(result.duties)}`,
    `Estimated landed total: ${money(result.total)}`,
    ...(result.pricing && result.pricing.type !== 'none' ? [
      `Landed cost per unit: ${money(result.pricing.unitCost)}`,
      `Markup: ${result.pricing.type === 'percent' ? `${result.pricing.value}% of landed unit cost` : `${money(result.pricing.value)} per unit`}`,
      `Markup per unit: ${money(result.pricing.markupPerUnit)}`,
      `Suggested selling price per unit: ${money(result.pricing.sellingPrice)}`,
      `Total sales at this price: ${money(result.pricing.sellingTotal)}`,
      `Estimated gross profit: ${money(result.pricing.profit)} (before selling fees, overhead, and sales taxes).`
    ] : []),
    '',
    `Packaged weight: ${input.weight} ${input.weightUnit}. Weight is for the whole shipment.`,
    `Conversion: US$1 = EC$${settings.exchangeRate}. Tax base: ${money(result.taxBase)} (${settings.taxBase}).`,
    `Rates: ${settings.source || 'Manual settings'}. Last checked: ${settings.checkedDate || 'unconfirmed'}.`,
    ...result.warnings,
    'Estimate only; final carrier charges and Customs assessment may differ.',
    ...(input.url ? [`Product: ${input.url}`] : [])
  ].join('\n');
}
