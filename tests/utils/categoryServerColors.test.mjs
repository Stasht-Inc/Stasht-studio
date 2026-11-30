// Chris, 29 Nov 2026 ("the server gives these a random color on every request … It should load the same color values
// every time"): the web API now sends each category's one stored colour, so its colours replace the ones this browser
// stored from older (random) answers. Other callers keep the first colour they stored.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const { initializeCategoryColors, getPersistentCategoryColor } = await import('../../utils/categoryColorManager.ts');

beforeEach(() => store.clear());

test("the web API's colour replaces one this browser stored earlier", () => {
  store.set('stasht_category_colors', JSON.stringify({ Combine: '#84CC16' }));
  initializeCategoryColors([{ name: 'Combine', color: '#ef4444' }], true);
  assert.equal(getPersistentCategoryColor('Combine'), '#EF4444');
  // the same answer again changes nothing
  initializeCategoryColors([{ name: 'Combine', color: '#EF4444' }], true);
  assert.equal(getPersistentCategoryColor('Combine'), '#EF4444');
});

test('without fromServer the first stored colour is kept (as before)', () => {
  store.set('stasht_category_colors', JSON.stringify({ Combine: '#84CC16' }));
  initializeCategoryColors([{ name: 'Combine', color: '#EF4444' }]);
  assert.equal(getPersistentCategoryColor('Combine'), '#84CC16');
});

test('system names keep their fixed colour and a bad or missing colour falls back to the palette', () => {
  initializeCategoryColors([
    { name: 'Personal', color: '#EF4444' },
    { name: 'Odd', color: 'red' },
    { name: 'None' },
  ], true);
  assert.equal(getPersistentCategoryColor('Personal'), '#6C60FF');
  const odd = getPersistentCategoryColor('Odd');
  assert.match(odd, /^#[0-9A-F]{6}$/i);
  assert.notEqual(odd, 'red');
  assert.equal(getPersistentCategoryColor('None'), getPersistentCategoryColor('None'));
});
