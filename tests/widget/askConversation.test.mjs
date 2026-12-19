// tests/widget/askConversation.test.mjs — Studio's preview of Ask us… as a conversation (Chris, 12 Dec 2026): its mirror
// of widget-core's helpers agrees with the live widget's, and its pure state machine runs the same flow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../public/widget-core.js';
import * as ask from '../../components/widgets/preview/askConversation.ts';

test('the mirror agrees with widget-core: constants and copy', () => {
  for (const k of ['ASK_INTENT_QUESTION', 'ASK_INTENT_LEGEND', 'ASK_OPEN_DELAY_MS', 'ASK_STEP_DELAY_MS', 'ASK_QUOTE_LEAD', 'ASK_CARDS_MAX',
    'ASK_TURNS_MAX', 'ASK_REPLY_TURNS_MAX', 'ASK_TURN_BODY_MAX', 'ASK_CARD_VIEW']) assert.deepEqual(ask[k], core[k], k);
  assert.deepEqual(ask.ASK_INTENTS, core.ASK_INTENTS);
  for (const name of ['Rift White Oak 4″', ' White  Oak Plank 5″. ', '']) {
    for (const forms of [1, 2, 6]) assert.equal(ask.askGeneralText(name, forms), core.askGeneralText(name, forms));
    assert.equal(ask.askChoiceEcho(name), core.askChoiceEcho(name));
    assert.equal(ask.askChoiceReply(name), core.askChoiceReply(name));
    assert.equal(ask.askOpener(name), core.askOpener(name));
    assert.deepEqual(ask.askFormFor('quote', { name }), core.askFormFor('quote', { name }));
  }
  assert.equal(ask.askHandoverText(true), core.askHandoverText(true));
  assert.equal(ask.askHandoverText(false), core.askHandoverText(false));
  const long = 'é'.repeat(500);
  assert.deepEqual(ask.askFormFor('rep', { question: long }), core.askFormFor('rep', { question: long }));
});

test('the mirror agrees with widget-core: cards, turns, reply outcomes', () => {
  const card = (id, name, extra = {}) => ({ id, name, url: `https://shop.test/p/${id}`, image: `https://shop.test/${id}.jpg`, sku: 'S', price: '$1', spec: 'x', ...extra });
  const bodies = [
    null, { data: { id: 0, name: 'x' } }, { data: card(5, 'A') },
    { data: { ...card(5, 'A'), variants: [card(9, 'B'), card(5, 'A'), card(3, 'C', { url: 'javascript:x', image: 'http://x.test/a.jpg' })] } },
    { data: { ...card(1, 'A'), variants: [2, 3, 4, 5, 6, 7, 8].map((i) => card(i, `V${i}`)) } },
    { data: card(4, '  Oak \n panel ', { url: 'https://u:p@shop.test/x', price: 12, sku: 'x'.repeat(60) }) },
  ];
  for (const b of bodies) assert.deepEqual(ask.askCardsFrom(b), core.askCardsFrom(b), JSON.stringify(b));
  const turns = Array.from({ length: 30 }, (_, i) => ({ from: ['visitor', 'ai', 'system'][i % 3], body: i === 4 ? 'x'.repeat(1200) : ` t${i} ` }));
  for (const max of [20, 16, 1]) assert.deepEqual(ask.askTurnsFrom(turns, max), core.askTurnsFrom(turns, max));
  const outcomes = [
    [200, { success: true, data: { handover: false, reply: ' Yes. ', team_closed: true } }], [200, { success: true, data: { handover: true, reply: null, team_closed: true } }],
    [200, { success: true, data: { handover: false, reply: '' } }], [200, { success: false, data: { reply: 'x' } }], [404, null], [422, {}], [500, null], [0, null], [429, null],
  ];
  for (const [status, body] of outcomes) assert.deepEqual(ask.askReplyOutcome(status, body), core.askReplyOutcome(status, body), `${status}`);
});

test('the preview\'s confirmation reads like the live server\'s', () => {
  assert.equal(ask.askConfirmationText('quote', { name: 'Jordan Lee', product: 'Rift White Oak 4″', business: 'The Floor Company' }),
    'Thanks Jordan. The team at The Floor Company has your request for the Rift White Oak 4″ and will come back with a price shortly. Anything else in the meantime?');
  assert.equal(ask.askConfirmationText('rep', { name: 'Sam', product: 'White Oak Plank 5″', teamClosed: true }),
    'Thanks Sam. A representative has your question about the White Oak Plank 5″ and will be in touch first thing. Anything else in the meantime?');
  assert.match(ask.askConfirmationText('quote', { product: 'P' }), /^Thanks\. Our team has your request/);
});

test('the flow: opener, pills, General question with variants, a card tap, an answer, a hand-over', () => {
  const cards = ask.askCardsFrom({ data: { id: 201, name: 'White Oak Plank 5″', url: 'https://s.test/201', variants: [{ id: 201, name: 'White Oak Plank 5″' }, { id: 202, name: 'White Oak Engineered 7″' }] } });
  let c = ask.askStart(null, { id: 201, name: 'White Oak Plank 5″' });
  assert.deepEqual(c.turns.map((t) => [t.from, t.body]), [['visitor', 'I want to know more about White Oak Plank 5″.']]);
  c = ask.askIntentQuestion(c);
  const q = c.turns.at(-1);
  assert.deepEqual([q.from, q.body, q.choice], ['ai', 'Happy to help. What are you inquiring about?', { chosen: null, locked: false }]);
  c = ask.askChooseIntent(c, q.id, 'general');
  assert.equal(c.turns.find((t) => t.id === q.id).choice.chosen, 'general');
  assert.equal(c.turns.at(-1).body, 'General question');
  assert.equal(ask.askChooseIntent(c, q.id, 'quote'), c, 'locked: a second choice does nothing');
  c = ask.askBranch({ ...c, cards }, 'general');
  assert.equal(c.turns.at(-1).body, 'What would you like to know about the White Oak Plank 5″? We keep it in 2 forms — tap another if it suits better.');
  assert.deepEqual(c.turns.at(-1).cards.map((x) => x.id), [201, 202]);
  c = ask.askChooseCard(c, cards[1]);
  assert.equal(c.product.id, 202);
  assert.equal(c.turns.at(-1).body, 'Tell me about the White Oak Engineered 7″.');
  c = ask.askChosenReply(c, cards[1].title);
  assert.equal(c.turns.at(-1).body, 'What would you like to know about the White Oak Engineered 7″ — stock, sizes, lead time or price?');
  const sent = ask.askVisitorSend(c, ' In stock? ');
  assert.equal(sent.replying, true);
  assert.equal(ask.askVisitorSend(sent, 'again'), null, 'one at a time');
  assert.deepEqual(ask.askReplyTurns(sent).at(-1), { from: 'visitor', body: 'In stock?' });
  c = ask.askWithOutcome(sent, { kind: 'answer', reply: 'Yes, on the floor.' });
  assert.deepEqual([c.replying, c.form, c.turns.at(-1).body], [false, null, 'Yes, on the floor.']);
  c = ask.askWithOutcome(ask.askVisitorSend(c, 'I need 1,200 sq ft'), { kind: 'handover', teamClosed: true });
  assert.equal(c.turns.at(-1).body, ask.askHandoverText(true));
  assert.deepEqual(c.form, ask.askFormFor('rep', { question: 'I need 1,200 sq ft' }));
  assert.equal(c.teamClosed, true);
  const busy = ask.askWithOutcome(ask.askVisitorSend({ ...c, form: null }, 'x'), { kind: 'busy' }, 'You\'ve used today\'s 30 test replies for this widget. Try again tomorrow.');
  assert.deepEqual([busy.turns.at(-1).from, busy.replying], ['system', false]);
  assert.ok(!ask.askReplyTurns(busy).some((t) => t.body.startsWith('You\'ve used')), 'gray lines are never sent');
});

test('Quotation opens the quote form; a second tap carries on in the same thread and locks an unanswered question', () => {
  let c = ask.askIntentQuestion(ask.askStart(null, { id: 101, name: 'Rift White Oak 4″' }));
  const first = c.turns.at(-1).id;
  c = ask.askStart(c, { id: 201, name: 'White Oak Plank 5″' });
  assert.equal(c.turns.find((t) => t.id === first).choice.locked, true);
  assert.equal(c.turns.at(-1).body, 'I want to know more about White Oak Plank 5″.');
  c = ask.askIntentQuestion(c);
  c = ask.askBranch(ask.askChooseIntent(c, c.turns.at(-1).id, 'quote'), 'quote');
  assert.equal(c.turns.at(-1).body, ask.ASK_QUOTE_LEAD);
  assert.deepEqual(c.form, ask.askFormFor('quote', { name: 'White Oak Plank 5″' }));
  assert.equal(ask.askVisitorSend(c, 'hi'), null, 'no typing while the form is open');
  assert.deepEqual(ask.askFormFields([{ key: 'name', label: 'Name', required: true }]).map((f) => f.key), ['name', 'message']);
});

test('askSplitAtRepeatedQuestion: the hand-over question once, as the form message, in its place (mirror agrees with widget-core)', () => {
  const turns = [{ from: 'visitor', body: 'I want to know more about X.' }, { from: 'ai', body: 'A' }, { from: 'visitor', body: 'I need  1,200 sq ft' }, { from: 'ai', body: 'That one is better answered…' }];
  for (const [message, before, after] of [['I need 1,200 sq ft ', 2, 1], ['I need 1,200 sq ft, by Friday', 4, 0], ['', 4, 0]]) {
    assert.deepEqual(ask.askSplitAtRepeatedQuestion(turns, message), core.askSplitAtRepeatedQuestion(turns, message));
    const split = core.askSplitAtRepeatedQuestion(turns, message);
    assert.equal(split.before.length, before, message);
    assert.equal(split.after.length, after, message);
  }
  assert.equal(core.askSplitAtRepeatedQuestion(turns, 'I need 1,200 sq ft').after[0].body, 'That one is better answered…');
});
