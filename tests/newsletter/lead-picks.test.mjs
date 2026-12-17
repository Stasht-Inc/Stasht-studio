// Chris 17 Dec 2026 (point 3): the Leads composer's "+ Products" / "+ Campaign" use the newsletter's picker, with the
// Leads rules: products or vehicles (one kind, up to 50) become one new campaign; campaigns up to 6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { itemKindOf, leadChosenHeading, leadPickSummary, pickBlock, splitLeadPicks, togglePick } from '../../components/newsletters/lib/leadPicks.ts';

const p = (id) => ({ kind: 'product', id });
const v = (id) => ({ kind: 'vehicle', id });
const c = (id) => ({ kind: 'campaign', id });
const many = (make, n) => Array.from({ length: n }, (_, i) => make(i + 1));

test('newsletter rule unchanged without itemMax: 6 in all', () => {
  const six = [...many(p, 3), ...many(c, 3)];
  assert.equal(pickBlock(six, 'product'), 'full');
  assert.equal(togglePick(six, v(9)), six);
  assert.deepEqual(togglePick(six.slice(0, 5), v(9)).at(-1), v(9));
});

test('leads: products up to itemMax, separate from the 6 campaigns', () => {
  const fifty = many(p, 50);
  assert.equal(pickBlock(many(p, 49), 'product', 50), null);
  assert.equal(pickBlock(fifty, 'product', 50), 'full');
  assert.equal(togglePick(fifty, p(51), 50), fifty);
  assert.equal(pickBlock(fifty, 'campaign', 50), null);
  assert.equal(pickBlock([...fifty, ...many(c, 6)], 'campaign', 50), 'full');
});

test('leads: products and vehicles never mix; unticking always works', () => {
  const list = [c(1), p(4)];
  assert.equal(pickBlock(list, 'vehicle', 50), 'other-kind');
  assert.equal(togglePick(list, v(2), 50), list);
  assert.deepEqual(togglePick(list, p(4), 50), [c(1)]);
  assert.equal(pickBlock([c(1)], 'vehicle', 50), null);
  assert.equal(itemKindOf([c(1), v(3)]), 'vehicle');
  assert.equal(itemKindOf([c(1)]), null);
});

test('splitLeadPicks: campaigns and the one item kind, in order', () => {
  assert.deepEqual(splitLeadPicks([p(3), c(1), p(2)]), { campaigns: [c(1)], itemKind: 'product', itemIds: [3, 2] });
  assert.deepEqual(splitLeadPicks([c(2)]), { campaigns: [c(2)], itemKind: null, itemIds: [] });
});

test('summary and heading words', () => {
  assert.equal(leadPickSummary([]), 'None chosen');
  assert.equal(leadPickSummary([p(1), c(2), c(3)]), '1 product · 2 campaigns');
  assert.equal(leadPickSummary(many(v, 50), 50), '50 vehicles (up to 50)');
  assert.equal(leadChosenHeading(3), 'Chosen (3)');
});
