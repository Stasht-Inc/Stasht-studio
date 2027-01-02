// tests/widget/closed-dates.test.mjs — "Closed dates" in Business hours (Chris, 2 Jan 2027): each date is closed all day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOSED_DATES_MAX, CLOSED_NAME_MAX, closedDatesFromApi, closedDatesProblem, closedDatesToApi, daysInMonth, isClosedDateValue, monthDayOf, newClosedDate, nextOccurrence, todayIn, withMonthDay,
} from '../../components/widgets/widgetHelpers.ts';

test('a closed date is a real YYYY-MM-DD date', () => {
  assert.equal(isClosedDateValue('2027-01-01'), true);
  assert.equal(isClosedDateValue('2028-02-29'), true);
  for (const v of ['', '2027-02-30', '2027-13-01', '1/1/2027', '2027-1-1', 'tomorrow']) assert.equal(isClosedDateValue(v), false, v);
});

test('the API list becomes rows by date; unusable entries and older APIs give none', () => {
  assert.deepEqual(closedDatesFromApi([
    { date: '2027-01-01', name: "New Year's Day" }, { date: '2026-12-25', name: null }, { date: 'nope' }, null, 'x',
  ]), [{ date: '2026-12-25', name: '', yearly: false }, { date: '2027-01-01', name: "New Year's Day", yearly: false }]);
  for (const raw of [undefined, null, {}, 'x']) assert.deepEqual(closedDatesFromApi(raw), []);
});

test('saving keeps rows with a date, trims names and sends one per date', () => {
  assert.deepEqual(closedDatesToApi([
    { date: '2027-01-01', name: "  New Year's   Day " }, { date: '', name: 'half-filled' }, { date: '2026-12-25', name: '  ' },
    { date: '2027-01-01', name: 'again' },
  ]), [{ date: '2026-12-25', name: null, yearly: false }, { date: '2027-01-01', name: "New Year's Day", yearly: false }]);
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

// ---- Every year (Chris, 2 Jan 2027) ----

test('a new row is Every year; saved rows keep what they had (absent = one-off)', () => {
  assert.deepEqual(newClosedDate(), { date: '', name: '', yearly: true });
  assert.deepEqual(closedDatesFromApi([
    { date: '2026-12-25', name: 'Christmas Day', yearly: true }, { date: '2027-03-01', name: null }, { date: '2027-04-01', name: null, yearly: false },
    { date: '2027-05-01', name: null, yearly: 'yes' },
  ]), [
    { date: '2026-12-25', name: 'Christmas Day', yearly: true }, { date: '2027-03-01', name: '', yearly: false },
    { date: '2027-04-01', name: '', yearly: false }, { date: '2027-05-01', name: '', yearly: false },
  ]);
});

test('saving sends yearly; two yearlies on the same day collapse, a one-off beside a yearly stays', () => {
  assert.deepEqual(closedDatesToApi([
    { date: '2027-12-25', name: 'Staff party', yearly: false },
    { date: '2026-12-25', name: 'Christmas', yearly: true },
    { date: '2025-12-25', name: 'Again', yearly: true },
    { date: '2027-01-01', name: '' }, // an older row without yearly: one-off
  ]), [
    { date: '2025-12-25', name: 'Again', yearly: true },
    { date: '2027-01-01', name: null, yearly: false },
    { date: '2027-12-25', name: 'Staff party', yearly: false },
  ]); // (yearly first)
});

test('problems: two yearlies on one month and day are a duplicate; a one-off and a yearly are not', () => {
  assert.equal(closedDatesProblem([{ date: '2026-12-25', name: '', yearly: true }, { date: '2026-12-25', name: '', yearly: false }]), null);
  assert.match(closedDatesProblem([{ date: '2026-12-25', name: '', yearly: true }, { date: '2030-12-25', name: '', yearly: true }]), /only be listed once/);
  assert.equal(closedDatesProblem([{ date: '2026-12-25', name: '', yearly: false }, { date: '2030-12-25', name: '', yearly: false }]), null);
});

test('an Every year row picks a day and a month, no year', () => {
  assert.deepEqual(monthDayOf('2026-12-25'), { month: '12', day: '25' });
  assert.deepEqual(monthDayOf('2027-12-00'), { month: '12', day: '' });
  assert.deepEqual(monthDayOf(''), { month: '', day: '' });
  assert.equal(daysInMonth('02'), 29);
  assert.equal(daysInMonth('04'), 30);
  assert.equal(daysInMonth('12'), 31);
  // A new row: this year; half-picked is "00" (not a real date, so saving asks for one).
  assert.equal(withMonthDay('', 'month', '12', '2027-01-02'), '2027-12-00');
  assert.equal(isClosedDateValue('2027-12-00'), false);
  assert.match(closedDatesProblem([{ date: '2027-12-00', name: '', yearly: true }]), /Choose a date/);
  assert.equal(withMonthDay('2027-12-00', 'day', '25', '2027-01-02'), '2027-12-25');
  assert.equal(withMonthDay('', 'day', '25', '2027-01-02'), '2027-00-25');
  // The stored year is kept.
  assert.equal(withMonthDay('2026-12-25', 'month', '01', '2027-01-02'), '2026-01-25');
  // The day is clamped to the month; 29 Feb moves to a leap year so the date stays real.
  assert.equal(withMonthDay('2027-01-31', 'month', '04', '2027-01-02'), '2027-04-30');
  assert.equal(withMonthDay('2027-01-31', 'month', '02', '2027-01-02'), '2028-02-29');
  assert.equal(withMonthDay('2027-02-10', 'day', '29', '2027-01-02'), '2028-02-29');
  assert.equal(isClosedDateValue(withMonthDay('2027-02-10', 'day', '29', '2027-01-02')), true);
});

test('unticking Every year on a past date moves it to its next month-day (today counts; 29 Feb to a leap year)', () => {
  assert.equal(nextOccurrence('2026-12-25', '2027-01-02'), '2027-12-25');
  assert.equal(nextOccurrence('2026-01-02', '2027-01-02'), '2027-01-02', 'today is upcoming');
  assert.equal(nextOccurrence('2026-03-15', '2027-01-02'), '2027-03-15');
  assert.equal(nextOccurrence('2024-02-29', '2027-01-02'), '2028-02-29');
  assert.equal(nextOccurrence('2024-02-29', '2028-03-01'), '2032-02-29');
  assert.equal(nextOccurrence('2027-06-01', '2027-01-02'), '2027-06-01', 'already upcoming: unchanged');
  assert.equal(nextOccurrence('', '2027-01-02'), '');
});

test('today in the widget timezone, else the browser', () => {
  const at = new Date('2027-01-02T03:30:00Z'); // 1 Jan 22:30 in Toronto, 2 Jan 09:00 in Kolkata
  assert.equal(todayIn('America/Toronto', at), '2027-01-01');
  assert.equal(todayIn('Asia/Kolkata', at), '2027-01-02');
  assert.match(todayIn('', at), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(todayIn('Mars/Olympus', at), /^\d{4}-\d{2}-\d{2}$/);
});

test('order: Every year rows first by month and day (not their hidden year), then one-off rows by date', () => {
  const rows = closedDatesFromApi([
    { date: '2027-02-15', name: 'one-off Feb', yearly: false },
    { date: '2026-12-25', name: 'Christmas', yearly: true },
    { date: '2027-01-01', name: "New Year's", yearly: true },
    { date: '2025-07-01', name: 'Canada Day', yearly: true },
    { date: '2027-01-20', name: 'one-off Jan', yearly: false },
  ]);
  assert.deepEqual(rows.map((r) => r.name), ["New Year's", 'Canada Day', 'Christmas', 'one-off Jan', 'one-off Feb']);
  assert.deepEqual(closedDatesToApi(rows).map((r) => r.date), ['2027-01-01', '2025-07-01', '2026-12-25', '2027-01-20', '2027-02-15']);
});
