// tests/widget/quote-form-model.test.mjs — quote form fields (Chris, 2 Jan 2027): Studio's field model, limits and shaping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIELD_LIMITS, FORM_MESSAGES, QUOTE_FIELDS, canvasFieldLabels, fieldDefinitionErrors, fieldsShape, formAnswerPayload, formAnswerText,
  formValueErrors, isFormStep, moveField, newField, withQuoteFields,
} from '../../components/widgets/flows/flowFields.ts';
import { FLOW_LIMITS, newFlow, newStep, normalizeFlow, stepFieldErrors, validateFlow, VALIDATION_STEP_MESSAGE } from '../../components/widgets/flows/flowModel.ts';

test('limits mirror the server', () => {
  assert.deepEqual(FIELD_LIMITS, { fields: 12, label: 60, dropdownOptions: 20, files: 3 });
  assert.equal(FLOW_LIMITS.fields, 12);
});

test('Add quote fields adds the preset once, with new ids, skipping labels already there', () => {
  const mine = [newField('short_text', 'Measurements')];
  const out = withQuoteFields(mine);
  assert.deepEqual(out.map((f) => f.label), ['Measurements', 'Project type', 'Quantity', 'Needed by', 'Photos or drawings', 'Notes']);
  assert.deepEqual(QUOTE_FIELDS.find((f) => f.label === 'Project type').options.map((o) => o.label), ['Supply only', 'Supply and install', 'Not sure']);
  assert.equal(new Set(out.flatMap((f) => [f.id, ...(f.options ?? []).map((o) => o.id)])).size, out.length + 3);
  assert.equal(withQuoteFields(out).length, out.length);
  assert.equal(withQuoteFields(Array.from({ length: 10 }, (_, i) => newField('short_text', `F${i}`))).length, 12); // stops at the limit
});

test('moveField and canvas labels', () => {
  const [a, b, c] = ['A', 'B', 'C'].map((l) => newField('short_text', l));
  assert.deepEqual(moveField([a, b, c], c.id, -1).map((f) => f.label), ['A', 'C', 'B']);
  assert.deepEqual(canvasFieldLabels([a, b, c, a, b, c]), { shown: ['A', 'B', 'C', 'A'], more: 2 });
});

test('normalizeFlow keeps fields only on text steps with some, trimmed; dropdown keeps options', () => {
  const flow = newFlow();
  const text = { ...newStep('text'), fields: [{ ...newField('dropdown', ' Kind '), options: [{ id: 'o1', label: ' A ' }] }, { ...newField('short_text', 'Size'), options: [{ id: 'x', label: 'x' }] }] };
  const radio = { ...newStep('radio'), fields: [newField()] };
  const empty = { ...newStep('text'), fields: [] };
  const out = normalizeFlow({ ...flow, steps: [text, radio, empty] });
  assert.deepEqual(out.steps[0].fields.map((f) => [f.label, f.options?.map((o) => o.label)]), [['Kind', ['A']], ['Size', undefined]]);
  assert.equal('fields' in out.steps[1], false);
  assert.equal('fields' in out.steps[2], false);
  assert.equal(isFormStep(out.steps[0]), true);
  assert.equal(isFormStep(empty), false);
});

test('validation: a bad field fails the step with a per-field message', () => {
  const f = { ...newField('dropdown', ''), options: [] };
  const step = { ...newStep('text'), fields: [f] };
  assert.equal(validateFlow({ ...newFlow(), steps: [step] }), VALIDATION_STEP_MESSAGE);
  const errors = stepFieldErrors(step);
  assert.equal(errors.field[f.id], 'Add a name for this field, or remove it.');
  assert.equal(fieldDefinitionErrors([f]).field[f.id], 'Add a name for this field, or remove it.');
  const noOpts = { ...newField('dropdown', 'Kind'), options: [] };
  assert.equal(fieldDefinitionErrors([noOpts]).field[noOpts.id], 'Add at least one option.');
});

test('visitor values: errors, readable text and payload as the server', () => {
  const fields = [
    { id: 'f-type', label: 'Project type', type: 'dropdown', required: true, options: [{ id: 'o-a', label: 'Supply only' }] },
    { id: 'f-qty', label: 'Quantity', type: 'number', required: false },
    { id: 'f-date', label: 'Needed by', type: 'date', required: false },
    { id: 'f-pics', label: 'Photos', type: 'upload', required: false },
  ];
  assert.deepEqual(formValueErrors(fields, { 'f-qty': 'four', 'f-date': '2027-02-30' }, {}), { 'f-type': FORM_MESSAGES.required, 'f-qty': FORM_MESSAGES.number, 'f-date': FORM_MESSAGES.date });
  assert.deepEqual(formValueErrors(fields, { 'f-type': 'o-a' }, { 'f-pics': ['a', 'b', 'c', 'd'] }), { 'f-pics': FORM_MESSAGES.files });
  assert.equal(formAnswerText(fields, { 'f-type': 'o-a', 'f-qty': '4' }, { 'f-pics': ['a.jpg', 'b.pdf'] }), 'Project type: Supply only\nQuantity: 4\nPhotos: 2 files');
  assert.deepEqual(formAnswerPayload('t1', fields, { 'f-type': 'o-a', 'f-qty': ' ' }, { 'f-pics': ['a.jpg'] }), { step_id: 't1', fields: { 'f-type': 'o-a', 'f-pics': ['a.jpg'] } });
  assert.equal(FORM_MESSAGES.date, 'Enter a date.');
  assert.deepEqual(formValueErrors([{ id: 'n', label: 'Notes', type: 'long_text', required: false }], {}, {}), { '': FORM_MESSAGES.empty });
});

test('fieldsShape strips fields from other types', () => {
  assert.equal('fields' in fieldsShape({ type: 'ai', fields: [newField()] }), false);
});

test('project details only: no email or phone type; an early saved one is short text', async () => {
  const { FIELD_TYPES, fieldTypeOf, FIELD_VALUE_MAX } = await import('../../components/widgets/flows/flowFields.ts');
  assert.deepEqual(FIELD_TYPES.map((t) => t.type), ['short_text', 'long_text', 'number', 'date', 'dropdown', 'upload']);
  assert.equal('email' in FIELD_VALUE_MAX || 'phone' in FIELD_VALUE_MAX, false);
  assert.equal('email' in FORM_MESSAGES || 'phone' in FORM_MESSAGES, false);
  assert.equal(fieldTypeOf('email'), 'short_text');
  assert.equal(fieldTypeOf('phone'), 'short_text');
  const old = [{ id: 'm', label: 'Email', type: 'email', required: true }];
  assert.deepEqual(formValueErrors(old, { m: 'not an email' }, {}), {}, 'checked as short text');
  assert.deepEqual(formValueErrors(old, { m: 'a'.repeat(201) }, {}), { m: FORM_MESSAGES.tooLong });
  assert.equal(formAnswerText(old, { m: 'jo@x.com' }, {}), 'Email: jo@x.com');
  const step = { ...newStep('text'), fields: old };
  assert.equal(normalizeFlow({ ...newFlow(), steps: [step] }).steps[0].fields[0].type, 'short_text', 'saved as short text');
});
