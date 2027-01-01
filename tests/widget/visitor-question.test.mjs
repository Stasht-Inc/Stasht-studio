// tests/widget/visitor-question.test.mjs — the Visitor question step (Chris, 31 Dec 2026) in widget-core (live chat and
// the pre-lead walk) and the Studio preview mirror. Stand-in DOM builder as in embed-flow.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import { start, openNoContact, openAskAfter, answer as previewAnswer, needsAi, withAiReply, continueQuestion } from '../../components/widgets/preview/previewChat.ts';
import { newFlow } from '../../components/widgets/flows/flowModel.ts';

function h(tag, props = {}, ...children) {
  const el = { tag, attrs: {}, listeners: {}, children: [], disabled: false };
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.listeners[key.slice(2)] = value;
    else if (key === 'class') el.attrs.class = value;
    else {
      el.attrs[key] = value === true ? '' : String(value);
      if (key === 'disabled') el.disabled = true;
    }
  }
  for (const child of children.flat(Infinity)) if (child !== undefined && child !== null && child !== false) el.children.push(child);
  return el;
}
const text = (el) => (typeof el === 'string' ? el : el.children.map(text).join(''));

const raw = (extra = {}) => ({ run_id: 31, step_id: 'q1', type: 'visitor_question', options: [], continue_label: 'Next', answered: false, ...extra });
const prompt = (extra = {}) => core.chatMessageFrom({ id: 60, from: 'team', body: "Anything else you'd like to know?", is_ai: true, flow_step: raw(extra) });
const visitor = (id, body) => core.chatMessageFrom({ id, from: 'visitor', body });
const ai = (id, body) => core.chatMessageFrom({ id, from: 'team', body, is_ai: true });
const rep = (id, extra = {}) => core.chatMessageFrom({ id, from: 'team', body: 'Hi, Rae here.', is_ai: false, sender: { name: 'Rae' }, ...extra });

// ---- live chat ----------------------------------------------------------------------------------------------------

test('flowStepFrom keeps a Visitor question with its button label (null = no Continue)', () => {
  assert.deepEqual(prompt().flowStep, { runId: 31, stepId: 'q1', type: 'visitor_question', options: [], continueLabel: 'Next', answered: false });
  assert.equal(prompt({ continue_label: null }).flowStep.continueLabel, null);
  assert.equal(prompt({ continue_label: '  ' }).flowStep.continueLabel, null);
  assert.equal(core.FLOW_QUESTION_TYPE, 'visitor_question');
});

test('the step stays open while the visitor asks and the AI answers', () => {
  const msgs = [prompt(), visitor(61, 'Q1'), ai(62, 'A1'), visitor(63, 'Q2')];
  assert.equal(core.flowStepAnswered(msgs, 0), false);
});

test('a person joining (event or reply) or the next step closes it; a hand back alone does not', () => {
  assert.equal(core.flowStepAnswered([prompt(), visitor(61, 'Q1'), core.chatMessageFrom({ id: 62, from: 'team', body: '', event: 'takeover', is_ai: false, sender: { name: 'Rae' } })], 0), true);
  assert.equal(core.flowStepAnswered([prompt(), rep(62)], 0), true);
  const next = core.chatMessageFrom({ id: 63, from: 'team', body: 'Pick one', is_ai: true, flow_step: { run_id: 31, step_id: 'r2', type: 'radio', options: [{ id: 'o', label: 'A' }], answered: false } });
  assert.equal(core.flowStepAnswered([prompt(), next], 0), true);
  assert.equal(core.flowStepAnswered([prompt({ answered: true })], 0), true, 'the server says so');
  assert.equal(core.flowStepAnswered([prompt()], 0, new Set(['31:q1'])), true, 'Continue tapped here');
});

test('flowStepView: the Continue button under the bubble, or nothing', () => {
  let picked = null;
  const view = core.flowStepView(h, prompt(), { onPick: (ids) => { picked = ids; } });
  assert.equal(view.attrs.class, 'flow');
  assert.equal(view.attrs['data-flow-step'], '31:q1');
  const button = view.children[0];
  assert.equal(button.attrs.class, 'send fcontinue');
  assert.equal(text(button), 'Next');
  button.listeners.click();
  assert.deepEqual(picked, []);
  assert.equal(core.flowStepView(h, prompt(), { answered: true }), null);
  assert.equal(core.flowStepView(h, prompt({ continue_label: null })), null, 'the last step: no Continue');
  assert.equal(core.flowStepView(h, prompt(), { sending: [] }).children[0].disabled, true);
});

test('the embed accepts a Continue answer with no message and marks the step done', () => {
  const src = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(src, /step\.type === 'visitor_question'/);
  assert.match(src, /state\.flowDone\.add\(key\)/);
});

// ---- before any lead (Only for pricing, no contact form) ----------------------------------------------------------

const vqStep = (next = 'next') => ({ id: 'q1', type: 'visitor_question', prompt: 'Ask us anything.', next, options: [], continue_label: 'Next' });
const config = (askDetails, steps) => ({ page_flows: [{ id: 9, pages: ['/'], ask_details: askDetails, steps }] });
const radio = { id: 's1', type: 'radio', prompt: 'How can we help?', next: 'next', options: [{ id: 's1-o1', label: 'Ask a question', next: 'next' }] };
const handoff = { id: 'h1', type: 'handoff', prompt: '', next: 'end', options: [] };

test('the config keeps a Visitor question with its prompt, label and whether it is last', () => {
  const [flow] = core.pageFlowsFrom(config('never', [radio, vqStep(), handoff]));
  const q = flow.steps.find((s) => s.id === 'q1');
  assert.equal(q.prompt, 'Ask us anything.');
  assert.equal(q.continue_label, 'Next');
  assert.equal(q.last, false);
  assert.equal(core.pageFlowsFrom(config('never', [radio, vqStep('end'), handoff]))[0].steps[1].last, true);
  assert.equal(core.pageFlowsFrom(config('never', [radio, vqStep()]))[0].steps[1].last, true);
});

test('pricing / never: the walk stops on it (no form); Ask after answers: the form first', () => {
  const [flow] = core.pageFlowsFrom(config('never', [radio, vqStep(), handoff]));
  const walk = core.pageFlowAfterAnswer(flow.steps, flow.steps[0], ['s1-o1'], { chatAtAi: true, noForm: true });
  assert.equal(walk.question.id, 'q1');
  assert.equal(walk.details, false);
  assert.deepEqual(walk.shown.map((s) => s.id), ['q1']);
  const after = core.pageFlowAfterAnswer(flow.steps, flow.steps[0], ['s1-o1'], {});
  assert.equal(after.details, true);
  assert.equal(after.question, undefined);
});

test('Continue is the flow answer {step_id, option_ids: []} and the walk goes on to the handoff (its form)', () => {
  const [flow] = core.pageFlowsFrom(config('never', [radio, vqStep(), handoff]));
  const q = flow.steps[1];
  assert.deepEqual(core.pageFlowAnswer(q), { step_id: 'q1', option_ids: [] });
  const next = core.pageFlowAfterAnswer(flow.steps, q, [], { chatAtAi: true, noForm: true });
  assert.equal(next.details, true, 'a handoff brings the form');
});

test('its local bubble carries Continue, none when last', () => {
  const [flow] = core.pageFlowsFrom(config('never', [radio, vqStep(), handoff]));
  const m = core.pageFlowStepMessage(flow.steps[1], -5, 9);
  assert.deepEqual(m.flowStep, { runId: 'page-9', stepId: 'q1', type: 'visitor_question', options: [], continueLabel: 'Next', answered: false });
  const [last] = core.pageFlowsFrom(config('never', [radio, vqStep('end')]));
  assert.equal(core.pageFlowStepMessage(last.steps[1], -6, 9).flowStep.continueLabel, null);
});

test('the first typed question starts the conversation on pricing and never alike', () => {
  const chat = { turns: [], question: { id: 'q1' } };
  assert.equal(core.flowStartsConversation({ askDetails: 'pricing' }, chat), true);
  assert.equal(core.flowStartsConversation({ askDetails: 'pricing' }, { ...chat, turns: [{ from: 'visitor', body: 'Q' }] }), false);
  assert.equal(core.flowStartsConversation({ askDetails: 'pricing' }, { turns: [] }), false, 'an AI step chat on pricing: /flow/reply as before');
});

test('the embed opens the question chat, continues locally, and keeps a failed start in the typing box', () => {
  const src = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(src, /walk\.question && !s\.chat/);
  assert.match(src, /function continueSession\(stepId\)/);
  assert.match(src, /if \(c\.question\) \{/);
});

// ---- the Studio preview mirror ------------------------------------------------------------------------------------


const pflow = (askDetails, steps) => ({ ...newFlow('Home'), id: 9, trigger_pages: ['/'], ask_details: askDetails, steps });
const pq = (next = 'next') => ({ id: 'q1', type: 'visitor_question', title: 'Questions', prompt: 'Ask us anything.', next, options: [], ai_instructions: 'Only oak.', continue_label: 'Next' });
const pm = { id: 'm2', type: 'message', title: 'Bye', prompt: 'Thanks for asking!', next: 'next', options: [] };
const pradio = { id: 's1', type: 'radio', title: 'Topic', prompt: 'How can we help?', next: 'next', options: [{ id: 's1-o1', label: 'Ask a question', next: 'next' }] };

test('preview: the prompt with Continue; a question asks test-chat/reply with the step instructions and stays', () => {
  let s = start({ message: 'Hi' }, { ...newFlow(), steps: [pq(), pm] });
  const bubble = s.items.find((it) => it.kind === 'agent' && it.step);
  assert.equal(bubble.step.continueLabel, 'Next');
  s = previewAnswer(s, { text: 'Do you have oak?' });
  const need = needsAi(s);
  assert.equal(need.flow.instructions, 'Only oak.');
  assert.equal(need.transcript[need.transcript.length - 1].body, 'Do you have oak?');
  s = withAiReply(s, { reply: 'Yes, oak.', products: [], ai: true });
  assert.equal(s.stepIndex, 0, 'still on the step');
  assert.equal(s.items[s.items.length - 1].body, 'Yes, oak.');
  s = previewAnswer(s, { text: 'Delivery?' });
  s = withAiReply(s, { reply: 'off words', products: [], ai: false });
  assert.equal(s.items[s.items.length - 1].body, 'Thanks, the team will reply here.');
  s = previewAnswer(s, { text: 'Again?' });
  const before = s.items.length;
  s = withAiReply(s, { reply: 'off words', products: [], ai: false });
  assert.equal(s.items.length, before, 'the line once per step, as live');
  s = continueQuestion(s);
  assert.equal(s.items[s.items.length - 1].body, 'Thanks for asking!');
  assert.equal(s.items.find((it) => it.step?.stepId === 'q1').step.answered, true);
});

test('preview: no Continue on the last step; never flow asks it before any form; after flow asks the form first', () => {
  const last = start({ message: 'Hi' }, { ...newFlow(), steps: [pq('end')] });
  assert.equal(last.items.find((it) => it.step).step.continueLabel, null);
  const never = previewAnswer(openNoContact(pflow('never', [pradio, pq(), pm])), { optionIds: ['s1-o1'] });
  assert.equal(never.details, undefined);
  assert.equal(never.items[never.items.length - 1].body, 'Ask us anything.');
  const after = previewAnswer(openAskAfter(pflow('after', [pradio, pq(), pm])), { optionIds: ['s1-o1'] });
  assert.equal(after.details, true);
});

test('preview: an AI step right after Continue follows its own instructions (questions_answered)', () => {
  const pai = { id: 'a2', type: 'ai', title: 'AI', prompt: 'Offer a sample.', next: 'end', options: [] };
  let s = start({ message: 'Hi' }, { ...newFlow(), steps: [pq(), pai] });
  s = previewAnswer(s, { text: 'Do you have oak?' });
  s = withAiReply(s, { reply: 'Yes, oak.', products: [], ai: true });
  s = continueQuestion(s);
  assert.equal(needsAi(s).flow.instructions, 'Offer a sample.');
  assert.equal(needsAi(s).flow.questions_answered, true);
  let none = start({ message: 'Hi' }, { ...newFlow(), steps: [pq(), pai] });
  none = continueQuestion(none);
  assert.equal(needsAi(none).flow.questions_answered, undefined, 'no question asked: as today');
});
