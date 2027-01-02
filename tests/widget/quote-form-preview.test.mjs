// tests/widget/quote-form-preview.test.mjs — the homepage preview's quote form (2 Jan 2027), as the live widget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, answer, openPricing, needsAi } from '../../components/widgets/preview/previewChat.ts';
import { newFlow, newStep } from '../../components/widgets/flows/flowModel.ts';

const FIELDS = [
  { id: 'f-type', label: 'Project type', type: 'dropdown', required: true, options: [{ id: 'o-a', label: 'Supply only' }] },
  { id: 'f-pics', label: 'Photos', type: 'upload', required: false },
];
const formStep = () => ({ ...newStep('text'), id: 't1', fields: FIELDS });
const flow = (...rest) => ({ ...newFlow(), steps: [formStep(), ...rest] });
const FORM = { values: { 'f-type': 'o-a' }, fileNames: { 'f-pics': ['a.jpg'] } };

test('a form step waits with its fields; Send answers in words and moves on', () => {
  let s = start({ name: 'Casey', message: 'Hi' }, flow({ ...newStep('handoff'), id: 'h1', next: 'end' }));
  const item = s.items.findLast((it) => it.kind === 'agent' && it.step);
  assert.deepEqual(item.step.fields.map((f) => f.id), ['f-type', 'f-pics']);
  assert.equal(answer(s, { form: { values: {}, fileNames: {} } }), s, 'a required field left empty: nothing moves');
  s = answer(s, { form: FORM });
  assert.ok(s.items.some((it) => it.kind === 'visitor' && it.body === 'Project type: Supply only\nPhotos: 1 file'));
  assert.equal(s.items.find((it) => it.step?.stepId === 't1').step.answered, true);
  assert.equal(s.handedOff, true);
});

test('typing while the form waits ends the flow (as a choice step) and the AI answers', () => {
  let s = start({ name: 'Casey', message: 'Hi' }, flow({ ...newStep('handoff'), id: 'h1', next: 'end' }));
  s = answer(s, { text: 'Just call me' });
  assert.equal(s.running, false);
  assert.ok(s.pending);
  assert.equal(s.items.find((it) => it.step?.stepId === 't1').step.answered, true);
  assert.equal(needsAi(s).transcript.at(-1).body, 'Just call me');
});

test('a walk keeps the form as /flow/reply takes it: {step_id, fields}, uploads as file names', () => {
  let s = openPricing(flow({ ...newStep('ai'), id: 'a1' }));
  s = answer(s, { form: FORM });
  assert.deepEqual(s.flowAnswers, [{ step_id: 't1', fields: { 'f-type': 'o-a', 'f-pics': ['a.jpg'] } }]);
});

test('Preview / Test panel files: by name, 3 in total, the chat types and messages (as widget-core)', async () => {
  const { formFilesAccept } = await import('../../components/widgets/flows/flowFields.ts');
  const core = await import('../../public/widget-core.js');
  const f = (name, type = 'image/png', size = 10) => ({ name, type, size });
  const picked = [f('a.png'), f('b.exe', 'application/x-msdownload'), f('big.pdf', 'application/pdf', 6 * 1024 * 1024)];
  const mine = formFilesAccept({}, 'p', picked);
  const live = core.flowFormFilesAccept({}, 'p', picked);
  assert.deepEqual(mine.fileNames.p, live.files.p.map((x) => x.name));
  assert.equal(mine.error, live.error);
  const full = formFilesAccept({ p: ['a', 'b'], q: ['c'] }, 'q', [f('d.png')]);
  assert.deepEqual(full.fileNames.q, ['c']);
  assert.equal(full.error, core.flowFormFilesAccept({ p: [f('a'), f('b')], q: [f('c')] }, 'q', [f('d.png')]).error);
});

test('Preview / Test panel: × takes one picked file off; long names are cut to 255 on the walk', async () => {
  const { removeFormFile, formAnswerPayload } = await import('../../components/widgets/flows/flowFields.ts');
  assert.deepEqual(removeFormFile({ p: ['a', 'b', 'c'], q: ['d'] }, 'p', 1), { p: ['a', 'c'], q: ['d'] });
  const long = `${'b'.repeat(300)}.pdf`;
  const names = formAnswerPayload('t1', FIELDS, { 'f-type': 'o-a' }, { 'f-pics': [long] }).fields['f-pics'];
  assert.equal(names[0].length, 255);
  assert.ok(names[0].endsWith('.pdf'));
});

test('the Preview card marks a required upload field aria-required', async () => {
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { default: PreviewFormCard } = await import('../../components/widgets/preview/PreviewFormCard.tsx');
  const html = renderToStaticMarkup(React.createElement(PreviewFormCard, { stepId: 't1', fields: [{ id: 'up', label: 'Plans', type: 'upload', required: true }], onSend: () => {} }));
  assert.match(html, /<button id="pf-t1-up"[^>]*aria-required="true"/);
});
