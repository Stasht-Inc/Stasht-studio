// tests/widget/closed-dates.test.mjs — "Closed dates" in Business hours (Chris, 2 Jan 2027): each date is closed all day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSED_DATES_MAX, CLOSED_NAME_MAX, closedDatesFromApi, closedDatesProblem, closedDatesToApi, isClosedDateValue,
} from '../../components/widgets/widgetHelpers.ts';

test('a closed date is a real YYYY-MM-DD date', () => {
  assert.equal(isClosedDateValue('2027-01-01'), true);
  assert.equal(isClosedDateValue('2028-02-29'), true);
  for (const v of ['', '2027-02-30', '2027-13-01', '1/1/2027', '2027-1-1', 'tomorrow']) assert.equal(isClosedDateValue(v), false, v);
});

test('the API list becomes rows by date; unusable entries and older APIs give none', () => {
  assert.deepEqual(closedDatesFromApi([
    { date: '2027-01-01', name: "New Year's Day" }, { date: '2026-12-25', name: null }, { date: 'nope' }, null, 'x',
  ]), [{ date: '2026-12-25', name: '' }, { date: '2027-01-01', name: "New Year's Day" }]);
  for (const raw of [undefined, null, {}, 'x']) assert.deepEqual(closedDatesFromApi(raw), []);
});

test('saving keeps rows with a date, trims names and sends one per date', () => {
  assert.deepEqual(closedDatesToApi([
    { date: '2027-01-01', name: "  New Year's   Day " }, { date: '', name: 'half-filled' }, { date: '2026-12-25', name: '  ' },
    { date: '2027-01-01', name: 'again' },
  ]), [{ date: '2026-12-25', name: null }, { date: '2027-01-01', name: "New Year's Day" }]);
  assert.deepEqual(closedDatesToApi([]), []);
});

test('problems: a missing date, a date twice, a long name, too many', () => {
  assert.equal(closedDatesProblem([]), null);
  assert.equal(closedDatesProblem([{ date: '2027-01-01', name: "New Year's Day" }]), null);
  assert.match(closedDatesProblem([{ date: '', name: 'x' }]), /Choose a date/);
  assert.match(closedDatesProblem([{ date: '2027-01-01', name: '' }, { date: '2027-01-01', name: '' }]), /only be listed once/);
  assert.match(closedDatesProblem([{ date: '2027-01-01', name: 'x'.repeat(CLOSED_NAME_MAX + 1) }]), /up to 60 characters/);
  const many = Array.from({ length: CLOSED_DATES_MAX + 1 }, (_, i) => ({ date: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`, name: '' }));
  assert.match(closedDatesProblem(many), /up to 60 closed dates/);
});
