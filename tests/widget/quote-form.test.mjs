// tests/widget/quote-form.test.mjs — quote form fields (Chris, 2 Jan 2027) in widget-core: parsing, checks, text, views, requests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../public/widget-core.js';
import { formAnswerText, formValueErrors, FORM_MESSAGES } from '../../components/widgets/flows/flowFields.ts';

function h(tag, props = {}, ...children) {
  const el = { tag, attrs: {}, listeners: {}, children: [], disabled: false };
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.listeners[key.slice(2)] = value;
    else { el.attrs[key] = value === true ? '' : String(value); if (key === 'disabled') el.disabled = true; }
  }
  for (const child of children.flat(Infinity)) if (child !== undefined && child !== null && child !== false) el.children.push(child);
  return el;
}
const find = (el, pred, out = []) => { if (el && typeof el === 'object') { if (pred(el)) out.push(el); el.children.forEach((c) => find(c, pred, out)); } return out; };

const FIELDS = [
  { id: 'f-type', label: 'Project type', type: 'dropdown', required: true, options: [{ id: 'o-a', label: 'Supply only' }] },
  { id: 'f-size', label: 'Measurements', type: 'short_text', required: false },
  { id: 'f-date', label: 'Needed by', type: 'date', required: false },
  { id: 'f-pics', label: 'Photos', type: 'upload', required: false },
];
const raw = (extra = {}) => ({ run_id: 9, step_id: 't1', type: 'text', options: [], answered: false, fields: FIELDS, ...extra });
const file = (name, type = 'image/png', size = 10) => ({ name, type, size });

test('flowStepFrom keeps a form; an older API or junk keeps a text question', () => {
  assert.deepEqual(core.flowStepFrom(raw()).fields.map((f) => f.id), ['f-type', 'f-size', 'f-date', 'f-pics']);
  assert.equal(core.flowStepFrom(raw({ fields: undefined })).fields, undefined);
  assert.equal(core.flowStepFrom(raw({ fields: [{ id: '', label: 'x', type: 'short_text' }, { id: 'a', label: 'A', type: 'nope' }] })).fields, undefined);
  assert.deepEqual(core.pageFlowsFrom({ page_flows: [{ id: 1, pages: ['/q'], steps: [{ id: 't1', type: 'text', prompt: 'Hi', fields: FIELDS }] }] })[0].steps[0].fields.length, 4);
});

test('the checks and the text match Studio and the server', () => {
  const cases = [
    [{}, {}],
    [{ 'f-type': 'o-a', 'f-date': '2027-02-30' }, {}],
    [{ 'f-type': 'o-a', 'f-size': 'a'.repeat(201) }, {}],
    [{ 'f-type': 'o-a' }, { 'f-pics': ['a', 'b', 'c', 'd'] }],
  ];
  for (const [values, names] of cases) {
    const files = Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.map((n) => file(n))]));
    assert.deepEqual(core.flowFormErrors(FIELDS, values, files), formValueErrors(FIELDS, values, names));
  }
  assert.equal(core.flowFormText(FIELDS, { 'f-type': 'o-a', 'f-size': '3m' }, { 'f-pics': ['a.jpg'] }), formAnswerText(FIELDS, { 'f-type': 'o-a', 'f-size': '3m' }, { 'f-pics': ['a.jpg'] }));
  assert.equal(core.FLOW_FORM_MESSAGES.required, FORM_MESSAGES.required);
});

test('files: 3 in total across the form, the chat types and sizes', () => {
  let r = core.flowFormFilesAccept({}, 'f-pics', [file('a.png'), file('b.exe', 'application/x-msdownload')]);
  assert.equal(r.files['f-pics'].length, 1);
  assert.match(r.error, /JPG, PNG/);
  r = core.flowFormFilesAccept({ 'f-pics': [file('a'), file('b'), file('c')] }, 'f-pics', [file('d')]);
  assert.equal(r.files['f-pics'].length, 3);
  assert.match(r.error, /up to 3/);
});

test('flowFormView: labels with *, inputs by type, errors under fields, Send', () => {
  const m = core.chatMessageFrom({ id: 5, from: 'team', body: 'Tell us about it.', is_ai: true, flow_step: raw() });
  const sent = [];
  const view = core.flowFormView(h, m, { values: { 'f-size': '3m' }, errors: { 'f-type': 'This field is required.' }, files: {}, onSend: () => sent.push(1) });
  const labels = find(view, (e) => e.tag === 'label').map((e) => JSON.stringify(e.children));
  assert.ok(labels.some((l) => l.includes('Project type') && l.includes('*')));
  assert.equal(find(view, (e) => e.tag === 'select').length, 1);
  assert.equal(find(view, (e) => e.tag === 'input' && e.attrs.type === 'date').length, 1);
  assert.equal(find(view, (e) => e.tag === 'input' && e.attrs.type === 'file').length, 1);
  assert.equal(find(view, (e) => e.attrs.class === 'err' && JSON.stringify(e.children).includes('required')).length, 1);
  const send = find(view, (e) => e.tag === 'button' && JSON.stringify(e.children).includes('Send'))[0];
  send.listeners.click();
  assert.deepEqual(sent, [1]);
  assert.equal(core.flowFormView(h, m, { answered: true }), null);
  assert.equal(core.flowFormView(h, core.chatMessageFrom({ id: 6, from: 'team', body: 'x', is_ai: true, flow_step: raw({ fields: undefined }) }), {}), null);
});

test('requests: JSON without files, multipart with them', () => {
  const json = core.flowFormRequest({ 'X-Widget-Chat-Token': 't' }, { runId: 9, stepId: 't1', fields: FIELDS, values: { 'f-type': 'o-a', 'f-size': ' ' }, files: {} });
  assert.deepEqual(JSON.parse(json.body), { run_id: 9, step_id: 't1', fields: { 'f-type': 'o-a' } });
  const multi = core.flowFormRequest({ 'X-Widget-Chat-Token': 't', 'Content-Type': 'application/json' }, { runId: 9, stepId: 't1', fields: FIELDS, values: { 'f-type': 'o-a' }, files: { 'f-pics': [new Blob(['x'], { type: 'image/png' })] } });
  assert.ok(multi.body instanceof FormData);
  assert.equal(multi.headers['Content-Type'], undefined);
  assert.deepEqual([...multi.body.getAll('file_fields[]')], ['f-pics']);
  assert.equal(multi.body.get('fields[f-type]'), 'o-a');
  assert.equal(core.flowFilesUrl('https://api', 'w_abc'), 'https://api/widgets/w_abc/flow-files');
  assert.deepEqual(core.flowFormServerErrors({ errors: { 'fields.f-type': ['This field is required.'], fields: ['Fill in at least one field.'] } }), { 'f-type': 'This field is required.', '': 'Fill in at least one field.' });
});

test('the walk: payload, text and the local bubble', () => {
  const step = core.pageFlowsFrom({ page_flows: [{ id: 1, pages: ['/q'], steps: [{ id: 't1', type: 'text', prompt: 'Hi', fields: FIELDS }] }] })[0].steps[0];
  const form = { values: { 'f-type': 'o-a' }, fileNames: { 'f-pics': ['a.jpg'] } };
  assert.deepEqual(core.pageFlowAnswer(step, [], '', form), { step_id: 't1', fields: { 'f-type': 'o-a', 'f-pics': ['a.jpg'] } });
  assert.equal(core.pageFlowAnswerText(step, [], '', form), 'Project type: Supply only\nPhotos: 1 file');
  assert.equal(core.pageFlowAnswerMessage(step, [], '', -3, form).body, 'Project type: Supply only\nPhotos: 1 file');
  assert.deepEqual(core.pageFlowAnswer({ id: 't2', type: 'text' }, [], ' hi '), { step_id: 't2', text: 'hi' }); // unchanged
});

import { readFileSync } from 'node:fs';
const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');

test('the embed reaches the form helpers through core with guards, never named imports', () => {
  for (const name of ['flowFormView', 'flowFormErrors', 'flowFormRequest', 'flowFormFilesAccept', 'flowFilesRequest', 'flowFormServerErrors']) {
    assert.match(embed, new RegExp(`typeof core\\.${name} === 'function'`), name);
    assert.doesNotMatch(embed, new RegExp(`import \\{[^}]*\\b${name}\\b`), name);
  }
  assert.match(embed, /sendFlowFormFiles\(/);
});

test('walk files: done on 2xx or 409; retried on 503 or no network after 2 s, 5 s, 10 s; otherwise back to the typing box', () => {
  assert.deepEqual(core.FLOW_FILES_RETRY_MS, [2000, 5000, 10000]);
  assert.equal(core.flowFilesOutcome(201, 0), 'done');
  assert.equal(core.flowFilesOutcome(409, 0), 'done');
  assert.deepEqual([0, 1, 2, 3].map((a) => core.flowFilesOutcome(503, a)), ['retry', 'retry', 'retry', 'failed']);
  assert.deepEqual([0, 3].map((a) => core.flowFilesOutcome(0, a)), ['retry', 'failed']);
  for (const status of [404, 422, 500]) assert.equal(core.flowFilesOutcome(status, 0), 'failed');
  assert.equal(core.FLOW_FILES_FAILED, "Your files couldn't be sent. Please attach them here.");
  const items = [{ fieldId: 'p', file: file('a.png') }, { fieldId: 'p', file: file('b.pdf', 'application/pdf') }];
  assert.deepEqual(core.flowFilesBack(items, 0).map((f) => f.name), ['a.png', 'b.pdf']);
  assert.deepEqual(core.flowFilesBack(items, 2).map((f) => f.name), ['a.png'], 'never past 3 in the typing box');
});

test('the walk shortens a file name over 255 characters, keeping its extension', () => {
  const long = `${'a'.repeat(300)}.jpeg`;
  assert.equal(core.flowFormFileName(long).length, 255);
  assert.ok(core.flowFormFileName(long).endsWith('.jpeg'));
  assert.equal(core.flowFormFileName('plan.pdf'), 'plan.pdf');
  const step = core.pageFlowsFrom({ page_flows: [{ id: 1, pages: ['/q'], steps: [{ id: 't1', type: 'text', prompt: 'Hi', fields: FIELDS }] }] })[0].steps[0];
  const payload = core.pageFlowAnswer(step, [], '', { values: { 'f-type': 'o-a' }, fileNames: { 'f-pics': [long] } });
  assert.equal(payload.fields['f-pics'][0].length, 255);
});

test('a required upload field says so to screen readers', () => {
  const fields = [{ id: 'up', label: 'Plans', type: 'upload', required: true }];
  const m = core.chatMessageFrom({ id: 7, from: 'team', body: 'x', is_ai: true, flow_step: raw({ fields }) });
  const btn = find(core.flowFormView(h, m, {}), (e) => e.tag === 'button' && e.attrs.id === 'ff-t1-up')[0];
  assert.equal(btn.attrs['aria-required'], 'true');
});

test('project details only: an early email / phone field draws as short text; the contact form checks are unchanged', () => {
  assert.deepEqual(core.FLOW_FORM_TYPES, ['short_text', 'long_text', 'number', 'date', 'dropdown', 'upload']);
  assert.equal(core.flowFormEmailOk, undefined);
  assert.equal(core.flowFormPhoneE164, undefined);
  const old = [{ id: 'm', label: 'Email', type: 'email', required: true }, { id: 'p', label: 'Phone', type: 'phone', required: false }];
  const step = core.flowStepFrom(raw({ fields: old }));
  assert.deepEqual(step.fields.map((f) => f.type), ['short_text', 'short_text']);
  const view = core.flowFormView(h, core.chatMessageFrom({ id: 8, from: 'team', body: 'x', is_ai: true, flow_step: raw({ fields: old }) }), {});
  assert.deepEqual(find(view, (e) => e.tag === 'input').map((e) => e.attrs.type), ['text', 'text']);
  assert.deepEqual(core.flowFormErrors(step.fields, { m: 'anything' }, {}), {});
  assert.equal(core.isPlausibleEmail('jo@x.com'), true);
  assert.equal(core.isPlausiblePhone('4168181235'), true);
});
