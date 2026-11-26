// Chris, 26 Nov 2026: the campaign editor's Label is one box like Category — pick, type to create, × to clear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelNames, labelOptions } from '../../components/storeel/lib/labelPicker.ts';

const labels = [{ id: 1, name: 'Keepsakes' }, { id: 2, name: ' Summer ' }, { id: 3, name: '' }, { id: 4, name: 'keepsakes' }, null, { id: 5 }];

test('labelNames: trimmed, non-empty, one per name', () => {
  assert.deepEqual(labelNames(labels), ['Keepsakes', 'Summer']);
  assert.deepEqual(labelNames(undefined), []);
});

test('nothing typed: every label, no Create', () => {
  assert.deepEqual(labelOptions(labels, ''), { names: ['Keepsakes', 'Summer'], create: null });
  assert.deepEqual(labelOptions(labels, '   '), { names: ['Keepsakes', 'Summer'], create: null });
});

test('typing filters the labels and offers Create for a new name', () => {
  assert.deepEqual(labelOptions(labels, 'sum'), { names: ['Summer'], create: 'sum' });
  assert.deepEqual(labelOptions(labels, '  Holiday '), { names: [], create: 'Holiday' });
});

test('an existing name (any case) is picked, not created again', () => {
  assert.deepEqual(labelOptions(labels, 'SUMMER'), { names: ['Summer'], create: null });
  assert.deepEqual(labelOptions([], 'New'), { names: [], create: 'New' });
});
