// tests/utils/ownerCoverColor.test.mjs
// Chris, 9 Dec 2026 (point 3): a campaign with no cover shows the owner's initial on the OWNER's avatar colour
// (profile_color) — never the category colour or the shared-campaign red. GET /memories/{id} doesn't carry the
// owner's profile_color, so the owner's own campaign uses the signed-in account's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownerCoverColor } from '../../utils/campaignCover.ts';

test("the owner's profile colour wins, with or without #", () => {
  assert.equal(ownerCoverColor('#F97316', '#111111', true), '#F97316');
  assert.equal(ownerCoverColor('F97316', null, false), '#F97316');
});

test("the owner's own campaign without the owner's colour in the payload: the signed-in account's", () => {
  assert.equal(ownerCoverColor(undefined, 'f97316', true), '#f97316');
  assert.equal(ownerCoverColor('', '#F97316', true), '#F97316');
});

test("someone else's campaign never takes the viewer's colour", () => {
  assert.equal(ownerCoverColor(undefined, '#F97316', false), '#6C60FF');
});

test('nothing usable: Studio purple', () => {
  assert.equal(ownerCoverColor(null, 'not-a-colour', true), '#6C60FF');
  assert.equal(ownerCoverColor(), '#6C60FF');
});
