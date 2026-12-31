// Page-triggered context flows in the live widget (Chris, 7 Dec 2026): widget-core's pure helpers. Routing must
// mirror the web API's FlowRunner (resolveAnswer + target), since the server replays the answers collected here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';

const {
  pageFlowsFrom, pageFlowFor, flowNextStepId, flowRouteFor, pageFlowNeedsDetails, pageFlowWalk, pageFlowAnswer,
  pageFlowAnswerText, pageFlowStepMessage, pageFlowAnswerMessage, pageFlowCallout, pageFlowSubmitFields,
  pageFlowDismissKey, pageFlowFormFields, flowStepKey, PAGE_FLOW_DETAILS_PROMPT, pageFlowTitle, pageFlowStartedText,
  placeholderFor,
} = core;

const radio = (id, opts, next = 'next', extra = {}) => ({
  id, type: 'radio', prompt: `${id}?`, next, options: opts.map(([oid, n = 'next']) => ({ id: oid, label: oid.toUpperCase(), next: n })), ...extra,
});
const step = (id, type, next = 'next', extra = {}) => ({ id, type, prompt: `${id}!`, next, options: [], ...extra });

const flow = (id, pages, steps, ask = 'first') => ({ id, pages, ask_details: ask, steps });

test('pageFlowsFrom: an older API (no page_flows) gives none; bad entries are dropped; max 10', () => {
  assert.deepEqual(pageFlowsFrom({}), []);
  assert.deepEqual(pageFlowsFrom(null), []);
  const ok = flow(1, ['/financing'], [radio('s1', [['o1']])], 'after');
  const list = pageFlowsFrom({ page_flows: [
    ok,
    flow(0, ['/x'], [step('m', 'message')]), // bad id
    flow(2, [], [step('m', 'message')]), // no pages
    flow(3, ['/y'], []), // no steps
    flow(4, ['/z'], [{ ...radio('s', []), options: [] }]), // a question without answers
    flow(5, ['/w'], [{ id: 's', type: 'weird', prompt: 'x' }]), // unknown type only
  ] });
  assert.deepEqual(list.map((f) => f.id), [1]);
  assert.equal(list[0].askDetails, 'after');
  assert.equal(pageFlowsFrom({ page_flows: [flow(9, ['/a'], [step('m', 'message')], 'nonsense')] })[0].askDetails, 'first');
  const many = Array.from({ length: 12 }, (_, i) => flow(i + 1, ['/a'], [step('m', 'message')]));
  assert.equal(pageFlowsFrom({ page_flows: many }).length, 10);
});

test('pageFlowFor: the first flow whose pages match the path (sections, trailing slash, case)', () => {
  const config = { page_flows: [
    flow(1, ['/financing'], [step('m', 'message')]),
    flow(2, ['/inventory/*', '/financing'], [step('m', 'message')]),
  ] };
  assert.equal(pageFlowFor('/financing/', config).id, 1);
  assert.equal(pageFlowFor('/Inventory/used/123', config).id, 2);
  assert.equal(pageFlowFor('/inventory', config).id, 2);
  assert.equal(pageFlowFor('/contact', config), null);
  assert.equal(pageFlowFor('/financing', {}), null);
  assert.equal(pageFlowFor(null, config), null);
});

test('flowNextStepId mirrors FlowRunner::target: end, later ids only, next within the segment', () => {
  const steps = [
    radio('q', [['a', 'b1'], ['b']]),
    step('m2', 'message'),
    step('b1', 'message', 'next', { segment_id: 'seg' }),
    step('b2', 'message', 'next', { segment_id: 'seg' }),
    step('ai', 'ai'),
  ];
  assert.equal(flowNextStepId(steps, 'q', 'end'), null);
  assert.equal(flowNextStepId(steps, 'q', 'next'), 'm2');
  assert.equal(flowNextStepId(steps, 'm2', 'next'), 'ai'); // main path skips branch steps
  assert.equal(flowNextStepId(steps, 'b1', 'next'), 'b2');
  assert.equal(flowNextStepId(steps, 'b2', 'next'), null); // a branch ends after its own last step
  assert.equal(flowNextStepId(steps, 'q', 'b1'), 'b1');
  assert.equal(flowNextStepId(steps, 'm2', 'q'), null); // never backwards
  assert.equal(flowNextStepId(steps, 'q', 'q'), null); // never itself
  assert.equal(flowNextStepId(steps, 'q', 'nope'), null);
  assert.equal(flowNextStepId(steps, 'missing', 'next'), null);
  // A null segment_id from the API is the main path, like a missing one (PHP's ?? null).
  assert.equal(flowNextStepId([step('a', 'message', 'next', { segment_id: null }), step('b', 'message')], 'a', 'next'), 'b');
});

test('flowRouteFor mirrors FlowRunner::resolveAnswer: an option at next falls back to the step', () => {
  const q = radio('q', [['a', 'x'], ['b']], 'end');
  assert.equal(flowRouteFor(q, ['a']), 'x');
  assert.equal(flowRouteFor(q, ['b']), 'end');
  assert.equal(flowRouteFor({ ...q, type: 'buttons' }, ['a']), 'x');
  assert.equal(flowRouteFor({ ...q, type: 'checkbox' }, ['a']), 'end'); // checkbox: the step's route
  assert.equal(flowRouteFor(step('t', 'text', 'z')), 'z');
  assert.equal(flowRouteFor(step('m', 'message', '')), 'next');
});

test('pageFlowNeedsDetails: AI, handoff or the end', () => {
  assert.equal(pageFlowNeedsDetails(null), true);
  assert.equal(pageFlowNeedsDetails(step('a', 'ai')), true);
  assert.equal(pageFlowNeedsDetails(step('h', 'handoff')), true);
  for (const t of ['message', 'radio', 'checkbox', 'buttons', 'text']) assert.equal(pageFlowNeedsDetails(step('x', t)), false);
});

test('pageFlowWalk: messages show and move on, a question waits, AI / handoff / end ask for details', () => {
  const steps = [step('hi', 'message'), radio('q', [['a', 'ai'], ['b']]), step('t', 'text'), step('ai', 'ai')];
  const first = pageFlowWalk(steps, 'hi');
  assert.deepEqual(first.shown.map((s) => s.id), ['hi', 'q']);
  assert.equal(first.waiting.id, 'q');
  assert.equal(first.details, false);
  const a = pageFlowWalk(steps, flowNextStepId(steps, 'q', flowRouteFor(steps[1], ['a'])));
  assert.deepEqual(a, { shown: [], waiting: null, details: true });
  const b = pageFlowWalk(steps, flowNextStepId(steps, 'q', flowRouteFor(steps[1], ['b'])));
  assert.equal(b.waiting.id, 't');
  assert.deepEqual(pageFlowWalk(steps, null), { shown: [], waiting: null, details: true });
  assert.deepEqual(pageFlowWalk([step('m', 'message', 'end')], 'm').details, true);
});

test('answers: as the server writes them, and as /submit takes them', () => {
  const q = { ...radio('q', [['a'], ['b'], ['c']]), type: 'checkbox' };
  assert.equal(pageFlowAnswerText(q, ['c', 'a']), 'A, C'); // the step's order
  assert.equal(pageFlowAnswerText(step('t', 'text'), [], '  hello '), 'hello');
  assert.deepEqual(pageFlowAnswer(q, ['a', 'c']), { step_id: 'q', option_ids: ['a', 'c'] });
  assert.deepEqual(pageFlowAnswer(step('t', 'text'), [], ' hi '), { step_id: 't', text: 'hi' });
  assert.equal(pageFlowAnswer(step('t', 'text'), [], 'x'.repeat(1200)).text.length, 1000);
});

test('local messages have the chat message shape with negative ids; questions carry their chips', () => {
  const m = pageFlowStepMessage(radio('q', [['a'], ['b']]), -1000, 12);
  assert.equal(m.id, -1000);
  assert.equal(m.from, 'team');
  assert.equal(m.body, 'q?');
  assert.deepEqual(m.flowStep.options, [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]);
  assert.equal(flowStepKey(m.flowStep), 'page-12:q');
  assert.equal('flowStep' in pageFlowStepMessage(step('hi', 'message'), -1001, 12), false);
  const v = pageFlowAnswerMessage(radio('q', [['a'], ['b']]), ['b'], '', -1002);
  assert.deepEqual([v.id, v.from, v.body, v.attachments], [-1002, 'visitor', 'B', []]);
});

test('pageFlowCallout: the first prompt; chips (max 4) only for radio / buttons', () => {
  const opts = [['a'], ['b'], ['c'], ['d'], ['e']];
  const c = pageFlowCallout({ steps: [radio('q', opts)] });
  assert.equal(c.title, 'q?');
  assert.deepEqual(c.chips.map((o) => o.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(pageFlowCallout({ steps: [{ ...radio('q', opts), type: 'checkbox' }] }).chips, []);
  assert.deepEqual(pageFlowCallout({ steps: [step('m', 'message')] }).chips, []);
  assert.equal(pageFlowCallout({ steps: [] }), null);
});

test('I1: an AI / handoff step prompt is never shown; the pop-up and Ask first intro fall back to the greeting', () => {
  const [f] = pageFlowsFrom({ page_flows: [flow(4, ['/a'], [
    { ...step('ai1', 'ai'), prompt: 'Quote 4.9% only if they ask' }, { ...step('h', 'handoff'), prompt: 'Passing you over' },
  ])] });
  assert.deepEqual(f.steps.map((x) => x.prompt), ['', '']);
  assert.equal(pageFlowTitle(f), '');
  // Even a raw step (not via pageFlowsFrom) with an AI prompt is ignored.
  const raw = { askDetails: 'first', steps: [{ ...step('ai1', 'ai'), prompt: 'secret' }] };
  assert.equal(pageFlowTitle(raw), '');
  const c = pageFlowCallout(raw, { fallback: 'Hi there! Have a question?' });
  assert.deepEqual([c.title, c.greeting, c.chips], ['Hi there! Have a question?', true, []]);
  // An empty prompt falls back too, and its chips aren't offered without a question.
  const blank = { steps: [{ ...radio('q', [['a']]), prompt: '  ' }] };
  assert.deepEqual([pageFlowCallout(blank, { fallback: 'Hello' }).title, pageFlowCallout(blank, { fallback: 'Hello' }).chips], ['Hello', []]);
  const ok = pageFlowCallout({ steps: [radio('q', [['a']])] }, { fallback: 'Hello' });
  assert.deepEqual([ok.title, ok.greeting], ['q?', false]);
});

test('M4: with answers already given the pop-up resumes (waiting question or details prompt) and offers no chips', () => {
  const f = { askDetails: 'after', steps: [radio('q1', [['a'], ['b']]), radio('q2', [['c']]), step('ai', 'ai')] };
  const fresh = pageFlowCallout(f, { session: { answers: [], waitingId: 'q1', details: false } });
  assert.deepEqual([fresh.title, fresh.chips.length], ['q1?', 2]);
  const mid = pageFlowCallout(f, { session: { answers: [{ step_id: 'q1', option_ids: ['a'] }], waitingId: 'q2', details: false } });
  assert.deepEqual([mid.title, mid.chips], ['q2?', []]);
  const done = pageFlowCallout(f, { session: { answers: [{}, {}], waitingId: null, details: true } });
  assert.deepEqual([done.title, done.chips], [PAGE_FLOW_DETAILS_PROMPT, []]);
  const first = pageFlowCallout({ ...f, askDetails: 'first' }, { session: { answers: [{ step_id: 'q1', option_ids: ['a'] }] } });
  assert.deepEqual([first.title, first.chips], ['q1?', []]);
});

test('M6: pageFlowStartedText matches the server body', () => {
  assert.equal(pageFlowStartedText('/financing'), 'Started from /financing');
  assert.equal(pageFlowStartedText(''), 'Started from your website');
  assert.equal(pageFlowStartedText(null), 'Started from your website');
});

test('a page-flow form labels its message box optional', () => {
  const [, message] = pageFlowFormFields([{ key: 'name', label: 'Name', required: true }, { key: 'message', label: 'Message', required: true }], 'first');
  const normal = placeholderFor({ key: 'message', label: 'Message', required: false });
  assert.equal(placeholderFor(message), `${normal} (optional)`);
  assert.equal(normal.includes('(optional)'), false); // a normal widget's box is unchanged
});

test('pageFlowSubmitFields: flow_id, answers (max 25), page_path (max 200)', () => {
  const answers = Array.from({ length: 30 }, (_, i) => ({ step_id: `s${i}`, option_ids: ['o'] }));
  const f = pageFlowSubmitFields({ flowId: 12, answers, path: `/${'a'.repeat(300)}` });
  assert.equal(f.flow_id, 12);
  assert.equal(f.flow_answers.length, 25);
  assert.equal(f.page_path.length, 200);
  assert.deepEqual(pageFlowSubmitFields({ flowId: 3, path: null }), { flow_id: 3, flow_answers: [] });
});

test('pageFlowDismissKey and the details prompt', () => {
  assert.equal(pageFlowDismissKey('w_abc', 7), 'stasht-widget-pageflow-dismissed:w_abc:7');
  assert.equal(PAGE_FLOW_DETAILS_PROMPT, 'Almost done. How can we reach you?');
});

test('pageFlowFormFields: ask first makes the message optional; ask after hides it', () => {
  const fields = [{ key: 'name', required: true }, { key: 'message', required: true }];
  assert.deepEqual(pageFlowFormFields(fields, 'first'), [{ key: 'name', required: true }, { key: 'message', required: false, optionalHint: true }]);
  assert.deepEqual(pageFlowFormFields(fields, 'after'), [{ key: 'name', required: true }]);
});

test('the embed reaches every page-flow helper through core. with a typeof guard', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  const names = ['pageFlowFor', 'flowNextStepId', 'flowRouteFor', 'pageFlowWalk', 'pageFlowCallout', 'pageFlowSubmitFields', 'pageFlowFormFields'];
  const importBlock = embed.slice(0, embed.indexOf("from './widget-core.js'"));
  for (const name of names) assert.equal(importBlock.includes(name), false, `${name} must not be a named import`);
  assert.match(embed, /typeof core\.pageFlowFor [!=]== 'function'/);
});

// ---- Contact details node (Chris, 11 Dec 2026): details_after on a main-path step ----

test('pageFlowsFrom keeps details_after on main-path steps of ask after flows only', () => {
  const steps = [radio('r1', [['o1'], ['o2']], 'next', { details_after: true }), step('b1', 'text', 'next', { segment_id: 'seg', details_after: true }), step('h3', 'handoff', 'end')];
  const [after] = pageFlowsFrom({ page_flows: [flow(1, ['/k'], steps, 'after')] });
  assert.deepEqual(after.steps.map((s) => s.details_after === true), [true, false, false]);
  const [first] = pageFlowsFrom({ page_flows: [flow(2, ['/k'], steps, 'first')] });
  assert.equal(first.steps.some((s) => 'details_after' in s), false);
  assert.equal(pageFlowsFrom({ page_flows: [flow(3, ['/k'], [step('m', 'message', 'next', { details_after: 'yes' })], 'after')] })[0].steps[0].details_after, undefined);
});

test('pageFlowAfterAnswer: the form right after a marked step; otherwise the walk from where the answer leads', () => {
  const { pageFlowAfterAnswer } = core;
  const r1 = radio('r1', [['o1'], ['o2']]);
  const t2 = step('t2', 'text');
  const h3 = step('h3', 'handoff', 'end');
  assert.deepEqual(pageFlowAfterAnswer([r1, t2, h3], r1, ['o1']), { shown: [t2], waiting: t2, details: false });
  assert.deepEqual(pageFlowAfterAnswer([r1, t2, h3], t2, []), { shown: [], waiting: null, details: true });
  const marked = { ...r1, details_after: true };
  assert.deepEqual(pageFlowAfterAnswer([marked, t2, h3], marked, ['o1']), { shown: [], waiting: null, details: true });
  // A marked message step shows, then the form.
  const m = step('m1', 'message', 'next', { details_after: true });
  assert.deepEqual(pageFlowWalk([m, t2, h3], 'm1'), { shown: [m], waiting: null, details: true });
  // Inside a branch segment there is no marker: the walk goes on to the handoff as before.
  const seg = step('b1', 'message', 'next', { segment_id: 'seg' });
  assert.deepEqual(pageFlowWalk([r1, seg, h3], 'b1'), { shown: [seg], waiting: null, details: true });
});

test('the embed reaches pageFlowAfterAnswer through core. with a typeof guard', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.equal(embed.slice(0, embed.indexOf("from './widget-core.js'")).includes('pageFlowAfterAnswer'), false);
  assert.match(embed, /typeof core\.pageFlowAfterAnswer === 'function'/);
});

test('P1 (bug pass 29 Dec 2026): a flow on the home page "/" also runs on /index.html (the loader passes location.pathname)', () => {
  const config = { page_flows: [flow(1, ['/'], [step('m', 'message')])], ask_flows: [flow(2, ['/'], [step('m', 'message')])] };
  for (const p of ['/', '/index.html', '/INDEX.HTM', '/index.php/']) {
    assert.equal(pageFlowFor(p, config)?.id, 1, `launcher on ${p}`);
    assert.equal(core.askFlowFor(p, config)?.id, 2, `Ask us on ${p}`);
  }
  assert.equal(pageFlowFor('/index', config), null);
  assert.equal(pageFlowFor('/shop/index.html', config), null, 'only the home page');
  // A flow on /index.html (as typed) runs on "/" too, as the home page.
  assert.equal(pageFlowFor('/', { page_flows: [flow(3, ['/index.html'], [step('m', 'message')])] })?.id, 3);
});

test('S4 (final review): an exact page match beats the home-page alias, for launcher and Ask us flows', () => {
  const m = [step('m', 'message')];
  // A on "/" sorted before B on "/index.html": /index.html gets B (exactly its page), "/" gets A.
  const config = { page_flows: [flow(1, ['/'], m), flow(2, ['/index.html'], m)], ask_flows: [flow(3, ['/'], m), flow(4, ['/index.html'], m), flow(5, ['/*'], m)] };
  assert.equal(pageFlowFor('/index.html', config)?.id, 2);
  assert.equal(pageFlowFor('/', config)?.id, 1);
  assert.equal(core.askFlowFor('/index.html', config)?.id, 4);
  assert.equal(core.askFlowFor('/', config)?.id, 3);
  // The alias still applies when nothing matches exactly, and a specific page (even by alias) beats all pages.
  assert.equal(pageFlowFor('/index.php', config)?.id, 1);
  assert.equal(core.askFlowFor('/index.php', config)?.id, 3);
  assert.equal(core.askFlowFor('/about', config)?.id, 5);
});
