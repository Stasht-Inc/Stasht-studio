// tests/leads/askUsReport.test.mjs — the Leads Report's "Ask us" section (Chris, 11 Dec 2026): reading the
// GET /storeels/report/ask-us answer, the summary tiles, the surface rows and the empty state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAskReport, isAskReportEmpty, askReportTiles, activeAskSurfaces, formatAskRate, ASK_REPORT_EMPTY_TEXT,
} from '../../components/widgets/askUsReport.ts';

const sample = {
  success: true,
  totals: { card_views: 120, taps: 9, tap_rate: 0.075, ask_leads: 3, launcher_leads: 11 },
  products: [
    { id: 7, name: 'White Oak Plank', views: 80, taps: 6, leads: 2 },
    { id: 8, name: '  ', views: 40, taps: 3, leads: 1 },
    { id: 0, name: 'bad row', views: 1, taps: 1, leads: 1 },
  ],
  surfaces: [
    { surface: 'site', views: 100, taps: 8, leads: 3 },
    { surface: 'newsletter', views: 20, taps: 1, leads: 0 },
  ],
};

test('normalizeAskReport: reads totals, products and all four surfaces in a fixed order', () => {
  const r = normalizeAskReport(sample);
  assert.deepEqual(r.totals, { card_views: 120, taps: 9, tap_rate: 0.075, ask_leads: 3, launcher_leads: 11 });
  assert.deepEqual(r.products, [
    { id: 7, name: 'White Oak Plank', views: 80, taps: 6, leads: 2 },
    { id: 8, name: 'Product #8', views: 40, taps: 3, leads: 1 },
  ], 'a blank name falls back, a bad id is dropped');
  assert.deepEqual(r.surfaces.map((s) => [s.label, s.views, s.taps, s.leads]), [
    ['Storeel', 0, 0, 0], ['Newsletter', 20, 1, 0], ['Website', 100, 8, 3], ['Preview', 0, 0, 0],
  ]);
  assert.deepEqual(normalizeAskReport({ data: sample }).totals, r.totals, 'a wrapped `data` answer works too');
});

test('normalizeAskReport: not a report → null; junk numbers → 0; no views → no tap rate', () => {
  assert.equal(normalizeAskReport(null), null);
  assert.equal(normalizeAskReport({ success: false, message: 'Forbidden.' }), null);
  const r = normalizeAskReport({ totals: { card_views: 'x', taps: -2, tap_rate: 0.5, ask_leads: null } });
  assert.deepEqual(r.totals, { card_views: 0, taps: 0, tap_rate: null, ask_leads: 0, launcher_leads: 0 });
  assert.deepEqual(r.products, []);
  assert.equal(r.surfaces.length, 4);
  assert.equal(normalizeAskReport({ totals: { card_views: 4, taps: 1 } }).totals.tap_rate, 0.25, 'computed when missing');
});

test('isAskReportEmpty + the empty text', () => {
  assert.equal(isAskReportEmpty(null), true);
  assert.equal(isAskReportEmpty(normalizeAskReport({ totals: {} })), true);
  assert.equal(isAskReportEmpty(normalizeAskReport({ totals: { launcher_leads: 1 } })), false, 'a chat-button lead is activity');
  assert.equal(isAskReportEmpty(normalizeAskReport(sample)), false);
  assert.equal(ASK_REPORT_EMPTY_TEXT, 'No Ask us activity in this date range.');
});

test('askReportTiles: four short labels with hints; tap rate as a percent', () => {
  const tiles = askReportTiles(normalizeAskReport(sample).totals);
  assert.deepEqual(tiles.map((t) => [t.label, t.value]), [
    ['Card views', '120'], ['Taps', '9 (8%)'], ['Ask us leads', '3'], ['Chat leads', '11'],
  ]);
  for (const t of tiles) {
    assert.ok(t.label.split(' ').length <= 3, t.label);
    assert.ok(t.hint.length > 10);
  }
  assert.equal(askReportTiles(normalizeAskReport({ totals: {} }).totals)[1].value, '0 (—)');
});

test('activeAskSurfaces / formatAskRate', () => {
  assert.deepEqual(activeAskSurfaces(normalizeAskReport(sample)).map((s) => s.surface), ['newsletter', 'site']);
  assert.deepEqual(activeAskSurfaces(null), []);
  assert.equal(formatAskRate(0.5), '50%');
  assert.equal(formatAskRate(null), '—');
  assert.equal(formatAskRate(NaN), '—');
});
