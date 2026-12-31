// tests/widget/flow-pricing.test.mjs — a page flow's details "Only for pricing" (Chris, 28 Dec 2026; spec
// handoff-20261114/flow-pricing-details-spec-20261228.md). ask_details 'pricing': the questions as Ask after answers, a
// free chat at the AI step (POST …/flow/reply), Ask us…'s inline form on a pricing ask or a hand-over; the builder's third
// choice; the Studio preview's mirror (test-chat/flow-reply). 'first' / 'after' and Ask us… are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import * as ask from '../../components/widgets/preview/askConversation.ts';
import {
  askDetailsOf, normalizeFlow, withPageFields, contactSlot, maxContactSlot, withContactSlot, contactSummary, contactBefore, mainOrder,
  arrangeMain, withAskDetails, ASK_DETAILS_CHOICES, ASK_PRICING_LABEL, CONTACT_ID, newFlow, newStep,
} from '../../components/widgets/flows/flowModel.ts';
import {
  openPricing, openAskAfter, answer, needsFlowReply, withFlowReply, withPricingForm, withDetails, needsAi, pageFlowFields,
} from '../../components/widgets/preview/previewChat.ts';

const radio = (id, opts, next = 'next', extra = {}) => ({
  id, type: 'radio', prompt: `${id}?`, next, options: opts.map(([oid, n = 'next']) => ({ id: oid, label: oid.toUpperCase(), next: n })), ...extra,
});
const step = (id, type, next = 'next', extra = {}) => ({ id, type, prompt: `${id}!`, next, options: [], ...extra });
const flow = (id, pages, steps, ask_details = 'pricing') => ({ id, pages, ask_details, steps });

// ---- widget-core: parsing and the walk --------------------------------------------------------------------------------

test("pageFlowsFrom keeps 'pricing'; its Contact details marker is dropped; unknown values are still 'first'", () => {
  const steps = [radio('r1', [['o1'], ['o2']], 'next', { details_after: true }), step('ai', 'ai')];
  const [f] = core.pageFlowsFrom({ page_flows: [flow(14, ['/'], steps)] });
  assert.equal(f.askDetails, 'pricing');
  assert.equal(f.steps.some((s) => 'details_after' in s), false);
  // 'after' keeps its marker and 'first' / anything else behave as before.
  assert.equal(core.pageFlowsFrom({ page_flows: [flow(1, ['/'], steps, 'after')] })[0].steps[0].details_after, true);
  assert.equal(core.pageFlowsFrom({ page_flows: [flow(2, ['/'], steps, 'PRICING')] })[0].askDetails, 'first');
  assert.equal(core.pageFlowAsksLater(f), true);
  assert.equal(core.pageFlowAsksLater({ askDetails: 'after' }), true);
  assert.equal(core.pageFlowAsksLater({ askDetails: 'first' }), false);
  assert.equal(core.pageFlowAsksLater(null), false);
});

test('pageFlowWalk chatAtAi: an AI step is the chat (no form); a handoff or the end still asks for details', () => {
  const steps = [radio('q', [['explore'], ['ask', 'h']]), step('ai', 'ai'), step('h', 'handoff', 'end')];
  const toAi = core.pageFlowAfterAnswer(steps, steps[0], ['explore'], { chatAtAi: true });
  assert.deepEqual(toAi, { shown: [], waiting: null, details: false, ai: steps[1] });
  const toHandoff = core.pageFlowAfterAnswer(steps, steps[0], ['ask'], { chatAtAi: true });
  assert.deepEqual(toHandoff, { shown: [], waiting: null, details: true });
  assert.deepEqual(core.pageFlowWalk(steps, null, { chatAtAi: true }), { shown: [], waiting: null, details: true });
  // A flow opening with its AI step goes straight to the chat; message steps before it show first.
  assert.deepEqual(core.pageFlowWalk([step('ai', 'ai')], 'ai', { chatAtAi: true }).ai.id, 'ai');
  const hi = step('hi', 'message');
  assert.deepEqual(core.pageFlowWalk([hi, step('ai', 'ai')], 'hi', { chatAtAi: true }), { shown: [hi], waiting: null, details: false, ai: { ...step('ai', 'ai') } });
  // Without the option (Ask after answers) the walk is exactly as before.
  assert.deepEqual(core.pageFlowAfterAnswer(steps, steps[0], ['explore']), { shown: [], waiting: null, details: true });
  assert.deepEqual(core.pageFlowWalk(steps, 'ai'), { shown: [], waiting: null, details: true });
});

test('the pop-up resumes a pricing flow like Ask after answers; its handoff / end form hides the message box', () => {
  const f = { askDetails: 'pricing', steps: [radio('q1', [['a'], ['b']]), radio('q2', [['c']]), step('ai', 'ai')] };
  const mid = core.pageFlowCallout(f, { session: { answers: [{ step_id: 'q1', option_ids: ['a'] }], waitingId: 'q2', details: false } });
  assert.deepEqual([mid.title, mid.chips], ['q2?', []]);
  const done = core.pageFlowCallout(f, { session: { answers: [{}], waitingId: null, details: true } });
  assert.equal(done.title, core.PAGE_FLOW_DETAILS_PROMPT);
  assert.deepEqual(core.pageFlowFormFields([{ key: 'name', required: true }, { key: 'message', required: true }], 'pricing'), [{ key: 'name', required: true }]);
});

// ---- widget-core: …/flow/reply and /submit ----------------------------------------------------------------------------

test('flowReplyUrl and the pricing copy', () => {
  assert.equal(core.flowReplyUrl('https://studio.example/api/react', 'w_a b'), 'https://studio.example/api/react/widgets/w_a%20b/flow/reply');
  assert.equal(core.FLOW_PRICING_LEAD, 'Happy to get you pricing. Leave your email and phone and our team will send it to you.');
  assert.equal(core.FLOW_PRICING_PREFILL, 'Pricing request.');
});

test('flowReplyBody: flow_id, flow_answers (≤ 25), turns (≤ 16, the visitor last), page_path / host_origin when known', () => {
  const answers = Array.from({ length: 30 }, (_, i) => ({ step_id: `s${i}`, option_ids: ['o'] }));
  const turns = [{ from: 'visitor', body: ' How thick is it? ' }, { from: 'ai', body: '3/4".' }, { from: 'visitor', body: 'And the width?' }];
  const body = core.flowReplyBody({ flowId: 14, answers, turns, path: '/', hostOrigin: 'https://royalwood.example' });
  assert.deepEqual(Object.keys(body), ['flow_id', 'flow_answers', 'turns', 'page_path', 'host_origin']);
  assert.equal(body.flow_id, 14);
  assert.equal(body.flow_answers.length, 25);
  assert.deepEqual(body.turns, [{ from: 'visitor', body: 'How thick is it?' }, { from: 'ai', body: '3/4".' }, { from: 'visitor', body: 'And the width?' }]);
  assert.equal(body.page_path, '/');
  // No page / origin: the keys are left out.
  assert.deepEqual(core.flowReplyBody({ flowId: 3, turns: [{ from: 'visitor', body: 'hi' }] }), { flow_id: 3, flow_answers: [], turns: [{ from: 'visitor', body: 'hi' }] });
  // ≤ 16 turns: the first (the opening question) and the latest 15.
  const many = Array.from({ length: 21 }, (_, i) => ({ from: i % 2 ? 'ai' : 'visitor', body: `t${i}` }));
  const cut = core.flowReplyBody({ flowId: 3, turns: many }).turns;
  assert.equal(cut.length, 16);
  assert.deepEqual([cut[0].body, cut[1].body, cut[15].body], ['t0', 't6', 't20']);
  // Nothing to ask: no flow, no turns, or the AI spoke last.
  assert.equal(core.flowReplyBody({ flowId: 0, turns }), null);
  assert.equal(core.flowReplyBody({ flowId: '14', turns }), null);
  assert.equal(core.flowReplyBody({ flowId: 14, turns: [] }), null);
  assert.equal(core.flowReplyBody({ flowId: 14, turns: [{ from: 'visitor', body: 'a' }, { from: 'ai', body: 'b' }] }), null);
});

test('flowReplyOutcome: an answer with its cards, a pricing ask, busy, else a person', () => {
  const ok = (data) => [200, { success: true, data }];
  const answer = core.flowReplyOutcome(...ok({
    handover: false, intent: null, reply: ' We stock it in 3 widths. ', team_closed: false,
    products: [{ title: 'White Oak 4″', url: 'https://royalwood.example/p/1', image: 'https://cdn.example/1.jpg', sku: 'WO-4', price: '$12', spec: '4″' },
      { title: 'No page', url: 'javascript:alert(1)' }],
  }));
  assert.equal(answer.kind, 'answer');
  assert.equal(answer.reply, 'We stock it in 3 widths.');
  assert.deepEqual(answer.products.map((p) => [p.title, p.url, p.sku, p.price]), [['White Oak 4″', 'https://royalwood.example/p/1', 'WO-4', '$12']]);
  assert.deepEqual(core.flowReplyOutcome(...ok({ handover: false, reply: 'Yes.' })).products, []);
  assert.deepEqual(core.flowReplyOutcome(...ok({ handover: true, intent: 'quote', reply: null, team_closed: true })), { kind: 'quote', teamClosed: true });
  assert.deepEqual(core.flowReplyOutcome(...ok({ handover: true, intent: 'handover', reply: null, team_closed: false })), { kind: 'handover', teamClosed: false });
  assert.deepEqual(core.flowReplyOutcome(...ok({ handover: false, reply: '   ' })), { kind: 'handover', teamClosed: false });
  assert.deepEqual(core.flowReplyOutcome(429, null), { kind: 'busy' });
  for (const status of [0, 404, 422, 500]) assert.deepEqual(core.flowReplyOutcome(status, { success: false }), { kind: 'handover', teamClosed: false });
  assert.deepEqual(core.flowReplyOutcome(200, { success: false, data: { reply: 'x' } }), { kind: 'handover', teamClosed: false });
});

test('flowPricingFormFor: Ask us…s Quotation form with "Pricing request.", or its hand-over form', () => {
  assert.deepEqual(core.flowPricingFormFor('quote'), {
    kind: 'quote', intent: 'quote', prefill: 'Pricing request.', placeholder: 'How many, and when do you need it?', button: 'Send request',
  });
  assert.deepEqual(core.flowPricingFormFor('rep', { question: ' Can you match a quote from another shop? ' }), core.askFormFor('rep', { question: 'Can you match a quote from another shop?' }));
  assert.equal(core.flowPricingFormFor('rep').prefill, '');
});

test('flowAskSubmitFields: ask_intent + ask_turns (≤ 20), never a product', () => {
  const turns = Array.from({ length: 25 }, (_, i) => ({ from: i % 2 ? 'ai' : 'visitor', body: `t${i}` }));
  const f = core.flowAskSubmitFields({ intent: 'quote', turns });
  assert.deepEqual(Object.keys(f), ['ask_intent', 'ask_turns']);
  assert.equal(f.ask_intent, 'quote');
  assert.equal(f.ask_turns.length, 20);
  assert.equal(core.flowAskSubmitFields({ intent: 'handover', turns: [] }).ask_intent, 'handover');
  assert.deepEqual(core.flowAskSubmitFields({ intent: 'general', turns }), {});
  assert.deepEqual(core.flowAskSubmitFields(), {});
  // With the page flow's keys, as the embed sends them: no product_id anywhere.
  const sent = { ...core.pageFlowSubmitFields({ flowId: 14, answers: [{ step_id: 'q', option_ids: ['ask'] }], path: '/' }), ...core.flowAskSubmitFields({ intent: 'quote', turns: turns.slice(0, 3) }) };
  assert.deepEqual(Object.keys(sent).sort(), ['ask_intent', 'ask_turns', 'flow_answers', 'flow_id', 'page_path']);
});

test('flowReplySeed: the last flow answer as the first visitor turn; none when the AI step opens the flow', () => {
  const steps = [radio('q', [['explore'], ['ask']]), { ...radio('c', [['a'], ['b'], ['c']]), type: 'checkbox' }, step('t', 'text'), step('ai', 'ai')];
  assert.deepEqual(core.flowReplySeed(steps, [{ step_id: 'q', option_ids: ['explore'] }]), { from: 'visitor', body: 'EXPLORE' });
  assert.deepEqual(core.flowReplySeed(steps, [{ step_id: 'q', option_ids: ['ask'] }, { step_id: 'c', option_ids: ['c', 'a'] }]), { from: 'visitor', body: 'A, C' });
  assert.deepEqual(core.flowReplySeed(steps, [{ step_id: 't', text: ' Hardwood for a deck ' }]), { from: 'visitor', body: 'Hardwood for a deck' });
  assert.equal(core.flowReplySeed(steps, []), null);
  assert.equal(core.flowReplySeed(steps, null), null);
  assert.equal(core.flowReplySeed(steps, [{ step_id: 'gone', option_ids: ['x'] }]), null);
  assert.equal(core.flowReplySeed(steps, [{ step_id: 'q', option_ids: [] }]), null);
  // It leads …/flow/reply's turns; /submit's ask_turns never carry it.
  const seed = core.flowReplySeed(steps, [{ step_id: 'q', option_ids: ['explore'] }]);
  assert.deepEqual(core.flowReplyBody({ flowId: 14, turns: [seed] }).turns, [{ from: 'visitor', body: 'EXPLORE' }]);
});

test('flowChatOpener: a choice gets an opening question (products / general); typed text or nothing → null', () => {
  const steps = [
    { id: 'q', type: 'radio', prompt: 'Q', options: [{ id: 'explore', label: 'Explore products' }, { id: 'ask', label: 'Ask a question' }] },
    { id: 't', type: 'text', prompt: 'T', options: [] },
  ];
  assert.equal(core.flowChatOpener(steps, [{ step_id: 'q', option_ids: ['explore'] }]), core.FLOW_OPENER_PRODUCTS);
  assert.equal(core.flowChatOpener(steps, [{ step_id: 'q', option_ids: ['ask'] }]), core.FLOW_OPENER_GENERAL);
  assert.equal(core.flowChatOpener(steps, [{ step_id: 't', text: 'Cedar' }]), null);
  assert.equal(core.flowChatOpener(steps, []), null);
  assert.equal(core.flowChatOpener(steps, [{ step_id: 'gone', option_ids: ['x'] }]), null);
  assert.equal(core.FLOW_OPENER_PRODUCTS, ask.FLOW_OPENER_PRODUCTS);
  assert.equal(core.FLOW_OPENER_GENERAL, ask.FLOW_OPENER_GENERAL);
});

test('the embed reaches the pricing helpers through core., never as named imports, and keeps Ask us… intact', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  const importBlock = embed.slice(0, embed.indexOf("from './widget-core.js'"));
  for (const name of ['flowReplyUrl', 'flowReplyBody', 'flowReplyOutcome', 'flowPricingFormFor', 'flowAskSubmitFields', 'FLOW_PRICING_LEAD', 'pageFlowAsksLater', 'flowReplySeed']) {
    assert.equal(importBlock.includes(name), false, `${name} must not be a named import`);
  }
  // The chat at the AI step only with the helpers present (a cached older widget-core.js never says 'pricing' anyway).
  assert.match(embed, /const chats = \(flow\.askDetails === 'pricing' \|\| flow\.askDetails === 'never'\) && typeof core\.flowReplyUrl === 'function';/);
  // /submit: the flow's keys plus ask_intent / ask_turns from the pricing chat's form; Ask us…'s own keys unchanged.
  assert.match(embed, /core\.flowAskSubmitFields\(\{ intent: flowForm\.intent, turns: flowChat\.turns \}\)/);
  assert.match(embed, /core\.askIntentSubmitFields\(\{\s*productId: askConvo\.product\.id/);
  // The chat starts at once after answers (flowChatStart from advanceSession): the seed leads the turns, typing shows.
  assert.match(embed, /stick = true;\n\s*flowChatStart\(s\);/);
  assert.match(embed, /typeof core\.flowReplySeed === 'function' \? core\.flowReplySeed\(s\.flow\.steps, s\.answers\) : null/);
  assert.match(embed, /const turns = c\.seed \? \[c\.seed, \.\.\.c\.turns\] : c\.turns;/);
});

// ---- Studio preview mirror ---------------------------------------------------------------------------------------------

test('the preview mirror agrees with widget-core', () => {
  assert.equal(ask.FLOW_PRICING_LEAD, core.FLOW_PRICING_LEAD);
  assert.equal(ask.FLOW_PRICING_PREFILL, core.FLOW_PRICING_PREFILL);
  for (const kind of ['quote', 'rep']) {
    for (const question of ['', ' How much for 400 sq ft? ', 'x'.repeat(400)]) assert.deepEqual(ask.flowPricingFormFor(kind, { question }), core.flowPricingFormFor(kind, { question }));
  }
  const cases = [
    [200, { success: true, data: { handover: false, reply: 'Hi', products: [{ title: 'A', url: 'https://x.example/a', image: 'http://no.example/i.jpg', sku: 'S', spec: null, price: '$1' }] } }],
    [200, { success: true, data: { handover: true, intent: 'quote', team_closed: true } }],
    [200, { success: true, data: { handover: true, intent: 'handover' } }],
    [429, null], [404, { success: false }], [0, null],
  ];
  for (const [status, body] of cases) {
    const live = core.flowReplyOutcome(status, body);
    const mirror = ask.flowReplyOutcome(status, body);
    if (live.kind === 'answer') {
      assert.equal(mirror.kind, 'answer');
      assert.equal(mirror.reply, live.reply);
      assert.deepEqual(mirror.products.map((p) => [p.title, p.url, p.image, p.sku, p.price]), live.products.map((p) => [p.title, p.url, p.image, p.sku, p.price]));
    } else assert.deepEqual(mirror, live);
  }
});

test('flowConfirmationText: no product name; first thing when the team is closed', () => {
  assert.equal(ask.flowConfirmationText('quote', { name: 'Jordan Lee', business: 'Royal Wood' }),
    'Thanks Jordan. The team at Royal Wood has your request and will come back with pricing shortly. Anything else in the meantime?');
  assert.equal(ask.flowConfirmationText('rep', { teamClosed: true }),
    'Thanks. A representative has your question and will be in touch first thing. Anything else in the meantime?');
});

// ---- Builder model -----------------------------------------------------------------------------------------------------

const pageFlow = (extra = {}) => ({ ...newFlow('Home'), page_url: 'https://royalwood.example/', ...extra });

test("askDetailsOf / normalizeFlow / withPageFields keep 'pricing'", () => {
  const f = pageFlow({ ask_details: 'pricing' });
  assert.equal(askDetailsOf(f), 'pricing');
  assert.equal(askDetailsOf({ ...f, ask_details: 'later' }), 'first');
  assert.equal(withPageFields(f, ['royalwood.example']).ask_details, 'pricing');
  const saved = normalizeFlow(f, ['royalwood.example']);
  assert.equal(saved.ask_details, 'pricing');
  assert.equal(saved.steps.some((s) => 'details_after' in s), false);
});

test('the Contact details card: its choices, summary and place for Only for pricing', () => {
  assert.equal(ASK_PRICING_LABEL, 'Only for pricing');
  assert.deepEqual(ASK_DETAILS_CHOICES.map((c) => [c.value, c.label]), [['first', 'Ask first'], ['after', 'Ask after answers'], ['pricing', 'Only for pricing']]);
  const f = pageFlow(); // radio, ai; 'after'
  const pricing = withAskDetails(f, 'pricing');
  assert.equal(pricing.ask_details, 'pricing');
  assert.equal(contactSummary(pricing), 'Name and mobile, only for pricing');
  assert.equal(contactSummary(f), 'Name and mobile');
  assert.equal(contactSummary({ ...f, ask_details: 'first' }), 'Name, mobile and message');
  // It sits right above the AI step (the lowest slot); a stale marker is ignored, and saving drops it.
  assert.equal(contactSlot(pricing), maxContactSlot(pricing));
  const marked = { ...pricing, steps: pricing.steps.map((s, i) => (i === 0 ? { ...s, details_after: true } : s)) };
  assert.equal(contactSlot(marked), maxContactSlot(marked));
  assert.equal(normalizeFlow(marked).ask_details, 'pricing');
  assert.equal(normalizeFlow(marked).steps.some((s) => 'details_after' in s), false);
  // Back to the others: Ask first at the top, Ask after answers at the lowest slot.
  assert.equal(withAskDetails(pricing, 'first').ask_details, 'first');
  assert.equal(contactSlot(withAskDetails(pricing, 'first')), 0);
  assert.equal(withAskDetails(pricing, 'after').ask_details, 'after');
  assert.equal(withAskDetails(f, 'after'), f, 'choosing what it is changes nothing');
  // A flow that opens with its AI step (no room above it) still takes the choice.
  const aiFirst = { ...pageFlow(), steps: [newStep('ai')] };
  assert.equal(withAskDetails(aiFirst, 'pricing').ask_details, 'pricing');
  assert.equal(withAskDetails(withAskDetails(aiFirst, 'pricing'), 'first').ask_details, 'first');
});

test('Only for pricing stays while steps are reordered around the card; dragging the card up places it again', () => {
  const r1 = { ...newStep('radio'), id: 'r1' };
  const t2 = { ...newStep('text'), id: 't2' };
  const ai = { ...newStep('ai'), id: 'ai3' };
  const f = withAskDetails({ ...pageFlow(), steps: [r1, t2, ai] }, 'pricing');
  assert.deepEqual(mainOrder(f), ['r1', 't2', CONTACT_ID, 'ai3']);
  const swapped = arrangeMain(f, ['t2', 'r1', CONTACT_ID, 'ai3']);
  assert.equal(swapped.ask_details, 'pricing');
  assert.equal(withContactSlot(f, maxContactSlot(f)).ask_details, 'pricing');
  const moved = arrangeMain(f, ['r1', CONTACT_ID, 't2', 'ai3']);
  assert.equal(moved.ask_details, 'after');
  assert.equal(moved.steps.find((s) => s.id === 'r1').details_after, true);
  assert.equal(arrangeMain(f, [CONTACT_ID, 'r1', 't2', 'ai3']).ask_details, 'first');
});

test('Test flow: no form before the AI step for Only for pricing; before a handoff and at the end, yes', () => {
  const r1 = { ...newStep('radio'), id: 'r1' };
  const ai = { ...newStep('ai'), id: 'ai2' };
  const h = { ...newStep('handoff'), id: 'h3' };
  const f = withAskDetails({ ...pageFlow(), steps: [r1, ai, h] }, 'pricing');
  assert.equal(contactBefore(f, 'r1'), false);
  assert.equal(contactBefore(f, 'ai2'), false);
  assert.equal(contactBefore(f, 'h3'), true);
  assert.equal(contactBefore(f, null), true);
  // Ask after answers: before the AI step, as before.
  assert.equal(contactBefore(withAskDetails(f, 'after'), 'ai2'), true);
});

// ---- Preview: the pricing flow's run -----------------------------------------------------------------------------------

const royal = () => {
  const q = { ...newStep('radio'), id: 'q', prompt: 'How can we help?', options: [{ id: 'explore', label: 'Explore products', next: 'next' }, { id: 'ask', label: 'Ask a question', next: 'next' }] };
  const ai = { ...newStep('ai'), id: 'ai', prompt: 'Private instruction' };
  return { id: 14, name: 'Home', trigger_instruction: '', is_enabled: true, trigger_pages: ['/'], ask_details: 'pricing', steps: [q, ai] };
};

test('preview: questions as Ask after answers, then the chat at the AI step: no form; a choice gets the opening question, no AI call', () => {
  let s = openPricing(royal());
  assert.deepEqual(s.items.map((i) => [i.kind, i.body]), [['agent', 'How can we help?']]);
  assert.equal(s.askAfter, true);
  s = answer(s, { optionIds: ['ask'] });
  assert.equal(s.details, undefined);
  assert.equal(s.askAfter, false);
  assert.deepEqual(s.pricingChat, { from: 2, waiting: false, form: null, teamClosed: false, seed: 'Ask a question' });
  assert.deepEqual(s.items.at(-1).body, ask.FLOW_OPENER_GENERAL);
  assert.deepEqual(s.flowAnswers, [{ step_id: 'q', option_ids: ['ask'] }]);
  assert.equal(needsAi(s), null, 'the AI step is not run through test-chat/reply');
  assert.equal(needsFlowReply(s, '/'), null, 'a choice: no AI call until the visitor types');
  assert.deepEqual(needsFlowReply(answer(s, { text: 'Do you deliver?' }), '/'), {
    flow_id: 14, flow_answers: [{ step_id: 'q', option_ids: ['ask'] }],
    turns: [{ from: 'visitor', body: 'Ask a question' }, { from: 'ai', body: ask.FLOW_OPENER_GENERAL }, { from: 'visitor', body: 'Do you deliver?' }], page_path: '/',
  });
  // Chris 29 Dec 2026: "Explore products" asks what products they're interested in, no product list.
  const explore = openPricing(royal(), null, ['explore']);
  assert.equal(explore.pricingChat.seed, 'Explore products');
  assert.equal(explore.items.at(-1).body, ask.FLOW_OPENER_PRODUCTS);
  assert.equal(needsFlowReply(explore), null);
  // A typed answer before the AI step still goes to the AI at once.
  const typedFlow = { ...royal(), steps: [{ ...newStep('text'), id: 't', prompt: 'What are you looking for?', next: 'next' }, royal().steps[1]] };
  const typed = answer(openPricing(typedFlow), { text: 'Cedar for a deck' });
  assert.equal(typed.pricingChat.waiting, true);
  assert.deepEqual(needsFlowReply(typed).turns, [{ from: 'visitor', body: 'Cedar for a deck' }]);
  // The AI step first in the flow: nothing to answer, it waits for the visitor.
  const aiFirst = openPricing({ ...royal(), steps: [royal().steps[1]] });
  assert.deepEqual(aiFirst.pricingChat, { from: 0, waiting: false, form: null, teamClosed: false, seed: null });
  assert.equal(needsFlowReply(aiFirst), null);
  assert.deepEqual(needsFlowReply(answer(aiFirst, { text: 'Hi' })).turns, [{ from: 'visitor', body: 'Hi' }]);
  // Ask after answers is unchanged: the form comes before the AI step.
  assert.equal(answer(openAskAfter({ ...royal(), ask_details: 'after' }), { optionIds: ['ask'] }).details, true);
});

test('preview: a typed message → test-chat/flow-reply; an answer, a pricing ask, a hand-over, the cap', () => {
  let s = answer(openPricing(royal()), { optionIds: ['ask'] });
  s = answer(s, { text: 'Do you have white oak?' });
  assert.equal(s.pricingChat.waiting, true);
  assert.deepEqual(needsFlowReply(s, '/').turns, [
    { from: 'visitor', body: 'Ask a question' }, { from: 'ai', body: ask.FLOW_OPENER_GENERAL }, { from: 'visitor', body: 'Do you have white oak?' },
  ]);
  assert.equal(answer(s, { text: 'again' }), s, 'one message at a time');
  const products = [{ title: 'White Oak 4″', url: 'https://royalwood.example/p/1', image: null }];
  s = withFlowReply(s, { kind: 'answer', reply: 'Yes, in 3 widths.', products });
  assert.deepEqual(s.items.at(-1), { id: s.items.at(-1).id, kind: 'agent', body: 'Yes, in 3 widths.', products });
  assert.equal(s.pricingChat.waiting, false);
  // The cap / throttle: a gray line, the chat goes on.
  s = withFlowReply(answer(s, { text: 'And maple?' }), { kind: 'busy' }, "You've used today's 30 test replies.");
  assert.deepEqual([s.items.at(-1).kind, s.items.at(-1).body, s.pricingChat.waiting], ['system', "You've used today's 30 test replies.", false]);
  // A pricing ask: the lead-in and the pricing form inside the thread; no more messages until it is sent.
  s = answer(s, { text: 'How much is it per sq ft?' });
  assert.deepEqual(needsFlowReply(s).turns.map((t) => t.from), ['visitor', 'ai', 'visitor', 'ai', 'visitor', 'visitor']);
  const quoted = withFlowReply(s, { kind: 'quote', teamClosed: false });
  assert.equal(quoted.items.at(-1).body, ask.FLOW_PRICING_LEAD);
  assert.deepEqual(quoted.pricingChat.form, ask.flowPricingFormFor('quote'));
  assert.equal(answer(quoted, { text: 'hello?' }), quoted);
  // A hand-over: its lead-in and the rep form with the question.
  const handed = withFlowReply(s, { kind: 'handover', teamClosed: true });
  assert.equal(handed.items.at(-1).body, ask.askHandoverText(true));
  assert.deepEqual(handed.pricingChat.form, ask.flowPricingFormFor('rep', { question: 'How much is it per sq ft?' }));
  assert.equal(handed.pricingChat.teamClosed, true);
});

test('preview: the form sent shows the chat, the form message (a hand-over question once) and the confirmation', () => {
  // A choice gets the opening question at once (no AI call), so the chat is ready for the visitor's message.
  const started = (f = royal()) => answer(openPricing(f), { optionIds: ['ask'] });
  let s = answer(started(), { text: 'Can you beat this price?' });
  s = withFlowReply(s, { kind: 'handover', teamClosed: false });
  const done = withPricingForm(s, 'Can you beat this price?', 'Thanks Jo. A representative has your question and will be in touch shortly. Anything else in the meantime?');
  assert.deepEqual(done.items.map((i) => [i.kind, i.body]), [
    ['agent', 'How can we help?'], ['visitor', 'Ask a question'], ['agent', 'What would you like to know?'],
    ['visitor', 'Can you beat this price?'], ['agent', ask.askHandoverText(false)],
    ['agent', 'Thanks Jo. A representative has your question and will be in touch shortly. Anything else in the meantime?'],
  ]);
  assert.equal(done.pricingChat, undefined);
  // Then it is the normal test chat: a typed message goes to test-chat/reply with the flow's answers as context.
  const next = answer(done, { text: 'Thanks!' });
  assert.deepEqual(needsAi(next).flow, { answers: [{ prompt: 'How can we help?', answer: 'Ask a question' }] });
  // A quote: the lead-in stays above the form's "Pricing request.".
  let q = withFlowReply(answer(started(), { text: 'Price?' }), { kind: 'quote', teamClosed: false });
  q = withPricingForm(q, 'Pricing request.', 'ok');
  assert.deepEqual(q.items.slice(3).map((i) => i.body), ['Price?', ask.FLOW_PRICING_LEAD, 'Pricing request.', 'ok']);
  // The first reply to a typed answer can hand over: the rep form is pre-filled with that answer.
  const typedFlow = { ...royal(), steps: [{ ...newStep('text'), id: 't', prompt: 'What are you looking for?', next: 'next' }, royal().steps[1]] };
  const handedAtOnce = withFlowReply(answer(openPricing(typedFlow), { text: 'Cedar for a deck' }), { kind: 'handover', teamClosed: false });
  assert.equal(handedAtOnce.pricingChat.form.prefill, 'Cedar for a deck');
});

test('preview: a pricing flow that reaches a handoff or the end asks for details exactly like Ask after answers', () => {
  const q = { ...newStep('radio'), id: 'q', options: [{ id: 'a', label: 'A', next: 'h' }, { id: 'b', label: 'B', next: 'end' }] };
  const h = { ...newStep('handoff'), id: 'h' };
  const f = { ...royal(), steps: [q, h] };
  const toHandoff = answer(openPricing(f), { optionIds: ['a'] });
  assert.equal(toHandoff.details, true);
  assert.equal(toHandoff.pricingChat, undefined);
  assert.equal(toHandoff.items.at(-1).body, 'Almost done. How can we reach you?');
  const sent = withDetails(toHandoff, '/');
  assert.equal(sent.handedOff, true);
  assert.equal(answer(openPricing(f), { optionIds: ['b'] }).details, true);
  assert.deepEqual(pageFlowFields([{ key: 'name', required: true }, { key: 'message', required: true }], f), [{ key: 'name', required: true }]);
});
