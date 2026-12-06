// tests/utils/guestAuthor.test.mjs — Deepak 25 Nov 2026: guest moments show the visitor's name, not the owner's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guestName, withGuestAuthors, guestMomentLive } from '../../utils/guestAuthor.ts';

test('guestName: only a typed uploaded_name', () => {
  assert.equal(guestName({ uploaded_name: '  DD ' }), 'DD');
  assert.equal(guestName({ uploaded_name: '' }), null);
  assert.equal(guestName({ uploaded_name: null, user: { name: 'Owner' } }), null);
  assert.equal(guestName(null), null);
});

test('withGuestAuthors: guest moments get the visitor as user, others untouched', () => {
  const owner = { id: 1, user: { name: 'idevelopapps', profile_image: 'x.jpg' } };
  const guest = { id: 2, uploaded_name: 'DD', user: { name: 'idevelopapps', profile_image: 'x.jpg' } };
  const [a, b] = withGuestAuthors([owner, guest]);
  assert.equal(a, owner);
  assert.deepEqual(b.user, { name: 'DD', profile_image: null, profile_color: null });
  assert.equal(b.guest, true);
  assert.equal(withGuestAuthors(undefined), undefined);
});

test('guestMomentLive: approved now vs waiting', () => {
  assert.equal(guestMomentLive({ data: { admin_approval: 1 } }), true);
  assert.equal(guestMomentLive({ data: { admin_approval: '1' } }), true);
  assert.equal(guestMomentLive({ data: { admin_approval: 0 } }), false);
  assert.equal(guestMomentLive(null), false);
});
