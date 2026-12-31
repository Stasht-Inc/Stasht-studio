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
  assert.deepEqual(STARTS_FROM_CHOICES, [{ value: 'launcher', label: 'Front-end launcher' }, { value: 'ask', label: 'Ask us button' }, { value: 'link', label: 'Website button or link' }]);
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
  // Final review S3: on the SAVED starting point, so switching a saved Ask us flow's working copy to the launcher keeps
  // the dropdown (it can be switched back), and a launcher flow switched to Ask us… can't be (Ask us off).
  assert.equal(showsFromChoice('launcher', false), false);
  assert.equal(showsFromChoice('launcher', true), true);
  assert.equal(showsFromChoice('ask', false), true, 'a saved Ask us flow keeps its dropdown after Ask us is turned off');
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

// The homepage preview / Products' Ask us preview (Task 10): an Ask us tap runs the page's Ask us flow with the product.
import { openAskAfter, openPricing, openNoContact, startPageFlow, needsAi, needsFlowReply, answer, askFlowStartedText } from '../../components/widgets/preview/previewChat.ts';

const askFlowOf = (ask) => ({ id: 31, name: 'Ask', trigger_instruction: '', is_enabled: true, trigger_pages: ['/*'], starts_from: 'ask', ask_details: ask, steps: [
  { id: 'q', type: 'radio', title: 'Room', prompt: 'What room is it for?', next: 'next', options: [{ id: 'k', label: 'Kitchen', next: 'next' }] },
  { id: 'a', type: 'ai', title: 'AI', prompt: 'Help.', next: 'end', options: [] },
] });
const OPENER = 'I want to know more about Oak.';

test('preview: an Ask us flow (after) starts with the opener; the AI step carries the product', () => {
  let s = openAskAfter(askFlowOf('after'), null, undefined, { productId: 77, opener: OPENER });
  assert.deepEqual(s.items.slice(0, 2).map((i) => [i.kind, i.body]), [['visitor', OPENER], ['agent', 'What room is it for?']]);
  s = answer(s, { optionIds: ['k'] });
  assert.equal(s.details, true, 'the form before the AI step, as live');
});

test('preview: an Ask us flow (pricing) seeds the chat and sends product_id', () => {
  let s = openPricing(askFlowOf('pricing'), null, undefined, { productId: 77, opener: OPENER });
  s = answer(s, { optionIds: ['k'] });
  s = answer(s, { text: 'Good for a kitchen?' });
  const body = needsFlowReply(s, '/shop');
  assert.equal(body.product_id, 77);
  assert.equal(body.flow_id, 31);
});

test('preview: an Ask us flow that opens on its AI step (pricing) seeds the chat with the opener', () => {
  const flow = { ...askFlowOf('pricing'), steps: [askFlowOf('pricing').steps[1]] };
  const s = openPricing(flow, null, undefined, { productId: 77, opener: OPENER });
  const body = needsFlowReply(s, '/shop');
  assert.equal(body.product_id, 77);
  assert.equal(body.turns[0].body, OPENER);
});

test("preview: an Ask us flow with no contact form ('never') starts with the opener and sends product_id", () => {
  let s = openNoContact(askFlowOf('never'), null, undefined, { productId: 77, opener: OPENER });
  assert.equal(s.items[0].body, OPENER);
  s = answer(s, { optionIds: ['k'] });
  s = answer(s, { text: 'Good for a kitchen?' });
  assert.equal(needsFlowReply(s, '/shop').product_id, 77);
});

test('preview: Ask first sends the product with the AI step and says what was asked about', () => {
  const s = startPageFlow({ name: 'Sam', message: '' }, { ...askFlowOf('first'), steps: [askFlowOf('first').steps[1]] }, '/shop', null, undefined, { productId: 77, opener: OPENER, name: 'Oak' });
  assert.equal(s.items[0].body, askFlowStartedText('Oak'));
  assert.equal(needsAi(s).productId, 77);
  assert.equal(askFlowStartedText('Oak'), 'Asked about Oak');
});

test('preview: a launcher flow sends no product_id', () => {
  let s = openPricing({ ...askFlowOf('pricing'), starts_from: 'launcher' });
  s = answer(s, { optionIds: ['k'] });
  s = answer(s, { text: 'Hi' });
  assert.equal('product_id' in needsFlowReply(s, '/shop'), false);
});

test('P1 (bug pass 29 Dec 2026): the preview runs a home-page flow on /index.html too, as the live widget', () => {
  const flows = [saved(1, ['/']), saved(2, ['/'], 'ask')];
  for (const p of ['/', '/index.html', '/INDEX.HTM', '/index.php/']) {
    assert.equal(launcherFlowForPage(flows, p)?.id, 1, `launcher on ${p}`);
    assert.equal(askFlowForPage(flows, p)?.id, 2, `Ask us on ${p}`);
  }
  assert.equal(pageMatches('/index', ['/']), false);
  assert.equal(pageMatches('/shop/index.html', ['/']), false);
  assert.equal(pageMatches('/', ['/index.html']), true);
});

// Final review S6: an Ask us flow's form sent with nothing typed says what was asked about, as live (askFlowStartedText).
import { withDetails, builderAskForVisit } from '../../components/widgets/preview/previewChat.ts';

test('S6: after the form, an Ask us flow with no visitor bubble says "Asked about {name}", a launcher flow "Started from"', () => {
  const flow = { ...askFlowOf('after'), steps: [askFlowOf('after').steps[1]] }; // opens on its AI step: the form first
  const ask = openAskAfter(flow, null, undefined, { productId: 77, opener: '', name: 'Oak' });
  assert.equal(ask.details, true);
  assert.deepEqual(withDetails(ask, '/shop').items.filter((i) => i.kind === 'visitor').map((i) => i.body), ['Asked about Oak']);
  const noName = openAskAfter(flow, null, undefined, { productId: 77, opener: '' });
  assert.deepEqual(withDetails(noName, '/shop').items.filter((i) => i.kind === 'visitor').map((i) => i.body), ['Started from /shop'], 'no name: as live');
  const launcher = openAskAfter({ ...flow, starts_from: 'launcher' });
  assert.deepEqual(withDetails(launcher, '/shop').items.filter((i) => i.kind === 'visitor').map((i) => i.body), ['Started from /shop']);
});

// Final review S2: the builder's Preview of an Ask us flow taps Ask us once, on the page it opens (visit 0) only.
test('S2: builderAskForVisit passes the Ask us tap to the first visit only', () => {
  const tap = { name: '', nonce: 5 };
  assert.equal(builderAskForVisit(tap, 0), tap);
  assert.equal(builderAskForVisit(tap, 1), null, 'another page (or a reload) is a normal visit');
  assert.equal(builderAskForVisit(null, 0), null);
});

test('S4 (final review): the preview, as widget-core, prefers an exact page over the home-page alias', () => {
  const flows = [saved(1, ['/']), saved(2, ['/index.html']), saved(3, ['/'], 'ask'), saved(4, ['/index.html'], 'ask'), saved(5, ['/*'], 'ask')];
  assert.equal(launcherFlowForPage(flows, '/index.html')?.id, 2);
  assert.equal(launcherFlowForPage(flows, '/')?.id, 1);
  assert.equal(askFlowForPage(flows, '/index.html')?.id, 4);
  assert.equal(askFlowForPage(flows, '/')?.id, 3);
  assert.equal(launcherFlowForPage(flows, '/index.php')?.id, 1);
  assert.equal(askFlowForPage(flows, '/index.php')?.id, 3);
  assert.equal(askFlowForPage(flows, '/about')?.id, 5);
});
