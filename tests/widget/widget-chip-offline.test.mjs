// tests/widget/widget-chip-offline.test.mjs — Chip shown offline with a red dot when he can't answer (Chris 17 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assistantFace, assistantFrom, chatAssistantOffline, withTeamOnline } from '../../public/widget-core.js';

const base = { agent_name: 'Chip', theme: { logo_url: 'https://cdn.example.com/chip.png' }, team_online: [] };

test('online: the face is shown and not offline', () => {
  assert.deepEqual(assistantFace({ ...base, assistant_online: true }), { name: 'Chip', avatarUrl: 'https://cdn.example.com/chip.png', offline: false });
});

test('the widget-wide limit or no credits (assistant_offline): shown, offline', () => {
  const face = assistantFace({ ...base, assistant_online: false, assistant_offline: true });
  assert.equal(face.offline, true);
  assert.equal(face.name, 'Chip');
  // assistantFrom (what an older embed reads) still hides him: never green while he can't answer.
  assert.equal(assistantFrom({ ...base, assistant_online: false, assistant_offline: true }), null);
});

test("this chat's daily limit (from a chat response) turns an online Chip offline", () => {
  assert.equal(assistantFace({ ...base, assistant_online: true }, true).offline, true);
  assert.equal(assistantFace({ ...base, assistant_online: true }, false).offline, false);
});

test('the AI off: no face, whatever a chat response said', () => {
  assert.equal(assistantFace({ ...base, assistant_online: false }), null);
  assert.equal(assistantFace({ ...base, assistant_online: false }, true), null);
  assert.equal(assistantFace(null), null);
});

test('chat responses: true / false when the API says, null when it does not', () => {
  assert.equal(chatAssistantOffline({ assistant_offline: true }), true);
  assert.equal(chatAssistantOffline({ assistant_offline: false }), false);
  assert.equal(chatAssistantOffline({ messages: [] }), null);
  assert.equal(chatAssistantOffline(null), null);
});

test('the team refresh carries assistant_offline', () => {
  const next = withTeamOnline({ ...base, assistant_online: true }, { team_online: [], assistant_online: false, assistant_offline: true });
  assert.equal(next.assistant_online, false);
  assert.equal(next.assistant_offline, true);
  const back = withTeamOnline(next, { team_online: [], assistant_online: true });
  assert.equal(back.assistant_offline, false);
});
