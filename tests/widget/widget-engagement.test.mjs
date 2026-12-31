// tests/widget/widget-engagement.test.mjs — Front Desk engagement numbers (Chris, 31 Dec 2026): the embed's anonymous id,
// the beacon body, one 'open' / one 'chat' a page view, no beacon on a preview, and the Studio helpers for the widgets
// list and the Leads Report (the drop between the numbers).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../public/widget-core.js';
import {
  widgetEngagementFrom, normalizeEngagementReport, isEngagementEmpty, engagementDrop, formatEngagementDrop,
  engagementReportTiles, widgetEngagementLine, widgetEngagementTitle, ENGAGEMENT_EMPTY_TEXT,
} from '../../components/widgets/frontDeskEngagement.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const {
  ENGAGEMENT_KINDS, VISITOR_ID_KEY, engagementUrl, visitorIdFrom, anonVisitorId, engagementBody, engagementCounted, engagementToSend,
} = core;

const memoryStore = () => {
  const data = new Map();
  return { data, getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); } };
};
const blockedStore = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
const bytes = (fill) => new Uint8Array(16).fill(fill);

// --- widget-core helpers ------------------------------------------------------------------------------------------------

test('engagementUrl: the public beacon route', () => {
  assert.equal(engagementUrl('https://studio.stasht.com/api/react', 'w_abcdefghij'), 'https://studio.stasht.com/api/react/widgets/w_abcdefghij/engagement');
  assert.deepEqual(ENGAGEMENT_KINDS, ['open', 'chat']);
});

test('visitorIdFrom: 16 bytes as 32 lowercase hex characters, nothing else', () => {
  assert.equal(visitorIdFrom(bytes(0)), '0'.repeat(32));
  assert.equal(visitorIdFrom(bytes(255)), 'f'.repeat(32));
  assert.equal(visitorIdFrom(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 171])), '000102030405060708090a0b0c0d0eab');
  assert.equal(visitorIdFrom(new Uint8Array(15)), null);
  assert.equal(visitorIdFrom(null), null);
  assert.equal(visitorIdFrom('0123456789abcdef'), null);
  assert.equal(visitorIdFrom([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 256]), null);
});

test('anonVisitorId: made once, kept in the browser, reused after', () => {
  const store = memoryStore();
  let made = 0;
  const random = () => { made += 1; return bytes(made); };
  const first = anonVisitorId(store, random);
  assert.match(first, /^[a-f0-9]{32}$/);
  assert.equal(store.data.get(VISITOR_ID_KEY), first, 'kept in the iframe\'s own storage');
  assert.equal(anonVisitorId(store, random), first, 'the same browser keeps its id');
  assert.equal(made, 1);

  // A malformed saved value is replaced.
  store.setItem(VISITOR_ID_KEY, 'not-an-id');
  const next = anonVisitorId(store, random);
  assert.notEqual(next, 'not-an-id');
  assert.match(next, /^[a-f0-9]{32}$/);
});

test('anonVisitorId: blocked storage or no randomness falls back gracefully', () => {
  assert.match(anonVisitorId(blockedStore, () => bytes(7)), /^[a-f0-9]{32}$/, 'blocked storage: an id for this page view');
  assert.match(anonVisitorId(null, () => bytes(7)), /^[a-f0-9]{32}$/);
  assert.equal(anonVisitorId(memoryStore(), () => null), null, 'no Web Crypto: no id (nothing is sent)');
  assert.equal(anonVisitorId(memoryStore(), () => { throw new Error('no crypto'); }), null);
  assert.equal(anonVisitorId(memoryStore(), undefined), null);
});

test('engagementBody: kind, the anonymous id and the page origin only', () => {
  const id = 'a'.repeat(32);
  assert.deepEqual(engagementBody('open', id, 'https://royalwood.ca'), { kind: 'open', visitor: id, host_origin: 'https://royalwood.ca' });
  assert.deepEqual(engagementBody('chat', id, ''), { kind: 'chat', visitor: id, host_origin: null });
  assert.deepEqual(engagementBody('chat', id, null), { kind: 'chat', visitor: id, host_origin: null });
  assert.equal(engagementBody('chat', id, 'https://x.example/' + 'p'.repeat(400)).host_origin.length, 255);
  assert.equal(engagementBody('lead', id, 'https://royalwood.ca'), null);
  assert.equal(engagementBody('open', 'short', 'https://royalwood.ca'), null);
  assert.equal(engagementBody('open', 'A'.repeat(32), 'https://royalwood.ca'), null, 'only our own id shape');
  assert.equal(engagementBody('open', null, 'https://royalwood.ca'), null);
  assert.deepEqual(Object.keys(engagementBody('open', id, 'https://royalwood.ca')), ['kind', 'visitor', 'host_origin'], 'no name, no page path');
});

test('engagementToSend: one open and one chat a page view; a chat stands for the open too', () => {
  const sent = new Set();
  assert.deepEqual(engagementToSend(sent, 'open'), ['open']);
  assert.deepEqual(engagementToSend(sent, 'open'), [], 'opening again sends nothing');
  assert.deepEqual(engagementToSend(sent, 'chat'), ['chat']);
  assert.deepEqual(engagementToSend(sent, 'chat'), [], 'the second message sends nothing');

  const chatFirst = new Set(); // e.g. a chat that reopened by itself after a link
  assert.deepEqual(engagementToSend(chatFirst, 'chat'), ['chat']);
  assert.deepEqual(engagementToSend(chatFirst, 'open'), [], 'the server already counted them as opened');
  assert.deepEqual(engagementToSend(new Set(), 'view'), []);
  assert.deepEqual(engagementToSend(null, 'open'), []);
});

test('engagementCounted: a page marked as a Studio preview never counts', () => {
  assert.equal(engagementCounted({ surface: 'preview' }), false);
  for (const surface of [null, undefined, 'site', 'storeel', 'newsletter']) assert.equal(engagementCounted({ surface }), true, String(surface));
  assert.equal(engagementCounted(), true);
});

// --- the embed's wiring (static checks: tests/widget/ui/c31dec-engagement.mjs runs it in a browser) ----------------------

const embed = readFileSync(path.join(ROOT, 'public/widget-embed.js'), 'utf8');

test('the embed only sends through engaged(), gated on engagementCounted and a cached older core', () => {
  assert.match(embed, /const ENGAGEMENT_ON = typeof core\.engagementBody === 'function'[\s\S]*?core\.engagementCounted\(\{ surface: PAGE_SURFACE \}\);/);
  assert.match(embed, /function engaged\(kind\) \{\n  if \(!ENGAGEMENT_ON\) return;/);
  assert.equal((embed.match(/core\.engagementUrl\(/g) || []).length, 1, 'one place sends the beacon');
  assert.match(embed, /core\.anonVisitorId\(chatStore, randomBytes16\)/, 'the id lives in the iframe\'s own localStorage');
});

test('the embed counts an open when the visitor opens the chat, not when it opens by itself', () => {
  assert.match(embed, /function openPanel\(how\) \{\n  state\.open = true;\n  if \(how\?\.auto !== true\) engaged\('open'\);/);
  assert.match(embed, /launcherStyle\(\) === 'genie'\) \{ openPanel\(\{ auto: true \}\); return true; \}/, 'a reply opening Genie is not an open');
  // The reopen after a chat link sets state.open directly: no beacon.
  assert.match(embed, /if \(state\.phase === 'chat' && shouldReopenChat\(reopen\)\) \{\n    state\.open = true;/);
});

test('the embed counts a chat for every message and every choice', () => {
  const body = (name) => {
    const at = embed.search(new RegExp(`(?:async )?function ${name}\\(`));
    assert.ok(at >= 0, `${name} exists`);
    return embed.slice(at, embed.indexOf('\n}\n', at));
  };
  for (const name of ['submit', 'sendFlowAnswer', 'answerSession', 'chipAnswer', 'flowChatSend', 'askSend', 'askChooseIntent', 'askPickCard']) {
    assert.match(body(name), /engaged\('chat'\)/, name);
  }
  assert.match(body('sendChat'), /if \(!quiet\) engaged\('chat'\);/, 'typed messages; the form\'s files and Ask us openers are counted where they started');
  assert.match(body('firstChoices'), /engaged\('chat'\)/, 'Ask first: a choice above the form');
});

test('Studio\'s own previews and test chat never send a beacon', () => {
  const dir = path.join(ROOT, 'components/widgets/preview');
  for (const file of readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f))) {
    const src = readFileSync(path.join(dir, file), 'utf8');
    assert.doesNotMatch(src, /engagement(Url|Body|ToSend)|\/engagement\b|anonVisitorId/, file);
  }
  // The homepage preview frames the customer's site: the loader installs no widget in that frame.
  const loader = readFileSync(path.join(ROOT, 'public/widget-loader.js'), 'utf8');
  assert.match(loader, /if \(window\.name === 'stasht-front-desk-preview'\) return;/);
});

// --- Studio helpers ----------------------------------------------------------------------------------------------------

test('engagementDrop: the share lost from one number to the next', () => {
  assert.equal(engagementDrop(12, 4), 0.667);
  assert.equal(engagementDrop(4, 2), 0.5);
  assert.equal(engagementDrop(4, 4), 0);
  assert.equal(engagementDrop(4, 0), 1);
  assert.equal(engagementDrop(0, 0), null, 'nothing to drop from');
  assert.equal(engagementDrop(0, 3), null);
  assert.equal(engagementDrop(2, 5), null, 'more leads than chats (from before counting started): no drop shown');
  assert.equal(engagementDrop(-3, 1), null);
  assert.equal(engagementDrop('12', '3'), 0.75);
});

test('formatEngagementDrop: a minus sign and a whole percent', () => {
  assert.equal(formatEngagementDrop(0.667), '−67%');
  assert.equal(formatEngagementDrop(1), '−100%');
  assert.equal(formatEngagementDrop(0), '0%');
  assert.equal(formatEngagementDrop(0.004), '0%');
  assert.equal(formatEngagementDrop(null), '—');
  assert.equal(formatEngagementDrop(undefined), '—');
  assert.equal(formatEngagementDrop(Number.NaN), '—');
});

test('engagementReportTiles: Opened, Chatted and Leads, each with the drop from the one before', () => {
  const tiles = engagementReportTiles({ opened: 12, chatted: 4, leads: 2 });
  assert.deepEqual(tiles.map((t) => t.label), ['Opened', 'Chatted', 'Leads']);
  assert.deepEqual(tiles.map((t) => t.value), ['12', '4 (−67%)', '2 (−50%)']);
  for (const t of tiles) assert.ok(t.hint.length > 0 && t.label.split(' ').length <= 2, t.label);
  assert.deepEqual(engagementReportTiles({ opened: 0, chatted: 0, leads: 3 }).map((t) => t.value), ['0', '0 (—)', '3 (—)']);
});

test('normalizeEngagementReport: the totals, or nothing before the SQL or on an error', () => {
  const ok = { success: true, ready: true, widget_count: 2, totals: { opened: 12, chatted: '4', leads: 2 } };
  assert.deepEqual(normalizeEngagementReport(ok), { opened: 12, chatted: 4, leads: 2 });
  assert.deepEqual(normalizeEngagementReport({ data: ok }), { opened: 12, chatted: 4, leads: 2 });
  assert.equal(normalizeEngagementReport({ ...ok, ready: false }), null, 'before the SQL the report shows no section');
  assert.equal(normalizeEngagementReport({ success: false, message: 'Forbidden.' }), null);
  assert.equal(normalizeEngagementReport(null), null);
  assert.deepEqual(normalizeEngagementReport({ ready: true, totals: { opened: -1, chatted: 'x' } }), { opened: 0, chatted: 0, leads: 0 });
  assert.equal(isEngagementEmpty({ opened: 0, chatted: 0, leads: 0 }), true);
  assert.equal(isEngagementEmpty({ opened: 0, chatted: 0, leads: 1 }), false);
  assert.equal(isEngagementEmpty(null), true);
  assert.ok(ENGAGEMENT_EMPTY_TEXT.length > 0);
});

test('the widget row: a short line and a tooltip, nothing before the SQL', () => {
  const e = widgetEngagementFrom({ days: 30, opened: 12, chatted: 4, leads: 2 });
  assert.deepEqual(e, { days: 30, opened: 12, chatted: 4, leads: 2 });
  assert.equal(widgetEngagementLine(e), '12 opened · 4 chatted');
  assert.equal(widgetEngagementTitle(e), 'Last 30 days: 12 opened the chat, 4 chatted, 2 leads.');
  assert.equal(widgetEngagementTitle({ days: 30, opened: 1, chatted: 1, leads: 1 }), 'Last 30 days: 1 opened the chat, 1 chatted, 1 lead.');
  assert.equal(widgetEngagementLine(widgetEngagementFrom({ opened: 0, chatted: 0, leads: 0 })), '0 opened · 0 chatted');
  assert.equal(widgetEngagementFrom(null), null, 'null before the SQL (or an older API)');
  assert.equal(widgetEngagementFrom(undefined), null);
  assert.equal(widgetEngagementLine(null), '');
  assert.equal(widgetEngagementTitle(null), '');
});
