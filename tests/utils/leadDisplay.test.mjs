// No-form website chats (30 Dec 2026): a lead with no name, phone or email reads "Website visitor" and
// "No contact details yet" — never blank, "null", "undefined" or "Guest".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEBSITE_VISITOR, NO_CONTACT_DETAILS, leadPersonName, leadHasContact, leadDisplayName, leadContactText,
} from '../../utils/leadDisplay.ts';

const anonymous = { id: 1, user: null, source: 'widget', display_name: 'Website visitor', has_contact: false };
const named = { id: 2, user: { id: null, name: 'Amy P.', email: 'amy@example.com', phone_number: '6479131301' } };

test('the exact copy', () => {
  assert.equal(WEBSITE_VISITOR, 'Website visitor');
  assert.equal(NO_CONTACT_DETAILS, 'No contact details yet');
});

test('an anonymous widget lead (user null) reads Website visitor with no contact', () => {
  assert.equal(leadDisplayName(anonymous), 'Website visitor');
  assert.equal(leadPersonName(anonymous), '');
  assert.equal(leadHasContact(anonymous), false);
  assert.equal(leadContactText(anonymous), 'No contact details yet');
});

test('the same lead from the detail endpoint (no display_name, viewer_* columns, all empty)', () => {
  const fromShow = { id: 1, user: null, viewer_name: null, viewer_email: '', viewer_phone: null };
  assert.equal(leadDisplayName(fromShow), 'Website visitor');
  assert.equal(leadHasContact(fromShow), false);
});

test('viewer_* columns are used when there is no user block', () => {
  const fromShow = { id: 3, user: null, viewer_name: 'Sam', viewer_email: null, viewer_phone: '6479131301' };
  assert.equal(leadDisplayName(fromShow), 'Sam');
  assert.equal(leadHasContact(fromShow), true);
  assert.equal(leadContactText(fromShow), '(647) 913-1301');
});

test('blank, "null" and "undefined" strings never show', () => {
  const junk = { id: 4, user: { id: null, name: ' null ', email: 'undefined', phone_number: '  ' } };
  assert.equal(leadDisplayName(junk), 'Website visitor');
  assert.equal(leadHasContact(junk), false);
  assert.equal(leadContactText(junk), 'No contact details yet');
});

test('a lead with details keeps its name and contact lines as today', () => {
  assert.equal(leadDisplayName(named), 'Amy P.');
  assert.equal(leadHasContact(named), true);
  assert.equal(leadContactText(named), '(647) 913-1301 · amy@example.com');
});

test('no name: falls back to email, then phone, as the conversation did', () => {
  assert.equal(leadDisplayName({ id: 5, user: { id: null, name: '', email: 'a@b.co', phone_number: '6479131301' } }), 'a@b.co');
  assert.equal(leadDisplayName({ id: 6, user: { id: null, name: '', email: '', phone: '+44 20 7946 0000' } }), '+44 20 7946 0000');
  assert.equal(leadHasContact({ id: 6, user: { id: null, name: '', email: '', phone: '+44 20 7946 0000' } }), true);
});

test('the API display_name is used when nothing else is there', () => {
  assert.equal(leadDisplayName({ id: 7, user: null, display_name: 'Website visitor' }), 'Website visitor');
  assert.equal(leadDisplayName({ id: 8, user: null, display_name: 'null' }), 'Website visitor');
});
