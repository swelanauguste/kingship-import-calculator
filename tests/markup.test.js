import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { calculatePricing, calculate, summary, DEFAULT_SETTINGS } from '../calculator.js';
const cases = JSON.parse(await readFile(new URL('./markup-cases.json', import.meta.url)));
const keys = { unit_cost: 'unitCost', markup_per_unit: 'markupPerUnit', selling_price: 'sellingPrice', selling_total: 'sellingTotal', profit: 'profit' };
for (const entry of cases) test(entry.name, () => {
  const result = calculatePricing(Number(entry.total), entry.quantity, entry.type, entry.value);
  for (const [expected, actual] of Object.entries(keys)) assert.equal(result[actual].toFixed(2), entry[expected], expected);
});
const example = { title: 'IPEVO V4K', price: '108.55', quantity: '1', weight: '1.88', weightUnit: 'lb', category: 'camera', shipping: '0', usTax: '0' };
test('markup affects selling price without changing landed cost or taxes', () => {
  const plain = calculate(example, DEFAULT_SETTINGS);
  const marked = calculate({ ...example, markupType: 'percent', markupValue: '25' }, DEFAULT_SETTINGS);
  assert.equal(plain.total, marked.total);
  assert.equal(plain.duties, marked.duties);
  assert.equal(marked.pricing.sellingPrice, 579.9);
  assert.match(summary(example, marked, DEFAULT_SETTINGS), /Suggested selling price per unit: EC\$579\.90/);
  assert.match(summary(example, marked, DEFAULT_SETTINGS), /25% of landed unit cost/);
  assert.match(summary(example, marked, DEFAULT_SETTINGS), /Estimated gross profit: EC\$115\.98/);
});
test('old purchases and saved snapshots work without markup fields', () => {
  const result = calculate(example, DEFAULT_SETTINGS);
  assert.equal(result.pricing.type, 'none');
  delete result.pricing;
  assert.doesNotThrow(() => summary(example, result, DEFAULT_SETTINGS));
  assert.doesNotMatch(summary(example, result, DEFAULT_SETTINGS), /selling price/);
});
test('rejects invalid markup modes, values, precision and excessive selling totals', () => {
  for (const [type, value] of [['invalid', '10'], ['percent', '-1'], ['amount', 'NaN'], ['amount', 'Infinity'], ['amount', '0.001'], ['percent', '0.00001'], ['percent', '1000000001']]) {
    assert.throws(() => calculatePricing(463.92, 1, type, value), `${type}: ${value}`);
  }
  assert.throws(() => calculatePricing(1e12, 1, 'amount', '1'));
});
