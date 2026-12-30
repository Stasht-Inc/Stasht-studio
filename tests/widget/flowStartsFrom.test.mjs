// Front Desk "From" in the flow builder model (Chris, 29 Dec 2026): Front-end launcher or Ask us button, one flow per page
// for each starting point, /* for all pages, and the flows the homepage preview runs for each page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newFlow, normalizeFlow, withPageFields, triggerPagesProblem, triggerSummary, validateFlow, startsFromOf, withStartsFrom, pagesTakenBy,
  showsFromChoice, pageMatches, launcherFlowForPage, askFlowForPage, FROM_LABEL, STARTS_FROM_CHOICES, ALL_PAGES, ASK_TRIGGER, ASK_PAGE_URL_HELP,
  PAGE_TRIGGER, PAGE_TAKEN_MESSAGE,
} from '../../components/widgets/flows/flowModel.ts';

const saved = (id, pages, from = 'launcher', extra = {}) => ({ ...newFlow(`F${id}`), id, trigger_pages: pages, starts_from: from, is_enabled: true, ...extra });

test('the agreed labels', () => {
  assert.equal(FROM_LABEL, 'From');
  assert.deepEqual(STARTS_FROM_CHOICES, [{ value: 'launcher', label: 'Front-end launcher' }, { value: 'ask', label: 'Ask us button' }]);
  assert.equal(ALL_PAGES, '/*');
  assert.equal(ASK_TRIGGER, 'When a visitor taps Ask us');
  assert.equal(ASK_PAGE_URL_HELP, 'Only one Ask us flow can be assigned to each page. Use /* for all pages.');
});

test('launcher unless ask; withStartsFrom; the dropdown only with Ask us on (or already an Ask us flow)', () => {
  assert.equal(startsFromOf(newFlow()), 'launcher');
  assert.equal(startsFromOf({ ...newFlow(), starts_from: 'popup' }), 'launcher');
  const ask = withStartsFrom(newFlow(), 'ask');
  assert.equal(startsFromOf(ask), 'ask');
  assert.equal(withStartsFrom(ask, 'ask'), ask, 'same value: same object');
  assert.equal(showsFromChoice(newFlow(), false), false);
  assert.equal(showsFromChoice(newFlow(), true), true);
  assert.equal(showsFromChoice(ask, false), true, 'an Ask us flow keeps its dropdown after Ask us is turned off');
});

test('one flow per page for each starting point', () => {
  const others = [saved(1, ['/shop']), saved(2, ['/deals'], 'ask')];
  const launcher = { ...withPageFields(newFlow(), ['shop.example']), page_url: 'https://shop.example/shop' };
  assert.deepEqual(pagesTakenBy(others, launcher), ['/shop']);
  assert.equal(triggerPagesProblem(launcher, { domains: ['shop.example'], otherPages: pagesTakenBy(others, launcher) }), PAGE_TAKEN_MESSAGE);
  const ask = withStartsFrom(launcher, 'ask');
  assert.deepEqual(pagesTakenBy(others, ask), ['/deals']);
  assert.equal(triggerPagesProblem(ask, { domains: ['shop.example'], otherPages: pagesTakenBy(others, ask) }), null, 'an Ask us flow may share the launcher page');
  assert.deepEqual(pagesTakenBy([saved(9, ['/x'], 'ask')], { ...ask, id: 9 }), [], 'never itself');
});

test('all pages: /* is a valid page; normalizeFlow sends starts_from; the trigger summary', () => {
  const ask = withStartsFrom({ ...withPageFields(newFlow(), ['shop.example']), page_url: 'https://shop.example/*', trigger_instruction: '' }, 'ask');
  assert.equal(validateFlow(ask, { domains: ['shop.example'] }), null);
  const out = normalizeFlow(ask, ['shop.example']);
  assert.deepEqual([out.trigger_pages, out.starts_from], [['/*'], 'ask']);
  assert.equal(triggerSummary(ask), ASK_TRIGGER);
  assert.equal(triggerSummary(withStartsFrom(ask, 'launcher')), PAGE_TRIGGER);
  assert.equal(normalizeFlow(withPageFields(newFlow())).starts_from, 'launcher');
});

test('page matching mirrors widget-core, and each starting point only sees its own flows', () => {
  assert.equal(pageMatches('/Shop/', ['/shop']), true);
  assert.equal(pageMatches('/deals/oak', ['/deals/*']), true);
  assert.equal(pageMatches('/deals', ['/deals/*']), true);
  assert.equal(pageMatches('/', ['/*']), true);
  assert.equal(pageMatches('/shopping', ['/shop']), false);
  const flows = [saved(1, ['/shop']), saved(2, ['/*'], 'ask'), saved(3, ['/shop'], 'ask'), saved(4, ['/hidden'], 'launcher', { is_enabled: false })];
  assert.equal(launcherFlowForPage(flows, '/shop')?.id, 1);
  assert.equal(launcherFlowForPage(flows, '/about'), null, 'the launcher never takes an Ask us flow');
  assert.equal(launcherFlowForPage(flows, '/hidden'), null, 'hidden flows never run');
  assert.equal(askFlowForPage(flows, '/shop')?.id, 3, 'a specific page wins over all pages');
  assert.equal(askFlowForPage(flows, '/about')?.id, 2);
});
