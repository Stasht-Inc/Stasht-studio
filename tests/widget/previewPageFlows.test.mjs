// tests/widget/previewPageFlows.test.mjs — page flows in the homepage preview (Chris, 9 Dec 2026: "it needs to work in
// preview mode so I can show potential customers"). Same steps as the live widget, nothing sent or saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newStep } from '../../components/widgets/flows/flowModel.ts';
import {
  answer, needsAi, withAiReply, openAskAfter, withDetails, startPageFlow, pageFlowPopup, pageFlowTitle, pageFlowFields,
  canSendPageForm, pageFlowStartedText, PAGE_FLOW_DETAILS_PROMPT, PAGE_FLOW_POPUP_DELAY_MS, askFirstChoices,
} from '../../components/widgets/preview/previewChat.ts';

const flowOf = (ask, ...steps) => ({ id: 7, name: 'Finance', trigger_instruction: '', is_enabled: true, trigger_pages: ['/financing'], ask_details: ask, steps });
const kinds = (s) => s.items.map((i) => [i.kind, i.body]);
const last = (s) => s.items[s.items.length - 1];

test('the pop-up: the first question and up to 4 chips; an AI first step falls back to the greeting', () => {
  assert.equal(PAGE_FLOW_POPUP_DELAY_MS, 5000);
  const q = newStep('radio');
  q.prompt = 'What are you shopping for?';
  q.options = ['A', 'B', 'C', 'D', 'E'].map((l, i) => ({ id: `o${i}`, label: l, next: 'next' }));
  const pop = pageFlowPopup(flowOf('first', q), 'Hi there');
  assert.equal(pop.title, 'What are you shopping for?');
  assert.deepEqual(pop.chips.map((o) => o.label), ['A', 'B', 'C', 'D']);
  assert.equal(pop.radio, true);
  assert.equal(pop.greeting, false);
  const ai = pageFlowPopup(flowOf('first', newStep('ai')), 'Hi there');
  assert.deepEqual([ai.title, ai.chips.length, ai.greeting], ['Hi there', 0, true]);
  assert.equal(pageFlowTitle(flowOf('first', newStep('handoff'))), '');
  const text = newStep('text');
  assert.equal(pageFlowPopup(flowOf('first', text), 'x').chips.length, 0, 'no chips for a text question');
});

test('the form on a page flow: Ask first keeps the message but never requires it; Ask after hides it', () => {
  const fields = [{ key: 'name', required: true }, { key: 'message', required: true }];
  assert.deepEqual(pageFlowFields(fields, flowOf('first')), [{ key: 'name', required: true }, { key: 'message', required: false }]);
  assert.deepEqual(pageFlowFields(fields, flowOf('after')), [{ key: 'name', required: true }]);
  assert.equal(canSendPageForm([{ key: 'name', required: true }], { name: 'Ann' }, false), true);
  assert.equal(canSendPageForm([{ key: 'name', required: true }], {}, false), false);
  assert.equal(canSendPageForm([], { email: 'a@example.test' }, true), true);
  assert.equal(canSendPageForm([], {}, true), false, 'contact choice: mobile or email');
  assert.equal(pageFlowStartedText('/financing'), 'Started from /financing');
});

test('Ask first, no chip: "Started from /page" when no message, then the steps', () => {
  const m = newStep('message');
  m.prompt = 'Thanks for stopping by.';
  const s = startPageFlow({ name: 'Ann' }, flowOf('first', m, newStep('ai')), '/financing');
  assert.deepEqual(kinds(s).slice(0, 2), [['visitor', 'Started from /financing'], ['agent', 'Thanks for stopping by.']]);
  assert.equal(needsAi(s).transcript[0].body, 'Started from /financing');
  const typed = startPageFlow({ message: 'Rates?' }, flowOf('first', newStep('ai')), '/financing');
  assert.deepEqual(kinds(typed), [['visitor', 'Rates?']]);
  assert.ok(needsAi(typed).flow.instructions !== undefined, 'the AI step runs with the flow context');
});

test('Ask first with a pop-up chip: the first question is answered and its route is followed', () => {
  const q = newStep('buttons');
  q.options[0].next = 'end';
  const after = newStep('message');
  const s = startPageFlow({ message: 'Hello' }, flowOf('first', q, after), '/financing', null, [q.options[1].id]);
  assert.equal(s.items[0].step.answered, true);
  assert.deepEqual(s.items[0].step.chosen, [q.options[1].id]);
  assert.deepEqual(kinds(s).slice(1), [['visitor', q.options[1].label], ['visitor', 'Hello'], ['agent', after.prompt]]);
  assert.deepEqual(s.answers, [{ prompt: q.prompt, answer: q.options[1].label }]);
  const ended = startPageFlow({}, flowOf('first', q, after), '/financing', null, [q.options[0].id]);
  assert.equal(ended.running, false, 'the chip routed to End');
  assert.equal(ended.items.length, 2, 'no "Started from" line when the chip answered');
});

test('Ask after: questions first, then "Almost done", then the AI step with the answers', () => {
  const q = newStep('radio');
  const ai = newStep('ai');
  const s = openAskAfter(flowOf('after', q, ai));
  assert.equal(s.details, undefined);
  assert.equal(s.stepIndex, 0, 'waits at the question');
  const a = answer(s, { optionIds: [q.options[0].id] });
  assert.equal(a.details, true, 'the AI step needs the details first');
  assert.equal(last(a).body, PAGE_FLOW_DETAILS_PROMPT);
  assert.equal(needsAi(a), null, 'nothing goes to the AI before the form');
  assert.equal(answer(a, { text: 'hi' }), a, 'the composer is off while the form shows');
  const d = withDetails(a, '/financing');
  assert.equal(d.details, false);
  const need = needsAi(d);
  assert.deepEqual(need.flow.answers, [{ prompt: q.prompt, answer: q.options[0].label }]);
  assert.equal(need.transcript[need.transcript.length - 1].from, 'visitor');
  const r = withAiReply(d, { reply: 'Here are our rates.', products: [] });
  assert.equal(last(r).body, 'Here are our rates.');
});

test('Ask after with the pop-up chip, a handoff, and a flow that opens with an AI step', () => {
  const q = newStep('buttons');
  const h = newStep('handoff');
  const s = openAskAfter(flowOf('after', q, h), null, [q.options[1].id]);
  assert.equal(s.details, true, 'the chip answered the only question');
  assert.deepEqual(s.answers, [{ prompt: q.prompt, answer: q.options[1].label }]);
  const d = withDetails(s, '/financing');
  assert.equal(d.handedOff, true, 'the handoff runs after the form');
  const ai = openAskAfter(flowOf('after', newStep('ai')));
  assert.deepEqual([ai.details, ai.items.length], [true, 0], 'the form asks on its own');
  const go = withDetails(ai, '/financing');
  assert.deepEqual(kinds(go), [['visitor', 'Started from /financing']]);
  assert.ok(needsAi(go), 'then the AI step');
  const end = openAskAfter(flowOf('after', newStep('message')));
  assert.equal(end.details, true, 'the end needs the details too');
  assert.equal(withDetails(end, '/financing').running, false);
});

// ---- Contact details node (Chris, 11 Dec 2026) ----

test('ask after with the Contact details node after step 1: the form right after its answer, then the flow goes on', () => {
  const r = newStep('radio');
  r.prompt = 'What type of service are you looking for?';
  r.options = [{ id: 'c', label: 'Commercial', next: 'next' }, { id: 'r', label: 'Residential', next: 'next' }];
  r.details_after = true;
  const t = newStep('text');
  t.prompt = 'Give us some details about your project.';
  const h = { ...newStep('handoff'), next: 'end' };
  let s = openAskAfter(flowOf('after', r, t, h));
  s = answer(s, { optionIds: ['r'] });
  assert.equal(s.details, true);
  assert.equal(last(s).body, PAGE_FLOW_DETAILS_PROMPT);
  assert.equal(s.stepIndex, 1);
  s = withDetails(s, '/services');
  assert.equal(last(s).body, 'Give us some details about your project.');
  // Without the marker the text question is asked first.
  let plain = openAskAfter(flowOf('after', { ...r, details_after: undefined }, t, h));
  plain = answer(plain, { optionIds: ['c'] });
  assert.equal(!!plain.details, false);
  assert.equal(last(plain).body, 'Give us some details about your project.');
  plain = answer(plain, { text: 'A new deck' });
  assert.equal(plain.details, true);
});

test('X1 (bug pass 29 Dec 2026): Ask first opened with no chip: the first question keeps its answers above the form (live formIntro)', () => {
  const q = newStep('radio');
  q.prompt = 'What are you shopping for?';
  q.options = ['A', 'B', 'C', 'D', 'E'].map((l, i) => ({ id: `o${i}`, label: l, next: 'next' }));
  assert.deepEqual(askFirstChoices(flowOf('first', q, newStep('ai')), []).map((o) => o.label), ['A', 'B', 'C', 'D', 'E'], 'every answer');
  const b = { ...newStep('buttons'), prompt: 'Pick one' };
  assert.equal(askFirstChoices(flowOf('first', b), []).length, b.options.length, 'buttons too');
  assert.deepEqual(askFirstChoices(flowOf('first', q), ['o1']), [], 'once a chip is picked: its answer instead');
  for (const ask of ['after', 'pricing', 'never']) assert.deepEqual(askFirstChoices(flowOf(ask, q), []), [], `${ask}: the questions are asked in the thread`);
  assert.deepEqual(askFirstChoices(flowOf('first', newStep('ai')), []), [], 'an AI first step');
  assert.deepEqual(askFirstChoices(flowOf('first', { ...q, prompt: '  ' }), []), [], 'no opening line');
  assert.deepEqual(askFirstChoices(null, []), []);
});
