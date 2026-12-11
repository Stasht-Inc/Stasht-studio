// tests/widget/flowPageTriggers.test.mjs — page triggers in the flow builder model (Chris's trigger settings prototype,
// 7 Dec 2026: one Page URL per flow, the trigger instruction always shown, one flow per page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newFlow, normalizeFlow, validateFlow, flowStart, withPageFields, triggerPagesProblem, triggerSummary, triggerPageLabel,
  pageUrlFor, websiteUrl, askDetailsOf, PAGE_URL_REQUIRED_MESSAGE, DEFAULT_TRIGGER, PAGE_TRIGGER, PAGE_URL_HELP, PAGE_TAKEN_MESSAGE, ASK_DETAILS_OPTIONS, ASK_DETAILS_HELP,
} from '../../components/widgets/flows/flowModel.ts';

const pageFlow = (url, extra = {}) => ({ ...newFlow('Finance'), page_url: url, ...extra });

test('labels are the agreed ones', () => {
  assert.equal(PAGE_URL_HELP, 'Only one context flow can be assigned to each page.');
  assert.equal(PAGE_TAKEN_MESSAGE, 'Another flow already uses this page.');
  assert.deepEqual(ASK_DETAILS_OPTIONS.map((o) => o.label), ['Ask first', 'Ask after answers']);
  assert.match(ASK_DETAILS_HELP, /^Ask first: the contact form opens when the visitor taps the pop-up\. Ask after answers:/);
  assert.equal(PAGE_TRIGGER, 'When a visitor opens this page');
});

test('a new flow starts on a message, asks first, no page', () => {
  const f = newFlow();
  assert.equal(flowStart(f), 'message');
  assert.equal(askDetailsOf(f), 'first');
  assert.deepEqual(f.trigger_pages, []);
  assert.equal(f.page_url, undefined);
});

test('a filled Page URL makes it a page flow; a blank one does not', () => {
  assert.equal(flowStart(pageFlow('https://shop.example/financing')), 'pages');
  assert.equal(flowStart(pageFlow('   ')), 'message');
});

test('the Page URL starts as the website address (Chris, 7 Dec), and is required in the builder', () => {
  assert.equal(websiteUrl(['shop.example', 'b.example']), 'https://shop.example/');
  assert.equal(websiteUrl([]), '');
  const fresh = withPageFields(newFlow(), ['shop.example']);
  assert.equal(fresh.page_url, 'https://shop.example/');
  assert.equal(flowStart(fresh), 'pages');
  assert.deepEqual(normalizeFlow(fresh, ['shop.example']).trigger_pages, ['/']);
  assert.equal(triggerPagesProblem({ ...fresh, page_url: ' ' }), PAGE_URL_REQUIRED_MESSAGE);
  assert.equal(validateFlow({ ...fresh, page_url: '' }), PAGE_URL_REQUIRED_MESSAGE);
  // The home page another flow already uses: Save says so.
  assert.equal(validateFlow(fresh, { domains: ['shop.example'], otherPages: ['/'] }), PAGE_TAKEN_MESSAGE);
});

test('flows from the API: a saved page shows as a link on the website; no page and no domain stays empty', () => {
  const old = { name: 'x', trigger_instruction: 't', steps: [], is_enabled: true };
  assert.deepEqual(withPageFields(old), { ...old, trigger_pages: [], ask_details: 'first', page_url: '' });
  assert.equal(withPageFields(old, ['shop.example']).page_url, 'https://shop.example/');
  const saved = withPageFields({ ...old, trigger_pages: ['/financing'], ask_details: 'after' }, ['shop.example']);
  assert.equal(saved.page_url, 'https://shop.example/financing');
  assert.equal(flowStart(saved), 'pages');
  assert.equal(saved.ask_details, 'after');
  assert.equal(withPageFields({ ...old, trigger_pages: ['/financing'] }).page_url, '/financing'); // no domain: as stored
  assert.equal(pageUrlFor(undefined, ['shop.example']), '');
  assert.equal(askDetailsOf({ ...old, ask_details: 'later' }), 'first');
});

test('the Page URL must be a page of the website, and not one another flow uses', () => {
  const ctx = { domains: ['shop.example'], otherPages: ['/loans'] };
  assert.equal(triggerPagesProblem(pageFlow('https://shop.example/financing'), ctx), null);
  assert.match(triggerPagesProblem(pageFlow('https://other.example/x'), ctx), /isn't on your website/);
  assert.equal(triggerPagesProblem(pageFlow('https://www.shop.example/Loans/'), ctx), PAGE_TAKEN_MESSAGE);
  assert.match(triggerPagesProblem(pageFlow('/a b'), ctx), /without spaces/);
  assert.equal(triggerPagesProblem({ ...newFlow(), page_url: undefined }, ctx), null); // not from the builder: a message flow
  assert.equal(validateFlow(pageFlow('/loans'), ctx), PAGE_TAKEN_MESSAGE);
  assert.equal(validateFlow(pageFlow('/financing'), ctx), null);
});

test('a page flow allows an empty trigger instruction', () => {
  assert.equal(validateFlow(pageFlow('/financing', { trigger_instruction: '' })), null);
  assert.equal(validateFlow({ ...newFlow(), page_url: undefined, trigger_instruction: '  ' }), 'Add a flow name, trigger, and at least one step.');
});

test('normalizeFlow sends the page address as trigger_pages and never the typed Page URL', () => {
  const p = normalizeFlow(pageFlow(' https://www.shop.example/inventory/*?x=1 ', { trigger_instruction: 'Finance ', ask_details: 'after' }), ['shop.example']);
  assert.deepEqual(p.trigger_pages, ['/inventory/*']);
  assert.equal(p.ask_details, 'after');
  assert.equal(p.trigger_instruction, 'Finance');
  assert.equal('page_url' in p, false);
  const m = normalizeFlow({ ...pageFlow(''), trigger_pages: ['/old'], trigger_instruction: PAGE_TRIGGER });
  assert.deepEqual(m.trigger_pages, []); // the Page URL was cleared: a message flow
  assert.equal(m.trigger_instruction, DEFAULT_TRIGGER); // never matches messages against the page default
});

test('the Trigger card: the instruction (or the page default), then the Page URL or nothing', () => {
  assert.equal(triggerSummary(newFlow()), DEFAULT_TRIGGER);
  assert.equal(triggerPageLabel(newFlow()), '');
  assert.equal(triggerSummary(pageFlow('/financing', { trigger_instruction: '' })), PAGE_TRIGGER);
  assert.equal(triggerPageLabel(pageFlow(' https://shop.example/financing ')), 'https://shop.example/financing');
  assert.equal(triggerPageLabel({ ...newFlow(), page_url: undefined, trigger_pages: ['/x'] }), '/x');
});
