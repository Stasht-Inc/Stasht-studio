// tests/leads/flowRunsTimeline.test.mjs — a lead's flow runs as "Answers" rows inside the conversation (Chris, 2 Jan 2027:
// "what exactly does Flow answers mean? why is this at the top of the chat?"). Each run sits at the point it started,
// a run with no answers is not shown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowRunTimelineItems, flowRunHasAnswers, flowRunTitle, FLOW_ANSWERS_LABEL } from '../../components/leads/flowRunsTimeline.ts';

const run = (over) => ({ id: 1, flow_name: 'RWS - Website (Main)', status: 'completed', started_at: '2027-01-02T10:00:00+00:00', answers: [{ title: 'Topic', prompt: 'What can we help with?', answer: 'Flooring' }], ...over });

test('the label is "Answers", the row title names the flow', () => {
  assert.equal(FLOW_ANSWERS_LABEL, 'Answers');
  assert.equal(flowRunTitle(run()), 'Answers · RWS - Website (Main)');
  assert.equal(flowRunTitle(run({ flow_name: '  ' })), 'Answers', 'a blank flow name: just "Answers"');
  assert.equal(flowRunTitle(run({ flow_name: null })), 'Answers');
});

test('a run with no answers is not shown', () => {
  assert.equal(flowRunHasAnswers(run()), true);
  assert.equal(flowRunHasAnswers(run({ answers: [] })), false);
  assert.equal(flowRunHasAnswers(run({ answers: null })), false);
  const items = flowRunTimelineItems([run({ id: 1 }), run({ id: 2, answers: [] }), run({ id: 3, answers: undefined })], '');
  assert.deepEqual(items.map((i) => i.data.id), [1]);
});

test('each run is dated by started_at so it sorts among the messages', () => {
  const items = flowRunTimelineItems([run({ id: 2, started_at: '2027-01-02T11:00:00Z' }), run({ id: 1 })], '');
  assert.deepEqual(items.map((i) => [i._type, i.data.id, i._date]), [
    ['flowRun', 2, Date.parse('2027-01-02T11:00:00Z')],
    ['flowRun', 1, Date.parse('2027-01-02T10:00:00+00:00')],
  ]);
  const msgs = [{ _type: 'message', _date: Date.parse('2027-01-02T09:00:00Z') }, { _type: 'message', _date: Date.parse('2027-01-02T10:30:00Z') }];
  const sorted = [...items, ...msgs].sort((a, b) => a._date - b._date).map((i) => i._type + (i.data ? i.data.id : ''));
  assert.deepEqual(sorted, ['message', 'flowRun1', 'message', 'flowRun2']);
});

test('no or a bad started_at: the run goes to the start of the conversation (never NaN)', () => {
  for (const started_at of [null, undefined, '', 'not a date']) {
    const [item] = flowRunTimelineItems([run({ started_at })], '');
    assert.equal(item._date, 0, String(started_at));
  }
});

test('searching the thread keeps only runs whose flow name, question or answer matches', () => {
  const runs = [run({ id: 1 }), run({ id: 2, flow_name: 'Quote', answers: [{ title: 'Size', prompt: 'How big is the room?', answer: '12 x 14' }] })];
  assert.deepEqual(flowRunTimelineItems(runs, 'flooring').map((i) => i.data.id), [1], 'by answer');
  assert.deepEqual(flowRunTimelineItems(runs, 'room').map((i) => i.data.id), [2], 'by question');
  assert.deepEqual(flowRunTimelineItems(runs, 'quote').map((i) => i.data.id), [2], 'by flow name');
  assert.deepEqual(flowRunTimelineItems(runs, 'nothing here'), []);
});

test('no runs → nothing', () => {
  assert.deepEqual(flowRunTimelineItems([], ''), []);
  assert.deepEqual(flowRunTimelineItems(undefined, ''), []);
});

test('search finds a form field label or value', () => {
  const run = { id: 1, flow_name: 'Quote', status: 'completed', started_at: null, answers: [{ title: 'Quote', prompt: 'Tell us', answer: 'Project type: Supply only', kind: 'form', fields: [{ id: 'f-size', label: 'Measurements', type: 'short_text', value: '3m x 2m' }] }] };
  assert.equal(flowRunTimelineItems([run], '3m x 2m').length, 1);
  assert.equal(flowRunTimelineItems([run], 'measurements').length, 1);
  assert.equal(flowRunTimelineItems([run], 'nothing like it').length, 0);
});
