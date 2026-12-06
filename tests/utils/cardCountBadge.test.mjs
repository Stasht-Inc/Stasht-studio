// tests/utils/cardCountBadge.test.mjs — Node >= 22.18 (type stripping).
// Chris, 26 Nov 2026: a campaign card's badge is just the number, never "1 moment" / "3 moments".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardCountBadge } from '../../utils/cardCountBadge.ts';

test('a campaign count is the bare number', () => {
  assert.equal(cardCountBadge(1), '1');
  assert.equal(cardCountBadge(3), '3');
  assert.equal(cardCountBadge(12, ''), '12');
  assert.equal(cardCountBadge(5, null), '5');
});

test('a named count keeps its word, singular for one', () => {
  assert.equal(cardCountBadge(1, 'campaigns'), '1 campaign');
  assert.equal(cardCountBadge(4, 'campaigns'), '4 campaigns');
});
