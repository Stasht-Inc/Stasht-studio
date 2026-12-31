// tests/utils/planChangePreview.test.mjs
// Imports the TypeScript source directly — needs Node >= 22.18 (built-in type stripping).
//
// Billing fix of 31 Dec 2026: a Teams subscriber picking Business is charged only the prorated difference now, and a
// downgrade charges nothing until the period ends. The payment screen's Pay button shows what the web API's preview says
// is charged today; a first plan keeps the plan price, and no preview (failed) keeps it too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PREVIEW_FRESH_MS, dueTodayChanged, dueTodayLabel, previewIsStale, prorationDateOf, startsOnLabel } from '../../utils/planChangePreview.ts';

test('an upgrade shows the prorated amount and sends its proration time back', () => {
  const preview = { success: true, change: 'upgrade', amount_due: 10.1, currency: 'USD', proration_date: 1798700000 };
  assert.equal(dueTodayLabel(preview), '10.10');
  assert.equal(prorationDateOf(preview), 1798700000);
  assert.equal(startsOnLabel(preview), null);
});

test('a downgrade shows nothing due today and when it starts', () => {
  const preview = { success: true, change: 'downgrade', amount_due: 0, starts_at: '2027-01-31T12:00:00+00:00', proration_date: null };
  assert.equal(dueTodayLabel(preview), '0.00');
  assert.equal(startsOnLabel(preview), 'Jan 31, 2027');
  assert.equal(prorationDateOf(preview), undefined);
});

test('a first plan, a failed preview or a refused one keeps the plan price', () => {
  assert.equal(dueTodayLabel({ success: true, change: 'new', amount_due: 29 }), null);
  assert.equal(dueTodayLabel(null), null);
  assert.equal(dueTodayLabel({ success: false, code: 'already_on_plan' }), null);
  assert.equal(dueTodayLabel({ success: true, change: 'upgrade', amount_due: 'x' }), null);
  assert.equal(prorationDateOf({ success: true, change: 'new', proration_date: 1 }), undefined);
  assert.equal(startsOnLabel({ success: true, change: 'downgrade', starts_at: 'not a date' }), null);
});

test('a preview is asked again before paying once it is close to the API\'s one-hour limit', () => {
  const now = 1_800_000_000_000;
  assert.equal(PREVIEW_FRESH_MS < 60 * 60 * 1000, true);
  assert.equal(previewIsStale(now - 10 * 60 * 1000, now), false);
  assert.equal(previewIsStale(now - 56 * 60 * 1000, now), true);
  assert.equal(previewIsStale(null, now), true);
});

test('a fresh preview with another amount must go back on the Pay button first', () => {
  const shown = { success: true, change: 'upgrade', amount_due: 10.13 };
  assert.equal(dueTodayChanged(shown, { success: true, change: 'upgrade', amount_due: 10.13 }), false);
  assert.equal(dueTodayChanged(shown, { success: true, change: 'upgrade', amount_due: 10.12 }), true);
  assert.equal(dueTodayChanged(shown, null), true);
});
