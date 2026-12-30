import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, IMPORT_CATEGORIES, upgradeCategories, calculate, summary } from '../calculator.js';

test('all 26 requested categories calculate at the supplied rates', () => {
  const groups = [
    [25, ['Service charge, VAT & health levy']],
    [6, ['Laptops', 'Tablets', 'Computer parts', 'Books']],
    [22.06, ['Printers', 'Wireless routers', 'Laptop chargers']],
    [44.56, ['Digital cameras', 'Video cameras', 'Cell phones']],
    [55.81, ['Brake pads', 'Vehicle wheels', 'Stoves']],
    [21.75, ['Webcams', 'Scanners', 'Servers', 'Network switches', 'Solar panels', 'Air fryers', 'Incubators']],
    [34, ['Blood pressure monitors', 'Nebulizers']],
    [44.25, ['Security cameras', 'Refrigerators', 'Air conditioners']]
  ];
  const settings = { ...structuredClone(DEFAULT_SETTINGS), exchangeRate: 1, freightPerLb: 0, fixedFees: 0 };
  assert.equal(IMPORT_CATEGORIES.length, 26);
  for (const [rate, names] of groups) {
    for (const name of names) {
      const category = settings.categories.find(item => item.name === name);
      assert.ok(category, `Missing category: ${name}`);
      const result = calculate({ price: '100', quantity: '1', weight: '1', weightUnit: 'lb', shipping: '0', usTax: '0', category: category.id }, settings);
      assert.equal(result.duties, rate, `Incorrect rate for ${name}`);
    }
  }
});

test('upgrades existing installations while preserving rate edits, custom categories and settings', () => {
  const old = {
    ...structuredClone(DEFAULT_SETTINGS), exchangeRate: 2.8,
    categories: [
      { id: 'camera', name: 'Digital Camera (example)', rate: 40 },
      { id: 'custom', name: 'My custom category', rate: 12 },
      { id: 'personal', name: 'Personal equipment', rate: 18 }
    ]
  };
  delete old.categoryRevision;
  const next = upgradeCategories(old);
  assert.equal(next.categories.length, 28);
  assert.equal(next.exchangeRate, 2.8);
  assert.deepEqual(next.categories.find(item => item.id === 'camera'), { id: 'camera', name: 'Digital cameras', rate: 40 });
  assert.deepEqual(next.categories.find(item => item.id === 'personal'), old.categories[2]);
  assert.equal(next.categories.find(item => item.id === 'custom').rate, 12);
  assert.equal(old.categories.length, 3);
  assert.equal(old.categories[0].name, 'Digital Camera (example)');
});

test('migration runs only once, avoiding duplicates and respecting later deletions', () => {
  const old = structuredClone(DEFAULT_SETTINGS);
  delete old.categoryRevision;
  const upgraded = upgradeCategories(old);
  assert.equal(upgraded.categories.length, 27);
  upgraded.categories = upgraded.categories.filter(item => item.id !== 'laptops');
  assert.equal(upgradeCategories(upgraded), upgraded);
  assert.equal(upgradeCategories(upgraded).categories.some(item => item.id === 'laptops'), false);
});

test('revision 1 adds only the service option and keeps previously deleted categories removed', () => {
  const old = { ...DEFAULT_SETTINGS, categoryRevision: 1, categories: [{ id: 'custom', name: 'Other', rate: 8 }] };
  const settings = upgradeCategories(old);
  assert.deepEqual(settings.categories.map(item => item.id), ['custom', 'service-vat-health']);
  const input = { price: '100', quantity: '1', weight: '1', weightUnit: 'lb', shipping: '0', usTax: '0', category: 'service-vat-health' };
  const result = calculate(input, settings);
  assert.equal(result.taxBase, 287.69);
  assert.equal(result.duties, 71.92);
  assert.equal(result.total, 359.61);
  assert.match(summary(input, result, settings), /10% service charge .*12\.5% VAT .*2\.5% health levy/);
  settings.categories[1].rate = 20;
  assert.doesNotMatch(summary(input, calculate(input, settings), settings), /12\.5% VAT/);
});
