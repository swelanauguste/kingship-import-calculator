import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, calculate, validateSettings, summary, roundMoney, isAmazonUS } from '../calculator.js';

const example = { title: 'IPEVO V4K', price: '108.55', quantity: '1', shipping: '0', usTax: '0', weight: '1.88', weightUnit: 'lb', category: 'camera' };
const settings = overrides => ({ ...structuredClone(DEFAULT_SETTINGS), ...overrides });

test('reproduces the supplied camera quote, with charges summing exactly', () => {
  const result = calculate(example, DEFAULT_SETTINGS);
  assert.equal(result.goods, 294.92);
  assert.equal(result.billedLb, 2);
  assert.equal(result.freight, 20);
  assert.equal(result.fees, 6);
  assert.equal(result.duties, 143);
  assert.equal(result.total, 463.92);
  assert.equal(roundMoney(result.goods + result.freight + result.fees + result.duties), result.total);
});

test('reproduces the alternative US$99 quote', () => {
  assert.equal(calculate({ ...example, price: '99' }, DEFAULT_SETTINGS).total, 426.41);
});

test('quantity multiplies unit price, while checkout costs and packaged weight apply once', () => {
  const result = calculate({ ...example, price: '10', quantity: '3', shipping: '4', usTax: '2' }, settings({ exchangeRate: 2 }));
  assert.equal(result.goodsUsd, 36);
  assert.equal(result.goods, 72);
  assert.equal(result.billedLb, 2);
  assert.equal(result.freight, 20);
});

test('rounds weights upward, respects minimums, and accepts fractional increments', () => {
  for (const [weight, billedLb] of [['1', 1], ['1.001', 2], ['2', 2], ['2.01', 3]]) {
    assert.equal(calculate({ ...example, weight }, DEFAULT_SETTINGS).billedLb, billedLb);
  }
  assert.equal(calculate({ ...example, weight: '.1' }, DEFAULT_SETTINGS).billedLb, 1);
  assert.equal(calculate({ ...example, weight: '1.26' }, settings({ weightIncrement: .5 })).billedLb, 1.5);
  assert.equal(calculate({ ...example, weight: '.1' }, settings({ minimumLb: 2.2, weightIncrement: .5 })).billedLb, 2.5);
});

test('converts kg to pounds before billing', () => {
  const result = calculate({ ...example, weight: '1', weightUnit: 'kg' }, DEFAULT_SETTINGS);
  assert.ok(Math.abs(result.weightLb - 2.2046226218) < 1e-9);
  assert.equal(result.billedLb, 3);
});

test('tax calculation base is configurable and additional insurance is explicit', () => {
  const basic = { ...example, price: '100' };
  const base = { exchangeRate: 1, insurancePercent: 2 };
  const goods = calculate(basic, settings({ ...base, taxBase: 'goods' }));
  const freight = calculate(basic, settings({ ...base, taxBase: 'goods-freight' }));
  const all = calculate(basic, settings({ ...base, taxBase: 'goods-freight-fees' }));
  assert.equal(goods.fees, 8);
  assert.equal(goods.taxBase, 100);
  assert.equal(freight.taxBase, 120);
  assert.equal(all.taxBase, 128);
});

test('distinguishes unknown checkout costs from confirmed zero', () => {
  const known = calculate(example, settings({ checkedDate: '2026-12-09' }));
  const unknown = calculate({ ...example, shipping: '', usTax: '' }, settings({ checkedDate: '2026-12-09' }));
  assert.equal(known.warnings.length, 0);
  assert.equal(unknown.warnings.length, 2);
  assert.equal(unknown.total, known.total);
  assert.match(unknown.warnings[0], /unknown/);
});

test('zero tax and unconfirmed settings remain visible assumptions', () => {
  const result = calculate({ ...example, category: 'custom' }, DEFAULT_SETTINGS);
  assert.equal(result.duties, 0);
  assert.ok(result.warnings.some(warning => warning.includes('0%')));
  assert.ok(result.warnings.some(warning => warning.includes('illustrative')));
});

test('rejects missing, negative, non-finite, fractional quantity and unknown categories', () => {
  for (const invalid of [{ price: '' }, { price: '-1' }, { weight: 0 }, { weight: 'Infinity' }, { quantity: '1.5' }, { quantity: 0 }, { shipping: '-1' }, { usTax: 'invalid' }, { category: '' }, { price: '1e308', quantity: '2' }]) {
    assert.throws(() => calculate({ ...example, ...invalid }, DEFAULT_SETTINGS));
  }
});

test('rejects invalid settings and duplicate category IDs', () => {
  for (const invalid of [{ exchangeRate: 0 }, { weightIncrement: 0 }, { fixedFees: -1 }, { insurancePercent: NaN }, { freightPerLb: Infinity }, { taxBase: 'anything' }, { categories: [] }, { categories: [{ id: 'a', name: '', rate: 1 }] }, { categories: [{ id: 'a', name: 'A', rate: 1 }, { id: 'a', name: 'B', rate: 2 }] }]) {
    assert.throws(() => validateSettings(settings(invalid)));
  }
});

test('copied summary includes exact total, rounded-up budget, and assumptions', () => {
  const input = { ...example, shipping: '', url: 'https://example.com/product' };
  const text = summary(input, calculate(input, DEFAULT_SETTINGS), DEFAULT_SETTINGS);
  assert.match(text, /Budget about EC\$464/);
  assert.match(text, /EC\$463\.92/);
  assert.match(text, /shipping is unknown/);
  assert.match(text, /unconfirmed/);
  assert.match(text, /final carrier charges and Customs assessment may differ/);
  assert.match(text, /https:\/\/example.com\/product/);
});

test('Amazon US links default to the exchange fee only on amazon.com hosts', () => {
  for (const link of ['https://amazon.com', 'https://www.amazon.com/dp/123']) assert.ok(isAmazonUS(link));
  for (const link of ['', 'https://amazon.ca', 'https://amazon.com.example.org', 'https://fakeamazon.com']) assert.equal(isAmazonUS(link), false);
});

test('Amazon exchange fee applies once to checkout and leaves import charges unchanged', () => {
  const input = { ...example, price: '50', quantity: '2', shipping: '5', usTax: '3', amazonFee: true };
  const result = calculate(input, DEFAULT_SETTINGS);
  const without = calculate({ ...input, amazonFee: false }, DEFAULT_SETTINGS);
  assert.equal(result.exchangeFee, 2.93);
  assert.equal(result.duties, without.duties);
  assert.equal(result.total, roundMoney(without.total + 2.93));
  assert.ok(summary(input, result, DEFAULT_SETTINGS).includes('Amazon US exchange fee (1%): EC$2.93'));
});
