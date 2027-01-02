// tests/widget/flowModel.test.mjs — Front Desk context flow model (Task 8)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newFlow, newStep, moveStep, validateFlow, normalizeFlow, STEP_TYPES, CHOICE_TYPES, FLOW_LIMITS,
  firstInvalidStepIndex, forceHandoffEnd, answerRoute, routeTarget,
  firstPropertyErrorIndex, handoffPropertyName, handedToNote, handedToValue, builderToastPosition, BUILDER_TOAST_WIDE, PROPERTY_REQUIRED_MESSAGE, PROPERTY_SAVE_MESSAGE,
  QUESTION_TYPE, DEFAULT_CONTINUE_LABEL, isLastOnPath, continueLabelOf, questionsText, flowAnswerLabel, questionTestTranscript, maxContactSlot, contactSlot, mainOrder, withAskDetails, CONTACT_ID,
} from '../../components/widgets/flows/flowModel.ts';

const FLOW_MSG = 'Add a flow name, trigger, and at least one step.';
const STEP_MSG = 'Give every step a title, prompt, and non-empty choices.';

test('newFlow is a radio then an AI step with the default options', () => {
  const f = newFlow();
  assert.equal(f.name, 'New conversation flow');
  assert.equal(f.trigger_instruction, 'When a visitor starts a conversation');
  assert.deepEqual(f.steps.map((s) => s.type), ['radio', 'ai']);
  assert.deepEqual(f.steps[0].options.map((o) => o.label), ['Explore products', 'Ask a question']);
  assert.equal(f.steps[1].prompt, "Use the visitor's answers to recommend the best next step. Be helpful and concise.");
  assert.equal(f.is_enabled, true);
  assert.equal(new Set(f.steps.flatMap((s) => [s.id, ...s.options.map((o) => o.id)])).size, 4);
});

test('newStep gives every type its catalogue title and prompt; only choice types get options', () => {
  assert.deepEqual(STEP_TYPES.map((s) => s.label), ['Message', 'Product card', 'Radio buttons', 'Checkboxes', 'Buttons', 'Text input', 'AI response', 'Visitor question', 'Team handoff']);
  for (const { type, label } of STEP_TYPES) {
    const s = newStep(type);
    assert.equal(s.title, label);
    assert.equal(s.next, 'next');
    assert.equal(s.options.length, CHOICE_TYPES.includes(type) ? 2 : 0);
    assert.match(s.id, /^[A-Za-z0-9-]{1,36}$/);
  }
  assert.equal(newStep('handoff').prompt, "Thanks! I'll pass your answers to our team so they can help.");
});

test('moveStep resets a link that now points backwards or at itself, keeps forward ones', () => {
  const f = newFlow();
  f.steps = [newStep('radio'), newStep('message'), newStep('ai')];
  const [a, b, c] = f.steps;
  a.next = c.id;
  a.options[0].next = b.id;
  b.next = c.id;
  const moved = moveStep(f, 1, -1); // order becomes b, a, c
  assert.deepEqual(moved.steps.map((s) => s.id), [b.id, a.id, c.id]);
  assert.equal(moved.steps[0].next, c.id);          // b -> c still forward
  assert.equal(moved.steps[1].next, c.id);          // a -> c still forward
  assert.equal(moved.steps[1].options[0].next, 'next'); // a -> b is now backwards
  assert.equal(f.steps[0].options[0].next, b.id, 'input is not mutated');
});

test('moveStep keeps next/end and ignores out-of-range moves', () => {
  const f = newFlow();
  f.steps[0].next = 'end';
  assert.equal(moveStep(f, 0, -1), f);
  assert.equal(moveStep(f, 1, 1), f);
  assert.equal(moveStep(f, 0, 1).steps[1].next, 'end');
});

test('validateFlow returns the two verbatim messages', () => {
  assert.equal(validateFlow(newFlow()), null);
  assert.equal(validateFlow({ ...newFlow(), name: '  ' }), FLOW_MSG);
  assert.equal(validateFlow({ ...newFlow(), trigger_instruction: '' }), FLOW_MSG);
  assert.equal(validateFlow({ ...newFlow(), steps: [] }), FLOW_MSG);
  const noTitle = newFlow(); noTitle.steps[1].title = ' ';
  assert.equal(validateFlow(noTitle), STEP_MSG);
  const noPrompt = newFlow(); noPrompt.steps[1].prompt = '';
  assert.equal(validateFlow(noPrompt), STEP_MSG);
  const noOptions = newFlow(); noOptions.steps[0].options = [];
  assert.equal(validateFlow(noOptions), STEP_MSG);
  const blankOption = newFlow(); blankOption.steps[0].options[1].label = '   ';
  assert.equal(validateFlow(blankOption), STEP_MSG);
});

test('validateFlow enforces the D9 limits', () => {
  assert.equal(validateFlow({ ...newFlow(), name: 'x'.repeat(FLOW_LIMITS.name) }), null);
  assert.equal(validateFlow({ ...newFlow(), name: 'x'.repeat(FLOW_LIMITS.name + 1) }), FLOW_MSG);
  assert.equal(validateFlow({ ...newFlow(), trigger_instruction: 'x'.repeat(FLOW_LIMITS.trigger + 1) }), FLOW_MSG);
  assert.equal(validateFlow({ ...newFlow(), steps: Array.from({ length: FLOW_LIMITS.steps + 1 }, () => newStep('message')) }), FLOW_MSG);
  assert.equal(validateFlow({ ...newFlow(), steps: Array.from({ length: FLOW_LIMITS.steps }, () => newStep('message')) }), null);
  const longTitle = newFlow(); longTitle.steps[0].title = 'x'.repeat(FLOW_LIMITS.stepTitle + 1);
  assert.equal(validateFlow(longTitle), STEP_MSG);
  const longMsg = newFlow(); longMsg.steps[0].prompt = 'x'.repeat(FLOW_LIMITS.message + 1);
  assert.equal(validateFlow(longMsg), STEP_MSG);
  const longAi = newFlow(); longAi.steps[1].prompt = 'x'.repeat(FLOW_LIMITS.aiInstructions);
  assert.equal(validateFlow(longAi), null);
  longAi.steps[1].prompt += 'x';
  assert.equal(validateFlow(longAi), STEP_MSG);
  const longOpt = newFlow(); longOpt.steps[0].options[0].label = 'x'.repeat(FLOW_LIMITS.option + 1);
  assert.equal(validateFlow(longOpt), STEP_MSG);
  const many = newFlow(); many.steps[0] = { ...newStep('radio'), options: Array.from({ length: FLOW_LIMITS.options + 1 }, (_, i) => ({ id: `o${i}`, label: `O${i}`, next: 'next' })) };
  assert.equal(validateFlow(many), STEP_MSG);
});

test('normalizeFlow trims name, trigger and option labels', () => {
  const f = newFlow();
  f.name = '  Sales  ';
  f.trigger_instruction = ' pricing ';
  f.steps[0].options[0].label = '  Explore products ';
  const n = normalizeFlow(f);
  assert.equal(n.name, 'Sales');
  assert.equal(n.trigger_instruction, 'pricing');
  assert.equal(n.steps[0].options[0].label, 'Explore products');
});

test('firstInvalidStepIndex points at the first step validateFlow rejects', () => {
  const f = newFlow();
  assert.equal(firstInvalidStepIndex(f), -1);
  f.steps.push(newStep('message'), newStep('checkbox'));
  f.steps[3].options[1].label = '  ';
  assert.equal(firstInvalidStepIndex(f), 3);
  assert.equal(validateFlow(f), STEP_MSG);
  f.steps[1].prompt = '';
  assert.equal(firstInvalidStepIndex(f), 1);
  f.steps[0].title = 'x'.repeat(FLOW_LIMITS.stepTitle + 1);
  assert.equal(firstInvalidStepIndex(f), 0);
});

test('forceHandoffEnd routes every handoff step to end and leaves the others', () => {
  const f = newFlow();
  f.steps.push(newStep('handoff'));
  const out = forceHandoffEnd(f);
  assert.deepEqual(out.steps.map((s) => s.next), ['next', 'next', 'end']);
  assert.equal(f.steps[2].next, 'next');
});

test('answerRoute: radio/buttons option route wins unless it is next; checkbox and others follow the step', () => {
  const radio = { ...newStep('radio'), next: 'end' };
  radio.options[0].next = 'next';
  radio.options[1].next = 'abc';
  assert.equal(answerRoute(radio, [radio.options[0].id]), 'end');
  assert.equal(answerRoute(radio, [radio.options[1].id]), 'abc');
  const buttons = { ...newStep('buttons'), next: 'xyz' };
  buttons.options[1].next = 'end';
  assert.equal(answerRoute(buttons, [buttons.options[0].id]), 'xyz');
  assert.equal(answerRoute(buttons, [buttons.options[1].id]), 'end');
  const box = { ...newStep('checkbox'), next: 'next' };
  box.options[0].next = 'end';
  assert.equal(answerRoute(box, [box.options[0].id]), 'next');
  assert.equal(answerRoute({ ...newStep('text'), next: 'end' }), 'end');
  assert.equal(answerRoute({ ...newStep('message'), next: 'q' }), 'q');
});

test('routeTarget: next = following step, end/unknown/backward = null, a later id jumps', () => {
  const steps = [newStep('message'), newStep('radio'), newStep('ai')];
  assert.equal(routeTarget(steps, 0, 'next'), 1);
  assert.equal(routeTarget(steps, 2, 'next'), null);
  assert.equal(routeTarget(steps, 0, 'end'), null);
  assert.equal(routeTarget(steps, 0, steps[2].id), 2);
  assert.equal(routeTarget(steps, 2, steps[0].id), null);
  assert.equal(routeTarget(steps, 1, steps[1].id), null);
  assert.equal(routeTarget(steps, 0, 'nope'), null);
});

// ── R2: Team handoff → Property (Chris's prototype, 4 Dec 2026)
const TEAMS = [{ property_id: 7, name: 'Downtown' }, { property_id: 9, name: 'Uptown' }];

test('a new handoff step has property_id null; other types never carry it', () => {
  assert.equal(newStep('handoff').property_id, null);
  for (const { type } of STEP_TYPES.filter((t) => t.type !== 'handoff')) assert.equal('property_id' in newStep(type), false, type);
});

test('normalizeFlow keeps a handoff property_id (as a number) and strips it from every other step', () => {
  const f = newFlow();
  f.steps[0] = { ...f.steps[0], property_id: 7 };
  f.steps.push({ ...newStep('handoff'), property_id: '9' });
  f.steps.push({ ...newStep('handoff'), property_id: undefined });
  const n = normalizeFlow(f);
  assert.equal('property_id' in n.steps[0], false);
  assert.equal('property_id' in n.steps[1], false);
  assert.equal(n.steps[2].property_id, 9);
  assert.equal(n.steps[3].property_id, null);
});

test('firstPropertyErrorIndex: a property no longer in the list; none = the widget\'s team (default) saves', () => {
  const f = newFlow();
  f.steps.push(newStep('handoff'));
  assert.equal(firstPropertyErrorIndex(f, TEAMS), -1, 'none chosen: the widget\'s own team (2 Jan 2027)');
  f.steps[2].property_id = 3;
  assert.equal(firstPropertyErrorIndex(f, TEAMS), 2, 'not in the list');
  f.steps[2].property_id = 9;
  assert.equal(firstPropertyErrorIndex(f, TEAMS), -1);
  f.steps[2].property_id = 3;
  assert.equal(firstPropertyErrorIndex(f, []), -1, 'no properties: saving is allowed');
  assert.equal(firstPropertyErrorIndex(f, null), -1, 'list failed: only the server checks');
  assert.equal(firstPropertyErrorIndex(newFlow(), TEAMS), -1, 'no handoff step');
  assert.equal(PROPERTY_REQUIRED_MESSAGE, 'Choose a property.');
  assert.equal(PROPERTY_SAVE_MESSAGE, 'Choose a property for every Team handoff step.');
});

test('handoffPropertyName and the Test tab note', () => {
  assert.equal(handoffPropertyName({ ...newStep('handoff'), property_id: 9 }, TEAMS), 'Uptown');
  assert.equal(handoffPropertyName({ ...newStep('handoff'), property_id: 4 }, TEAMS), null);
  assert.equal(handoffPropertyName({ ...newStep('handoff'), property_id: 9 }, null), null);
  assert.equal(handoffPropertyName(newStep('handoff'), TEAMS), null);
  assert.equal(handedToNote('Uptown'), 'Handed to Uptown');
});

test('handedToValue reads the recorded handoff answer for the Leads card', () => {
  assert.equal(handedToValue('Handed to Uptown'), 'Uptown');
  assert.equal(handedToValue("Handed to: not available (kept the widget's team)"), 'Not available');
  assert.equal(handedToValue('something else'), 'something else');
  // 5 Dec 2026: a rep already had the lead, so it stayed with them (the API adds " (kept with {rep})").
  assert.equal(handedToValue('Handed to Maple Hollow – Used Cars (kept with Ann Rep)'), 'Maple Hollow – Used Cars (kept with Ann Rep)');
});

test('builder toasts go bottom-right on wide screens (clear of Test flow / Save flow), default on phones', () => {
  assert.equal(builderToastPosition(true), 'bottom-right');
  assert.equal(builderToastPosition(false), 'bottom-center');
  assert.equal(BUILDER_TOAST_WIDE, '(min-width: 600px)');
});

// Browser test 5 Dec 2026: an empty flow name gets a field error under "Flow name", not only the toast.
import { FLOW_NAME_REQUIRED_MESSAGE } from '../../components/widgets/flows/flowModel.ts';
test('flow name field error text', () => {
  assert.equal(FLOW_NAME_REQUIRED_MESSAGE, 'Add a flow name.');
});

// ---- Visitor question (Chris, 31 Dec 2026) --------------------------------------------------------------------------

test('the palette lists Visitor question after AI response and before Team handoff', () => {
  const at = STEP_TYPES.findIndex((t) => t.type === 'visitor_question');
  assert.deepEqual(STEP_TYPES[at], { type: 'visitor_question', label: 'Visitor question', detail: 'Visitor asks, AI answers' });
  assert.equal(STEP_TYPES[at - 1].type, 'ai');
  assert.equal(STEP_TYPES[at + 1].type, 'handoff');
});

test('a new Visitor question has its defaults and no options', () => {
  const s = newStep(QUESTION_TYPE);
  assert.equal(s.title, 'Visitor question');
  assert.equal(s.prompt, "Anything else you'd like to know?");
  assert.equal(s.ai_instructions, '');
  assert.equal(s.continue_label, DEFAULT_CONTINUE_LABEL);
  assert.deepEqual(s.options, []);
  assert.equal('ai_instructions' in newStep('ai'), false);
});

test('validation: prompt required, limits refused', () => {
  const ok = { ...newFlow(), steps: [{ ...newStep(QUESTION_TYPE), id: 'q1' }] };
  assert.equal(validateFlow(ok), null);
  assert.equal(validateFlow({ ...ok, steps: [{ ...ok.steps[0], prompt: '  ' }] }), STEP_MSG);
  assert.equal(validateFlow({ ...ok, steps: [{ ...ok.steps[0], ai_instructions: 'a'.repeat(FLOW_LIMITS.aiInstructions + 1) }] }), STEP_MSG);
  assert.equal(validateFlow({ ...ok, steps: [{ ...ok.steps[0], continue_label: 'a'.repeat(FLOW_LIMITS.continueLabel + 1) }] }), STEP_MSG);
  assert.equal(validateFlow({ ...ok, steps: [{ ...ok.steps[0], ai_instructions: 'a'.repeat(FLOW_LIMITS.aiInstructions), continue_label: 'a'.repeat(30) }] }), null);
  assert.equal(FLOW_LIMITS.continueLabel, 30);
});

test('normalizeFlow trims the fields, defaults a blank label and strips them from other types', () => {
  const q = { ...newStep(QUESTION_TYPE), id: 'q1', ai_instructions: '  Be brief.  ', continue_label: '   ' };
  const ai = { ...newStep('ai'), id: 'a1', ai_instructions: 'x', continue_label: 'Go' };
  const out = normalizeFlow({ ...newFlow(), steps: [q, ai] });
  assert.equal(out.steps[0].ai_instructions, 'Be brief.');
  assert.equal(out.steps[0].continue_label, 'Continue');
  assert.equal('ai_instructions' in out.steps[1], false);
  assert.equal('continue_label' in out.steps[1], false);
});

test('the Contact details node can never sit below a Visitor question', () => {
  const r1 = { ...newStep('radio'), id: 'r1' };
  const q = { ...newStep(QUESTION_TYPE), id: 'q2' };
  const m = { ...newStep('message'), id: 'm3' };
  const f = withAskDetails({ ...newFlow('Home'), page_url: 'https://royalwood.example/', steps: [r1, q, m] }, 'after');
  assert.equal(maxContactSlot(f), 1);
  assert.deepEqual(mainOrder(f), ['r1', CONTACT_ID, 'q2', 'm3']);
  assert.equal(contactSlot({ ...f, steps: [r1, q, { ...m, details_after: true }] }), 1, 'a marker below it is clamped');
});

test('isLastOnPath: End or no step after it hides Continue', () => {
  const q = { ...newStep(QUESTION_TYPE), id: 'q1' };
  const m = { ...newStep('message'), id: 'm2' };
  assert.equal(isLastOnPath({ ...newFlow(), steps: [q, m] }, 'q1'), false);
  assert.equal(isLastOnPath({ ...newFlow(), steps: [{ ...q, next: 'end' }, m] }, 'q1'), true);
  assert.equal(isLastOnPath({ ...newFlow(), steps: [m, q] }, 'q1'), true);
  assert.equal(continueLabelOf({ ...q, continue_label: '  Next ' }), 'Next');
  assert.equal(continueLabelOf({ ...q, continue_label: '' }), 'Continue');
});

test('Leads rows: questions text and the label column', () => {
  assert.equal(questionsText(0), 'No questions');
  assert.equal(questionsText(1), '1 question asked');
  assert.equal(questionsText(4), '4 questions asked');
  assert.equal(flowAnswerLabel({ kind: 'questions', title: 'Questions', prompt: 'Anything else?' }), 'Questions');
  assert.equal(flowAnswerLabel({ kind: 'handoff', title: 'Team', prompt: 'Passing you on.' }), 'Handed to');
  assert.equal(flowAnswerLabel({ title: 'Topic', prompt: 'What can we help with?' }), 'What can we help with?');
});

test('the Test panel transcript: the prompt, then the questions and answers, the visitor last, at most 20', () => {
  const thread = [{ from: 'visitor', body: 'Q1' }, { from: 'agent', body: 'A1' }, { from: 'system', body: 'gray' }, { from: 'visitor', body: 'Q2' }];
  assert.deepEqual(questionTestTranscript('Ask us', thread), [
    { from: 'agent', body: 'Ask us' }, { from: 'visitor', body: 'Q1' }, { from: 'agent', body: 'A1' }, { from: 'visitor', body: 'Q2' },
  ]);
  const long = Array.from({ length: 30 }, (_, i) => ({ from: i % 2 ? 'agent' : 'visitor', body: String(i) })).concat([{ from: 'visitor', body: 'last' }]);
  const t = questionTestTranscript('Ask us', long);
  assert.equal(t.length, 20);
  assert.equal(t[t.length - 1].body, 'last');
});
