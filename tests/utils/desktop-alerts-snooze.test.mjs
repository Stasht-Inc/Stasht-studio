// tests/utils/desktop-alerts-snooze.test.mjs — desktop alerts are offered until someone turns them on: "Not now" (the Leads
// bar or the bell toast) hides the offer for 7 days, per user per browser. Storage that is blocked or holds rubbish never
// throws and never counts as snoozed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snoozeKey, isSnoozed, snooze } from '../../utils/desktopAlertsSnooze.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 30, 12, 0, 0);

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}
const blocked = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
  removeItem() { throw new Error('SecurityError'); },
};

test('the key is per user and is not the old one-time "asked" key', () => {
  assert.equal(snoozeKey(708), 'stasht_desktop_alerts_snooze_708');
  assert.notEqual(snoozeKey('708'), snoozeKey('959'));
  assert.notEqual(snoozeKey(708), 'stasht_desktop_alerts_asked_708');
});

test('snooze sets an expiry 7 days ahead by default', () => {
  const s = memory();
  const until = snooze(s, 708, NOW);
  assert.equal(until, NOW + 7 * DAY);
  assert.equal(JSON.parse(s.getItem(snoozeKey(708))).until, NOW + 7 * DAY);
});

test('a custom number of days is honoured', () => {
  const s = memory();
  assert.equal(snooze(s, 708, NOW, 2), NOW + 2 * DAY);
});

test('snoozed before the expiry, not snoozed at or after it', () => {
  const s = memory();
  snooze(s, 708, NOW);
  assert.equal(isSnoozed(s, 708, NOW), true);
  assert.equal(isSnoozed(s, 708, NOW + 7 * DAY - 1), true);
  assert.equal(isSnoozed(s, 708, NOW + 7 * DAY), false);
  assert.equal(isSnoozed(s, 708, NOW + 30 * DAY), false);
});

test('one user snoozing does not snooze another', () => {
  const s = memory();
  snooze(s, 708, NOW);
  assert.equal(isSnoozed(s, 959, NOW), false);
});

test('nothing stored = not snoozed; the old "asked" flag is ignored (they get the offer again)', () => {
  const s = memory();
  s.setItem('stasht_desktop_alerts_asked_708', '1');
  assert.equal(isSnoozed(s, 708, NOW), false);
});

test('bad JSON or a bad shape = not snoozed, never throws', () => {
  for (const raw of ['{not json', '1', 'null', '"x"', '{}', '{"until":"soon"}', '[]']) {
    const s = memory();
    s.setItem(snoozeKey(708), raw);
    assert.equal(isSnoozed(s, 708, NOW), false, raw);
  }
});

test('blocked storage: not snoozed and snooze never throws', () => {
  assert.equal(isSnoozed(blocked, 708, NOW), false);
  assert.doesNotThrow(() => snooze(blocked, 708, NOW));
  assert.equal(isSnoozed(null, 708, NOW), false);
  assert.doesNotThrow(() => snooze(undefined, 708, NOW));
});

test('no user = never snoozed and nothing written', () => {
  const s = memory();
  snooze(s, null, NOW);
  assert.equal(s.m.size, 0);
  assert.equal(isSnoozed(s, null, NOW), false);
  assert.equal(isSnoozed(s, '', NOW), false);
});
