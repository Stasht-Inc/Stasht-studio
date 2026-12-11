// tests/widget/widget-early-config.test.mjs — the chat bubble shows sooner (Chris 9 Dec 2026): widget-embed.html asks
// for the widget's settings while the scripts download, and widget-embed.js uses that answer only for the same URL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { configUrl, earlyConfigResponse, hostOrigin } from '../../public/widget-core.js';

const html = readFileSync(new URL('../../public/widget-embed.html', import.meta.url), 'utf8');
const inline = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Runs the page's inline script as the iframe would, with a recorded fetch.
function runInline({ search, referrer = '' }) {
  const calls = [];
  const win = {};
  const ctx = {
    location: { search, origin: 'https://studio.stasht.com' },
    document: { referrer },
    URLSearchParams, URL, window: win,
    fetch: (url, opts) => { calls.push({ url, opts }); return Promise.resolve({ ok: true, url }); },
  };
  vm.runInNewContext(inline, ctx);
  return { calls, early: win.__stashtWidgetConfig };
}

// What widget-embed.js asks for (API + HOST_PAGE as it builds them).
const embedUrl = (search, referrer = '') => {
  const p = new URLSearchParams(search);
  return configUrl('https://studio.stasht.com/api/react', p.get('w') || '', hostOrigin({ hostParam: p.get('host'), referrer }));
};

test('the page asks for exactly the URL widget-embed.js would (host param, referrer, none)', () => {
  for (const [search, referrer] of [
    ['?w=w_rjsqmjyrar&host=https%3A%2F%2Froyalwoodshop.com%2Fabout&path=%2F', ''],
    ['?w=w_rjsqmjyrar', 'https://royalwoodshop-staging.up.railway.app/products?x=1'],
    ['?w=w_rjsqmjyrar', ''],
    ['?w=w_rjsqmjyrar&host=not a url', 'https://neolegendsports.ca/'],
  ]) {
    const { calls, early } = runInline({ search, referrer });
    assert.equal(calls.length, 1, search);
    assert.equal(calls[0].url, embedUrl(search, referrer), search);
    assert.equal(calls[0].opts.headers.Accept, 'application/json');
    assert.equal(early.url, calls[0].url);
  }
});

test('no request for a missing or malformed widget id', () => {
  for (const search of ['', '?w=', '?w=../../x', '?w=W_RJSQMJYRAR']) {
    const { calls, early } = runInline({ search });
    assert.equal(calls.length, 0, search);
    assert.equal(early, undefined, search);
  }
});

test('the early answer is used only for the same URL', async () => {
  const response = Promise.resolve('answer');
  assert.equal(earlyConfigResponse({ url: 'a', response }, 'a'), response);
  assert.equal(earlyConfigResponse({ url: 'a', response }, 'b'), null);
  assert.equal(earlyConfigResponse(undefined, 'a'), null);
  assert.equal(earlyConfigResponse({ url: 'a' }, 'a'), null);
  assert.equal(earlyConfigResponse({ url: 'a', response: 'not a promise' }, 'a'), null);
});

test('both scripts are preloaded together', () => {
  assert.match(html, /<link rel="modulepreload" href="\/widget-embed\.js" \/>/);
  assert.match(html, /<link rel="modulepreload" href="\/widget-core\.js" \/>/);
});
