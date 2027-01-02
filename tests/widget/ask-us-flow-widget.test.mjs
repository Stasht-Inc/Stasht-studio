// tests/widget/ask-us-flow-widget.test.mjs — Ask us as an editable flow (2 Jan 2027) in the live widget: the Product card
// step in an Ask us flow's walk (shown, then on by itself), and …/flow/start carrying the tapped product.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';

const config = (steps, askDetails = 'never') => ({ ask_flows: [{ id: 7, pages: ['/*'], ask_details: askDetails, steps }] });
const product = { id: 'p1', type: 'product', prompt: '', next: 'next', options: [] };
const buttons = { id: 'b1', type: 'buttons', prompt: 'Happy to help. What are you inquiring about?', next: 'next', options: [
  { id: 'b1-g', label: 'General question', next: 'q1' }, { id: 'b1-q', label: 'Quotation', next: 'next' }] };
const question = { id: 'q1', type: 'visitor_question', prompt: 'What would you like to know?', next: 'end', options: [], continue_label: 'Send to a rep', segment_id: 'g' };

test('an Ask us flow keeps its Product card step, message and all', () => {
  const flow = core.askFlowFor('/shop/oak', config([{ ...product, prompt: 'Here it is:' }, buttons, question]));
  assert.ok(flow);
  assert.deepEqual([flow.steps[0].type, flow.steps[0].prompt], ['product', 'Here it is:']);
});

test('the walk shows the Product card and moves on to the question', () => {
  const flow = core.askFlowFor('/', config([product, buttons, question]));
  const walk = core.pageFlowWalk(flow.steps, flow.steps[0].id, { chatAtAi: true, noForm: true });
  assert.deepEqual(walk.shown.map((s) => s.type), ['product', 'buttons']);
  assert.equal(walk.waiting.id, 'b1');
  assert.equal(walk.details, false);
  // General question: on to the Visitor question, no form (no contact form: 'never').
  const after = core.pageFlowAfterAnswer(flow.steps, walk.waiting, ['b1-g'], { chatAtAi: true, noForm: true });
  assert.equal(after.question.id, 'q1');
});

test('a Product card step shows as a flowProduct message (the embed puts the tapped product\'s cards on it)', () => {
  const m = core.pageFlowStepMessage(product, -1000, 7);
  assert.deepEqual([m.from, m.body, m.flowProduct, m.flowStep], ['team', '', true, undefined]);
  assert.equal(core.pageFlowStepMessage(buttons, -1001, 7).flowProduct, undefined);
});

test('…/flow/start and …/flow/reply carry the tapped product and where it was tapped', () => {
  const body = core.flowStartBody({ flowId: 7, answers: [], turns: [{ from: 'visitor', body: 'Is it in stock?' }], ask: { productId: 42, surface: 'newsletter' } });
  assert.deepEqual([body.product_id, body.ask_surface], [42, 'newsletter']);
  const none = core.flowReplyBody({ flowId: 7, turns: [{ from: 'visitor', body: 'Hi' }], ask: { productId: 42, surface: 'bogus' } });
  assert.equal(none.ask_surface, undefined);
});

test('{product} in a step: the tapped product, else "this product"', () => {
  assert.equal(core.fillProduct('What would you like to know about the {product}?', '4x8 White Oak'), 'What would you like to know about the 4x8 White Oak?');
  assert.equal(core.fillProduct('What would you like to know about the {product}?', null), 'What would you like to know about this product?');
  const q = { id: 'q1', type: 'visitor_question', prompt: 'About the {product}?', next: 'end', options: [], continue_label: 'Send to a rep' };
  assert.equal(core.pageFlowStepMessage(q, -1, 7, '4x8 Walnut').body, 'About the 4x8 Walnut?');
});

test('an Ask us flow\'s questions go to …/flow/reply (no lead), and their turns go with the handoff\'s form', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(embed, /const starts = !s\.ask && /);
  assert.match(embed, /s\.askTurns = \[/);
  assert.match(embed, /ask_turns: core\.askTurnsFrom\(s\.askTurns/);
  assert.match(embed, /pageFlowStepMessage\(step, s\.nextId--, s\.flow\.id, s\.ask\?\.name \|\| null\)/);
});

test('the embed sends the tap with …/flow/start, gives Product card messages the tap\'s cards, and a tapped variant becomes the product', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(embed, /startAskSession\(askFlow, \{ productId: product\.id, name, surface, opener, cards \}\)/);
  assert.match(embed, /m\.flowProduct/);
  assert.match(embed, /turn\?\.flowProduct/);
});
