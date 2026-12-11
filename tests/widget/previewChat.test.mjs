// tests/widget/previewChat.test.mjs — the homepage preview's live test chat state machine (Task 16)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newStep } from '../../components/widgets/flows/flowModel.ts';
import {
  start, answer, needsAi, withAiReply, withAiError, canSendForm, HANDOFF_NOTE, TRANSCRIPT_MAX_TURNS, testChatServerMessage, handoffNote,
} from '../../components/widgets/preview/previewChat.ts';

const flowOf = (...steps) => ({ id: 1, name: 'Sales', trigger_instruction: 'x', is_enabled: true, steps });
const form = { name: 'Ann', message: 'Do you deliver?' };
const last = (s) => s.items[s.items.length - 1];

test('no flow: the form message goes straight to test-chat/reply with no flow', () => {
  const s = start(form, null);
  assert.deepEqual(s.items.map((i) => [i.kind, i.body]), [['visitor', 'Do you deliver?']]);
  assert.deepEqual(needsAi(s), { transcript: [{ from: 'visitor', body: 'Do you deliver?' }], flow: null });
  const r = withAiReply(s, { reply: 'Yes we do.', products: [{ title: 'Sofa', url: 'https://x.test/sofa', image: null }] });
  assert.equal(needsAi(r), null);
  assert.equal(last(r).body, 'Yes we do.');
  assert.equal(last(r).products[0].title, 'Sofa');
  const t = answer(r, { text: 'Where?' });
  assert.deepEqual(needsAi(t).transcript.map((x) => x.from), ['visitor', 'agent', 'visitor']);
  assert.equal(needsAi(t).flow, null);
});

test('radio: an option routed to End finishes the flow', () => {
  const q = newStep('radio');
  q.options[0].next = 'end';
  const s = start(form, flowOf(newStep('message'), q, newStep('ai')));
  assert.deepEqual(s.items.map((i) => i.kind), ['visitor', 'agent', 'agent']);
  assert.equal(last(s).step.options.length, 2);
  assert.equal(needsAi(s), null, 'waits for the visitor');
  const a = answer(s, { optionIds: [q.options[0].id] });
  assert.equal(a.items[2].step.answered, true);
  assert.deepEqual(a.items[2].step.chosen, [q.options[0].id]);
  assert.deepEqual([last(a).kind, last(a).body], ['visitor', 'Explore products']);
  assert.equal(a.running, false, 'flow finished');
  assert.equal(needsAi(a), null, 'the AI step was skipped by the End route');
  assert.deepEqual(a.answers, [{ prompt: q.prompt, answer: 'Explore products' }]);
});

test('an ai step makes needsAi return its instructions and the answers so far, then the flow continues', () => {
  const q = newStep('buttons');
  const ai = newStep('ai');
  const after = { ...newStep('message'), prompt: 'Anything else?' };
  const s = answer(start(form, flowOf(q, ai, after)), { optionIds: [q.options[1].id] });
  const need = needsAi(s);
  assert.deepEqual(need.flow, { instructions: ai.prompt, answers: [{ prompt: q.prompt, answer: 'Ask a question' }] });
  assert.deepEqual(need.transcript, [
    { from: 'visitor', body: 'Do you deliver?' },
    { from: 'agent', body: q.prompt },
    { from: 'visitor', body: 'Ask a question' },
  ]);
  const r = withAiReply(s, { reply: 'Sure, ask away.', products: [] });
  assert.deepEqual(r.items.slice(-2).map((i) => i.body), ['Sure, ask away.', 'Anything else?']);
  assert.equal(r.running, false);
  assert.equal(needsAi(r), null);
});

test('an ai step that fails shows a gray line and the flow moves on (a flow never blocks)', () => {
  const s = start(form, flowOf(newStep('ai'), { ...newStep('text'), prompt: 'Your postcode?' }));
  assert.equal(needsAi(s).flow.instructions, newStep('ai').prompt);
  const e = withAiError(s, "You've used today's 30 test replies for this widget. Try again tomorrow.");
  assert.deepEqual(e.items.slice(-2).map((i) => [i.kind, i.body]), [
    ['system', "You've used today's 30 test replies for this widget. Try again tomorrow."], ['agent', 'Your postcode?'],
  ]);
  const t = answer(e, { text: 'M1 1AA' });
  assert.deepEqual(t.answers, [{ prompt: 'Your postcode?', answer: 'M1 1AA' }]);
  assert.equal(t.running, false);
});

test('typing during a choice step exits the flow (D4) and asks the AI with the answers so far', () => {
  const first = newStep('text');
  const q = newStep('checkbox');
  const s = answer(start(form, flowOf(first, q, newStep('ai'))), { text: 'Soon' });
  const t = answer(s, { text: 'Actually, what are your hours?' });
  assert.equal(t.running, false);
  assert.equal(t.items.find((i) => i.step?.stepId === q.id).step.answered, true, 'old chips disabled');
  const need = needsAi(t);
  assert.deepEqual(need.flow, { answers: [{ prompt: first.prompt, answer: 'Soon' }] });
  assert.equal(need.transcript[need.transcript.length - 1].body, 'Actually, what are your hours?');
});

test('a handoff shows its message and the gray line, then stops', () => {
  const h = newStep('handoff');
  const s = start(form, flowOf(h, newStep('message')));
  assert.deepEqual(s.items.slice(-2).map((i) => [i.kind, i.body]), [['agent', h.prompt], ['system', HANDOFF_NOTE]]);
  assert.equal(HANDOFF_NOTE, "Your team is notified here when it's live.");
  assert.equal(s.running, false);
  assert.equal(needsAi(s), null);
  assert.equal(s.items.filter((i) => i.kind === 'agent').length, 1, 'nothing after the handoff');
});

test('the transcript keeps the form message first and at most 20 turns, last from the visitor', () => {
  let s = start(form, flowOf(newStep('message')));
  assert.equal(needsAi(s), null, 'a flow that started answers the form message itself (no Chip reply)');
  for (let i = 0; i < 15; i++) s = withAiReply(answer(s, { text: `q${i}` }), { reply: `a${i}`, products: [] });
  s = answer(s, { text: 'final' });
  const { transcript } = needsAi(s);
  assert.equal(transcript.length, TRANSCRIPT_MAX_TURNS);
  assert.deepEqual(transcript[0], { from: 'visitor', body: 'Do you deliver?' });
  assert.deepEqual(transcript[transcript.length - 1], { from: 'visitor', body: 'final' });
});

test('D6: an AI step answered with ai:false (AI off) adds no bubble and the flow moves on', () => {
  const after = { ...newStep('message'), prompt: 'Anything else?' };
  const s = start(form, flowOf(newStep('ai'), after));
  const r = withAiReply(s, { reply: 'Thanks! We will get back to you.', products: [], ai: false });
  assert.deepEqual(r.items.map((i) => i.body), ['Do you deliver?', 'Anything else?']);
  assert.equal(r.running, false);
  assert.equal(needsAi(r), null);
});

test('ai:false for a typed message (no flow step) shows the fallback text, as visitors get live', () => {
  const r = withAiReply(start(form, null), { reply: 'Thanks! We will get back to you.', products: [], ai: false });
  assert.equal(last(r).body, 'Thanks! We will get back to you.');
  assert.equal(last(r).kind, 'agent');
});

test('D5: after a handoff typed messages show, and the AI stays quiet', () => {
  const s = start(form, flowOf(newStep('handoff')));
  assert.equal(s.handedOff, true);
  const t = answer(s, { text: 'Hello?' });
  assert.deepEqual([last(t).kind, last(t).body], ['visitor', 'Hello?']);
  assert.equal(needsAi(t), null);
  assert.equal(t.pending, null);
  const u = answer(t, { text: 'Anyone?' });
  assert.equal(needsAi(u), null);
  assert.equal(u.items.filter((i) => i.kind === 'visitor').length, 3);
});

test('canSendForm: required fields, a non-empty first message, and mobile or email in contact-choice mode', () => {
  const optional = [{ key: 'name', required: false }, { key: 'mobile', required: false }, { key: 'email', required: false }, { key: 'message', required: false }];
  assert.equal(canSendForm(optional, {}, true), false, 'everything empty');
  assert.equal(canSendForm(optional, { name: 'Ann' }, true), false, 'no mobile or email');
  assert.equal(canSendForm(optional, { name: 'Ann', email: 'a@b.co' }, true), true);
  assert.equal(canSendForm(optional, { mobile: '5550100' }, true), true, 'the number is the first message');
  assert.equal(canSendForm(optional, { name: '   ' }, false), false, 'blank is empty');
  assert.equal(canSendForm(optional, { name: 'Ann' }, false), true);
  const req = [{ key: 'name', required: true }, { key: 'message', required: true }];
  assert.equal(canSendForm(req, { name: 'Ann' }, false), false);
  assert.equal(canSendForm(req, { name: 'Ann', message: 'Hi' }, false), true);
});

test('a 429: the daily-cap sentence is shown, Laravel\'s per-minute "Too Many Attempts." is not', () => {
  const cap = "You've used today's 30 test replies for this widget. Try again tomorrow.";
  assert.equal(testChatServerMessage(cap), cap);
  assert.equal(testChatServerMessage('Too Many Attempts.'), null);
  assert.equal(testChatServerMessage('too many attempts'), null);
  assert.equal(testChatServerMessage(''), null);
  assert.equal(testChatServerMessage(undefined), null);
});

test('R2: the handoff note names the property when one is set and known', () => {
  const h = { ...newStep('handoff'), property_id: 9 };
  const named = start(form, flowOf(h), [{ property_id: 9, name: 'Uptown' }]);
  assert.deepEqual(last(named), { ...last(named), kind: 'system', body: "Your Uptown team is notified here when it's live." });
  assert.equal(last(start(form, flowOf(h))).body, HANDOFF_NOTE, 'no list: the plain note');
  assert.equal(last(start(form, flowOf(newStep('handoff')), [{ property_id: 9, name: 'Uptown' }])).body, HANDOFF_NOTE);
  assert.equal(handoffNote(null), HANDOFF_NOTE);
  assert.equal(handoffNote('Uptown'), "Your Uptown team is notified here when it's live.");
});

// Ask us… on the Products page: the opener's turn carries the catalogue item id to test-chat/reply, and only that turn.
test('Ask us… opener: productId on its own reply only', async () => {
  const { start: begin, answer: reply, needsAi: need, withAiReply: done } = await import('../../components/widgets/preview/previewChat.ts');
  let s = begin({ name: 'Ann', message: 'I want to know more about Oak.' }, null, null, 11);
  assert.equal(need(s).productId, 11);
  s = done(s, { reply: 'Happy to help with Oak.', products: [] });
  s = reply(s, { text: 'What sizes?' });
  assert.equal(need(s).productId, undefined, 'the next turn is the visitor\'s own');
  s = done(s, { reply: 'Two.', products: [] });
  s = reply(s, { text: 'I want to know more about Pine.', productId: 12 });
  assert.equal(need(s).productId, 12, 'a tap during a running test chat');
  assert.equal(need(begin({ name: 'Ann', message: 'Hi' }, null)).productId, undefined);
});
