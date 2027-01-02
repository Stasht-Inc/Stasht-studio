// tests/widget/flowSegments.test.mjs — branch segments (Chris's prototype, 6 Dec 2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addBranch, addStepTo, answerRoute, branchFor, deleteStepById, laterInSegment, mainEndsInBranches, mainSteps, moveInSegment,
  newFlow, normalizeFlow, orderSteps, removeOption, renameOption, routeTarget, segmentsUnder, validateSegment,
} from '../../components/widgets/flows/flowModel.ts';

// The prompts a visitor sees after choosing `optionId` on step 0 (the routing FlowRunner and the Test tab use).
function walk(flow, optionId) {
  const steps = flow.steps;
  const seen = [];
  let i = routeTarget(steps, 0, answerRoute(steps[0], [optionId]));
  while (i != null && seen.length < 30) { seen.push(steps[i].title); i = routeTarget(steps, i, steps[i].next); }
  return seen;
}

test('Add branch starts a "{answer} branch" message that ends the flow, and the answer routes to it', () => {
  const flow = newFlow(); // Radio (Explore products, Ask a question) → AI response
  const radio = flow.steps[0];
  const { flow: f, selectId } = addBranch(flow, radio.id, radio.options[0].id);
  const b = branchFor(f, radio.id, radio.options[0].id);
  assert.equal(b.title, 'Explore products branch');
  assert.equal(b.prompt, 'Continue the conversation for visitors who choose “Explore products”.');
  assert.equal(b.next, 'end');
  assert.equal(b.segment_label, 'Explore products');
  assert.equal(selectId, b.id, 'not every answer has a branch yet: the new branch step is selected');
  assert.equal(f.steps[0].options[0].next, b.id);
  // Again: "Edit branch" selects it, nothing new.
  assert.equal(addBranch(f, radio.id, radio.options[0].id).selectId, b.id);
  assert.equal(addBranch(f, radio.id, radio.options[0].id).flow.steps.length, 3);
});

test('a branch runs its own steps and ends; the other answer carries on down the main path', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  const b = branchFor(f, radio.id, radio.options[0].id);
  f = addStepTo(f, 'handoff', b).flow;
  assert.deepEqual(walk(f, radio.options[0].id), ['Explore products branch', 'Team handoff']);
  assert.deepEqual(walk(f, radio.options[1].id), ['AI response']);
  assert.deepEqual(mainSteps(f).map((s) => s.title), ['Radio buttons', 'AI response']);
  assert.equal(segmentsUnder(f, radio.id)[0].length, 2);
  // A main-path step added after the branch still follows the AI step, never the branch.
  f = addStepTo(f, 'message', null).flow;
  assert.deepEqual(walk(f, radio.options[1].id), ['AI response', 'Message']);
  assert.deepEqual(walk(f, radio.options[0].id), ['Explore products branch', 'Team handoff']);
});

test('once every answer has a branch, the steps after the question are copied into each branch', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  const second = addBranch(f, radio.id, radio.options[1].id);
  f = second.flow;
  assert.equal(second.selectId, radio.id, 'every answer has a branch: back to the asking step');
  assert.deepEqual(mainSteps(f).map((s) => s.title), ['Radio buttons'], 'the AI step left the main path');
  assert.equal(mainEndsInBranches(f), true);
  // Each branch now continues with its own copy of the AI step (the placeholders gave way to it).
  assert.deepEqual(walk(f, radio.options[0].id), ['AI response']);
  assert.deepEqual(walk(f, radio.options[1].id), ['AI response']);
  const ai = f.steps.filter((s) => s.type === 'ai');
  assert.equal(ai.length, 2);
  assert.notEqual(ai[0].id, ai[1].id);
});

test('removing an answer removes its branch; renaming it relabels the branch', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  f = renameOption(f, radio.id, radio.options[0].id, 'New Cars');
  assert.equal(branchFor(f, radio.id, radio.options[0].id).segment_label, 'New Cars');
  f = removeOption(f, radio.id, radio.options[0].id);
  assert.equal(f.steps.length, 2);
  assert.equal(f.steps[0].options.length, 1);
});

test('moving and routing stay inside a segment', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  const b1 = branchFor(f, radio.id, radio.options[0].id);
  const made = addStepTo(f, 'text', b1);
  f = made.flow;
  assert.deepEqual(laterInSegment(f, b1.id).map((s) => s.title), ['Explore products: Text input']);
  assert.deepEqual(laterInSegment(f, radio.id).map((s) => s.title), ['AI response'], 'the main path offers no branch steps');
  f = moveInSegment(f, made.step.id, -1);
  assert.equal(f.steps[0].options[0].next, made.step.id, 'the answer starts its branch at the new first step');
  assert.deepEqual(walk(f, radio.options[0].id), ['Text input', 'Explore products branch']);
});

test('saving puts every branch after the step it comes from (the server only allows forward routes)', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  f = addStepTo(f, 'message', null).flow; // a main step added after the branch
  const saved = normalizeFlow(f);
  assert.deepEqual(saved.steps.map((s) => (s.segment_id ? 'B' : 'M')), ['M', 'M', 'M', 'B']);
  saved.steps.forEach((s, i) => {
    for (const r of [s.next, ...s.options.map((o) => o.next)]) {
      if (r !== 'next' && r !== 'end') assert.ok(saved.steps.findIndex((x) => x.id === r) > i, `${s.title} → ${r}`);
    }
  });
  assert.deepEqual(orderSteps(saved.steps).map((s) => s.id), saved.steps.map((s) => s.id));
});

test('Save segment checks only that branch', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  const b = branchFor(f, radio.id, radio.options[0].id);
  assert.equal(validateSegment(f, b.segment_id, null), null);
  f = { ...f, steps: f.steps.map((s) => (s.id === b.id ? { ...s, prompt: '  ' } : s)) };
  assert.equal(validateSegment(f, b.segment_id, null), 'Give every step in this segment a title, prompt, and non-empty choices.');
  const h = addStepTo(f, 'handoff', b).flow;
  const fixed = { ...h, steps: h.steps.map((s) => (s.id === b.id ? { ...s, prompt: 'Hi' } : s)) };
  assert.equal(validateSegment(fixed, b.segment_id, [{ property_id: 1, name: 'New Cars' }]), null, 'no property: the widget\'s team (default)');
  const gone = { ...fixed, steps: fixed.steps.map((s) => (s.type === 'handoff' ? { ...s, property_id: 7 } : s)) };
  assert.equal(validateSegment(gone, b.segment_id, [{ property_id: 1, name: 'New Cars' }]), 'Choose a property for every Team handoff step in this segment.');
});

test('deleting a step points whatever led to it at "Next step"', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  const { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  const b = branchFor(f, radio.id, radio.options[0].id);
  const after = deleteStepById(f, b.id);
  assert.equal(after.steps[0].options[0].next, 'next');
  assert.equal(after.steps.length, 2);
});

test('a step the owner added to a branch is kept on the path when every answer gets a branch', () => {
  const flow = newFlow();
  const radio = flow.steps[0];
  let { flow: f } = addBranch(flow, radio.id, radio.options[0].id);
  f = addStepTo(f, 'handoff', branchFor(f, radio.id, radio.options[0].id)).flow;
  f = addBranch(f, radio.id, radio.options[1].id).flow;
  assert.deepEqual(walk(f, radio.options[0].id), ['Team handoff']);
  assert.deepEqual(walk(f, radio.options[1].id), ['AI response']);
});
