// tests/widget/widget-greeting-once.test.mjs — the greeting card pops up by itself only in the visitor's first browser
// session (Chris, 17 Dec 2026): greetingFirstSession() over the frame's localStorage + sessionStorage, and the embed's
// use of it (dismissed by ×, by opening the chat, and never throwing when storage is blocked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { greetingFirstSession, greetingSeenKey, greetingSessionKey, chatStorageKey } from '../../public/widget-core.js';

const W = 'w_abcdefghij';
const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};
const blocked = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };

test('first session: shows, and keeps showing on reloads / other pages of that session', () => {
  const local = store();
  const session = store();
  assert.equal(greetingFirstSession(W, local, session, 1), true);
  assert.equal(session.getItem(greetingSessionKey(W)), '1');
  assert.equal(local.getItem(greetingSeenKey(W)), '1');
  assert.equal(greetingFirstSession(W, local, session, 2), true);
});

test('a later browser session (same localStorage, fresh sessionStorage) never pops it', () => {
  const local = store();
  greetingFirstSession(W, local, store());
  assert.equal(greetingFirstSession(W, local, store()), false);
  assert.equal(greetingFirstSession(W, local, store()), false);
});

test('per widget: another widget on another site is its own first session', () => {
  const local = store();
  greetingFirstSession(W, local, store());
  assert.equal(greetingFirstSession('w_zzzzzzzzzz', local, store()), true);
});

test('a visitor with a saved conversation already knows the chat is there', () => {
  const local = store();
  local.setItem(chatStorageKey(W), JSON.stringify({ token: 't', updatedAt: 1 }));
  assert.equal(greetingFirstSession(W, local, store()), false);
  assert.notEqual(local.getItem(greetingSeenKey(W)), null);
});

test('storage blocked or missing: as a first visit (today), never throws', () => {
  assert.equal(greetingFirstSession(W, blocked, blocked), true);
  assert.equal(greetingFirstSession(W, null, null), true);
  assert.equal(greetingFirstSession(W, blocked, blocked), true);
});

test('the embed: guarded namespace use, × and opening the chat both remember the dismissal for the session', () => {
  const src = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(src, /typeof core\.greetingFirstSession !== 'function'/);
  assert.match(src, /core\.greetingFirstSession\(widgetId, chatStore, session\)/);
  const open = src.slice(src.indexOf('function openPanel()'), src.indexOf('function closePanel()'));
  assert.match(open, /rememberCalloutDismissed\(\)/);
  const dismiss = src.slice(src.indexOf('function dismissCallout('), src.indexOf('function dismissCallout(') + 300);
  assert.match(dismiss, /rememberCalloutDismissed\(\)/);
  assert.doesNotMatch(src, /import \{[^}]*greetingFirstSession/);
});
