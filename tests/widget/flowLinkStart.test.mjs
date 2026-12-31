// "From: Website button or link" in the flow builder model (Chris, 31 Dec 2026, Paneless Glass): the third From choice,
// the short name (its rule, as typed, one flow per name), the two ways to hook a button, and what is saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newFlow, normalizeFlow, withPageFields, withStartsFrom, startsFromOf, flowStart, triggerSummary, triggerPageLabel, triggerPagesProblem,
  validateFlow, fromChoicesFor, linkHandleValue, linkHandleInput, linkHandleOf, linkHandlesTakenBy, linkHandleProblem, linkSnippets,
  launcherFlowForPage, askFlowForPage, hasContactNode, PAGE_TRIGGER, ASK_TRIGGER, LINK_TRIGGER, LINK_HANDLE_LABEL, LINK_HANDLE_ERROR, LINK_TAKEN_MESSAGE, LINK_HANDLE_MAX,
  LINK_HOOK_LABEL, LINK_ATTRIBUTE_LABEL, VALIDATION_FLOW_MESSAGE,
} from '../../components/widgets/flows/flowModel.ts';
import { flowHandleFrom } from '../../public/widget-core.js';

const link = (handle, extra = {}) => ({ ...withStartsFrom(withPageFields(newFlow('Get a quote'), ['glass.example']), 'link'), link_handle: handle, ...extra });

test('labels: the From choice, the short name and its messages (the web API says the same)', () => {
  assert.equal(LINK_TRIGGER, 'When a visitor taps a website button or link');
  assert.equal(LINK_HANDLE_LABEL, 'Short name');
  assert.equal(LINK_HANDLE_ERROR, 'Use lowercase letters, numbers and dashes (up to 40).');
  assert.equal(LINK_TAKEN_MESSAGE, 'Another flow already uses this name.');
  assert.equal(LINK_HANDLE_MAX, 40);
  assert.deepEqual([LINK_HOOK_LABEL, LINK_ATTRIBUTE_LABEL], ['Link', 'Button attribute']);
});

test('From always shows: launcher and Website button or link; Ask us button only with Ask us on or saved so', () => {
  const values = (saved, on) => fromChoicesFor(saved, on).map((c) => c.value);
  assert.deepEqual(values('launcher', false), ['launcher', 'link']);
  assert.deepEqual(values('link', false), ['launcher', 'link']);
  assert.deepEqual(values('launcher', true), ['launcher', 'ask', 'link']);
  assert.deepEqual(values('ask', false), ['launcher', 'ask', 'link'], 'never removes a saved Ask us choice');
  assert.equal(fromChoicesFor('launcher', false).find((c) => c.value === 'link').label, 'Website button or link');
});

test('linkHandleValue: the same rule as the widget and the web API', () => {
  for (const raw of ['quote', '  Quote ', 'get-a-quote', 'a'.repeat(40), '-quote', 'quote-', 'get quote', 'qu_ote', 'a'.repeat(41), '', null, 7]) {
    assert.equal(linkHandleValue(raw), flowHandleFrom(raw), JSON.stringify(raw));
  }
  assert.equal(linkHandleValue('  Quote '), 'quote');
});

test('linkHandleInput: lowercase as typed, a space becomes a dash, other characters dropped, at most 40', () => {
  assert.equal(linkHandleInput('Get a Quote'), 'get-a-quote');
  assert.equal(linkHandleInput('quote!'), 'quote');
  assert.equal(linkHandleInput('get-'), 'get-', 'a dash being typed is kept');
  assert.equal(linkHandleInput('x'.repeat(50)).length, 40);
});

test('the short name: required, checked, one flow per name (ignoring the flow itself)', () => {
  assert.equal(linkHandleProblem(link('')), LINK_HANDLE_ERROR);
  assert.equal(linkHandleProblem(link('quote-')), LINK_HANDLE_ERROR);
  assert.equal(linkHandleProblem(link('quote')), null);
  assert.equal(linkHandleProblem(link('Quote'), ['quote']), LINK_TAKEN_MESSAGE);
  const others = [
    { ...newFlow('A'), id: 1, starts_from: 'link', link_handle: 'quote' },
    { ...newFlow('B'), id: 2, starts_from: 'launcher', link_handle: 'stray', trigger_pages: ['/'] },
    { ...newFlow('C'), id: 3, starts_from: 'link', link_handle: 'measure' },
  ];
  assert.deepEqual(linkHandlesTakenBy(others, { ...link('quote'), id: 1 }), ['measure'], 'itself and non-link flows never count');
  // In the builder: the trigger's problem is the short name's, never a page's.
  assert.equal(triggerPagesProblem(link(''), { otherHandles: [] }), LINK_HANDLE_ERROR);
  assert.equal(triggerPagesProblem(link('quote'), { otherHandles: ['quote'] }), LINK_TAKEN_MESSAGE);
  assert.equal(triggerPagesProblem({ ...link('quote'), page_url: '' }, {}), null, 'no Page URL is needed');
  assert.equal(validateFlow(link('quote', { trigger_instruction: '' }), {}), null, 'no trigger instruction is needed either');
  assert.equal(validateFlow(link(''), {}), LINK_HANDLE_ERROR);
  assert.equal(validateFlow(link('quote', { name: '' }), {}), VALIDATION_FLOW_MESSAGE);
});

test('linkSnippets: the two ways to hook a button, ready to copy', () => {
  assert.deepEqual(linkSnippets('quote'), { link: '#stasht-quote', attribute: 'data-stasht-flow="quote"' });
});

test('a link flow runs as a page flow (its contact card) with no page; the trigger card shows its link', () => {
  const f = link('quote');
  assert.equal(startsFromOf(f), 'link');
  assert.equal(flowStart({ ...f, page_url: '' }), 'pages');
  assert.equal(hasContactNode(f), true);
  assert.equal(triggerSummary({ ...f, trigger_instruction: '' }), LINK_TRIGGER);
  assert.equal(triggerPageLabel(f), '#stasht-quote');
  assert.equal(triggerPageLabel(link('bad name')), '', 'nothing until the name is valid');
  assert.equal(linkHandleOf({ ...newFlow() }), '');
});

test('normalizeFlow: a link flow saves its short name and no pages; any other flow sends none', () => {
  const saved = normalizeFlow(link(' Quote ', { trigger_instruction: '' }), ['glass.example']);
  assert.equal(saved.starts_from, 'link');
  assert.equal(saved.link_handle, 'quote');
  assert.deepEqual(saved.trigger_pages, []);
  assert.equal(saved.page_url, undefined);
  const back = normalizeFlow(withStartsFrom(link('quote'), 'launcher'), ['glass.example']);
  assert.equal(back.starts_from, 'launcher');
  assert.equal('link_handle' in back, false);
  assert.deepEqual(back.trigger_pages, ['/'], 'back to the launcher: its Page URL again');
});

test('the homepage preview never runs a link flow on a page (only its builder Preview does)', () => {
  const flows = [{ ...link('quote'), id: 9, is_enabled: true, trigger_pages: [] }];
  assert.equal(launcherFlowForPage(flows, '/'), null);
  assert.equal(askFlowForPage(flows, '/'), null);
});

test('switching to or from a website button flow clears a default trigger, keeps a typed one', () => {
  const page = { ...newFlow('Q'), trigger_instruction: PAGE_TRIGGER };
  assert.equal(withStartsFrom(page, 'link').trigger_instruction, '');
  assert.equal(triggerSummary(withStartsFrom(page, 'link')), LINK_TRIGGER);
  assert.equal(withStartsFrom({ ...page, starts_from: 'link', trigger_instruction: LINK_TRIGGER }, 'launcher').trigger_instruction, '');
  assert.equal(withStartsFrom({ ...page, trigger_instruction: 'When someone wants a quote' }, 'link').trigger_instruction, 'When someone wants a quote');
  // Launcher ↔ Ask us is as before.
  assert.equal(withStartsFrom(page, 'ask').trigger_instruction, PAGE_TRIGGER);
  assert.equal(withStartsFrom({ ...page, trigger_instruction: ASK_TRIGGER, starts_from: 'ask' }, 'launcher').trigger_instruction, ASK_TRIGGER);
});

test("a brand-new flow's own trigger wording is cleared when it becomes a website button flow (31 Dec QA)", () => {
  const fresh = newFlow('Get a quote');
  assert.equal(fresh.trigger_instruction, 'When a visitor starts a conversation');
  const asLink = withStartsFrom(fresh, 'link');
  assert.equal(asLink.trigger_instruction, '');
  assert.equal(triggerSummary(asLink), LINK_TRIGGER);
  // Typed wording is kept.
  const typed = withStartsFrom({ ...fresh, trigger_instruction: 'When someone wants a price' }, 'link');
  assert.equal(typed.trigger_instruction, 'When someone wants a price');
});
