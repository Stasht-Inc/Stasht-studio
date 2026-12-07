// tests/widget/flowPageTriggers.test.mjs — page triggers in the flow builder model (Chris, 7 Dec 2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newFlow, normalizeFlow, validateFlow, flowStart, withStart, withPageFields, addTriggerPage, triggerPagesProblem,
  triggerSummary, askDetailsOf, DEFAULT_TRIGGER, PAGE_TRIGGER, PAGES_REQUIRED_MESSAGE, PAGES_MAX_MESSAGE, TRIGGER_PAGES_MAX,
  START_OPTIONS, ASK_DETAILS_OPTIONS, ASK_DETAILS_HELP,
} from '../../components/widgets/flows/flowModel.ts';

const pageFlow = (pages, extra = {}) => ({ ...newFlow('Finance'), start: 'pages', trigger_pages: pages, ...extra });

test('labels are the agreed ones', () => {
  assert.deepEqual(START_OPTIONS.map((o) => o.label), ['When a message matches', 'On specific pages']);
  assert.deepEqual(ASK_DETAILS_OPTIONS.map((o) => o.label), ['Ask first', 'Ask after answers']);
  assert.match(ASK_DETAILS_HELP, /^Ask first: the contact form opens when the visitor taps the pop-up\. Ask after answers:/);
  assert.equal(PAGES_REQUIRED_MESSAGE, 'Add at least one page.');
  assert.equal(PAGE_TRIGGER, 'When a visitor opens one of these pages');
});

test('a new flow starts on a message, asks first, no pages', () => {
  const f = newFlow();
  assert.equal(flowStart(f), 'message');
  assert.equal(askDetailsOf(f), 'first');
  assert.deepEqual(f.trigger_pages, []);
});

test('flows from an older API (no page fields) are message flows; saved page flows load in page mode', () => {
  const old = { name: 'x', trigger_instruction: 't', steps: [], is_enabled: true };
  assert.deepEqual(withPageFields(old), { ...old, trigger_pages: [], ask_details: 'first', start: 'message' });
  const saved = withPageFields({ ...old, trigger_pages: ['/financing'], ask_details: 'after' });
  assert.equal(saved.start, 'pages');
  assert.equal(saved.ask_details, 'after');
  assert.equal(askDetailsOf({ ...old, ask_details: 'later' }), 'first');
});

test('page mode needs at least one page; message mode never complains about pages', () => {
  assert.equal(validateFlow(pageFlow([])), PAGES_REQUIRED_MESSAGE);
  assert.equal(triggerPagesProblem(pageFlow([])), PAGES_REQUIRED_MESSAGE);
  assert.equal(validateFlow(pageFlow(['/financing'])), null);
  assert.equal(triggerPagesProblem({ ...newFlow(), trigger_pages: [] }), null);
  const many = Array.from({ length: TRIGGER_PAGES_MAX + 1 }, (_, i) => `/p${i}`);
  assert.equal(triggerPagesProblem(pageFlow(many)), PAGES_MAX_MESSAGE);
});

test('page mode allows an empty trigger instruction; message mode still requires one', () => {
  assert.equal(validateFlow(pageFlow(['/financing'], { trigger_instruction: '' })), null);
  assert.equal(validateFlow({ ...newFlow(), trigger_instruction: '  ' }), 'Add a flow name, trigger, and at least one step.');
});

test('normalizeFlow sends pages only in page mode and keeps the typed instruction', () => {
  const p = normalizeFlow(pageFlow([' /financing ', '/loans'], { trigger_instruction: 'Finance questions ', ask_details: 'after' }));
  assert.deepEqual(p.trigger_pages, ['/financing', '/loans']);
  assert.equal(p.ask_details, 'after');
  assert.equal(p.trigger_instruction, 'Finance questions');
  const m = normalizeFlow({ ...pageFlow(['/financing']), start: 'message' });
  assert.deepEqual(m.trigger_pages, []);
  assert.equal(m.ask_details, 'first');
});

test('withStart keeps the typed instruction across modes; the page default becomes the message default', () => {
  const typed = withStart(withStart({ ...newFlow(), trigger_instruction: 'Asks about loans' }, 'pages'), 'message');
  assert.equal(typed.trigger_instruction, 'Asks about loans');
  assert.equal(withStart({ ...newFlow(), trigger_instruction: PAGE_TRIGGER }, 'message').trigger_instruction, DEFAULT_TRIGGER);
  assert.equal(withStart({ ...newFlow(), trigger_instruction: '' }, 'message').trigger_instruction, DEFAULT_TRIGGER);
  assert.equal(withStart(newFlow(), 'pages').start, 'pages');
});

test('addTriggerPage reuses the widget page rules: paths, links on the widget site, sections, duplicates, max', () => {
  assert.deepEqual(addTriggerPage('/financing/', [], []).pages, ['/financing']);
  assert.deepEqual(addTriggerPage('https://www.shop.example/inventory/*?x=1', [], ['shop.example']).pages, ['/inventory/*']);
  assert.match(addTriggerPage('https://other.example/x', [], ['shop.example']).error, /isn't on your website/);
  assert.deepEqual(addTriggerPage('/', [], []).pages, ['/']); // the home page is fine for a flow
  assert.deepEqual(addTriggerPage('/Financing', ['/financing'], []).pages, ['/financing']);
  assert.deepEqual(addTriggerPage('   ', ['/a'], []).pages, ['/a']);
  assert.match(addTriggerPage('/a b', [], []).error, /without spaces/);
  const full = Array.from({ length: TRIGGER_PAGES_MAX }, (_, i) => `/p${i}`);
  assert.equal(addTriggerPage('/one-more', full, []).error, PAGES_MAX_MESSAGE);
});

test('triggerSummary: the instruction, or the first 3 pages then +N more', () => {
  assert.equal(triggerSummary(newFlow()), DEFAULT_TRIGGER);
  assert.equal(triggerSummary(pageFlow(['/financing', '/loans'])), 'On /financing, /loans');
  assert.equal(triggerSummary(pageFlow(['/a', '/b', '/c', '/d', '/e'])), 'On /a, /b, /c +2 more');
  assert.equal(triggerSummary(pageFlow([])), 'On specific pages');
});
