// Chris, 26 Nov 2026: a custom category colour, but never one too light for the badge's white text.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, clear: () => {} };
const { CATEGORY_PICKER_COLORS, categoryColorProblem, categoryContrastWithWhite } = await import('../../utils/categoryColorManager.ts');

test('every preset swatch passes', () => {
  for (const s of CATEGORY_PICKER_COLORS) assert.equal(categoryColorProblem(s.value), null, s.name);
});

test('brand colours dark enough for white text pass', () => {
  for (const hex of ['#1F6F8B', '#000000', '#0A66C2', '#B91C1C', '#22c55e']) assert.equal(categoryColorProblem(hex), null, hex);
});

test('yellows, pastels, light greys and white are refused', () => {
  for (const hex of ['#FFFFFF', '#FACC15', '#FDE68A', '#A7F3D0', '#E5E7EB', '#84CC16']) {
    assert.equal(categoryColorProblem(hex), 'Too light for white text. Pick a darker colour.', hex);
  }
});

test('not a colour', () => {
  assert.equal(categoryContrastWithWhite('red'), null);
  assert.ok(categoryColorProblem('#12'));
});
