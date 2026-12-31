// tests/utils/widgetListOrder.test.mjs — Node >= 22.18 (type stripping).
// Chris, "Stasht plan to 3 January": Front Desk widgets list = live first (most recently seen at the top),
// then paused, then drafts — an older live widget no longer sits under a new draft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderWidgets, widgetActivityTime } from '../../utils/widgetListOrder.ts';

const w = (id, status, created_at, seen = []) => ({ id, status, created_at, installs: seen.map((s) => ({ last_seen_at: s })) });

test('live first, then paused, then drafts', () => {
  const list = [
    w('draft-new', 'draft', '2026-12-30T00:00:00Z'),
    w('paused', 'paused', '2026-12-20T00:00:00Z'),
    w('live-old', 'live', '2026-01-01T00:00:00Z', ['2026-12-31T08:00:00Z']),
  ];
  assert.deepEqual(orderWidgets(list).map((x) => x.id), ['live-old', 'paused', 'draft-new']);
});

test('live widgets: most recently seen at the top, never-seen falls back to created date', () => {
  const list = [
    w('seen-yesterday', 'live', '2026-01-01T00:00:00Z', ['2026-12-30T00:00:00Z']),
    w('never-seen', 'live', '2026-12-29T00:00:00Z'),
    w('seen-now', 'live', '2025-06-01T00:00:00Z', ['2026-11-01T00:00:00Z', '2026-12-31T10:00:00Z']),
  ];
  assert.deepEqual(orderWidgets(list).map((x) => x.id), ['seen-now', 'seen-yesterday', 'never-seen']);
});

test('activity uses the latest sighting whatever the installs order; bad dates count as none', () => {
  assert.equal(widgetActivityTime(w('a', 'live', '2026-01-01T00:00:00Z', ['2026-02-01T00:00:00Z', '2026-03-01T00:00:00Z'])), Date.parse('2026-03-01T00:00:00Z'));
  assert.equal(widgetActivityTime(w('b', 'live', '2026-01-01T00:00:00Z', [null, 'nope'])), Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(widgetActivityTime({ status: 'draft' }), 0);
});

test('drafts and paused: newer first; unknown status last; input not mutated', () => {
  const list = [
    w('d-old', 'draft', '2026-01-01T00:00:00Z'),
    w('odd', 'archived', '2026-12-31T00:00:00Z'),
    w('d-new', 'draft', '2026-12-01T00:00:00Z'),
  ];
  const copy = [...list];
  assert.deepEqual(orderWidgets(list).map((x) => x.id), ['d-new', 'd-old', 'odd']);
  assert.deepEqual(list, copy);
});
