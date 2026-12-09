// tests/widget/widget-vehicle-products.test.mjs — Serpa Chrysler → Website Catalogue (24 Nov 2026): the widget AI's
// product search answers with a dealer's VEHICLE products (WidgetCatalogSearch, stasht-database VehicleProductsTest);
// each becomes a card opening the vehicle's own page on the dealer's website (an EDealer ".htm" page), never Stasht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productsFrom, chatMessageFrom, PRODUCT_CARD_TEXT } from '../../public/widget-core.js';

const MACAN = 'https://www.serpachrysler.ca/used/vehicle/2024-porsche-macan-id15399316.htm';
const JEEP = 'https://www.serpachrysler.ca/new/vehicle/2026-jeep-wrangler-sahara-id14787558.htm';
const PHOTO = 'https://stasht-data.s3.us-east-2.amazonaws.com/catalog/12/9f1c.jpeg';

test('vehicle products become cards to the vehicle pages on the dealer site', () => {
  assert.deepEqual(productsFrom([
    { title: '2024 Porsche Macan', url: MACAN, image: PHOTO },
    { title: '2026 Jeep Wrangler Sahara', url: JEEP, image: PHOTO },
  ]), [
    { title: '2024 Porsche Macan', url: MACAN, linkText: MACAN, image: PHOTO, sku: null, spec: null, price: null },
    { title: '2026 Jeep Wrangler Sahara', url: JEEP, linkText: JEEP, image: PHOTO, sku: null, spec: null, price: null },
  ]);
  assert.equal(PRODUCT_CARD_TEXT, 'View product');
});

test('an AI reply about vehicles carries the vehicle cards, no Stasht campaign', () => {
  const m = chatMessageFrom({ id: 41, from: 'team', is_ai: true, campaign: null, body: `Here are two SUVs you might like. ${MACAN} ${JEEP}`, products: [{ title: '2024 Porsche Macan', url: MACAN, image: PHOTO }, { title: '2026 Jeep Wrangler Sahara', url: JEEP, image: null }] });
  assert.deepEqual(m.products.map((p) => p.url), [MACAN, JEEP]);
  assert.equal(m.campaign, null);
});
