// tests/widget/widget-ask-conversation.test.mjs — Ask us… as a conversation (Chris, 12 Dec 2026, "Front Desk — conversation
// flow update"): the copy, the cards for a chosen product (variants from data, chosen first), the turn serialisers and
// their caps, …/ask/reply's body and outcome, /submit's intent fields and the reusable in-thread choice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';

const {
  ASK_INTENT_QUESTION, ASK_INTENT_LEGEND, ASK_INTENTS, ASK_QUOTE_LEAD, ASK_OPEN_DELAY_MS, ASK_STEP_DELAY_MS,
  askGeneralText, askChoiceEcho, askChoiceReply, askHandoverText, askFormFor, askFormFields, askCardsFrom, askTurnsFrom,
  askReplyUrl, askReplyBody, askReplyOutcome, askIntentSubmitFields, inThreadChoice,
} = core;

test('copy: Chris\'s words, the team for the counter', () => {
  assert.equal(ASK_INTENT_QUESTION, 'Happy to help. What are you inquiring about?');
  assert.equal(ASK_INTENT_LEGEND, 'What are you inquiring about?');
  assert.deepEqual(ASK_INTENTS.map((i) => i.label), ['General question', 'Quotation']);
  assert.equal(ASK_QUOTE_LEAD, 'I can get a quote over to you. I just need a few details and the team will price it up.');
  assert.equal(ASK_OPEN_DELAY_MS, 600);
  assert.equal(ASK_STEP_DELAY_MS, 550);
  assert.equal(askGeneralText('Rift White Oak 4″'), 'What would you like to know about the Rift White Oak 4″?');
  assert.equal(askGeneralText('White Oak Plank 5″', 2),
    'What would you like to know about the White Oak Plank 5″? We keep it in 2 forms — tap another if it suits better.');
  assert.equal(askChoiceEcho('White Oak Plank 5″.'), 'Tell me about the White Oak Plank 5″.', 'one full stop');
  assert.equal(askChoiceReply('White Oak Plank 5″'), 'What would you like to know about the White Oak Plank 5″ — stock, sizes, lead time or price?');
  assert.equal(askHandoverText(true),
    'That one is better answered by someone on our team. Leave your details and a representative will come back to you — first thing if we are closed.');
  assert.equal(askHandoverText(false),
    'That one is better answered by someone on our team. Leave your details and a representative will come back to you.');
});

test('askFormFor: same form, the kind\'s message, placeholder and button', () => {
  assert.deepEqual(askFormFor('quote', { name: 'Rift White Oak 4″' }), {
    kind: 'quote', intent: 'quote', prefill: 'Quote request — Rift White Oak 4″.', placeholder: 'How many, and when do you need it?', button: 'Send request',
  });
  assert.deepEqual(askFormFor('rep', { name: 'x', question: '  Do you have 1,200 sq ft?  ' }), {
    kind: 'rep', intent: 'handover', prefill: 'Do you have 1,200 sq ft?', placeholder: 'Anything else that would help?', button: 'Send to a rep',
  });
  assert.equal([...askFormFor('rep', { question: 'é'.repeat(400) }).prefill].length, core.MESSAGE_MAX, 'cut to the form box');
});

test('askFormFields: the widget\'s fields, the message box with the kind\'s placeholder (added when the form has none)', () => {
  const form = askFormFor('quote', { name: 'P' });
  const fields = [{ key: 'name', label: 'Name', required: true }, { key: 'message', label: 'Message', required: true }];
  assert.deepEqual(askFormFields(fields, form), [fields[0], { ...fields[1], placeholder: 'How many, and when do you need it?' }]);
  assert.equal(fields[1].placeholder, undefined, 'the config is not changed');
  const none = askFormFields([{ key: 'name', label: 'Name', required: true }], form);
  assert.deepEqual(none[1], { key: 'message', label: 'Message', required: false, placeholder: 'How many, and when do you need it?' });
});

const card = (id, name, extra = {}) => ({ id, name, url: `https://shop.test/p/${id}`, image: `https://shop.test/${id}.jpg`, sku: `SKU-${id}`, price: '$148', spec: '3/4 in', ...extra });

test('askCardsFrom: the chosen product first, then its family (from data), one per id, at most 6', () => {
  assert.deepEqual(askCardsFrom(null), []);
  assert.deepEqual(askCardsFrom({ data: { id: 0, name: 'x' } }), []);
  const one = askCardsFrom({ success: true, data: card(5, 'Rift White Oak') });
  assert.equal(one.length, 1, 'an older API without variants: one card');
  assert.deepEqual(one[0], { id: 5, title: 'Rift White Oak', url: 'https://shop.test/p/5', image: 'https://shop.test/5.jpg', sku: 'SKU-5', spec: '3/4 in', price: '$148' });
  assert.equal(askCardsFrom({ data: { ...card(5, 'R'), variants: [] } }).length, 1, 'no family: one card');
  const fam = askCardsFrom({ data: { ...card(5, 'White Oak Plank 5″'), variants: [card(9, 'White Oak Engineered 7″'), card(5, 'White Oak Plank 5″')] } });
  assert.deepEqual(fam.map((c) => c.id), [5, 9], 'chosen first, never twice');
  const many = askCardsFrom({ data: { ...card(1, 'A'), variants: [2, 3, 4, 5, 6, 7, 8].map((i) => card(i, `V${i}`)) } });
  assert.equal(many.length, 6);
  const odd = askCardsFrom({ data: card(3, '  Oak \n panel ', { url: 'javascript:alert(1)', image: 'http://x.test/a.jpg', price: null }) });
  assert.deepEqual([odd[0].title, odd[0].url, odd[0].image, odd[0].price], ['Oak panel', null, null, null], 'unsafe links dropped');
});

test('askTurnsFrom: visitor / ai only, trimmed, ≤ 1000 chars each; over the cap the opener and the latest', () => {
  assert.deepEqual(askTurnsFrom([{ from: 'visitor', body: ' hi ' }, { from: 'team', body: 'x' }, { from: 'ai', body: '   ' }, null]), [{ from: 'visitor', body: 'hi' }]);
  assert.equal(askTurnsFrom([{ from: 'ai', body: 'x'.repeat(1500) }])[0].body.length, 1000);
  const long = Array.from({ length: 30 }, (_, i) => ({ from: i % 2 ? 'ai' : 'visitor', body: `t${i}` }));
  const capped = askTurnsFrom(long);
  assert.equal(capped.length, 20);
  assert.equal(capped[0].body, 't0', 'the opener stays');
  assert.equal(capped[1].body, 't11');
  assert.equal(capped[19].body, 't29');
  assert.equal(askTurnsFrom(long, 16).length, 16);
});

test('askReplyUrl / askReplyBody: the product, ≤ 16 turns ending with the visitor', () => {
  assert.equal(askReplyUrl('https://s.test/api/react', 'w_abc'), 'https://s.test/api/react/widgets/w_abc/ask/reply');
  const turns = [{ from: 'visitor', body: 'I want to know more about X.' }, { from: 'ai', body: 'Happy to help.' }, { from: 'visitor', body: 'In stock?' }];
  assert.deepEqual(askReplyBody({ productId: 7, turns, hostOrigin: 'https://site.test' }), { product_id: 7, turns, host_origin: 'https://site.test' });
  assert.deepEqual(askReplyBody({ productId: '7', turns }), { product_id: 7, turns });
  assert.equal(askReplyBody({ productId: 7, turns: turns.slice(0, 2) }), null, 'the last turn must be the visitor\'s');
  assert.equal(askReplyBody({ productId: 'x', turns }), null);
  const long = Array.from({ length: 21 }, (_, i) => ({ from: i % 2 ? 'ai' : 'visitor', body: `t${i}` }));
  assert.equal(askReplyBody({ productId: 1, turns: long }).turns.length, 16);
});

test('askReplyOutcome: an answer, a hand-over (said, or anything unclear), or busy', () => {
  assert.deepEqual(askReplyOutcome(200, { success: true, data: { handover: false, reply: ' Yes, in stock. ', team_closed: false } }), { kind: 'answer', reply: 'Yes, in stock.' });
  assert.deepEqual(askReplyOutcome(200, { success: true, data: { handover: true, reply: null, team_closed: true } }), { kind: 'handover', teamClosed: true });
  assert.deepEqual(askReplyOutcome(200, { success: true, data: { handover: false, reply: '' } }), { kind: 'handover', teamClosed: false }, 'no text: a person');
  assert.deepEqual(askReplyOutcome(200, { success: true, data: { handover: true, reply: 'ignored' } }), { kind: 'handover', teamClosed: false });
  for (const status of [404, 422, 500, 0]) assert.equal(askReplyOutcome(status, null).kind, 'handover', String(status));
  assert.deepEqual(askReplyOutcome(429, null), { kind: 'busy' });
});

test('askIntentSubmitFields: product, surface, quote | handover and the turns (≤ 20)', () => {
  const turns = Array.from({ length: 25 }, (_, i) => ({ from: i % 2 ? 'ai' : 'visitor', body: `t${i}` }));
  const f = askIntentSubmitFields({ productId: 5, surface: 'storeel', intent: 'quote', turns });
  assert.equal(f.product_id, 5);
  assert.equal(f.ask_surface, 'storeel');
  assert.equal(f.ask_intent, 'quote');
  assert.equal(f.ask_turns.length, 20);
  assert.equal(askIntentSubmitFields({ productId: 5, surface: 'bogus', intent: 'handover', turns: [] }).ask_surface, 'site');
  assert.deepEqual(askIntentSubmitFields({ productId: 5, intent: 'general', turns }), {});
  assert.deepEqual(askIntentSubmitFields({ productId: null, intent: 'quote', turns }), {});
});

// A tiny h() like the embed's, building plain objects, to check the control's structure.
function h(tag, props = {}, ...children) {
  return { tag, props, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) };
}

test('inThreadChoice: a fieldset with a hidden legend and real radios as pills; chosen = locked record', () => {
  let picked = null;
  const open = inThreadChoice(h, { name: 'ask-intent-1', legend: ASK_INTENT_LEGEND, options: ASK_INTENTS, onChange: (id) => { picked = id; } });
  assert.equal(open.tag, 'fieldset');
  assert.equal(open.props.class, 'ichoice');
  assert.deepEqual(open.children[0], { tag: 'legend', props: { class: 'sr' }, children: [ASK_INTENT_LEGEND] });
  const radios = open.children.slice(1).map((label) => label.children[0]);
  assert.deepEqual(radios.map((r) => [r.props.type, r.props.name, r.props.value, r.props.disabled, r.props.checked]),
    [['radio', 'ask-intent-1', 'general', false, false], ['radio', 'ask-intent-1', 'quote', false, false]]);
  radios[1].props.onchange({ target: { checked: true } });
  assert.equal(picked, 'quote');
  const done = inThreadChoice(h, { name: 'n', legend: 'L', options: ASK_INTENTS, chosen: 'general' });
  assert.equal(done.props.class, 'ichoice done');
  assert.deepEqual(done.children.slice(1).map((l) => [l.children[0].props.checked, l.children[0].props.disabled]), [[true, true], [false, true]]);
});

// --- The embed and its stylesheet (source checks: the flow itself runs in tests/widget/ui/c12dec-ask-conversation.mjs) --

const embedSrc = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../public/widget-embed.html', import.meta.url), 'utf8');

test('embed: the conversation is guarded on the new core helpers and only replaces the no-conversation Ask us… form', () => {
  assert.match(embedSrc, /const ASK_CONVO_READY = typeof core\.inThreadChoice === 'function'/);
  assert.match(embedSrc, /action === 'chat'/, 'a running chat still gets the opener');
  assert.match(embedSrc, /core\.askIntentSubmitFields\(/, '/submit carries ask_intent + ask_turns');
  assert.match(embedSrc, /core\.askReplyUrl\(API, widgetId\)/);
  assert.match(embedSrc, /!askFormNow\(\) && h\('div', \{ class: 'intro' \}, formIntro\(\)\)/, 'no welcome bubble in the inline form only');
});

test('stylesheet: the pills are 34px, fully rounded, brand text on white with the AI-bubble border; the inline form has a hairline and the thread background', () => {
  assert.match(html, /\.ichoice span \{[^}]*height: 34px;[^}]*border: 1px solid var\(--tint-24\);[^}]*border-radius: 999px;[^}]*background: #fff;[^}]*color: var\(--brand-text\);/);
  assert.match(html, /\.ichoice input:checked \+ span \{[^}]*background: var\(--brand\);/);
  assert.match(html, /\.ichoice\.done input:not\(:checked\) \+ span \{ opacity: \.45; \}/);
  assert.match(html, /\.askform \{[^}]*border-top: 1px solid var\(--hair-2\);[^}]*background: var\(--thread\);/);
});
