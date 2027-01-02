// tests/utils/new-conversation-signal.test.mjs — a new chat or lead alert plays a sound once and shows a count in the tab
// title. newLeadAlertIds picks only unread, lead-type alerts not seen before; titleWithCount adds/replaces/clears "(n) ".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newLeadAlertIds, titleWithCount, LEAD_ALERT_TYPES, isUnreadLeadAlert, alertSoundFor, PERSON_REQUEST_TYPE } from '../../utils/newConversationSignal.js';

test('lead alert types are exactly the five lead types', () => {
  assert.deepEqual([...LEAD_ALERT_TYPES].sort(), ['lead_assigned', 'lead_message', 'lead_person_request', 'lead_reply', 'lead_unassigned']);
  assert.equal(PERSON_REQUEST_TYPE, 'lead_person_request');
});

test('a new person request rings; any other new lead alert chimes; nothing new is silent', () => {
  const seen = new Set(['1']);
  assert.equal(alertSoundFor(seen, [{ id: 1, type: 'lead_reply', is_read: false }]), null);
  assert.equal(alertSoundFor(seen, [{ id: 2, type: 'lead_reply', is_read: false }]), 'chime');
  assert.equal(alertSoundFor(seen, [{ id: 2, type: 'lead_reply', is_read: false }, { id: 3, type: 'lead_person_request', is_read: 0 }]), 'ring', 'rings once, not both');
  assert.equal(alertSoundFor(new Set(['3']), [{ id: 3, type: 'lead_person_request', is_read: false }]), null, 'an old person request never rings again');
  assert.equal(alertSoundFor(seen, [{ id: 4, type: 'lead_person_request', is_read: true }]), null, 'read: silent');
  assert.equal(alertSoundFor(seen, 'nope'), null);
});

test('returns only ids not already seen', () => {
  const prev = new Set(['1', '2']);
  const list = [
    { id: 1, type: 'lead_unassigned', is_read: false },
    { id: 2, type: 'lead_message', is_read: 0 },
    { id: 3, type: 'lead_reply', is_read: null },
    { id: 4, type: 'lead_assigned' },
  ];
  assert.deepEqual(newLeadAlertIds(prev, list), ['3', '4']);
});

test('read alerts are ignored', () => {
  const list = [
    { id: 5, type: 'lead_unassigned', is_read: true },
    { id: 6, type: 'lead_message', is_read: 1 },
  ];
  assert.deepEqual(newLeadAlertIds(new Set(), list), []);
});

test('non-lead types are ignored', () => {
  const list = [
    { id: 7, type: 'comment', is_read: false },
    { id: 8, type: 'collaborator_invite', is_read: false },
    { id: 9, is_read: false },
  ];
  assert.deepEqual(newLeadAlertIds(new Set(), list), []);
});

test('bad input never throws', () => {
  assert.deepEqual(newLeadAlertIds(new Set(), null), []);
  assert.deepEqual(newLeadAlertIds(undefined, [{ id: 1, type: 'lead_reply', is_read: false }]), ['1']);
  assert.deepEqual(newLeadAlertIds(new Set(), [null, { type: 'lead_reply', is_read: false }]), []);
});

test('isUnreadLeadAlert', () => {
  assert.equal(isUnreadLeadAlert({ type: 'lead_reply', is_read: false }), true);
  assert.equal(isUnreadLeadAlert({ type: 'lead_reply', is_read: true }), false);
  assert.equal(isUnreadLeadAlert({ type: 'comment', is_read: false }), false);
});

test('title gets a count', () => {
  assert.equal(titleWithCount('Stasht Studio', 1), '(1) Stasht Studio');
});

test('title count is replaced, not stacked', () => {
  assert.equal(titleWithCount('(1) Stasht Studio', 3), '(3) Stasht Studio');
});

test('title count clears at 0', () => {
  assert.equal(titleWithCount('(4) Stasht Studio', 0), 'Stasht Studio');
  assert.equal(titleWithCount('Stasht Studio', 0), 'Stasht Studio');
});
