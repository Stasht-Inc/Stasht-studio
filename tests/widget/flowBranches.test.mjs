// tests/widget/flowBranches.test.mjs — branches per answer (Chris, 6 Dec 2026): New Cars / Used Cars / Hybrid, each its own path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendStep, flowLayout, isBranching, newFlow, removeStep, answerRoute, routeTarget } from '../../components/widgets/flows/flowModel.ts';

function chooser() {
  const flow = newFlow('Dealer');
  flow.steps[0].options = ['New Cars', 'Used Cars', 'Hybrid'].map((label, i) => ({ id: `o${i}`, label, next: 'next' }));
  flow.steps = [flow.steps[0]]; // just the Radio buttons step
  return flow;
}

// Follow the runtime routes from step 0 for one answer: the titles a visitor would walk through.
function path(flow, optionId) {
  const out = [];
  let i = 0;
  let first = true;
  while (i != null && out.length < 30) {
    const s = flow.steps[i];
    out.push(s.title);
    const route = first ? answerRoute(s, [optionId]) : s.next;
    first = false;
    i = routeTarget(flow.steps, i, route);
  }
  return out;
}

test('a plain list stays a plain list (no branches, adding after the last step keeps "next")', () => {
  let flow = newFlow();
  const layout = flowLayout(flow.steps);
  assert.deepEqual(layout.nodes.map((n) => n.kind), ['step', 'step']);
  assert.equal(layout.unreached.length, 0);
  const { flow: next, step } = appendStep(flow, 'message', layout.attach);
  assert.equal(next.steps.length, 3);
  assert.equal(next.steps[1].next, 'next');
  assert.equal(step.next, 'next');
  assert.equal(isBranching(next.steps[0]), false);
});

test('+ Branch on each answer gives each its own path ending with its own handoff', () => {
  let flow = chooser();
  const ids = {};
  for (const o of flow.steps[0].options) {
    const made = appendStep(flow, 'text', { stepId: flow.steps[0].id, optionId: o.id });
    flow = made.flow;
    made.step.title = `${o.label} question`;
    const handoff = appendStep(flow, 'handoff', { stepId: made.step.id });
    flow = handoff.flow;
    handoff.step.title = `${o.label} team`;
    ids[o.label] = o.id;
  }
  assert.equal(isBranching(flow.steps[0]), true);
  assert.deepEqual(path(flow, ids['New Cars']), ['Radio buttons', 'New Cars question', 'New Cars team']);
  assert.deepEqual(path(flow, ids['Used Cars']), ['Radio buttons', 'Used Cars question', 'Used Cars team']);
  assert.deepEqual(path(flow, ids.Hybrid), ['Radio buttons', 'Hybrid question', 'Hybrid team']);

  const layout = flowLayout(flow.steps);
  assert.equal(layout.nodes[1].kind, 'branches');
  const branches = layout.nodes[1].branches;
  assert.deepEqual(branches.map((b) => b.label), ['New Cars', 'Used Cars', 'Hybrid']);
  assert.deepEqual(branches.map((b) => b.nodes.length), [2, 2, 2]);
  assert.deepEqual(branches.map((b) => b.attach), [null, null, null], 'a branch ending at a handoff takes no more steps');
  assert.equal(layout.endsInBranches, true);
  assert.equal(layout.unreached.length, 0);
  // Every route still points forward (what the server accepts).
  flow.steps.forEach((s, i) => {
    for (const r of [s.next, ...s.options.map((o) => o.next)]) {
      if (r !== 'next' && r !== 'end') assert.ok(flow.steps.findIndex((x) => x.id === r) > i, `${s.title} → ${r}`);
    }
  });
});

test('an answer left on "Next step" follows the step\'s own route as its own column', () => {
  const base = newFlow(); // Radio buttons (2 answers) → AI response
  const { flow } = appendStep(base, 'handoff', { stepId: base.steps[0].id, optionId: base.steps[0].options[0].id });
  const layout = flowLayout(flow.steps);
  const branches = layout.nodes[1].branches;
  assert.equal(flow.steps[1].next, 'end', 'the AI step no longer runs into the new branch step');
  assert.deepEqual(branches.map((b) => flow.steps[b.nodes[0].index].type), ['handoff', 'ai']);
  assert.deepEqual(branches[1].attach, { stepId: flow.steps[1].id });
});

test('an answer that ends the flow is an empty branch whose + Add step starts it', () => {
  const flow = chooser();
  flow.steps[0].options[2].next = 'end';
  const branches = flowLayout(flow.steps).nodes[1].branches;
  assert.equal(branches[2].nodes.length, 0);
  assert.deepEqual(branches[2].attach, { stepId: flow.steps[0].id, optionId: 'o2' });
});

test('branches that meet again continue below them once', () => {
  const flow = chooser();
  let f = appendStep(flow, 'message', { stepId: flow.steps[0].id, optionId: 'o0' }).flow;
  f = appendStep(f, 'message', { stepId: f.steps[0].id, optionId: 'o1' }).flow;
  const shared = appendStep(f, 'ai', { stepId: f.steps[1].id });
  f = shared.flow;
  f.steps[2].next = shared.step.id; // the second branch also goes on to the AI step
  f.steps[0].options[2].next = shared.step.id; // and Hybrid goes straight there
  const layout = flowLayout(f.steps);
  assert.deepEqual(layout.nodes.map((n) => n.kind), ['step', 'branches', 'step']);
  assert.equal(f.steps[layout.nodes[2].index].type, 'ai');
  assert.deepEqual(layout.nodes[1].branches.map((b) => b.ending), ['join', 'join', 'join']);
});

test('steps nothing leads to are listed so they can still be edited', () => {
  const base = newFlow();
  let f = appendStep(base, 'message', { stepId: base.steps[0].id, optionId: base.steps[0].options[0].id }).flow;
  f = appendStep(f, 'message', { stepId: f.steps[0].id, optionId: f.steps[0].options[1].id }).flow;
  // Both answers branched, so the original AI step is no longer on any path.
  assert.deepEqual(flowLayout(f.steps).unreached, [1]);
});

test('deleting the first step of a branch keeps the rest of the branch on the answer', () => {
  const flow = chooser();
  const a = appendStep(flow, 'text', { stepId: flow.steps[0].id, optionId: 'o0' });
  const b = appendStep(a.flow, 'handoff', { stepId: a.step.id });
  const after = removeStep(b.flow, a.step.id);
  assert.equal(after.steps[0].options[0].next, b.step.id);
  assert.equal(after.steps.length, 2);
  // A plain list: deleting the middle step joins its neighbours.
  const plain = newFlow();
  const p = appendStep(plain, 'message', flowLayout(plain.steps).attach).flow;
  const joined = removeStep(p, p.steps[1].id);
  assert.deepEqual(joined.steps.map((s) => s.type), ['radio', 'message']);
  assert.equal(routeTarget(joined.steps, 0, joined.steps[0].next), 1);
});
