// Chris, 26 Nov 2026 (second round): any custom category colour; a light one gets black text instead of white.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
const { CATEGORY_PICKER_COLORS, CATEGORY_DARK_TEXT, categoryTextColor, categoryInkColor, isLightCategoryColor, categoryContrastWithWhite } =
  await import('../../utils/categoryColorManager.ts');

test('every preset keeps white text', () => {
  for (const s of CATEGORY_PICKER_COLORS) assert.equal(categoryTextColor(s.value), '#FFFFFF', s.name);
});

test('dark brand colours keep white text and their own ink', () => {
  for (const hex of ['#1F6F8B', '#000000', '#0A66C2', '#B91C1C', '#22c55e']) {
    assert.equal(categoryTextColor(hex), '#FFFFFF', hex);
    assert.equal(categoryInkColor(hex), hex, hex);
  }
});

test('light colours (the picked lime, yellows, pastels, greys, white) get black text', () => {
  for (const hex of ['#C8F562', '#FFFFFF', '#FACC15', '#FDE68A', '#A7F3D0', '#E5E7EB', '#84CC16']) {
    assert.ok(isLightCategoryColor(hex), hex);
    assert.equal(categoryTextColor(hex), CATEGORY_DARK_TEXT, hex);
    assert.equal(categoryInkColor(hex), CATEGORY_DARK_TEXT, hex);
  }
});

test('not a colour: left as is (white text)', () => {
  assert.equal(categoryContrastWithWhite('red'), null);
  assert.equal(isLightCategoryColor('#12'), false);
  assert.equal(categoryTextColor(''), '#FFFFFF');
});
