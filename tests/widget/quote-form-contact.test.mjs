// tests/widget/quote-form-contact.test.mjs — Chris, 2 Jan 2027: the quote form holds project details; the Contact details
// step right after it (a page flow asking 'after') collects the email and phone. Builder, website walk and Preview.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../public/widget-core.js';
import { contactBefore, contactSlot, newFlow, newStep, normalizeFlow, withContactSlot } from '../../components/widgets/flows/flowModel.ts';
import { openAskAfter, answer, withDetails } from '../../components/widgets/preview/previewChat.ts';

const FIELDS = [
  { id: 'f-type', label: 'Project type', type: 'dropdown', required: true, options: [{ id: 'o-a', label: 'Supply only' }] },
  { id: 'f-pics', label: 'Photos', type: 'upload', required: false },
];
const builderFlow = () => ({
  ...newFlow(), name: 'Quote', trigger_pages: ['/quote'], page_url: 'https://example.com/quote', ask_details: 'after',
  steps: [{ ...newStep('text'), id: 't1', fields: FIELDS }, { ...newStep('message'), id: 'm1' }, { ...newStep('handoff'), id: 'h1', next: 'end' }],
});

test('builder: the Contact details card sits right after the quote form, and saves there', () => {
  const placed = withContactSlot(builderFlow(), 1);
  assert.equal(contactSlot(placed), 1);
  assert.equal(contactBefore(placed, 'm1'), true, 'asked before the step after the form');
  assert.equal(contactBefore(placed, 't1'), false, 'not before the form');
  const saved = normalizeFlow(placed, ['example.com']);
  assert.equal(saved.ask_details, 'after');
  assert.equal(saved.steps[0].details_after, true);
  assert.equal(saved.steps[0].fields.length, 2);
});

const walkFlow = () => core.pageFlowsFrom({ page_flows: [{ id: 3, pages: ['/quote'], ask_details: 'after', steps: [
  { id: 't1', type: 'text', prompt: 'Tell us about the project.', fields: FIELDS, details_after: true },
  { id: 'm1', type: 'message', prompt: 'Thanks!' },
  { id: 'h1', type: 'handoff', next: 'end' },
] }] })[0];

test('website walk: the form waits first, its Send brings the contact form, its files wait for the lead', () => {
  const flow = walkFlow();
  assert.equal(core.pageFlowAsksLater(flow), true);
  const start = core.pageFlowWalk(flow.steps, 't1');
  assert.equal(start.waiting?.id, 't1');
  assert.equal(start.details, false);
  const form = { values: { 'f-type': 'o-a' }, fileNames: { 'f-pics': ['kitchen.jpg'] } };
  assert.deepEqual(core.pageFlowAnswer(flow.steps[0], [], '', form), { step_id: 't1', fields: { 'f-type': 'o-a', 'f-pics': ['kitchen.jpg'] } });
  assert.equal(core.pageFlowAfterAnswer(flow.steps, flow.steps[0], []).details, true, 'the contact form comes next');
  // After /submit the files go to …/flow-files; a 201 is done, a failure puts them in the typing box.
  assert.equal(core.flowFilesOutcome(201, 0), 'done');
  assert.match(core.flowFilesUrl('https://api', 'w_abc'), /\/widgets\/w_abc\/flow-files$/);
});

test('Preview: form, then the contact form, then the flow carries on', () => {
  let s = openAskAfter(withContactSlot(builderFlow(), 1));
  assert.ok(s.items.some((it) => it.step?.fields?.length));
  s = answer(s, { form: { values: { 'f-type': 'o-a' }, fileNames: {} } });
  assert.equal(s.details, true);
  s = withDetails(s, '/quote');
  assert.equal(s.handedOff, true);
});
