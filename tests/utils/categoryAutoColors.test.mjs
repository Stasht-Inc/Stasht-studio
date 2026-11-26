// Chris, 26 Nov 2026 ("Combine is red on my phone, green on my desktop"): automatic category colours are saved once on the
// web API so every device shows the same one. Which categories get saved, and with what colour.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const { autoColorsToSave, getPersistentCategoryColor } = await import('../../utils/categoryColorManager.ts');

const colorOf = (name) => ({ Combine: '#ef4444', Tractors: '#10B981' }[name] ?? '#3B82F6');

test('own categories with no saved colour are saved with the colour this browser shows', () => {
  const items = [
    { id: 11, name: 'Combine', custom_color: null },
    { id: 12, name: 'Tractors', custom_color: null, is_owner: true },
  ];
  assert.deepEqual(autoColorsToSave(items, colorOf), [
    { id: '11', name: 'Combine', color: '#EF4444' },
    { id: '12', name: 'Tractors', color: '#10B981' },
  ]);
});

test('skipped: a saved colour, no picker (property / staff / older API), not owned, system names, already done', () => {
  const items = [
    { id: 1, name: 'Picked', custom_color: '#EC4899' },
    { id: 2, name: 'NoKey' },                       // no custom_color key: canPickCategoryColor false
    { name: 'NoId', custom_color: null },           // no id
    { id: 3, name: 'Theirs', custom_color: null, is_owner: false },
    ...['Personal', 'Shared With', 'Published', 'Invites', 'Suggested', 'Shopify', 'Cars', 'Website Catalogue', 'Unassigned']
      .map((name, i) => ({ id: 100 + i, name, custom_color: null })),
    { id: 4, name: 'Done', custom_color: null },
    null, 'x',
  ];
  assert.deepEqual(autoColorsToSave(items, colorOf, new Set(['4'])), []);
  assert.deepEqual(autoColorsToSave(undefined, colorOf), []);
});

test('a colour that is not #RRGGBB is never sent', () => {
  assert.deepEqual(autoColorsToSave([{ id: 5, name: 'Odd', custom_color: null }], () => 'rgb(0,0,0)'), []);
});

test('with the real automatic colour: the one stored for this browser', () => {
  store.set('stasht_category_colors', JSON.stringify({ Combine: '#84CC16' }));
  const [row] = autoColorsToSave([{ id: 9, name: 'Combine', custom_color: null }], getPersistentCategoryColor);
  assert.deepEqual(row, { id: '9', name: 'Combine', color: '#84CC16' });
});
