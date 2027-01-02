// tests/widget/business-hours-only.test.mjs — "Business hours only" (Chris 10 Dec 2026): the builder's
// theme.hours_only switch value, and the heartbeat reply that drives Studio's "Off hours" pill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoursOnlyFromTheme, hoursOnlyToSave } from '../../components/widgets/widgetHelpers.ts';
import {
  NOT_OFF_HOURS, getOffHours, offHoursFromHeartbeat, offHoursTitle, setOffHours, subscribeOffHours,
} from '../../utils/offHours.ts';

test('theme.hours_only is off unless the theme says true', () => {
  assert.equal(hoursOnlyFromTheme({ primary_color: null, hours_only: true }), true);
  for (const t of [undefined, null, {}, { hours_only: false }, { hours_only: 'true' }, { hours_only: 1 }, 'x']) {
    assert.equal(hoursOnlyFromTheme(t), false, JSON.stringify(t));
  }
});

test('hours_only is saved only while the widget has business hours', () => {
  assert.equal(hoursOnlyToSave(true, true), true);
  assert.equal(hoursOnlyToSave(true, false), false);
  assert.equal(hoursOnlyToSave(false, true), false);
  assert.equal(hoursOnlyToSave(false, false), false);
});

test('closed dates alone keep the switch (they show everyone offline that day)', () => {
  assert.equal(hoursOnlyToSave(false, true, true), true);
  assert.equal(hoursOnlyToSave(false, false, true), false);
  assert.equal(hoursOnlyToSave(false, true, false), false);
});

test('heartbeat reply: off hours with back_at, raw or wrapped by apiRequest', () => {
  const body = { success: true, online_for_seconds: 90, off_hours: true, back_at: '7:00 AM EST today' };
  const want = { offHours: true, backAt: '7:00 AM EST today' };
  assert.deepEqual(offHoursFromHeartbeat(body), want);
  assert.deepEqual(offHoursFromHeartbeat({ success: true, data: body }), want);
});

test('heartbeat reply: back_at null/blank is unknown; open hours and old servers are not off hours', () => {
  assert.deepEqual(offHoursFromHeartbeat({ success: true, off_hours: true, back_at: null }), { offHours: true, backAt: null });
  assert.deepEqual(offHoursFromHeartbeat({ success: true, off_hours: true, back_at: '  ' }), { offHours: true, backAt: null });
  assert.deepEqual(offHoursFromHeartbeat({ success: true, data: { success: true, off_hours: false, back_at: null } }), NOT_OFF_HOURS);
  assert.deepEqual(offHoursFromHeartbeat({ success: true, data: { success: true, online_for_seconds: 90 } }), NOT_OFF_HOURS);
  for (const r of [undefined, null, 'ok', [], { success: true, data: null }, { off_hours: 'yes' }]) {
    assert.deepEqual(offHoursFromHeartbeat(r), NOT_OFF_HOURS, JSON.stringify(r));
  }
});

test('pill title names the opening time when known', () => {
  assert.equal(offHoursTitle('7:00 AM EST today'), 'Off hours — back at 7:00 AM EST today');
  assert.equal(offHoursTitle(null), 'Off hours');
});

test('store notifies only on a change', () => {
  let calls = 0;
  const off = subscribeOffHours(() => { calls += 1; });
  setOffHours({ offHours: true, backAt: '9:00 AM' });
  setOffHours({ offHours: true, backAt: '9:00 AM' });
  assert.equal(calls, 1);
  assert.deepEqual(getOffHours(), { offHours: true, backAt: '9:00 AM' });
  setOffHours(NOT_OFF_HOURS);
  assert.equal(calls, 2);
  off();
  setOffHours({ offHours: true, backAt: null });
  assert.equal(calls, 2);
  setOffHours(NOT_OFF_HOURS);
});
