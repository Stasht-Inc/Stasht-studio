// tests/widget/product-show-more.test.mjs — "Show more" under the AI's product cards (Chris, 2 Jan 2027): up to 9
// products a reply, 3 cards at a time, "Show more" for the next 3; a short "yes" shows them too, with no message sent.
// The live widget (widget-core + widget-embed), the Studio preview (frontDeskLook, PreviewChatThread) and the flow
// builder's Test panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import * as look from '../../components/widgets/preview/frontDeskLook.ts';

const {
  PRODUCT_CARDS_MAX, PRODUCT_CARDS_LIMIT, PRODUCT_SHOW_MORE, productsFrom, bodyWithoutProducts, chatMessageFrom,
  productCardsShown, productCardsMore, isShowMoreReply, showMoreTarget,
} = core;

const page = (i) => `https://www.royalwoodshop.com/products/trim-mouldings/cas-${i}ru`;
const TEXT = 'We have several casings, like Casing 1 and Casing 2. Tap a product below to see it on our website. Want me to show more?';
const seven = Array.from({ length: 7 }, (_, i) => ({ title: `Casing ${i + 1}`, url: page(i + 1), image: null }));
const src = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('constants: 3 at a time, up to 9, labelled "Show more"', () => {
  assert.equal(PRODUCT_CARDS_MAX, 3);
  assert.equal(PRODUCT_CARDS_LIMIT, 9);
  assert.equal(PRODUCT_SHOW_MORE, 'Show more');
});

test('a reply with 7 products: 7 cards and no page left in its text (the stray link, 2 Jan 2027)', () => {
  const m = chatMessageFrom({ id: 50, from: 'team', is_ai: true, body: `${TEXT} ${seven.map((p) => p.url).join(' ')}`, products: seven });
  assert.equal(m.products.length, 7);
  assert.equal(bodyWithoutProducts(m.body, m.products), TEXT);
  // The 4th page, which an older core left as text under its 3 cards:
  assert.ok(!bodyWithoutProducts(m.body, m.products).includes('cas-4ru'));
});

test('productCardsShown / productCardsMore: 3, then 6, then 7, then no more', () => {
  assert.equal(productCardsShown(7), 3);
  assert.equal(productCardsShown(7, undefined), 3);
  assert.equal(productCardsMore(7, undefined), 6);
  assert.equal(productCardsShown(7, 6), 6);
  assert.equal(productCardsMore(7, 6), 7);
  assert.equal(productCardsMore(7, 7), 7);
  assert.equal(productCardsShown(2), 2, 'fewer than 3: all');
  assert.equal(productCardsShown(0), 0);
  assert.equal(productCardsShown(12, 12), 9, 'never past 9');
  assert.equal(productCardsMore(12, 9), 9);
  assert.equal(productCardsShown(7, 1), 3, 'never fewer than 3');
  assert.equal(productCardsShown('x', 'y'), 0);
});

test('isShowMoreReply: a short yes or "show more"; anything else goes to the chat', () => {
  for (const yes of ['yes', 'Yes!', 'yes please', 'Yes, please.', 'yeah', 'yep', 'sure', 'Sure!', 'more', 'show more', 'Show me more',
    'show more please', 'yes show me more', 'please', 'go ahead', 'of course', 'Yes 👍', 'YES', ' yes ', 'yes thanks', 'sure, show me the rest']) {
    assert.equal(isShowMoreReply(yes), true, yes);
  }
  for (const no of ['', '   ', 'no', 'No thanks', 'ok', 'ok thanks', 'thanks', 'the rest', 'yes, the oak one', 'Do you have 7-1/4 casing?',
    'more about Casing 2', 'yes but in poplar', 'show me oak casings please now', null, undefined, 7]) {
    assert.equal(isShowMoreReply(no), false, String(no));
  }
});

test('showMoreTarget: only the thread\'s last message, a team reply with hidden cards', () => {
  const visitor = { id: 1, from: 'visitor', body: 'Casings?', products: [] };
  const reply = chatMessageFrom({ id: 2, from: 'team', is_ai: true, body: TEXT, products: seven });
  const shown = {};
  const shownOf = (m) => shown[m.id];
  assert.equal(showMoreTarget([visitor, reply], shownOf), reply);
  shown[2] = 6;
  assert.equal(showMoreTarget([visitor, reply], shownOf), reply);
  shown[2] = 7;
  assert.equal(showMoreTarget([visitor, reply], shownOf), null, 'all showing');
  shown[2] = undefined;
  assert.equal(showMoreTarget([visitor, reply, { id: 3, from: 'visitor', body: 'Hi', products: [] }], shownOf), null, 'a later message');
  assert.equal(showMoreTarget([reply, { id: 4, from: 'team', body: '', event: 'takeover', products: [] }], shownOf), null, 'a rep joined');
  const three = chatMessageFrom({ id: 5, from: 'team', is_ai: true, body: 'x', products: seven.slice(0, 3) });
  assert.equal(showMoreTarget([three], shownOf), null, '3 cards: nothing hidden');
  assert.equal(showMoreTarget([], shownOf), null);
  assert.equal(showMoreTarget(null, shownOf), null);
});

test('the embed: "Show more" under the cards and a local "yes", through core with typeof guards', () => {
  const embed = src('public/widget-embed.js');
  const named = /import\s*\{([^}]*)\}\s*from\s*'\.\/widget-core\.js'/.exec(embed)[1];
  for (const name of ['productCardsShown', 'productCardsMore', 'isShowMoreReply', 'showMoreTarget', 'PRODUCT_SHOW_MORE', 'PRODUCT_CARDS_LIMIT']) {
    assert.doesNotMatch(named, new RegExp(`\\b${name}\\b`), `${name} is never a named import (an older cached core lacks it)`);
  }
  assert.match(embed, /typeof core\.productCardsShown === 'function'/);
  assert.match(embed, /typeof core\.isShowMoreReply [!=]== 'function'/);
  assert.match(embed, /class: 'cards-more'/);
  // The "yes" is caught before anything is sent: in sendChat before its fetch, and in the pricing flow's chat.
  const sendChat = embed.slice(embed.indexOf('async function sendChat('), embed.indexOf('// --- Context flows (Dec 2026)'));
  assert.ok(sendChat.indexOf('showMoreOnYes(') > 0 && sendChat.indexOf('showMoreOnYes(') < sendChat.indexOf('fetch('), 'sendChat: before its fetch');
  const flowChat = embed.slice(embed.indexOf('async function flowChatSend('), embed.indexOf('function flowChatBusy('));
  assert.ok(flowChat.indexOf('showMoreOnYes(') > 0 && flowChat.indexOf('showMoreOnYes(') < flowChat.indexOf('askPush('), 'flowChatSend: before the turn is added');
});

test('the stylesheet has the Show more link (widget-embed.html, copied into widgetEmbedCss.ts)', () => {
  assert.match(src('public/widget-embed.html'), /\.cards-more \{/);
  assert.match(src('components/widgets/preview/widgetEmbedCss.ts'), /\.cards-more \{/);
});

test('the preview mirrors core: constants, counts, the yes and the text without the card pages', () => {
  for (const name of ['PRODUCT_CARDS_MAX', 'PRODUCT_CARDS_LIMIT', 'PRODUCT_SHOW_MORE']) assert.deepEqual(look[name], core[name], name);
  for (const [total, shown] of [[7, undefined], [7, 6], [7, 7], [2, undefined], [12, 12], [0, undefined], [7, 1]]) {
    assert.equal(look.productCardsShown(total, shown), productCardsShown(total, shown), `${total}/${shown}`);
    assert.equal(look.productCardsMore(total, shown), productCardsMore(total, shown), `${total}/${shown} more`);
  }
  for (const text of ['yes', 'Yes please!', 'show more', 'sure', 'more', 'no', 'ok thanks', 'yes, the oak one', '', 'Yes 👍']) {
    assert.equal(look.isShowMoreReply(text), isShowMoreReply(text), text);
  }
  const body = `${TEXT} ${seven.map((p) => p.url).join(' ')}`;
  assert.equal(look.bodyWithoutProducts(body, seven), bodyWithoutProducts(body, productsFrom(seven)));
  assert.equal(look.bodyWithoutProducts(`See ${page(1)} for more.`, seven), `See ${page(1)} for more.`, 'a link inside the text stays');
  assert.equal(look.bodyWithoutProducts('No cards.', []), 'No cards.');
});

test('the preview thread and the Test panel show 3 cards, Show more, and catch a "yes"', () => {
  const thread = src('components/widgets/preview/PreviewChatThread.tsx');
  assert.match(thread, /bodyWithoutProducts\(/);
  assert.match(thread, /className="cards-more"/);
  assert.match(thread, /isShowMoreReply\(/);
  assert.doesNotMatch(thread, /\.slice\(0, PRODUCT_CARDS_MAX\)/, 'no longer cut to 3 for good');
  const panel = src('components/widgets/flows/FlowTestPanel.tsx');
  assert.match(panel, /bodyWithoutProducts\(/);
  assert.match(panel, /PRODUCT_SHOW_MORE/);
  assert.match(panel, /isShowMoreReply\(/);
});

// Review 2 Jan 2027: a "yes" shows more only right after the exact "Want me to show more?" the web API appends; after
// any other question ("…check the 5/8 size?") it goes to the AI.
test('showMoreTarget: only after the exact show-more question', () => {
  const urls = seven.map((p) => p.url).join(' ');
  const reply = (body) => chatMessageFrom({ id: 9, from: 'team', is_ai: true, body: `${body} ${urls}`, products: seven });
  assert.equal(core.SHOW_MORE_QUESTION, 'Want me to show more?');
  assert.ok(showMoreTarget([reply('We have casings. Want me to show more?')], () => undefined));
  assert.ok(showMoreTarget([reply('Want me to show more?')], () => undefined));
  for (const body of ['We have casings. Would you like a team member to check the 5/8 size?', 'We have casings.',
    'Want me to show more? Or shall a team member call?', 'Casings galore!Want me to show more?']) {
    assert.equal(showMoreTarget([reply(body)], () => undefined), null, body);
  }
  for (const t of ['Want me to show more?', 'A. Want me to show more?', 'A? Want me to show more?', 'A.Want me to show more?', 'Check the 5/8 size?', '', null]) {
    assert.equal(look.endsWithShowMoreQuestion(t), core.endsWithShowMoreQuestion(t), String(t));
  }
  assert.equal(look.SHOW_MORE_QUESTION, core.SHOW_MORE_QUESTION);
});

test('the preview and Test panel take a "yes" only after the exact question; preview counts are per reply, not per id', () => {
  const thread = src('components/widgets/preview/PreviewChatThread.tsx');
  assert.match(thread, /endsWithShowMoreQuestion\(bodyWithoutProducts\(/);
  assert.match(thread, /shown\?\.get\(it\)/, 'counts keyed by the reply item');
  assert.doesNotMatch(thread, /setShown\(\{\}\)/, 'no reset by item count');
  assert.match(src('components/widgets/flows/FlowTestPanel.tsx'), /endsWithShowMoreQuestion\(bodyWithoutProducts\(/);
});
