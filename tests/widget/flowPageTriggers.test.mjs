// tests/widget/flowPageTriggers.test.mjs — page triggers in the flow builder model (Chris's trigger settings prototype,
// 7 Dec 2026: one Page URL per flow, the trigger instruction always shown, one flow per page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newFlow, normalizeFlow, validateFlow, flowStart, withPageFields, triggerPagesProblem, triggerSummary, triggerPageLabel,
  pageUrlFor, websiteUrl, askDetailsOf, PAGE_URL_REQUIRED_MESSAGE, DEFAULT_TRIGGER, PAGE_TRIGGER, PAGE_URL_HELP, PAGE_TAKEN_MESSAGE,
  CONTACT_ID, CONTACT_TITLE, CONTACT_HELP, contactSummary, contactSlot, maxContactSlot, withContactSlot, mainOrder, arrangeMain, moveMainItem,
  canMoveMainItem, hasContactNode, newStep, addBranch, contactBefore,
} from '../../components/widgets/flows/flowModel.ts';

const pageFlow = (url, extra = {}) => ({ ...newFlow('Finance'), page_url: url, ...extra });

test('labels are the agreed ones', () => {
  assert.equal(PAGE_URL_HELP, 'Only one context flow can be assigned to each page.');
  assert.equal(PAGE_TAKEN_MESSAGE, 'Another flow already uses this page.');
  assert.equal(CONTACT_TITLE, 'Contact details');
  assert.equal(CONTACT_HELP, "Visitors leave their name and number here. Drag it to choose when it's asked, or remove it.");
  assert.equal(PAGE_TRIGGER, 'When a visitor opens this page');
});

test('a new flow starts on a message, asks after the questions (Contact details at the bottom), no page', () => {
  const f = newFlow();
  assert.equal(flowStart(f), 'message');
  assert.equal(askDetailsOf(f), 'after');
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
  assert.deepEqual(withPageFields(old), { ...old, trigger_pages: [], ask_details: 'first', starts_from: 'launcher', page_url: '' });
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


// ---- Contact details node (Chris, 11 Dec 2026): its place on the canvas is ask_details + details_after ----

const st = (id, type = 'radio', extra = {}) => ({ ...newStep(type), id, ...extra });
const khb = (extra = {}) => ({
  ...newFlow('KHB'), page_url: 'https://shop.example/services', ask_details: 'after',
  steps: [st('r1'), st('t2', 'text'), st('h3', 'handoff', { next: 'end' })], ...extra,
});

test('the node shows on page flows only; its summary follows ask_details', () => {
  assert.equal(hasContactNode(khb()), true);
  assert.equal(hasContactNode({ ...khb(), page_url: '' }), false);
  assert.deepEqual(mainOrder({ ...khb(), page_url: '' }), ['r1', 't2', 'h3']);
  assert.equal(contactSummary(khb()), 'Name and mobile');
  assert.equal(contactSummary(khb({ ask_details: 'first' })), 'Name, mobile and message');
});

test('slot: first = top; after with no marker = right above the first AI / handoff step; a marker = after its step', () => {
  assert.equal(maxContactSlot(khb()), 2);
  assert.deepEqual(mainOrder(khb({ ask_details: 'first' })), [CONTACT_ID, 'r1', 't2', 'h3']);
  assert.deepEqual(mainOrder(khb()), ['r1', 't2', CONTACT_ID, 'h3']);
  const marked = khb({ steps: [st('r1', 'radio', { details_after: true }), st('t2', 'text'), st('h3', 'handoff')] });
  assert.equal(contactSlot(marked), 1);
  assert.deepEqual(mainOrder(marked), ['r1', CONTACT_ID, 't2', 'h3']);
  // No AI / handoff: the bottom.
  assert.deepEqual(mainOrder(khb({ steps: [st('r1'), st('t2', 'text')] })), ['r1', 't2', CONTACT_ID]);
  // A stale marker below the first AI step is ignored.
  const stale = khb({ steps: [st('r1'), st('a2', 'ai'), st('t3', 'text', { details_after: true })] });
  assert.equal(contactSlot(stale), 1);
});

test('withContactSlot writes ask_details and at most one marker, clamped above the handoff', () => {
  const top = withContactSlot(khb(), 0);
  assert.equal(top.ask_details, 'first');
  assert.equal(top.steps.some((s) => s.details_after), false);
  const mid = withContactSlot(khb(), 1);
  assert.equal(mid.ask_details, 'after');
  assert.deepEqual(mid.steps.map((s) => !!s.details_after), [true, false, false]);
  const bottom = withContactSlot(mid, 3); // below the handoff: clamped to right above it, no marker
  assert.equal(bottom.ask_details, 'after');
  assert.equal(bottom.steps.some((s) => s.details_after), false);
  assert.equal(contactSlot(bottom), 2);
});

test('normalizeFlow saves the marker on the main path only and drops it on a message flow', () => {
  const marked = khb({ steps: [st('r1', 'radio', { details_after: true }), st('t2', 'text'), st('h3', 'handoff')] });
  const saved = normalizeFlow(marked, ['shop.example']);
  assert.equal(saved.ask_details, 'after');
  assert.deepEqual(saved.steps.map((s) => s.details_after === true), [true, false, false]);
  const message = normalizeFlow({ ...marked, page_url: '' });
  assert.equal(message.steps.some((s) => 'details_after' in s), false);
  // A segment step's marker never survives.
  const seg = normalizeFlow(khb({ steps: [st('r1'), st('h3', 'handoff'), st('b1', 'text', { segment_id: 'seg', segment_label: 'X', branch_parent_id: 'r1', details_after: true })] }), ['shop.example']);
  assert.equal(seg.steps.some((s) => s.details_after), false);
});

test('arrangeMain reorders steps (links that no longer point forward become next) and places the node', () => {
  const f = khb({ steps: [st('r1', 'radio', { next: 't2' }), st('t2', 'text'), st('h3', 'handoff')] });
  const swapped = arrangeMain(f, ['t2', 'r1', CONTACT_ID, 'h3']);
  assert.deepEqual(swapped.steps.map((s) => s.id), ['t2', 'r1', 'h3']);
  assert.equal(swapped.steps[1].next, 'next'); // r1 -> t2 now points backwards
  assert.deepEqual(swapped.steps.map((s) => !!s.details_after), [false, false, false]); // node right above the handoff
  const between = arrangeMain(f, ['r1', CONTACT_ID, 't2', 'h3']);
  assert.equal(between.steps[0].details_after, true);
  assert.equal(between.ask_details, 'after');
  assert.equal(arrangeMain(f, [CONTACT_ID, 'r1', 't2', 'h3']).ask_details, 'first');
  // Dropped below the handoff: clamped above it.
  assert.deepEqual(mainOrder(arrangeMain(f, ['r1', 't2', 'h3', CONTACT_ID])), ['r1', 't2', CONTACT_ID, 'h3']);
  // A handoff dragged to the top pushes the node up with it ('first').
  assert.deepEqual(mainOrder(arrangeMain(f, ['h3', 'r1', CONTACT_ID, 't2'])), [CONTACT_ID, 'h3', 'r1', 't2']);
  // Unknown / missing ids: unchanged.
  assert.equal(arrangeMain(f, ['r1', 't2']), f);
});

test('arrangeMain keeps branch segments with their step', () => {
  let f = khb({ steps: [st('r1'), st('t2', 'text'), st('h3', 'handoff')] });
  f = addBranch(f, 'r1', f.steps[0].options[0].id).flow;
  const moved = arrangeMain(f, ['t2', 'r1', CONTACT_ID, 'h3']);
  const seg = moved.steps.filter((s) => s.segment_id);
  assert.equal(seg.length, 1);
  assert.equal(seg[0].branch_parent_id, 'r1');
  assert.equal(moved.steps.find((s) => s.id === 'r1').options[0].next, seg[0].id); // still routes to its branch
  assert.deepEqual(normalizeFlow(moved, ['shop.example']).steps.map((s) => s.id), ['t2', 'r1', 'h3', seg[0].id]);
});

test('keyboard moves: a step swaps with its neighbouring step, the node with its neighbour', () => {
  const f = khb();
  assert.deepEqual(mainOrder(moveMainItem(f, 't2', -1)), ['t2', 'r1', CONTACT_ID, 'h3']);
  assert.deepEqual(mainOrder(moveMainItem(f, CONTACT_ID, -1)), ['r1', CONTACT_ID, 't2', 'h3']);
  assert.equal(canMoveMainItem(f, CONTACT_ID, 1), false); // can't go below the handoff
  assert.equal(canMoveMainItem(f, 'r1', -1), false);
  assert.equal(canMoveMainItem(withContactSlot(f, 0), CONTACT_ID, -1), false);
});

test('Test flow asks for contact details where the website does (staging FD-17)', () => {
  // Ask first: before step 1. Message flows never show the node.
  assert.equal(contactBefore(withContactSlot(khb(), 0), 'r1'), true);
  assert.equal(contactBefore({ ...khb(), page_url: '', trigger_pages: [] }, 'r1'), false);
  // Marker on step 1: not before step 1, before step 2 and the handoff.
  const mid = withContactSlot(khb(), 1);
  assert.equal(contactBefore(mid, 'r1'), false);
  assert.equal(contactBefore(mid, 't2'), true);
  assert.equal(contactBefore(mid, 'h3'), true);
  // Default (right above the handoff): only the handoff waits for it; the end of the flow always asks.
  assert.equal(contactBefore(khb(), 't2'), false);
  assert.equal(contactBefore(khb(), 'h3'), true);
  assert.equal(contactBefore(khb(), null), true);
  // A branch step is not on the main path: the form waits for the main path or the end.
  assert.equal(contactBefore(mid, 'not-a-main-step'), false);
});
