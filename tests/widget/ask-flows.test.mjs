// Front Desk "From: Ask us button" (Chris, 29 Dec 2026): widget-core's helpers for flows that start from Ask us… on a
// product card. The config's ask_flows are page flows that only an Ask us tap starts; the tapped product goes along.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../public/widget-core.js';

const { askFlowsFrom, askFlowFor, pageFlowFor, ALL_PAGES, askFlowOpenerMessage, askFlowStartedText, askFlowSeed, pageFlowSubmitFields, flowReplyBody } = core;

const radio = { id: 'q', type: 'radio', prompt: 'Room?', next: 'next', options: [{ id: 'k', label: 'Kitchen', next: 'next' }] };
const ai = { id: 'a', type: 'ai', prompt: '', next: 'end', options: [] };
const flow = (id, pages, ask = 'after') => ({ id, pages, ask_details: ask, steps: [radio, ai] });

test('askFlowsFrom reads ask_flows like page_flows; an older API has none', () => {
  assert.equal(ALL_PAGES, '/*');
  assert.deepEqual(askFlowsFrom({}), []);
  assert.deepEqual(askFlowsFrom({ page_flows: [flow(1, ['/'])] }), [], 'page_flows are never Ask us flows');
  const list = askFlowsFrom({ ask_flows: [flow(2, ['/shop'], 'pricing'), flow(0, ['/x'])] });
  assert.deepEqual(list.map((f) => [f.id, f.askDetails]), [[2, 'pricing']]);
});

test('askFlowFor: a specific page wins over /*; launcher flows never match a tap and vice versa', () => {
  const config = { page_flows: [flow(1, ['/shop'])], ask_flows: [flow(9, ['/*']), flow(3, ['/shop', '/deals/*'])] };
  assert.equal(askFlowFor('/shop', config).id, 3);
  assert.equal(askFlowFor('/SHOP/', config).id, 3, 'case and trailing slash ignored, as pathMatchesAny');
  assert.equal(askFlowFor('/deals/oak', config).id, 3);
  assert.equal(askFlowFor('/about', config).id, 9, 'all pages');
  assert.equal(askFlowFor('/', config).id, 9, 'all pages includes the home page');
  assert.equal(askFlowFor('/about', { ask_flows: [flow(3, ['/shop'])] }), null);
  assert.equal(pageFlowFor('/about', config), null, 'the launcher never takes an Ask us flow');
  assert.equal(pageFlowFor('/shop', config).id, 1);
});

test('the opener bubble, the started text and the seed', () => {
  const m = askFlowOpenerMessage('I want to know more about Oak.', -5);
  assert.deepEqual([m.id, m.from, m.body, m.isAi], [-5, 'visitor', 'I want to know more about Oak.', false]);
  assert.equal(askFlowStartedText('4x8 White Oak'), 'Asked about 4x8 White Oak');
  assert.equal(askFlowStartedText(''), '');
  assert.deepEqual(askFlowSeed([ai], [], 'I want to know more about Oak.'), { from: 'visitor', body: 'I want to know more about Oak.' });
  assert.deepEqual(askFlowSeed([radio, ai], [{ step_id: 'q', option_ids: ['k'] }], 'I want…'), { from: 'visitor', body: 'Kitchen' });
  assert.equal(askFlowSeed([ai], [], ''), null);
});

test('submit and flow-reply bodies carry the product only for an Ask us flow', () => {
  assert.deepEqual(pageFlowSubmitFields({ flowId: 4, answers: [], path: '/shop' }), { flow_id: 4, flow_answers: [], page_path: '/shop' });
  assert.deepEqual(pageFlowSubmitFields({ flowId: 4, answers: [], path: '/shop', ask: { productId: 77, surface: 'site' } }),
    { flow_id: 4, flow_answers: [], page_path: '/shop', product_id: 77, ask_surface: 'site' });
  const turns = [{ from: 'visitor', body: 'Hi' }];
  assert.equal(flowReplyBody({ flowId: 4, turns, ask: { productId: 77, surface: 'site' } }).product_id, 77);
  assert.equal('product_id' in flowReplyBody({ flowId: 4, turns }), false);
});

test('S5 (final review): Ask first writes the opener into the message box only when it is empty or holds an earlier opener', () => {
  const OAK = 'I want to know more about Oak.';
  const ASH = 'I want to know more about Ash.';
  assert.equal(core.askFlowMessage('', OAK, ''), OAK);
  assert.equal(core.askFlowMessage('   ', OAK, ''), OAK);
  assert.equal(core.askFlowMessage('Do you deliver to Brampton?', OAK, ''), 'Do you deliver to Brampton?', 'a typed message is kept');
  assert.equal(core.askFlowMessage('Do you deliver to Brampton?', OAK, ASH), 'Do you deliver to Brampton?');
  assert.equal(core.askFlowMessage(ASH, OAK, ASH), OAK, "an earlier tap's opener is replaced");
  assert.equal(core.askFlowMessage(undefined, OAK, undefined), OAK);
});
