import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../public/widget-core.js';

test('only a never flow with no typed message yet starts a conversation', () => {
  assert.equal(core.flowStartsConversation({ askDetails: 'never' }, { turns: [{ from: 'ai', body: 'Hi' }] }), true);
  assert.equal(core.flowStartsConversation({ askDetails: 'never' }, { turns: [{ from: 'visitor', body: 'x' }] }), false);
  assert.equal(core.flowStartsConversation({ askDetails: 'after' }, { turns: [] }), false);
  assert.equal(core.flowStartsConversation({ askDetails: 'pricing' }, { turns: [] }), false);
});

test('flow start url, body and outcome', () => {
  assert.equal(core.flowStartUrl('https://api.x/api/react', 'w 1'), 'https://api.x/api/react/widgets/w%201/flow/start');
  const opts = { flowId: 7, answers: [], turns: [{ from: 'visitor', body: 'hi' }], path: '/', hostOrigin: 'https://shop.test' };
  assert.deepEqual(core.flowStartBody(opts), core.flowReplyBody(opts));
  assert.deepEqual(core.flowStartOutcome(200, { success: true, data: { conversation_token: 't' } }), { kind: 'started', data: { conversation_token: 't' } });
  assert.equal(core.flowStartOutcome(429, null).kind, 'busy');
  assert.equal(core.flowStartOutcome(500, null).kind, 'failed');
});

test('chat details body drops empty fields', () => {
  assert.deepEqual(core.chatDetailsBody({ token: 't', fields: { name: 'Ann', mobile: '', email: 'a@b.c' } }),
    { conversation_token: 't', name: 'Ann', email: 'a@b.c' });
  assert.equal(core.chatDetailsUrl('https://api.x/api/react', 'w'), 'https://api.x/api/react/widgets/w/chat/details');
});

test('the in-chat details form keeps only the contact fields (no message box)', () => {
  const all = [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile', required: true },
    { key: 'email', label: 'Email', required: false }, { key: 'company', label: 'Company', required: false },
    { key: 'message', label: 'Message', required: true },
  ];
  assert.deepEqual(core.chatDetailsFields(all).map((f) => f.key), ['name', 'mobile', 'email', 'company']);
  assert.deepEqual(core.chatDetailsFields(null), []);
});

test('details_needed from a chat response: true, false, or null when absent', () => {
  assert.equal(core.detailsNeededFrom({ details_needed: true }), true);
  assert.equal(core.detailsNeededFrom({ details_needed: false }), false);
  assert.equal(core.detailsNeededFrom({}), null);
  assert.equal(core.detailsNeededFrom(null), null);
  assert.equal(core.detailsNeededFrom({ details_needed: 'yes' }), null);
});
