// tests/products/popularity.test.mjs — "Most popular" products (Chris 2 Jan 2027): the default sort, the sort menu and
// the card's views figure. Node >= 22.18.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORTS, productQueryString, viewsLabel } from '../../utils/products.ts';

test('Most popular is the first sort and the default; every earlier sort is kept', () => {
  assert.equal(DEFAULT_PRODUCT_SORT, 'popular');
  assert.deepEqual(PRODUCT_SORTS.map(([v]) => v), ['popular', 'updated', 'newest', 'title', 'price_asc', 'price_desc']);
  assert.equal(PRODUCT_SORTS[0][1], 'Most popular');
  assert.equal(PRODUCT_SORTS.find(([v]) => v === 'updated')[1], 'Recently updated');
});

test('the default list asks the web API for sort=popular; Recently updated is still the API default (no sort sent)', () => {
  assert.equal(productQueryString({ status: [], sort: DEFAULT_PRODUCT_SORT, page: 1 }), 'sort=popular&page=1&per_page=48');
  assert.equal(productQueryString({ status: [], sort: 'updated', page: 1 }), 'page=1&per_page=48');
});

test('the Products page starts on the default sort and offers the shared menu', () => {
  const page = readFileSync(new URL('../../pages/ProductsPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /const DEFAULT_FILTERS: Filters = \{ status: \[\], sort: DEFAULT_PRODUCT_SORT, page: 1 \};/);
  assert.match(page, /const SORTS = PRODUCT_SORTS;/);
  assert.match(page, /value=\{filters\.sort \|\| DEFAULT_PRODUCT_SORT\}/);
});

test('views figure: none at 0 or missing, singular, compact thousands rounded down', () => {
  for (const none of [0, undefined, null, -3, Number.NaN]) assert.equal(viewsLabel(none), null);
  assert.deepEqual(viewsLabel(1), { short: '1', long: '1 view' });
  assert.deepEqual(viewsLabel(42), { short: '42', long: '42 views' });
  assert.deepEqual(viewsLabel(999), { short: '999', long: '999 views' });
  assert.deepEqual(viewsLabel(1000), { short: '1k', long: '1k views' });
  assert.deepEqual(viewsLabel(2300), { short: '2.3k', long: '2.3k views' });
  assert.deepEqual(viewsLabel(1999), { short: '1.9k', long: '1.9k views' });
  assert.deepEqual(viewsLabel(154_321), { short: '154k', long: '154k views' });
  assert.deepEqual(viewsLabel(2_500_000), { short: '2.5M', long: '2.5M views' });
});

test('the product card shows views in the photo-count badge style, short on phones', () => {
  const card = readFileSync(new URL('../../components/products/ProductCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /const views = viewsLabel\(product\.views\)/);
  assert.match(card, /data-testid="product-card-views"/);
  assert.match(card, /<span className="md:hidden">\{views\.short\}<\/span>/);
  assert.match(card, /<span className="hidden md:inline">\{views\.long\}<\/span>/);
});
