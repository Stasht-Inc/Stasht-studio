// tests/widget/flow-no-contact.test.mjs — a page flow with its Contact details card removed (Chris, 29 Dec 2026):
// ask_details 'never'. The builder's Remove / "Add contact form"; widget-core's walk (the AI step is the anonymous chat as
// for Only for pricing, a handoff still brings the form, the end does not); the embed's wiring; the Studio preview mirror.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import {
  askDetailsOf, normalizeFlow, contactSlot, maxContactSlot, contactSummary, contactBefore, mainOrder, hasContactNode,
  arrangeMain, withAskDetails, removeContact, addContact, canAddContact, withContactSlot, moveMainItem,
  ASK_DETAILS_CHOICES, CONTACT_HELP, CONTACT_ID, REMOVE_CONTACT_LABEL, ADD_CONTACT_LABEL, newFlow, newStep,
} from '../../components/widgets/flows/flowModel.ts';
import { openNoContact, answer, needsFlowReply, withFlowReply, needsAi, pageFlowFields } from '../../components/widgets/preview/previewChat.ts';

const radio = (id, opts, next = 'next', extra = {}) => ({
  id, type: 'radio', prompt: `${id}?`, next, options: opts.map(([oid, n = 'next']) => ({ id: oid, label: oid.toUpperCase(), next: n })), ...extra,
});
const step = (id, type, next = 'next', extra = {}) => ({ id, type, prompt: `${id}!`, next, options: [], ...extra });
const pageFlow = (extra = {}) => ({ ...newFlow('Home'), page_url: 'https://royalwood.example/', ...extra });

// ---- Builder model -----------------------------------------------------------------------------------------------------

test('Remove takes the Contact details card off the canvas; Add contact form brings it back at the lowest slot', () => {
  const r1 = { ...newStep('radio'), id: 'r1' };
  const t2 = { ...newStep('text'), id: 't2' };
  const ai = { ...newStep('ai'), id: 'ai3' };
  const f = withAskDetails({ ...pageFlow(), steps: [r1, t2, ai] }, 'first');
  assert.deepEqual(mainOrder(f), [CONTACT_ID, 'r1', 't2', 'ai3']);
  assert.equal(canAddContact(f), false);

  const removed = removeContact(f);
  assert.equal(removed.ask_details, 'never');
  assert.equal(askDetailsOf(removed), 'never');
  assert.equal(hasContactNode(removed), false);
  assert.deepEqual(mainOrder(removed), ['r1', 't2', 'ai3']);
  assert.equal(canAddContact(removed), true);
  // Steps still reorder; nothing puts the card back but Add contact form.
  assert.equal(arrangeMain(removed, ['t2', 'r1', 'ai3']).ask_details, 'never');
  assert.equal(moveMainItem(removed, 'r1', 1).ask_details, 'never');
  assert.equal(withContactSlot(removed, 1).ask_details, 'never');

  const back = addContact(removed);
  assert.equal(back.ask_details, 'after');
  assert.equal(contactSlot(back), maxContactSlot(back));
  assert.deepEqual(mainOrder(back), ['r1', 't2', CONTACT_ID, 'ai3']);
  assert.equal(canAddContact(back), false);
});

test("a marked 'after' card removed drops its marker; saving keeps 'never'", () => {
  const r1 = { ...newStep('radio'), id: 'r1', details_after: true };
  const ai = { ...newStep('ai'), id: 'ai2' };
  const f = { ...pageFlow(), ask_details: 'after', steps: [r1, { ...newStep('text'), id: 't' }, ai] };
  const removed = removeContact(f);
  assert.equal(removed.steps.some((s) => 'details_after' in s), false);
  const saved = normalizeFlow({ ...removed, steps: removed.steps.map((s, i) => (i === 0 ? { ...s, details_after: true } : s)) }, ['royalwood.example']);
  assert.equal(saved.ask_details, 'never');
  assert.equal(saved.steps.some((s) => 'details_after' in s), false);
  assert.equal(askDetailsOf({ ask_details: 'Never' }), 'first');
});

test('the labels, the help text and the dropdown', () => {
  assert.equal(CONTACT_HELP, "Visitors leave their name and number here. Drag it to choose when it's asked, or remove it.");
  assert.equal(REMOVE_CONTACT_LABEL, 'Remove contact form');
  assert.equal(ADD_CONTACT_LABEL, 'Contact form');
  // 'never' is the Remove button, not a "When to ask" choice.
  assert.deepEqual(ASK_DETAILS_CHOICES.map((c) => c.value), ['first', 'after', 'pricing']);
  assert.equal(contactSummary(removeContact(pageFlow())), 'Name and mobile');
  // A message flow never offers the card.
  assert.equal(canAddContact({ ...newFlow('Msg'), ask_details: 'never' }), false);
});

test('Test flow: the form only before a team handoff; never before the AI step or at the end', () => {
  const r1 = { ...newStep('radio'), id: 'r1' };
  const ai = { ...newStep('ai'), id: 'ai2' };
  const h = { ...newStep('handoff'), id: 'h3' };
  const f = removeContact({ ...pageFlow(), steps: [r1, ai, h] });
  assert.equal(contactBefore(f, 'r1'), false);
  assert.equal(contactBefore(f, 'ai2'), false);
  assert.equal(contactBefore(f, 'h3'), true);
  assert.equal(contactBefore(f, null), false);
});

// ---- widget-core -------------------------------------------------------------------------------------------------------

test("pageFlowsFrom keeps 'never' and drops a marker; the walk chats at the AI step, a handoff asks, the end is done", () => {
  const steps = [radio('q', [['explore'], ['team', 'h'], ['bye', 'm']]), step('ai', 'ai', 'end'), step('h', 'handoff', 'end'), step('m', 'message', 'end')];
  const [f] = core.pageFlowsFrom({ page_flows: [{ id: 3, pages: ['/'], ask_details: 'never', steps: steps.map((s, i) => (i === 0 ? { ...s, details_after: true } : s)) }] });
  assert.equal(f.askDetails, 'never');
  assert.equal(f.steps.some((s) => 'details_after' in s), false);
  assert.equal(core.pageFlowAsksLater(f), true);

  const opts = { chatAtAi: true, noForm: true };
  assert.deepEqual(core.pageFlowAfterAnswer(steps, steps[0], ['explore'], opts), { shown: [], waiting: null, details: false, ai: steps[1] });
  assert.deepEqual(core.pageFlowAfterAnswer(steps, steps[0], ['team'], opts), { shown: [], waiting: null, details: true });
  assert.deepEqual(core.pageFlowAfterAnswer(steps, steps[0], ['bye'], opts), { shown: [steps[3]], waiting: null, details: false, done: true });
  assert.deepEqual(core.pageFlowWalk(steps, null, opts), { shown: [], waiting: null, details: false, done: true });
  // Only for pricing's walk is unchanged: the end asks for details.
  assert.deepEqual(core.pageFlowWalk(steps, null, { chatAtAi: true }), { shown: [], waiting: null, details: true });
});

test("pageFlowFormFields: 'never' (its handoff form) hides the message box", () => {
  assert.deepEqual(core.pageFlowFormFields([{ key: 'name', required: true }, { key: 'message', required: true }], 'never'), [{ key: 'name', required: true }]);
});

test("the embed chats at the AI step for 'never' and shows no form at its end", () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(embed, /return \{ chatAtAi: chats, noForm: flow\.askDetails === 'never' \};/);
  assert.match(embed, /function asksLater\(flow\) \{\n\s*if \(typeof core\.pageFlowAsksLater === 'function'\) return core\.pageFlowAsksLater\(flow\);/);
  assert.equal(/askDetails === 'after' \|\| s\.flow\.askDetails === 'pricing'/.test(embed), false);
});

// ---- Preview -----------------------------------------------------------------------------------------------------------

const royal = (extraSteps = []) => {
  const q = { ...newStep('radio'), id: 'q', prompt: 'How can we help?', options: [
    { id: 'explore', label: 'Explore products', next: 'next' }, { id: 'team', label: 'Talk to the team', next: 'h' }, { id: 'bye', label: 'Just looking', next: 'm' },
  ] };
  const ai = { ...newStep('ai'), id: 'ai', prompt: 'Private instruction', next: 'end' };
  return { id: 14, name: 'Home', trigger_instruction: '', is_enabled: true, trigger_pages: ['/'], ask_details: 'never', steps: [q, ai,
    { ...newStep('handoff'), id: 'h', prompt: 'Passing you on.', next: 'end' }, { ...newStep('message'), id: 'm', prompt: 'Thanks for visiting.', next: 'end' }, ...extraSteps] };
};

test('preview: the AI step is the chat (no form); a pricing reply from the AI is an answer, not a form', () => {
  let s = openNoContact(royal());
  assert.equal(s.askAfter, true);
  s = answer(s, { optionIds: ['explore'] });
  assert.equal(s.details, undefined);
  assert.ok(s.pricingChat);
  assert.equal(needsAi(s), null);
  s = answer(s, { text: 'How much is the oak?' });
  const body = needsFlowReply(s);
  assert.ok(body);
  s = withFlowReply(s, { kind: 'answer', reply: 'Oak is $6.50 per sq ft.', products: [] }, 'How much is the oak?');
  assert.equal(s.pricingChat.form, null);
  assert.equal(s.items.at(-1).body, 'Oak is $6.50 per sq ft.');
  // A hand-over still opens the form inside the thread.
  s = answer(s, { text: 'Can you install it?' });
  s = withFlowReply(s, { kind: 'handover', teamClosed: false }, 'Can you install it?');
  assert.equal(s.pricingChat.form?.intent, 'handover');
});

test('preview: a team handoff brings the form; the end of the flow does not', () => {
  const toTeam = answer(openNoContact(royal()), { optionIds: ['team'] });
  assert.equal(toTeam.details, true);
  const toEnd = answer(openNoContact(royal()), { optionIds: ['bye'] });
  assert.notEqual(toEnd.details, true);
  assert.equal(toEnd.items.at(-1).body, 'Thanks for visiting.');
  assert.equal(toEnd.askAfter, true, 'no typing box at the end, as live');
  assert.deepEqual(pageFlowFields([{ key: 'name', required: true }, { key: 'message', required: true }], royal()), [{ key: 'name', required: true }]);
});
