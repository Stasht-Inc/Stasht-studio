// Chris 29 Nov 2026: a Storeel sent to a Single person goes on to that person's conversation in Leads (the API answers
// the lead's id, storeel-send `lead_id`). Bulk sends and an older API (no lead_id) stay where they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPEN_LEAD_EVENT, leadToOpen, requestOpenLead } from '../../components/storeel/lib/openLead.ts';

test('a Single person send opens its lead', () => {
  assert.equal(leadToOpen({ lead_id: 2700 }), 2700);
});

test('bulk sends, an older API and nonsense open nothing', () => {
  for (const s of [{ lead_id: null }, {}, null, undefined, { lead_id: 0 }, { lead_id: -3 }, { lead_id: 1.5 }, { lead_id: 'abc' }]) {
    assert.equal(leadToOpen(s), null, JSON.stringify(s));
  }
});

test('requestOpenLead asks App by event with the id', () => {
  const seen = [];
  const prev = globalThis.window;
  const target = new EventTarget();
  globalThis.window = target;
  try {
    target.addEventListener(OPEN_LEAD_EVENT, (e) => seen.push(e.detail));
    requestOpenLead(334);
  } finally {
    globalThis.window = prev;
  }
  assert.deepEqual(seen, [{ leadId: 334 }]);
});
