// tests/utils/new-conversation-signal.test.mjs — a new chat or lead alert plays a sound once and shows a count in the tab
// title. newLeadAlertIds picks only unread, lead-type alerts not seen before; titleWithCount adds/replaces/clears "(n) ".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newLeadAlertIds, titleWithCount, LEAD_ALERT_TYPES, isUnreadLeadAlert, alertSoundFor, PERSON_REQUEST_TYPE, newPersonAlertIds, claimRing, RUNG_ALERTS_KEY } from '../../utils/newConversationSignal.js';

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), data };
}

const noWait = () => Promise.resolve();

test('one ring per alert across tabs: the first tab claims it, the others stay quiet', async () => {
  const shared = memoryStorage();
  assert.equal(await claimRing(shared, ['7'], { token: 'A', now: 1000, sleep: noWait }), true, 'tab A rings');
  assert.equal(await claimRing(shared, ['7'], { token: 'B', now: 2000, sleep: noWait }), false, 'tab B, same alert: quiet');
  assert.equal(await claimRing(shared, ['8'], { token: 'B', now: 3000, sleep: noWait }), true, 'a new alert rings again');
  assert.equal(await claimRing(shared, [], { token: 'A', sleep: noWait }), false);
  assert.equal(await claimRing(null, ['9']), true, 'no storage: every tab rings, as before');
  assert.equal(await claimRing(shared, ['7'], { token: 'C', now: 1000 + 25 * 60 * 60 * 1000, sleep: noWait }), true, 'forgotten after a day');
  shared.setItem(RUNG_ALERTS_KEY, 'garbage');
  assert.equal(await claimRing(shared, ['10'], { token: 'A', now: 5000, sleep: noWait }), true, 'a broken entry is replaced');
});

test('two tabs polling at the same moment: exactly one rings', async () => {
  const shared = memoryStorage();
  // Both read before either writes, then both write, then both read back after the settle delay.
  let release;
  const gate = new Promise((r) => { release = r; });
  const a = claimRing(shared, ['42'], { token: 'A', now: 1000, sleep: () => gate });
  const b = claimRing(shared, ['42'], { token: 'B', now: 1000, sleep: () => gate });
  release();
  const results = await Promise.all([a, b]);
  assert.equal(results.filter(Boolean).length, 1, JSON.stringify(results));
});

test('newPersonAlertIds picks only new unread person alerts', () => {
  const list = [{ id: 1, type: 'lead_reply', is_read: false }, { id: 2, type: 'lead_person_request', is_read: false }, { id: 3, type: 'lead_person_request', is_read: true }];
  assert.deepEqual(newPersonAlertIds(new Set(), list), ['2']);
  assert.deepEqual(newPersonAlertIds(new Set(['2']), list), []);
});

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
