// tests/widget/widget-ask.test.mjs — "Ask us…" on product cards (Chris, 9 Dec 2026; plan front-desk-ask-us-plan-20261210):
// the opener, the ?stasht_ask link parameters, the messages and event bodies, the loader's window.StashtFrontDesk.ask
// queue, and the builder's gating copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as core from '../../public/widget-core.js';
import { askUsState, askLabelProblem, ASK_LABEL_DEFAULT, ASK_LABEL_MAX, askStatsLine, askUsName, catalogItemIdOf, askViewIds, askableProduct, frontDeskOf } from '../../components/widgets/askUs.ts';

const {
  askOpener, askFromSearch, askProductFrom, askProductId, askSurfaceFrom, askConfigFrom, askEventBody, askSendFields, askAction,
  askProductUrl, askProductNameFrom, askEventsUrl, ASK_EVENT_IDS_MAX, askThrottle, askSubmitFields,
} = core;

// --- widget-core helpers ----------------------------------------------------------------------------------------------

test('askOpener: the spec\'s real text, one full stop', () => {
  assert.equal(askOpener('4x8 White Oak'), 'I want to know more about 4x8 White Oak.');
  assert.equal(askOpener('  Shiplap   1x8. '), 'I want to know more about Shiplap 1x8.');
  assert.equal(askOpener(''), '');
  assert.equal(askOpener(null), '');
});

test('askFromSearch: reads stasht_ask / stasht_src and keeps every other parameter as it was', () => {
  assert.equal(askFromSearch(''), null);
  assert.equal(askFromSearch('?utm_source=x'), null, 'a page without them is untouched');
  assert.deepEqual(askFromSearch('?stasht_ask=42&stasht_src=newsletter'), { id: 42, surface: 'newsletter', search: '' });
  assert.deepEqual(askFromSearch('?a=1&stasht_ask=42&b=%20x&stasht_src=newsletter#ignored'.split('#')[0]),
    { id: 42, surface: 'newsletter', search: '?a=1&b=%20x' });
  assert.deepEqual(askFromSearch('?stasht_ask=abc'), { id: null, surface: null, search: '' }, 'a bad id is still stripped');
  assert.deepEqual(askFromSearch('?stasht_ask=7&stasht_src=evil'), { id: 7, surface: null, search: '' });
  assert.deepEqual(askFromSearch('?stasht%5Fask=9'), { id: 9, surface: null, search: '' }, 'an encoded key counts');
});

test('askProductFrom / askProductId / askSurfaceFrom', () => {
  assert.deepEqual(askProductFrom({ id: '12', name: '  Oak \n panel ' }), { id: 12, name: 'Oak panel' });
  assert.deepEqual(askProductFrom({ id: 12 }), { id: 12, name: '' });
  assert.equal(askProductFrom({ id: 0, name: 'x' }), null);
  assert.equal(askProductFrom({ id: '1e3' }), null);
  assert.equal(askProductFrom(null), null);
  assert.equal(askProductFrom({ id: 1, name: 'x'.repeat(300) }).name.length, 200);
  assert.equal(askProductId(-1), null);
  assert.equal(askSurfaceFrom('storeel'), 'storeel');
  assert.equal(askSurfaceFrom('other'), null);
});

test('askConfigFrom: only a config with ask; label and variant cleaned', () => {
  assert.equal(askConfigFrom({}), null, 'an older API, or Ask us… off / not ready');
  assert.equal(askConfigFrom(null), null);
  assert.deepEqual(askConfigFrom({ ask: { label: ' Ask a pro ', variant: 'icon' } }), { label: 'Ask a pro', variant: 'icon' });
  assert.deepEqual(askConfigFrom({ ask: { label: '', variant: 'x' } }), { label: 'Ask us…', variant: 'button' });
});

test('askEventBody: view / tap, a known surface, up to 50 distinct ids', () => {
  assert.deepEqual(askEventBody('tap', 'storeel', [3]), { event: 'tap', surface: 'storeel', product_ids: [3] });
  assert.equal(askEventBody('click', 'storeel', [3]), null);
  assert.equal(askEventBody('view', 'nowhere', [3]), null);
  assert.equal(askEventBody('view', 'storeel', []), null);
  const many = Array.from({ length: 80 }, (_, i) => i + 1);
  assert.equal(askEventBody('view', 'storeel', [...many, 1, 'x']).product_ids.length, ASK_EVENT_IDS_MAX);
  assert.deepEqual(askEventBody('view', 'site', [2, '2', 5]).product_ids, [2, 5]);
});

test('askSendFields: product_id + ask_surface (E), nothing without a product', () => {
  assert.deepEqual(askSendFields({ productId: 9, surface: 'storeel' }), { product_id: 9, ask_surface: 'storeel' });
  assert.deepEqual(askSendFields({ productId: 9 }), { product_id: 9, ask_surface: 'site' });
  assert.deepEqual(askSendFields(null), {});
  assert.deepEqual(askSendFields({ productId: 'x' }), {});
});

test('askAction: form with no conversation, chat when one is running, open when the product is unknown', () => {
  assert.equal(askAction({ opener: 'I want…', phase: 'form', token: null }), 'form');
  assert.equal(askAction({ opener: 'I want…', phase: 'chat', token: 't' }), 'chat');
  assert.equal(askAction({ opener: 'I want…', phase: 'chat', token: 't', ended: true }), 'form');
  assert.equal(askAction({ opener: '', phase: 'chat', token: 't' }), 'open');
});

test('urls and the product lookup body', () => {
  assert.equal(askProductUrl('https://s.example/api/react', 'w_abcdefghij', 5), 'https://s.example/api/react/widgets/w_abcdefghij/ask/products/5');
  assert.equal(askEventsUrl('https://s.example/api/react', 'w_abcdefghij'), 'https://s.example/api/react/widgets/w_abcdefghij/ask-events');
  assert.equal(askProductNameFrom({ success: true, data: { id: 5, name: ' Oak ' } }), 'Oak');
  assert.equal(askProductNameFrom(null), '');
});

// --- The loader -------------------------------------------------------------------------------------------------------

const loaderSrc = readFileSync(new URL('../../public/widget-loader.js', import.meta.url), 'utf8');
const coreSrc = readFileSync(new URL('../../public/widget-core.js', import.meta.url), 'utf8');
const blockOf = (src) => src.match(/\/\/ <ask-params>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/ask-params>/)[1];
const squash = (s) => s.replace(/\s+/g, ' ').trim();

test('the loader copy of the ask parameters matches widget-core.js', () => {
  assert.equal(squash(blockOf(loaderSrc)), squash(blockOf(coreSrc)));
});

function runLoader({ search = '', hash = '', attrs = {}, pre = undefined } = {}) {
  const listeners = {};
  const posted = [];
  const replaced = [];
  const loc = { pathname: '/shop', search, hash, origin: 'https://shop.example', href: `https://shop.example/shop${search}${hash}` };
  const contentWindow = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const history = {
    state: { s: 1 },
    pushState(_s, _t, url) { loc.pathname = url; },
    replaceState(_s, _t, url) { replaced.push(url); },
  };
  const all = { src: 'https://studio.example/widget-loader.js', 'data-widget-id': 'w_abcdefghij', ...attrs };
  const script = { src: all.src, isConnected: true, getAttribute: (k) => (k in all ? all[k] : null) };
  const timers = [];
  const elements = [];
  const document = {
    currentScript: script,
    getElementById: () => null,
    querySelector: () => script,
    createElement: () => {
      const el = {
        style: { setProperty() {}, removeProperty() {} }, setAttribute() {}, isConnected: false, contentWindow, appendChild() {},
        remove() { this.isConnected = false; },
      };
      elements.push(el);
      return el;
    },
    body: { appendChild: (el) => { el.isConnected = true; } },
  };
  const window = {
    location: loc, innerWidth: 1280, innerHeight: 800, history,
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  if (pre) window.StashtFrontDesk = pre;
  vm.runInNewContext(loaderSrc, { window, document, URL, setTimeout: (fn) => timers.push(fn), Object, Array, Math, Number, String, isFinite, encodeURIComponent, decodeURIComponent });
  const iframe = elements.find((el) => typeof el.src === 'string');
  const flush = () => { while (timers.length) timers.shift()(); };
  const fromEmbed = (msg) => {
    for (const fn of listeners.message || []) {
      fn({ origin: 'https://studio.example', source: contentWindow, data: { source: 'stasht-widget', id: 'w_abcdefghij', ...msg } });
    }
    flush();
  };
  return { window, iframe, posted, replaced, fromEmbed, flush };
}

test('loader: a page that never asks is unchanged (no extra iframe params, no history change)', () => {
  const env = runLoader({ search: '?utm=1' });
  assert.ok(!/[?&](ask|ask_src|surface)=/.test(env.iframe.src));
  assert.deepEqual(env.replaced, []);
  env.fromEmbed({ type: 'resize', width: 10, height: 10 });
  assert.deepEqual(env.posted, []);
  assert.equal(typeof env.window.StashtFrontDesk.ask, 'function');
});

test('loader: ?stasht_ask goes to the embed and leaves the address (other params and hash kept)', () => {
  const env = runLoader({ search: '?a=1&stasht_ask=42&stasht_src=newsletter', hash: '#top' });
  assert.match(env.iframe.src, /&ask=42&ask_src=newsletter$/);
  assert.deepEqual(env.replaced, ['/shop?a=1#top']);
  const bad = runLoader({ search: '?stasht_ask=nope' });
  assert.ok(!/&ask=/.test(bad.iframe.src), 'a bad id is not passed on');
  assert.deepEqual(bad.replaced, ['/shop'], 'but still removed');
});

test('loader: data-surface="storeel" tells the embed it is a Stasht page', () => {
  const env = runLoader({ attrs: { 'data-surface': 'storeel' } });
  assert.match(env.iframe.src, /&surface=storeel/);
  assert.ok(!/surface=/.test(runLoader({ attrs: { 'data-surface': 'bogus' } }).iframe.src));
});

test('loader: StashtFrontDesk.ask queues until the embed has spoken, then posts to it only', () => {
  const env = runLoader({ attrs: { 'data-surface': 'storeel' } });
  assert.equal(env.window.StashtFrontDesk.ask({ id: 7, name: 'Oak' }), true);
  assert.equal(env.window.StashtFrontDesk.ask({ id: 'bad' }), false);
  assert.deepEqual(env.posted, [], 'nothing before the embed is listening');
  env.fromEmbed({ type: 'hide', soft: true });
  const asks = env.posted.filter((p) => p.msg.type === 'ask');
  assert.equal(asks.length, 1);
  assert.equal(asks[0].origin, 'https://studio.example');
  assert.deepEqual(JSON.parse(JSON.stringify(asks[0].msg)), { source: 'stasht-widget-host', id: 'w_abcdefghij', type: 'ask', product: { id: 7, name: 'Oak' }, surface: 'storeel' });
  env.window.StashtFrontDesk.ask({ id: 8, name: 'Pine', surface: 'site' });
  assert.equal(env.posted.filter((p) => p.msg.type === 'ask').at(-1).msg.surface, 'site', 'after that, straight away');
});

test('loader: a page\'s own StashtFrontDesk is never replaced; asks go to the named widget, else the first alive', () => {
  const foreign = { ask() { return 'theirs'; } };
  assert.equal(runLoader({ pre: foreign }).window.StashtFrontDesk, foreign);

  const env = runLoader();
  const sent = [];
  env.window.__stashtFrontDesk.unshift({ widgetId: 'w_otherother', ask: (o) => { sent.push(o.id); return true; }, isAlive: () => true });
  env.fromEmbed({ type: 'resize', width: 10, height: 10 });
  assert.equal(env.window.StashtFrontDesk.ask({ id: 5, name: 'Oak', widget: 'w_abcdefghij' }), true);
  assert.equal(env.posted.filter((p) => p.msg.type === 'ask').length, 1, 'the named widget got it');
  assert.equal(env.window.StashtFrontDesk.ask({ id: 6, name: 'Elm' }), true);
  assert.deepEqual(sent, [6], 'no name: the first one');
  assert.equal(env.window.StashtFrontDesk.ask({ id: 6, widget: 'w_missingxxx' }), false);
});

// --- The embed (source checks: it runs only in a browser) ------------------------------------------------------------

const embedSrc = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');

test('embed: asks go through core with guards, and only with config.ask', () => {
  assert.match(embedSrc, /const ASK_READY = typeof core\.askProductFrom === 'function'/);
  assert.match(embedSrc, /core\.askConfigFrom\(state\.config\)\) return;/);
  assert.match(embedSrc, /msg\.type !== 'ask'/);
  assert.match(embedSrc, /core\.askSubmitFields\(state\.ask, \{ hasMessage: shown\.some/, '/submit carries product_id while the opener is there');
  assert.match(embedSrc, /event\.origin !== HOST_PAGE/, 'only the host page may ask');
  assert.match(embedSrc, /product: \{ id: product\.id, name: '' \}/, 'the page\'s name is never used');
  assert.match(embedSrc, /if \(!opener && !hostShown\) return;/, 'unknown product on a hidden page: nothing');
  assert.match(embedSrc, /state\.sending \|\| state\.provisional\); i\+\+/, 'waits for a /submit in flight');
  assert.match(embedSrc, /options\?\.ask && typeof core\.askSendFields === 'function'/, '/messages carries product_id');
});

// --- The builder's gating and the Storeel page's helpers ---------------------------------------------------------------

test('askUsState: missing ask_us (older API) is "not connected"; reasons in plain words', () => {
  assert.deepEqual(askUsState(undefined), { available: false, ready: false, reasonText: 'Connect Storefront to turn this on', productCount: 0 });
  assert.equal(askUsState({ enabled: false, ready: false, reason: 'importing', product_count: 0 }).reasonText, 'Waiting for the first import');
  assert.equal(askUsState({ enabled: false, ready: false, reason: 'no_products', product_count: 0 }).reasonText, 'No products imported yet');
  assert.deepEqual(askUsState({ enabled: true, ready: true, reason: null, product_count: 248 }), { available: true, ready: true, reasonText: '', productCount: 248 });
});

test('askLabelProblem and the label default', () => {
  assert.equal(ASK_LABEL_DEFAULT, 'Ask us…');
  assert.equal(ASK_LABEL_MAX, 20);
  assert.equal(askLabelProblem('   '), 'Enter a label.');
  assert.equal(askLabelProblem('x'.repeat(21)), 'Keep it to 20 characters.');
  assert.equal(askLabelProblem('Ask a pro'), null);
});

test('askStatsLine: nothing without numbers; taps and leads otherwise', () => {
  assert.equal(askStatsLine(undefined), '');
  assert.equal(askStatsLine({ card_views: 0, taps: 0, ask_leads: 0, launcher_leads: 0 }), '');
  assert.equal(askStatsLine({ card_views: 120, taps: 9, ask_leads: 3, launcher_leads: 11 }),
    'Last 30 days: 9 taps from 120 card views · 3 leads from Ask us… vs 11 from the chat button');
  assert.equal(askStatsLine({ card_views: 1, taps: 1, ask_leads: 1, launcher_leads: 0 }),
    'Last 30 days: 1 tap from 1 card view · 1 lead from Ask us… vs 0 from the chat button');
});

test('askUsName, catalogItemIdOf and askViewIds', () => {
  assert.equal(askUsName('Oak'), 'Ask us about Oak');
  assert.equal(askUsName(''), 'Ask us about this product');
  assert.equal(catalogItemIdOf({ type_id: 'catalog_123_9' }), 123);
  assert.equal(catalogItemIdOf({ type_id: 'catalog_123_9', catalog_item_id: 77 }), 77);
  assert.equal(catalogItemIdOf({ type_id: 'car_1' }), null);
  assert.deepEqual(askViewIds([{ type_id: 'catalog_1_a' }, { type_id: 'x' }, { type_id: 'catalog_1_b' }, { type_id: 'catalog_2_' }]), [1, 2]);
});

test('askUsName starts with the visible label (WCAG 2.5.3)', () => {
  assert.equal(askUsName('Oak', 'Ask us…'), 'Ask us about Oak');
  assert.equal(askUsName('Oak', 'Ask a pro'), 'Ask a pro — Oak');
});

test('askUsState: an unsaved widget says "Save the widget first"', () => {
  assert.equal(askUsState(undefined, { unsaved: true }).reasonText, 'Save the widget first');
});

test('askableProduct: own, active website imports only', () => {
  assert.equal(askableProduct({ origin: 'website', read_only: false, status: 'active' }), true);
  for (const p of [{ origin: 'manual', status: 'active' }, { origin: 'shopify', status: 'active' }, { origin: 'website', status: 'draft' },
    { origin: 'website', status: 'active', read_only: true }, { origin: 'website', status: 'active', availability: 'retired' }, null]) {
    assert.equal(askableProduct(p), false, JSON.stringify(p));
  }
});

test('frontDeskOf: product_ids decide which moments get the button; no list, none', () => {
  const fd = frontDeskOf({ front_desk: { widget_id: 'w_abcdefghij', ask: { label: 'Ask us…', variant: 'icon' }, product_ids: [3, '4', 'x', -1] } });
  assert.deepEqual([...fd.productIds], [3, 4]);
  assert.equal(frontDeskOf({ front_desk: { widget_id: 'w_abcdefghij', ask: {} } }).productIds.size, 0);
  assert.equal(frontDeskOf({}), null);
});

test('askThrottle: same product within 3 s is a repeat; 5 a minute', () => {
  let h = [];
  let t = askThrottle(h, 1, 1000); assert.equal(t.allow, true); h = t.history;
  t = askThrottle(h, 1, 2500); assert.equal(t.allow, false, 'repeat');
  t = askThrottle(h, 1, 4500); assert.equal(t.allow, true); h = t.history;
  for (const [id, at] of [[2, 5000], [3, 6000], [4, 7000]]) { t = askThrottle(h, id, at); assert.equal(t.allow, true); h = t.history; }
  assert.equal(askThrottle(h, 9, 8000).allow, false, 'the sixth within a minute');
  assert.equal(askThrottle(h, 9, 70000).allow, true, 'a minute later');
});

test('askSubmitFields: only while the form still carries the opener', () => {
  const ask = { productId: 9, surface: 'storeel', opener: 'I want to know more about Oak.' };
  assert.deepEqual(askSubmitFields(ask, { hasMessage: true, message: 'I want to know more about Oak. In stock?' }), { product_id: 9, ask_surface: 'storeel' });
  assert.deepEqual(askSubmitFields(ask, { hasMessage: true, message: 'Do you deliver?' }), {});
  assert.deepEqual(askSubmitFields(ask, { hasMessage: false }), { product_id: 9, ask_surface: 'storeel' });
  assert.deepEqual(askSubmitFields(null, { hasMessage: false }), {});
});

test('loader: history is wrapped once per page however often the script is added', () => {
  assert.match(loaderSrc, /if \(!window\.__stashtWidgetNav\) \{/);
  assert.match(loaderSrc, /frame\.focus\(\)/, 'focus moves into the frame during the tap');
});
