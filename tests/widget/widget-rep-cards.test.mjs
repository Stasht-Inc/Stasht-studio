// tests/widget/widget-rep-cards.test.mjs — FD-44: products and vehicles a rep sends into the website chat from Studio
// show as the AI's cards, and the bubble drops the links those cards carry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chatMessageFrom, repBodyWithoutCards, repShowsWholeSet, repWholeSetText, productsFrom, campaignFrom } from '../../public/widget-core.js';

const OAK = 'https://www.shop.example.com/products/oak-table';
const WALNUT = 'https://www.shop.example.com/products/walnut-chair';
const PINE = 'https://www.shop.example.com/products/pine-bench';
const CAMP = 'https://restapi.stasht.com/share/memory/products-for-pat-1?s=abc123';
const PHOTO = 'https://stasht-data.s3.us-east-2.amazonaws.com/catalog/7/p-1.jpg';

const cards = (...urls) => productsFrom(urls.map((url, i) => ({ title: `Product ${i + 1}`, url, image: PHOTO })));
const campaign = (extra = {}) => campaignFrom({ title: 'Products for Pat', url: CAMP, ...extra });

test('chatMessageFrom: a rep\'s message keeps its cards and its full text', () => {
  const body = `Here are 2 products picked for you:\nOak Table: ${OAK}\nWalnut Chair: ${WALNUT}`;
  const m = chatMessageFrom({
    id: 9, from: 'team', body, is_ai: false, sender: { name: 'Brad' },
    products: [{ title: 'Oak Table', url: OAK, image: PHOTO, price: '$1,299' }, { title: 'Walnut Chair', url: WALNUT, image: null }],
  });
  assert.equal(m.isAi, false);
  assert.deepEqual(m.products.map((p) => [p.title, p.url, p.linkText]), [['Oak Table', OAK, OAK], ['Walnut Chair', WALNUT, WALNUT]]);
  assert.equal(m.products[0].price, '$1,299');
  assert.equal(m.body, body, 'the stored text is never changed; only the bubble drops the links');

  const v = chatMessageFrom({ id: 10, from: 'team', body: `Have a look: ${CAMP}`, is_ai: false, campaign: { title: 'Cars for Pat', url: CAMP, vehicles: 4 } });
  assert.deepEqual([v.campaign.title, v.campaign.vehicles, v.products], ['Cars for Pat', 4, []]);
  assert.deepEqual(chatMessageFrom({ id: 11, from: 'visitor', body: OAK, products: [{ title: 'Oak', url: OAK }] }).products, [], 'never a visitor\'s');
});

test('repBodyWithoutCards: one product — the page goes, the wording stays', () => {
  assert.equal(repBodyWithoutCards(`Here is a product picked for you: ${OAK}`, cards(OAK), null), 'Here is a product picked for you:');
  assert.equal(repBodyWithoutCards(`Hi Pat, as promised.\n\nHere is a product picked for you: ${OAK}\n\nCall me any time.`, cards(OAK), null),
    'Hi Pat, as promised.\n\nHere is a product picked for you:\n\nCall me any time.');
  assert.equal(repBodyWithoutCards(OAK, cards(OAK), null), '', 'only the link: just the card');
});

test('repBodyWithoutCards: several products — each carded line goes, a line without a card stays', () => {
  const body = `Hi Pat!\n\nHere are 3 products picked for you:\nOak Table: ${OAK}\nWalnut Chair: ${WALNUT}\nPine Bench: ${PINE}`;
  assert.equal(repBodyWithoutCards(body, cards(OAK, WALNUT, PINE), null), 'Hi Pat!\n\nHere are 3 products picked for you:');
  assert.equal(repBodyWithoutCards(body, cards(OAK, PINE), null), `Hi Pat!\n\nHere are 3 products picked for you:\nWalnut Chair: ${WALNUT}`,
    'a product with no photo (no card) keeps its link');
  assert.equal(repBodyWithoutCards(`Oak Table: ${OAK}\nWalnut Chair: ${WALNUT}`, cards(OAK, WALNUT), null), '', 'nothing typed: just the cards');
});

test('repBodyWithoutCards: more products — the "+N more" line goes under the campaign card, the other lines stay', () => {
  const lines = [1, 2, 3, 4, 5].map((n) => `Item ${n}: https://www.shop.example.com/products/item-${n}`).join('\n');
  const body = `Here are 6 products picked for you:\n${lines}\n+1 more: ${CAMP}`;
  assert.equal(repBodyWithoutCards(body, [], campaign({ kind: 'products', products: 6 })), `Here are 6 products picked for you:\n${lines}`);
  assert.equal(repBodyWithoutCards(`Here are 5 products picked for you:\n${lines}`, [], campaign({ kind: 'products', products: 5 })),
    `Here are 5 products picked for you:\n${lines}`, 'no campaign link in the text: nothing to drop');
});

test('repBodyWithoutCards: 4+ products with cards — the whole list goes (carded or not), the rep\'s text stays', () => {
  const lines = [1, 2, 3, 4, 5].map((n) => `Item ${n}: https://www.shop.example.com/products/item-${n}`).join('\n');
  const first3 = [1, 2, 3].map((n) => `https://www.shop.example.com/products/item-${n}`);
  const whole = campaign({ kind: 'products', products: 6 });
  assert.equal(repBodyWithoutCards(`Hi Pat!\n\nHere are 6 products picked for you:\n${lines}\n+1 more: ${CAMP}\n\nCall me any time.`, cards(...first3), whole),
    'Hi Pat!\n\nHere are 6 products picked for you:\n\nCall me any time.');
  assert.equal(repBodyWithoutCards(`${lines}`, cards(...first3), campaign({ kind: 'products', products: 5 })), '', 'nothing typed: just the cards');
  assert.equal(repBodyWithoutCards(`Also see: https://elsewhere.example/p\n\nHere are 5 products picked for you:\n${lines}`, cards(...first3), campaign({ kind: 'products', products: 5 })),
    'Also see: https://elsewhere.example/p\n\nHere are 5 products picked for you:', 'a link of the rep\'s own, apart from the list, stays');
});

test('repShowsWholeSet / repWholeSetText: products AND a products campaign card', () => {
  assert.equal(repShowsWholeSet(cards(OAK), campaign({ kind: 'products', products: 6 })), true);
  assert.equal(repShowsWholeSet([], campaign({ kind: 'products', products: 6 })), false, 'campaign card alone (no photos)');
  assert.equal(repShowsWholeSet(cards(OAK), campaign({ vehicles: 3 })), false);
  assert.equal(repShowsWholeSet(cards(OAK), null), false);
  assert.equal(repWholeSetText(6), 'View all 6');
  assert.equal(repWholeSetText(0), 'View all');
});

test('repBodyWithoutCards: a manual product whose card links to the campaign (no buy link)', () => {
  const manual = productsFrom([{ title: 'Walnut Stool', url: 'https://pay.example.com/stool' }, { title: 'Cherry Bench', url: CAMP }]);
  assert.equal(repBodyWithoutCards(`Here are 2 products picked for you:\nWalnut Stool: https://pay.example.com/stool\nCherry Bench: ${CAMP}`, manual, null),
    'Here are 2 products picked for you:');
  assert.equal(repBodyWithoutCards(`Here is a product picked for you: ${CAMP}`, productsFrom([{ title: 'Cherry Bench', url: CAMP }]), null),
    'Here is a product picked for you:');
});

test('repBodyWithoutCards: vehicles — the campaign link goes, as under the AI\'s card', () => {
  assert.equal(repBodyWithoutCards(`Here are 4 new car listings that match your criteria: ${CAMP}`, [], campaign({ vehicles: 4 })),
    'Here are 4 new car listings that match your criteria:');
  assert.equal(repBodyWithoutCards(`Great talking today!\n\n${CAMP}`, [], campaign()), 'Great talking today!');
});

test('repBodyWithoutCards: other links and plain text are untouched', () => {
  const plain = 'We open at 9 tomorrow. See https://www.shop.example.com/hours for holidays.';
  assert.equal(repBodyWithoutCards(plain, [], null), plain, 'no cards: unchanged');
  assert.equal(repBodyWithoutCards(`See ${OAK} for the finish options.`, cards(OAK), null), `See ${OAK} for the finish options.`,
    'a page inside the rep\'s own sentence stays');
  assert.equal(repBodyWithoutCards(`Also: https://elsewhere.example/p\nHere is a product picked for you: ${OAK}`, cards(OAK), null),
    'Also: https://elsewhere.example/p\nHere is a product picked for you:');
});

test('embed: rep messages use repBodyWithoutCards, guarded for an older cached widget-core.js', () => {
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.match(embed, /!m\.isAi && \(products\.length > 0 \|\| m\.campaign\) && typeof core\.repBodyWithoutCards === 'function'/);
  assert.doesNotMatch(embed, /import \{[^}]*(repBodyWithoutCards|repShowsWholeSet|repWholeSetText)/, 'never a named import (an older cached core would stop the embed)');
  assert.match(embed, /typeof core\.repShowsWholeSet === 'function' && core\.repShowsWholeSet\(products, m\.campaign\)/);
});
