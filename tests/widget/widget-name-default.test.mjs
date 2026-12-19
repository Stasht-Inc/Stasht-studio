import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultWidgetName } from '../../components/widgets/widgetNameDefault.ts';

test('a new widget is named after its business', () => {
  assert.equal(defaultWidgetName('KHB Electric'), 'Front Desk - KHB Electric');
  assert.equal(defaultWidgetName('  Royal   Wood  '), 'Front Desk - Royal Wood');
});

test('no business name: just Front Desk', () => {
  assert.equal(defaultWidgetName(''), 'Front Desk');
  assert.equal(defaultWidgetName(null), 'Front Desk');
  assert.equal(defaultWidgetName(undefined), 'Front Desk');
});

test('never longer than the API allows (191)', () => {
  assert.equal(defaultWidgetName('x'.repeat(300)).length, 191);
});
