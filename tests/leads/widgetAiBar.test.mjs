// tests/leads/widgetAiBar.test.mjs — the website chat AI bar's visibility and button (Chris 17 Dec 2026: the owner
// couldn't join a chat a teammate was handling).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetAiBarVisible, widgetAiBarAction } from '../../utils/widgetAiBar.ts';

const teammate = { user_id: 2, name: 'Lindsay', is_me: false };
const me = { user_id: 1, name: 'Chris', is_me: true };

test('a teammate handling the chat: Join, with the AI on or off', () => {
  for (const ai_enabled of [true, false]) {
    const s = { ai_enabled, handled_by: teammate };
    assert.equal(widgetAiBarVisible(s), true);
    assert.equal(widgetAiBarAction(s), 'join');
    assert.equal(widgetAiBarAction(s, true), 'join', 'text/email last does not hide Join');
  }
});

test('existing states are unchanged', () => {
  assert.equal(widgetAiBarAction({ ai_enabled: true, handled_by: null }), 'take-over');
  assert.equal(widgetAiBarAction({ ai_enabled: true, handled_by: null }, true), null);
  assert.equal(widgetAiBarAction({ ai_enabled: true, handled_by: null, handoff_waiting: true }), 'hand-back');
  assert.equal(widgetAiBarAction({ ai_enabled: true, handled_by: me }), 'hand-back');
});

test('the AI off: hidden unless a teammate handles the chat or a flow waits', () => {
  assert.equal(widgetAiBarVisible({ ai_enabled: false, handled_by: null }), false);
  assert.equal(widgetAiBarVisible({ ai_enabled: false, handled_by: me }), false);
  assert.equal(widgetAiBarVisible({ ai_enabled: false, handled_by: null, handoff_waiting: true }), true);
  assert.equal(widgetAiBarVisible(null), false);
  assert.equal(widgetAiBarVisible({ ai_enabled: true, handled_by: null }), true);
});
