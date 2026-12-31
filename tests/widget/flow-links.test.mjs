// tests/widget/flow-links.test.mjs — "From: Website button or link" (Chris, 31 Dec 2026, Paneless Glass): a link ending
// #stasht-<handle>, or data-stasht-flow="<handle>" on any element, opens Front Desk on that link flow. widget-core's
// helpers, the loader's click catcher and hash (run in a vm), and the embed's wiring (source checks).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as core from '../../public/widget-core.js';

const { flowHandleFrom, flowHandleFromHash, flowHandleFromLink, flowHandlesFrom, linkFlowsFrom, linkFlowFor, linkFlowHandles, pageFlowFor, askFlowFor } = core;

const STEPS = [
  { id: 'q1', type: 'radio', prompt: 'What is the glass for?', next: 'next', options: [{ id: 'o1', label: 'Shower', next: 'next' }] },
  { id: 'a1', type: 'ai', prompt: '', next: 'end', options: [] },
];

// --- widget-core helpers ----------------------------------------------------------------------------------------------

test('flowHandleFrom: the web API\'s rule (lowercase letters, digits, dashes; no dash at an end; up to 40)', () => {
  assert.equal(flowHandleFrom('quote'), 'quote');
  assert.equal(flowHandleFrom('  Get-A-Quote '), 'get-a-quote');
  assert.equal(flowHandleFrom('a'.repeat(40)), 'a'.repeat(40));
  for (const bad of ['', ' ', '-quote', 'quote-', 'get quote', 'qu_ote', 'quote!', 'a'.repeat(41), null, 7, {}]) {
    assert.equal(flowHandleFrom(bad), null, JSON.stringify(bad));
  }
});

test('flowHandleFromHash: #stasht-<handle> only', () => {
  assert.equal(flowHandleFromHash('#stasht-quote'), 'quote');
  assert.equal(flowHandleFromHash('#STASHT-Quote'), 'quote', 'any case');
  assert.equal(flowHandleFromHash('#stasht-get%2Da-quote'), 'get-a-quote', 'escaped');
  for (const bad of ['', '#', '#stasht-', '#quote', '#stasht_quote', '#stasht-quote here', '#stasht-%E0%A4%A', null]) {
    assert.equal(flowHandleFromHash(bad), null, String(bad));
  }
});

test('flowHandleFromLink: this page\'s own link opens here; a link to another page is followed', () => {
  const here = 'https://glass.example/services?x=1';
  assert.equal(flowHandleFromLink('https://glass.example/services?x=1#stasht-quote', here), 'quote');
  assert.equal(flowHandleFromLink('https://glass.example/services?x=1#stasht-quote', `${here}#top`), 'quote', 'the current hash is ignored');
  assert.equal(flowHandleFromLink('https://glass.example/contact#stasht-quote', here), null, 'another page: followed');
  assert.equal(flowHandleFromLink('https://glass.example/services?x=2#stasht-quote', here), null, 'other query: another page');
  assert.equal(flowHandleFromLink('https://glass.example/services?x=1#top', here), null, 'an ordinary anchor');
  assert.equal(flowHandleFromLink('https://glass.example/services?x=1', here), null);
  assert.equal(flowHandleFromLink(null, here), null);
});

test('flowHandlesFrom: a checked, de-duplicated list of at most 10; anything else is null', () => {
  assert.deepEqual(flowHandlesFrom(['quote', 'Quote', 'bad handle', 'measure']), ['quote', 'measure']);
  assert.deepEqual(flowHandlesFrom([]), []);
  assert.equal(flowHandlesFrom(Array.from({ length: 12 }, (_, i) => `h${i}`)).length, 10);
  assert.equal(flowHandlesFrom('quote'), null);
  assert.equal(flowHandlesFrom(undefined), null);
});

test('linkFlowsFrom / linkFlowFor: checked like page flows, by handle, on every page', () => {
  const config = {
    page_flows: [{ id: 1, pages: ['/'], ask_details: 'first', steps: STEPS }],
    link_flows: [
      { id: 5, handle: 'quote', ask_details: 'after', steps: STEPS },
      { id: 6, handle: 'quote', ask_details: 'first', steps: STEPS }, // a repeated handle: the first one wins
      { id: 7, handle: 'Bad handle', ask_details: 'first', steps: STEPS },
      { id: 8, handle: 'empty', ask_details: 'first', steps: [{ id: 'q', type: 'radio', prompt: 'Pick', options: [] }] },
      { id: 9, handle: 'measure', ask_details: 'nonsense', steps: STEPS },
    ],
  };
  const flows = linkFlowsFrom(config);
  assert.deepEqual(flows.map((f) => [f.id, f.handle, f.askDetails]), [[5, 'quote', 'after'], [9, 'measure', 'first']]);
  assert.deepEqual(flows[0].pages, [], 'a link flow has no pages');
  assert.equal(linkFlowFor('QUOTE', config).id, 5);
  assert.equal(linkFlowFor('nope', config), null, 'an unknown handle: nothing');
  assert.equal(linkFlowFor('', config), null);
  assert.deepEqual(linkFlowHandles(config), ['quote', 'measure']);
  assert.deepEqual(linkFlowsFrom({}), [], 'an older API');
  // Never a page flow or an Ask us flow.
  assert.equal(pageFlowFor('/anything', config), null);
  assert.equal(askFlowFor('/anything', { ...config, ask_flows: [] }), null);
});

// --- The loader -------------------------------------------------------------------------------------------------------

const loaderSrc = readFileSync(new URL('../../public/widget-loader.js', import.meta.url), 'utf8');
const coreSrc = readFileSync(new URL('../../public/widget-core.js', import.meta.url), 'utf8');
const blockOf = (src) => src.match(/\/\/ <flow-links>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/flow-links>/)[1];
const squash = (s) => s.replace(/\s+/g, ' ').trim();

test('the loader copy of the flow-link helpers matches widget-core.js', () => {
  assert.equal(squash(blockOf(loaderSrc)), squash(blockOf(coreSrc)));
});

// A tiny page: elements with closest() for the click catcher's selectors.
function el(tag, attrs = {}, parent = null) {
  return {
    tag, attrs, parent,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    get href() { return 'href' in this.attrs ? new URL(this.attrs.href, 'https://glass.example/services').href : ''; },
    closest(selector) {
      for (let n = this; n; n = n.parent) {
        if (selector === '[data-stasht-flow]' && 'data-stasht-flow' in n.attrs) return n;
        if (selector === 'a[href]' && n.tag === 'a' && 'href' in n.attrs) return n;
      }
      return null;
    },
  };
}

function runLoader({ hash = '' } = {}) {
  const listeners = {};
  const docListeners = {};
  const posted = [];
  const replaced = [];
  const loc = { pathname: '/services', search: '', hash, origin: 'https://glass.example', href: `https://glass.example/services${hash}` };
  const contentWindow = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const history = { state: null, pushState() {}, replaceState(_s, _t, url) { replaced.push(url); loc.hash = ''; loc.href = `https://glass.example${url}`; } };
  const all = { src: 'https://studio.example/widget-loader.js', 'data-widget-id': 'w_abcdefghij' };
  const script = { src: all.src, isConnected: true, getAttribute: (k) => (k in all ? all[k] : null) };
  const timers = [];
  const elements = [];
  const document = {
    currentScript: script,
    getElementById: () => null,
    querySelector: () => script,
    addEventListener: (type, fn, capture) => { (docListeners[type] ||= []).push({ fn, capture }); },
    removeEventListener: (type, fn) => { docListeners[type] = (docListeners[type] || []).filter((l) => l.fn !== fn); },
    createElement: () => {
      const e = {
        style: { setProperty() {}, removeProperty() {} }, setAttribute() {}, isConnected: false, contentWindow, appendChild() {},
        focus() {}, remove() { this.isConnected = false; },
      };
      elements.push(e);
      return e;
    },
    body: { appendChild: (e) => { e.isConnected = true; } },
  };
  const window = {
    location: loc, innerWidth: 1280, innerHeight: 800, history,
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  };
  vm.runInNewContext(loaderSrc, { window, document, URL, setTimeout: (fn) => timers.push(fn), Object, Array, Math, Number, String, isFinite, encodeURIComponent, decodeURIComponent });
  const iframe = elements.find((e) => typeof e.src === 'string');
  const flush = () => { while (timers.length) timers.shift()(); };
  const fromEmbed = (msg) => {
    for (const fn of listeners.message || []) {
      fn({ origin: 'https://studio.example', source: contentWindow, data: { source: 'stasht-widget', id: 'w_abcdefghij', ...msg } });
    }
    flush();
  };
  const click = (target, extra = {}) => {
    const ev = { target, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    for (const l of docListeners.click || []) l.fn(ev);
    return ev;
  };
  const flows = () => posted.filter((p) => p.msg.type === 'flow').map((p) => p.msg.handle);
  return { window, iframe, posted, replaced, fromEmbed, flush, click, flows, docListeners, loc, listeners };
}

test('loader: the click catcher listens in the capture phase and posts nothing before the embed speaks', () => {
  const env = runLoader();
  assert.equal(env.docListeners.click.length, 1);
  assert.equal(env.docListeners.click[0].capture, true);
  const ev = env.click(el('a', { href: '#stasht-quote' }));
  assert.equal(ev.defaultPrevented, true, 'the hash link does not navigate');
  assert.deepEqual(env.flows(), [], 'queued until the embed is listening');
  env.fromEmbed({ type: 'hide', soft: true });
  assert.deepEqual(env.flows(), ['quote']);
  assert.equal(env.posted.find((p) => p.msg.type === 'flow').origin, 'https://studio.example');
  assert.deepEqual(env.replaced, [], 'a page without the hash: the address is untouched');
});

test('loader: a link ending #stasht-quote and a data-stasht-flow button (or what is inside it) open the flow', () => {
  const env = runLoader();
  env.fromEmbed({ type: 'resize', width: 10, height: 10 });
  const button = el('button', { 'data-stasht-flow': 'Quote' });
  const icon = el('svg', {}, button);
  assert.equal(env.click(icon).defaultPrevented, true);
  const link = el('a', { href: '/services#stasht-measure' });
  assert.equal(env.click(el('span', {}, link)).defaultPrevented, true);
  assert.deepEqual(env.flows(), ['quote', 'measure']);
  // A data-stasht-flow link to another page is the owner's button: it opens here too.
  assert.equal(env.click(el('a', { href: '/contact', 'data-stasht-flow': 'quote' })).defaultPrevented, true);
  assert.deepEqual(env.flows(), ['quote', 'measure', 'quote']);
});

test('loader: ordinary links, other pages, new tabs and taken clicks are left alone', () => {
  const env = runLoader();
  env.fromEmbed({ type: 'resize', width: 10, height: 10 });
  for (const [target, extra] of [
    [el('a', { href: '#top' }), {}],
    [el('a', { href: '/contact#stasht-quote' }), {}], // another page: followed, that page opens it
    [el('a', { href: '#stasht-quote' }), { metaKey: true }],
    [el('a', { href: '#stasht-quote' }), { button: 1 }],
    [el('a', { href: '#stasht-quote' }), { defaultPrevented: true }],
    [el('button', { 'data-stasht-flow': 'not a handle' }), {}],
    [el('div', {}), {}],
  ]) {
    const ev = env.click(target, extra);
    if (!extra.defaultPrevented) assert.equal(ev.defaultPrevented, false, JSON.stringify(target.attrs));
  }
  assert.deepEqual(env.flows(), []);
});

test('loader: once the embed says which handles the widget has, an unknown one does nothing (the link works as usual)', () => {
  const env = runLoader();
  env.fromEmbed({ type: 'link-flows', handles: ['quote'] });
  assert.equal(env.click(el('button', { 'data-stasht-flow': 'nope' })).defaultPrevented, false);
  assert.equal(env.click(el('a', { href: '#stasht-nope' })).defaultPrevented, false);
  assert.equal(env.click(el('a', { href: '#stasht-quote' })).defaultPrevented, true);
  assert.deepEqual(env.flows(), ['quote']);
  env.fromEmbed({ type: 'link-flows', handles: 'junk' });
  assert.equal(env.click(el('a', { href: '#stasht-nope' })).defaultPrevented, false, 'a junk list changes nothing');
  env.fromEmbed({ type: 'link-flows', handles: [] });
  assert.equal(env.click(el('a', { href: '#stasht-quote' })).defaultPrevented, false, 'none any more');
});

test('loader: a page opened with #stasht-quote opens it and takes the hash out of the address', () => {
  const env = runLoader({ hash: '#stasht-quote' });
  assert.deepEqual(env.replaced, ['/services']);
  env.fromEmbed({ type: 'hide', soft: true });
  assert.deepEqual(env.flows(), ['quote']);
  // A later hash change (a link the catcher couldn't see) opens it too.
  env.loc.hash = '#stasht-measure';
  for (const fn of env.listeners.hashchange || []) fn();
  assert.deepEqual(env.flows(), ['quote', 'measure']);
  // An ordinary hash: nothing.
  env.loc.hash = '#reviews';
  for (const fn of env.listeners.hashchange || []) fn();
  assert.deepEqual(env.flows(), ['quote', 'measure']);
  assert.equal(runLoader({ hash: '#reviews' }).replaced.length, 0);
});

test('loader: after its frame is gone the catcher stops', () => {
  const env = runLoader();
  env.fromEmbed({ type: 'hide' }); // paused / unknown widget: the frame is removed
  assert.equal(env.click(el('a', { href: '#stasht-quote' })).defaultPrevented, false);
  assert.equal((env.docListeners.click || []).length, 0);
});

// --- The embed (source checks: it runs only in a browser) ------------------------------------------------------------

const embedSrc = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');

test('embed: a flow click goes through core with guards, waits for the config and tells the loader the handles', () => {
  assert.match(embedSrc, /msg\.type !== 'flow'/);
  assert.match(embedSrc, /typeof core\.flowHandleFrom === 'function'/);
  assert.match(embedSrc, /typeof core\.linkFlowFor === 'function' && typeof core\.pageFlowWalk === 'function'/);
  assert.match(embedSrc, /setTimeout\(releaseLinkFlows, 0\)/);
  assert.match(embedSrc, /tell\('link-flows', \{ handles: core\.linkFlowHandles\(state\.config\) \}\)/);
  // A link session is never a page flow's: no pop-up, and its flow is the same on every page.
  assert.match(embedSrc, /state\.flowSession\?\.ask \|\| state\.flowSession\?\.link\) return null;/);
  assert.match(embedSrc, /if \(s\.link\) return typeof core\.linkFlowFor === 'function' \? core\.linkFlowFor\(s\.link\.handle, state\.config\) : null;/);
});
