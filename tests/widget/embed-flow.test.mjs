// Front Desk context flows in the live widget (Task 11): the scripted questions' choices under their
// bubble, answered through POST /widgets/{id}/flow-answer. The chips are built by widget-core's
// flowStepView with the embed's own DOM builder passed in, so here a tiny stand-in builder (plain objects)
// renders them and the tests click them, with fetch faked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';

const {
  chatMessageFrom, flowStepFrom, flowAnswerUrl, flowAnswerRequest, flowChosenIds, flowStepAnswered, activeFlowStep,
  flowStepView, flowStepKey, FLOW_CONTINUE,
} = core;

// A stand-in for the embed's h(): props starting with "on" are listeners, booleans are also properties
// (as the browser reflects `disabled` / `checked`), everything else an attribute.
function h(tag, props = {}, ...children) {
  const el = { tag, attrs: {}, listeners: {}, children: [], disabled: false, checked: false };
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.listeners[key.slice(2)] = value;
    else if (key === 'class') el.attrs.class = value;
    else {
      el.attrs[key] = value === true ? '' : String(value);
      if (key === 'disabled' || key === 'checked') el[key] = true;
    }
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    el.children.push(child);
  }
  return el;
}
const all = (el, pred, out = []) => {
  if (el && typeof el === 'object') {
    if (pred(el)) out.push(el);
    el.children.forEach((c) => all(c, pred, out));
  }
  return out;
};
const text = (el) => (typeof el === 'string' ? el : el.children.map(text).join(''));
const buttons = (el) => all(el, (e) => e.tag === 'button');
const boxes = (el) => all(el, (e) => e.tag === 'input' && e.attrs.type === 'checkbox');

const OPTS = [{ id: 'o-1', label: 'Explore products' }, { id: 'o-2', label: 'Ask a question' }];
const step = (type, extra = {}) => ({ run_id: 12, step_id: 's-1', type, options: OPTS, answered: false, ...extra });
const question = (type, extra = {}) => chatMessageFrom({ id: 50, from: 'team', body: 'What can we help you with today?', flow_step: step(type, extra) });

test('chatMessageFrom keeps a scripted question\'s flow step; other messages are exactly as before', () => {
  const m = question('radio');
  assert.deepEqual(m.flowStep, { runId: 12, stepId: 's-1', type: 'radio', options: OPTS, answered: false });
  const plain = chatMessageFrom({ id: 51, from: 'team', body: 'Hi' });
  assert.equal('flowStep' in plain, false, 'no flow_step: no new key at all');
  assert.equal('flowStep' in chatMessageFrom({ id: 52, from: 'visitor', body: 'Hi', flow_step: step('radio') }), false, 'never on the visitor\'s own');
});

test('flowStepFrom drops anything malformed', () => {
  assert.equal(flowStepFrom(null), null);
  assert.equal(flowStepFrom(step('dropdown')), null, 'unknown type');
  assert.equal(flowStepFrom({ ...step('radio'), run_id: '12' }), null, 'run id must be an integer');
  assert.equal(flowStepFrom({ ...step('radio'), step_id: '' }), null);
  assert.equal(flowStepFrom({ ...step('radio'), options: [] }), null, 'a choice step needs a choice');
  assert.deepEqual(flowStepFrom({ ...step('text'), options: [] }).options, []);
  assert.deepEqual(flowStepFrom({ ...step('buttons'), options: [{ id: 'a', label: 'A' }, { id: 5, label: 'bad' }, { id: 'c' }] }).options, [{ id: 'a', label: 'A' }]);
  assert.equal(flowStepFrom({ ...step('radio'), answered: 'yes' }).answered, false, 'only a real true');
});

test('the /flow-answer request mirrors /messages: same API base, the chat token header, a JSON body', () => {
  assert.equal(flowAnswerUrl('https://studio.stasht.com/api/react', 'w_abc'), 'https://studio.stasht.com/api/react/widgets/w_abc/flow-answer');
  const req = flowAnswerRequest({ Accept: 'application/json', 'X-Widget-Chat-Token': 'tok' }, { runId: 12, stepId: 's-1', optionIds: ['o-2'] });
  assert.equal(req.method, 'POST');
  assert.equal(req.headers['X-Widget-Chat-Token'], 'tok');
  assert.equal(req.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(req.body), { run_id: 12, step_id: 's-1', option_ids: ['o-2'] });
});

test('a radio step renders 2 chips, and clicking one posts its id to /flow-answer', async () => {
  const m = question('radio');
  const calls = [];
  const fakeFetch = async (url, init) => { calls.push({ url, init }); return { status: 201 }; };
  const view = flowStepView(h, m, {
    onPick: (ids) => fakeFetch(flowAnswerUrl('https://x.test/api/react', 'w_abc'), flowAnswerRequest({ 'X-Widget-Chat-Token': 'tok' }, { runId: m.flowStep.runId, stepId: m.flowStep.stepId, optionIds: ids })),
  });
  const chips = buttons(view);
  assert.equal(chips.length, 2);
  assert.deepEqual(chips.map(text), ['Explore products', 'Ask a question']);
  assert.deepEqual(chips.map((c) => c.attrs['aria-pressed']), ['false', 'false']);
  assert.equal(all(view, (e) => e.attrs.class === 'fdot').length, 2, 'radio chips carry the circle');
  assert.equal(chips.every((c) => !c.disabled), true);

  await chips[1].listeners.click();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://x.test/api/react/widgets/w_abc/flow-answer');
  assert.deepEqual(JSON.parse(calls[0].init.body), { run_id: 12, step_id: 's-1', option_ids: ['o-2'] });
});

test('buttons are plain pills; while sending every chip is disabled and the tapped one pressed', () => {
  const view = flowStepView(h, question('buttons'), { sending: ['o-1'], onPick() {} });
  const chips = buttons(view);
  assert.equal(all(view, (e) => e.attrs.class === 'fdot').length, 0);
  assert.equal(chips.every((c) => c.disabled), true);
  assert.deepEqual(chips.map((c) => c.attrs['aria-pressed']), ['true', 'false']);
});

test('a checkbox step: a fieldset with a legend, Continue disabled until one is ticked, then posts the ticked ids', () => {
  let picked = null;
  const m = question('checkbox');
  const view = flowStepView(h, m, { onPick: (ids) => { picked = ids; } });
  assert.equal(view.tag, 'fieldset');
  const legend = all(view, (e) => e.tag === 'legend')[0];
  assert.equal(text(legend), 'What can we help you with today?');
  const [cont] = buttons(view);
  assert.equal(text(cont), FLOW_CONTINUE);
  assert.equal(FLOW_CONTINUE, 'Continue');
  assert.equal(cont.disabled, true, 'nothing ticked yet');

  const [a, b] = boxes(view);
  b.checked = true;
  b.listeners.change();
  assert.equal(cont.disabled, false);
  b.checked = false;
  b.listeners.change();
  assert.equal(cont.disabled, true, 'unticked again');
  a.checked = true; a.listeners.change();
  b.checked = true; b.listeners.change();
  cont.listeners.click();
  assert.deepEqual(picked, ['o-1', 'o-2']);
});

test('an answered step renders disabled, with the chosen answer highlighted', () => {
  const radio = flowStepView(h, question('radio', { answered: true }), { chosen: ['o-2'], onPick() { throw new Error('no taps'); } });
  const chips = buttons(radio);
  assert.equal(chips.every((c) => c.disabled), true);
  assert.deepEqual(chips.map((c) => c.attrs['aria-pressed']), ['false', 'true']);

  const box = flowStepView(h, question('checkbox', { answered: true }), { chosen: ['o-1'], onPick() {} });
  assert.deepEqual(boxes(box).map((i) => [i.checked, i.disabled]), [[true, true], [false, true]]);
  assert.equal(buttons(box).length, 0, 'no Continue on an answered checklist');
});

test('a text step has no chips: the normal typing box is its answer', () => {
  assert.equal(flowStepView(h, question('text', { options: [] }), { onPick() {} }), null);
});

test('flowChosenIds matches the labels in the visitor message that follows the question', () => {
  const msgs = (body, type = 'radio') => [question(type, { answered: true }), chatMessageFrom({ id: 60, from: 'visitor', body })];
  assert.deepEqual(flowChosenIds(msgs('Ask a question'), 0), ['o-2']);
  assert.deepEqual(flowChosenIds(msgs('Explore products, Ask a question', 'checkbox'), 0), ['o-1', 'o-2']);
  assert.deepEqual(flowChosenIds(msgs('Actually, do you deliver?'), 0), [], 'typed instead (D4): nothing highlighted');
  assert.deepEqual(flowChosenIds([question('radio')], 0), [], 'not answered yet');
  // Labels with ", " inside still split right.
  const tricky = chatMessageFrom({ id: 70, from: 'team', body: 'Pick', flow_step: step('checkbox', { options: [{ id: 'a', label: 'Oak, walnut' }, { id: 'b', label: 'Oak' }] }) });
  assert.deepEqual(flowChosenIds([tricky, chatMessageFrom({ id: 71, from: 'visitor', body: 'Oak, walnut' })], 0), ['a']);
  assert.deepEqual(flowChosenIds([tricky, chatMessageFrom({ id: 71, from: 'visitor', body: 'Oak, walnut, Oak' })], 0), ['a', 'b']);
});

test('a question counts as answered once the server says so, or the visitor has written after it', () => {
  const q = question('radio');
  assert.equal(flowStepAnswered([q], 0), false);
  assert.equal(flowStepAnswered([question('radio', { answered: true })], 0), true);
  assert.equal(flowStepAnswered([q, chatMessageFrom({ id: 61, from: 'visitor', body: 'Hi' })], 0), true, 'typed or tapped after it');
  assert.equal(flowStepAnswered([q], 0, new Set(['12:s-1'])), true, 'marked here (a 409)');
});

test('what the page remembers per question is keyed by run and step: the same flow run again starts fresh', () => {
  assert.equal(flowStepKey(question('radio').flowStep), '12:s-1');
  // A 409 locked step s-1 of run 12; the visitor lands back on the form and the same flow starts as run 13.
  const done = new Set([flowStepKey(question('radio').flowStep)]);
  const rerun = question('radio', { run_id: 13 });
  assert.equal(flowStepAnswered([rerun], 0, done), false, 'same step id, new run: not locked');
  assert.equal(activeFlowStep([rerun], done), rerun);
  assert.equal(buttons(flowStepView(h, rerun, { answered: flowStepAnswered([rerun], 0, done) })).every((c) => !c.disabled), true);
  // The chip group carries the same key, so the focus finds the new run's chips, not the old run's.
  assert.equal(flowStepView(h, rerun).attrs['data-flow-step'], '13:s-1');
  // Ticks the embed kept for run 12 aren't passed for run 13 (keyed by flowStepKey): nothing pre-ticked.
  const ticks = { [flowStepKey(question('checkbox').flowStep)]: ['o-1'] };
  const fresh = question('checkbox', { run_id: 13 });
  const view = flowStepView(h, fresh, { chosen: ticks[flowStepKey(fresh.flowStep)] || [] });
  assert.deepEqual(boxes(view).map((i) => i.checked), [false, false]);
});

test('the embed keys its flow memory by flowStepKey and clears it when the conversation is gone', () => {
  const src = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /flow(Ticks|Done)[^\n]*stepId/, 'never by step id alone');
  const gone = src.slice(src.indexOf('function conversationGone()'), src.indexOf('async function sendChat()'));
  assert.equal((gone.match(/flowSending: null, flowTicks: \{\}, flowDone: new Set\(\)/g) || []).length, 2, 'both outcomes reset it');
});

test('activeFlowStep is the newest unanswered choice question (a new one gets the focus)', () => {
  const q = question('radio');
  assert.equal(activeFlowStep([q]).flowStep.stepId, 's-1');
  assert.equal(activeFlowStep([q, chatMessageFrom({ id: 61, from: 'visitor', body: 'Hi' })]), null);
  assert.equal(activeFlowStep([question('text', { options: [] })]), null, 'a text step has nothing to focus');
  assert.equal(activeFlowStep([chatMessageFrom({ id: 1, from: 'team', body: 'Hi' })]), null, 'no flow: nothing');
});

test('after the chat has ended, open chips render disabled (the tap would be dropped)', () => {
  const src = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(src, /answered: answered \|\| state\.ended,/, 'flowChoices passes the ended state as answered');
  // What that renders: an unanswered question passed answered=true has every chip disabled.
  for (const type of ['radio', 'buttons', 'checkbox']) {
    const view = flowStepView(h, question(type), { answered: true, chosen: [], onPick: () => assert.fail('no tap'), onToggle: () => {} });
    const controls = [...buttons(view), ...boxes(view)];
    assert.ok(controls.length > 0, type);
    assert.ok(controls.every((c) => c.disabled), `${type}: every control disabled`);
  }
});

// Same caching rule as the product helpers: an older cached widget-core.js must not stop a newer embed.
test('the embed reaches the flow helpers through the namespace, guarded, never a named import', () => {
  const src = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  const named = /import\s*\{([^}]*)\}\s*from\s*'\.\/widget-core\.js'/.exec(src)[1];
  for (const name of ['flowStepView', 'flowAnswerUrl', 'flowAnswerRequest', 'flowChosenIds', 'flowStepAnswered', 'activeFlowStep']) {
    assert.doesNotMatch(named, new RegExp(`\\b${name}\\b`), name);
  }
  for (const name of ['flowStepView', 'flowAnswerUrl', 'activeFlowStep']) {
    assert.ok(new RegExp(`typeof core\\.${name} [!=]== 'function'`).test(src), `${name} is checked before use`);
  }
});

test('S5 (final review): startAskSession keeps a typed message (askFlowMessage), behind a typeof guard', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  const body = embed.slice(embed.indexOf('function startAskSession('), embed.indexOf('function chipAnswer('));
  assert.match(body, /typeof core\.askFlowMessage === 'function'/);
  assert.doesNotMatch(body, /state\.values\.message = \(ask\.opener \|\| ''\)\.slice/, 'no unconditional overwrite');
});
