// tests/leads/bulkDelete.test.mjs — bulk Delete on the Leads Closed tab (Chris 2 Jan 2027: "In closed, we should have
// the option to delete"). Closed tab only, only when a chosen lead may be deleted; the confirmation and the toast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deletableChosen, showBulkDelete, bulkDeleteCopy, bulkDeleteResult } from '../../components/leads/bulkDelete.ts';

const leads = [{ id: 1, can_delete: true }, { id: 2, can_delete: false }, { id: 3, can_delete: true }, { id: 4 }];

test('only chosen leads that may be deleted count', () => {
  assert.deepEqual(deletableChosen(leads, new Set([1, 2, 3, 4])), [1, 3]);
  assert.deepEqual(deletableChosen(leads, new Set([2, 4])), []);
  assert.deepEqual(deletableChosen(leads, new Set([99])), [], 'a chosen id no longer on the page');
});

test('the button shows on the Closed tab only, when at least one chosen lead may be deleted', () => {
  assert.equal(showBulkDelete(true, leads, new Set([1])), true);
  assert.equal(showBulkDelete(true, leads, new Set([2, 3])), true, 'one deletable is enough');
  assert.equal(showBulkDelete(true, leads, new Set([2, 4])), false, 'none may be deleted');
  assert.equal(showBulkDelete(true, leads, new Set()), false);
  assert.equal(showBulkDelete(false, leads, new Set([1, 3])), false, 'never on the Open tab');
});

test('the confirmation text', () => {
  assert.deepEqual(bulkDeleteCopy(2), {
    title: 'Delete 2 conversations?',
    body: 'This permanently removes them and everything in their conversations. This can’t be undone.',
  });
  assert.equal(bulkDeleteCopy(1).title, 'Delete 1 conversation?');
  assert.match(bulkDeleteCopy(1).body, /can’t be undone/);
});

test('the toast after', () => {
  assert.deepEqual(bulkDeleteResult(2, 0), { ok: true, message: '2 deleted' });
  assert.deepEqual(bulkDeleteResult(2, 3), { ok: true, message: '2 deleted · 3 skipped — you can’t delete these' });
  assert.deepEqual(bulkDeleteResult(1, 1), { ok: true, message: '1 deleted · 1 skipped — you can’t delete that one' });
  assert.deepEqual(bulkDeleteResult(0, 2), { ok: false, message: 'You can’t delete these' });
});
