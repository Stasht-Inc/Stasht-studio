// tests/utils/leadRowUnreadCount.test.mjs — the Leads row's red dot shows its unread number (Chris 9 Dec 2026),
// counted like the sidebar's red count (unread messages + unread comments), so the rows add up to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isUnread, unreadDotLabel, unreadTotal } from '../../utils/leadInbox.ts';

test('messages and comments add up, as in the sidebar count', () => {
  assert.equal(unreadTotal({ unread_count: 2 }), 2);
  assert.equal(unreadTotal({ unread_count: 2, comment_unread_count: 1 }), 3);
  assert.equal(unreadTotal({ comment_unread_count: 1 }), 1);
});

test('nothing unread: 0 and no dot', () => {
  assert.equal(unreadTotal({}), 0);
  assert.equal(unreadTotal({ unread_count: 0, comment_unread_count: 0 }), 0);
  assert.equal(isUnread({ unread_count: 0 }), false);
});

test('a lead marked unread with "Read" arrives as 1 and shows 1', () => {
  assert.equal(unreadTotal({ unread_count: 1, marked_unread: true }), 1);
  assert.equal(isUnread({ unread_count: 1, marked_unread: true }), true);
});

test('the dot label stays short', () => {
  assert.equal(unreadDotLabel(1), '1');
  assert.equal(unreadDotLabel(99), '99');
  assert.equal(unreadDotLabel(100), '99+');
});

test('the screenshot case: one conversation with 2 unread shows 2, matching the sidebar', () => {
  const rows = [{ unread_count: 2 }, { unread_count: 0 }, { unread_count: 0 }];
  assert.equal(rows.filter(isUnread).length, 1);
  assert.equal(rows.reduce((n, l) => n + unreadTotal(l), 0), 2);
});
