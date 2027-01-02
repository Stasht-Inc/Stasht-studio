// tests/widget/ask-us-flow-model.test.mjs — Ask us as an editable flow (2 Jan 2027): the Product card step (Ask us flows
// only), "Tag the lead" on Team handoff / Text input steps, and their shaping and validation in Studio's flow model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAD_TAG_CHOICES, PRODUCT_ONLY_ASK_MESSAGE, PRODUCT_TYPE, STEP_TYPES, canTagLead, flowAnswerLabel, leadTagOf, newFlow, newStep, normalizeFlow,
  stepFieldErrors, stepTypesFor, validateFlow, VALIDATION_STEP_MESSAGE, withStartsFrom,
} from '../../components/widgets/flows/flowModel.ts';

const askFlow = (steps) => ({ ...newFlow('Ask us'), starts_from: 'ask', page_url: '/*', trigger_instruction: '', steps });

test('the Product card is a step type, shown in the palette only on an Ask us flow', () => {
  assert.equal(PRODUCT_TYPE, 'product');
  assert.deepEqual(STEP_TYPES.find((t) => t.type === 'product'), { type: 'product', label: 'Product card', detail: 'Show the tapped product' });
  assert.equal(STEP_TYPES[1].type, 'product', 'next to Message, as the server lists it');
  assert.ok(stepTypesFor(askFlow([])).some((t) => t.type === 'product'));
  for (const from of ['launcher', 'link']) {
    assert.ok(!stepTypesFor(withStartsFrom(askFlow([]), from)).some((t) => t.type === 'product'), from);
  }
  assert.equal(stepTypesFor(newFlow()).length, STEP_TYPES.length - 1);
});

test('a new Product card has no message and no options; its message is optional', () => {
  const step = newStep('product');
  assert.deepEqual([step.type, step.title, step.prompt, step.options], ['product', 'Product card', '', []]);
  assert.equal(validateFlow(askFlow([step])), null);
  assert.equal(stepFieldErrors(step).prompt, undefined);
  assert.equal(validateFlow(askFlow([{ ...step, prompt: 'x'.repeat(1001) }])), VALIDATION_STEP_MESSAGE);
  assert.equal(validateFlow(askFlow([{ ...step, title: '' }])), VALIDATION_STEP_MESSAGE);
});

test('a Product card outside an Ask us flow is refused, with the server\'s words', () => {
  const step = newStep('product');
  assert.equal(validateFlow(withStartsFrom(askFlow([step]), 'launcher')), PRODUCT_ONLY_ASK_MESSAGE);
  assert.equal(PRODUCT_ONLY_ASK_MESSAGE, 'Product cards only work in Ask us flows.');
});

test('Tag the lead: None / Quote / Rep on Team handoff and Text input steps only', () => {
  assert.deepEqual(LEAD_TAG_CHOICES.map((c) => [c.value, c.label]), [['', 'None'], ['quote', 'Quote'], ['rep', 'Rep']]);
  assert.deepEqual(['handoff', 'text', 'radio', 'product', 'visitor_question'].map((t) => canTagLead(newStep(t))), [true, true, false, false, false]);
  assert.equal(leadTagOf({ ...newStep('handoff'), lead_tag: 'rep' }), 'rep');
  assert.equal(leadTagOf({ ...newStep('handoff'), lead_tag: 'vip' }), '');

  const out = normalizeFlow(askFlow([
    { ...newStep('product'), prompt: '  Here it is  ' },
    { ...newStep('text'), lead_tag: 'quote' },
    { ...newStep('radio'), lead_tag: 'rep' },
    { ...newStep('handoff'), lead_tag: '' },
    { ...newStep('handoff'), lead_tag: 'rep' },
  ]));
  assert.equal(out.steps[0].prompt, '  Here it is  ', 'the message is kept as typed (the server trims)');
  assert.deepEqual(out.steps.map((s) => s.lead_tag), [undefined, 'quote', undefined, undefined, 'rep']);
  assert.ok(!('lead_tag' in out.steps[3]), 'None sends no tag');
});

test('Leads answers: a Product card\'s entry reads Product', () => {
  assert.equal(flowAnswerLabel({ kind: 'product', title: 'Product card', prompt: '' }), 'Product');
});

test('the Preview shows a Product card step as the tapped product\'s card and moves on', async () => {
  const { openNoContact } = await import('../../components/widgets/preview/previewChat.ts');
  const buttons = { ...newStep('buttons'), prompt: 'Happy to help. What are you inquiring about?' };
  const flow = { ...askFlow([newStep('product'), buttons]), ask_details: 'never' };
  const s = openNoContact(flow, null, [], { productId: 42, opener: 'I want to know more about 4x8 White Oak.', name: '4x8 White Oak' });
  const agents = s.items.filter((it) => it.kind === 'agent');
  assert.deepEqual(agents[0].askCards.map((c) => [c.id, c.title]), [[0, '4x8 White Oak']]);
  assert.equal(agents[0].body, '');
  assert.equal(agents[1].step.stepId, buttons.id, 'on to the Buttons step by itself');
  // With no product name (the builder's Preview): the sample product.
  const sample = openNoContact(flow).items.find((it) => it.askCards);
  assert.deepEqual([sample.askCards[0].title, sample.askCards[0].price], ['Sample product', '$148']);
});

test('the Test panel notes a tagged step', async () => {
  const { leadTagNote } = await import('../../components/widgets/flows/flowModel.ts');
  assert.equal(leadTagNote({ ...newStep('text'), lead_tag: 'quote' }), 'Tagged Quote');
  assert.equal(leadTagNote({ ...newStep('handoff'), lead_tag: 'rep' }), 'Tagged Rep');
  assert.equal(leadTagNote({ ...newStep('radio'), lead_tag: 'rep' }), null);
  assert.equal(leadTagNote(newStep('handoff')), null);
});

test('{product}: ‹product› in the builder, the tapped product (else "this product") at run time', async () => {
  const { productChipText, fillProductText, DEFAULT_TEAM_LABEL } = await import('../../components/widgets/flows/flowModel.ts');
  assert.equal(productChipText('What would you like to know about the {product}?'), 'What would you like to know about the ‹product›?');
  assert.equal(fillProductText('About the {product}?', '4x8 White Oak.'), 'About the 4x8 White Oak?');
  assert.equal(fillProductText('About the {product}?', null), 'About this product?');
  assert.equal(DEFAULT_TEAM_LABEL, "Widget's team (default)");
  const { openNoContact } = await import('../../components/widgets/preview/previewChat.ts');
  const q = { ...newStep('visitor_question'), prompt: 'What would you like to know about the {product}?' };
  const s = openNoContact({ ...askFlow([newStep('product'), q]), ask_details: 'never' }, null, [], { productId: 1, opener: 'Hi', name: '4x8 Walnut' });
  assert.ok(s.items.some((it) => it.body === 'What would you like to know about the 4x8 Walnut?'));
});

test('an unknown (newer) step type never breaks the model', () => {
  const odd = { id: 'x1', type: 'carousel', title: 'Later', prompt: 'Hi', next: 'next', options: [] };
  const flow = askFlow([odd, newStep('handoff')]);
  assert.doesNotThrow(() => normalizeFlow(flow));
  assert.doesNotThrow(() => validateFlow(flow));
  assert.doesNotThrow(() => stepFieldErrors(odd));
  assert.equal(stepTypesFor(flow).some((t) => t.type === 'carousel'), false, 'never offered in the library');
});
