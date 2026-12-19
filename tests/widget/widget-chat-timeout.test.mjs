// tests/widget/widget-chat-timeout.test.mjs — idle website chats end (Chris, 11 Nov 2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chatTimeoutMs, chatIdleExpired, goneOutcome, sharedScreenIdle, SHARED_SCREEN_MAX_MINUTES, CHAT_TIMEOUT_DEFAULT_MINUTES, CHAT_TIMEOUT_OPTIONS, CHAT_ENDED_TEXT, START_NEW_CHAT,
} from '../../public/widget-core.js';

const MIN = 60 * 1000;

test('the timeout comes from the widget config, 30 minutes by default', () => {
  assert.equal(CHAT_TIMEOUT_DEFAULT_MINUTES, 30);
  assert.deepEqual(CHAT_TIMEOUT_OPTIONS, [2, 5, 15, 30, 60, 240, 1440]);
  assert.equal(chatTimeoutMs({ chat_timeout_minutes: 2 }), 2 * MIN);
  assert.equal(chatTimeoutMs({ chat_timeout_minutes: 240 }), 240 * MIN);
  assert.equal(chatTimeoutMs({ chat_timeout_minutes: 15 }), 15 * MIN);
  assert.equal(chatTimeoutMs({}), 30 * MIN); // an older API sends none
  assert.equal(chatTimeoutMs(null), 30 * MIN);
  assert.equal(chatTimeoutMs({ chat_timeout_minutes: 7 }), 30 * MIN); // not one of the choices
});

test('a chat is expired only once it has been quiet for longer than the timeout', () => {
  const now = 10_000 * MIN;
  const timeoutMs = 30 * MIN;
  assert.equal(chatIdleExpired({ lastActivityAt: now - 29 * MIN, timeoutMs, now }), false);
  assert.equal(chatIdleExpired({ lastActivityAt: now - 31 * MIN, timeoutMs, now }), true);
  assert.equal(chatIdleExpired({ lastActivityAt: 0, timeoutMs, now }), false); // nothing known yet
  assert.equal(chatIdleExpired({ lastActivityAt: now - 31 * MIN, timeoutMs: 240 * MIN, now }), false);
  assert.equal(chatIdleExpired(), false);
});

test('a gone chat shows the ended line only while open in front of the visitor; otherwise a fresh start', () => {
  assert.equal(goneOutcome({ open: true, phase: 'chat', messageCount: 3 }), 'ended');
  assert.equal(goneOutcome({ open: false, phase: 'chat', messageCount: 3 }), 'fresh'); // closed: next open is the form
  assert.equal(goneOutcome({ open: true, phase: 'form', messageCount: 0 }), 'fresh');
  assert.equal(goneOutcome({ open: true, phase: 'chat', messageCount: 0 }), 'fresh');
  assert.equal(goneOutcome(), 'fresh');
  assert.equal(CHAT_ENDED_TEXT, 'This chat has ended.');
  assert.equal(START_NEW_CHAT, 'Start a new one');
});

test('kiosk reset: a 2 or 5 minute timeout clears an untouched screen; longer ones never do (staging K-04)', () => {
  const now = 10_000 * MIN;
  assert.equal(SHARED_SCREEN_MAX_MINUTES, 5);
  const kiosk = { chat_timeout_minutes: 2 };
  assert.equal(sharedScreenIdle({ config: kiosk, lastTouchAt: now - 3 * MIN, now }), true);
  assert.equal(sharedScreenIdle({ config: kiosk, lastTouchAt: now - 1 * MIN, now }), false);
  // A message coming or going counts as activity, even with no touch.
  assert.equal(sharedScreenIdle({ config: kiosk, lastTouchAt: now - 9 * MIN, lastActivityAt: now - 1 * MIN, now }), false);
  assert.equal(sharedScreenIdle({ config: { chat_timeout_minutes: 5 }, lastTouchAt: now - 6 * MIN, now }), true);
  // Home visitors keep their chat: 15 minutes and up, unknown or missing settings never reset.
  for (const m of [15, 30, 60, 240, 1440, 7, undefined]) {
    assert.equal(sharedScreenIdle({ config: { chat_timeout_minutes: m }, lastTouchAt: now - 2000 * MIN, now }), false, String(m));
  }
  assert.equal(sharedScreenIdle({ config: kiosk, lastTouchAt: 0, now }), false);
  assert.equal(sharedScreenIdle(), false);
});
