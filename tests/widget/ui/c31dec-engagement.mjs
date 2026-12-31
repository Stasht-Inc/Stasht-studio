// Front Desk engagement numbers (Chris, 31 Dec 2026): the embed's anonymous beacons (POST …/engagement).
//   A. Opening the chat (the launcher) sends one 'open' with a random visitor id and the page's origin; closing and
//      opening again sends nothing more. After a reload the same browser keeps the same id.
//   B. The greeting card opens the chat: one 'open'.
//   C. A page flow: the launcher → one 'open'; the first flow choice → one 'chat'; typing a message (…/flow/start) and
//      a message in the live chat send nothing more.
//   D. A choice tapped on the page flow's pop-up: one 'chat' (the server counts whoever chatted as opened).
//   E. Preview mode sends none: a page marked surface=preview, and the customer's site inside Studio's homepage preview
//      frame (the loader installs no widget there).
//
//   node tests/widget/ui/c31dec-engagement.mjs     (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://royalwood.widget.test';
const WIDGET = 'w_rjsqmjyrar';

const Q1 = 'Hi! What brings you in today?';
const FIRST = 'What would you like to know?';
const QUESTION = { id: 'q', type: 'radio', prompt: Q1, next: 'next', options: [
  { id: 'ask', label: 'Ask a question', next: 'next' }, { id: 'bye', label: 'Just looking', next: 'end' }] };
const AI_STEP = { id: 'ai', type: 'ai', prompt: 'Private instruction', next: 'end', options: [] };
const config = (flows) => ({
  id: WIDGET, agent_name: 'Chip', callout_text: 'Can we help you find a product or service?', welcome_subtext: null,
  theme: { primary_color: '#5B3A29', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'Royal Wood', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null,
  ...(flows ? { page_flows: [{ id: 14, pages: ['/'], ask_details: 'never', steps: [QUESTION, AI_STEP] }] } : {}),
});
const hostPage = (surface) => `<!doctype html><html><head><meta charset="utf-8"><title>Royal Wood</title></head>
<body><main><h1>Royal Wood</h1></main><script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}"${surface ? ` data-surface="${surface}"` : ''} async></script></body></html>`;
// Studio's Front Desk homepage preview (FrontDeskHomepagePreview.tsx): the customer's site in a frame with this name.
const PREVIEW_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Preview</title></head>
<body><iframe name="stasht-front-desk-preview" src="${SITE}/" style="width:1200px;height:800px;border:0"></iframe></body></html>`;

const now = () => new Date().toISOString();
let nextId = 900;
const msg = (over) => ({
  id: nextId++, from: 'team', body: '', sent_at: now(), attachments: [], sender: null, is_ai: false, auto_reply: false,
  campaign: null, products: [], event: null, ...over,
});

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const ok = (what) => console.log('PASS', what);

async function openSite({ label, flows = false, surface = null, start = `${SITE}/`, context: given = null }) {
  const beacons = [];
  const context = given || await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: hostPage(surface) });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widgets/${WIDGET}/engagement` && req.method() === 'POST') {
      beacons.push(JSON.parse(req.postData() || '{}'));
      return route.fulfill({ status: 204, body: '' });
    }
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: config(flows) });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
    if (p === `/api/react/widgets/${WIDGET}/flow/start` && req.method() === 'POST') {
      return json({ success: true, data: {
        conversation_token: 'tok',
        earlier: [msg({ id: 1, body: Q1 }), msg({ id: 2, from: 'visitor', body: 'Ask a question' }), msg({ id: 3, body: FIRST, is_ai: true })],
        message: msg({ id: 4, from: 'visitor', body: 'Do you have oak tables?' }),
        replies: [msg({ id: 5, body: 'Great choice', is_ai: true })],
        details_needed: false, assistant_online: true, assistant_offline: false,
      } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages` && req.method() === 'POST') {
      return json({ success: true, data: { message: msg({ from: 'visitor', body: 'And walnut?' }), replies: [msg({ body: 'Yes, we do.', is_ai: true })], details_needed: false } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages`) return json({ success: true, data: { messages: [], has_more: false, details_needed: false } });
    if (p === '/preview.html') return route.fulfill({ status: 200, contentType: 'text/html', body: PREVIEW_PAGE });
    if (p.startsWith('/api/')) return json({ success: true, data: {} });
    const file = path.join(ROOT, 'public', p);
    try {
      return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  await page.goto(start);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  return { context, page, frame, beacons };
}

const settle = (page) => page.waitForTimeout(500);
const kinds = (beacons) => beacons.map((b) => b.kind);

async function openFromLauncher(frame, page) {
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await settle(page);
}

// ---- A: the launcher → one 'open'; again → nothing; a reload keeps the id ----
{
  const { context, page, frame, beacons } = await openSite({ label: 'A' });
  await frame.locator('#w-launcher').waitFor();
  await settle(page);
  assert.equal(beacons.length, 0, 'loading the page sends nothing');

  await openFromLauncher(frame, page);
  assert.deepEqual(kinds(beacons), ['open'], 'opening the chat: one open');
  assert.match(beacons[0].visitor, /^[a-f0-9]{32}$/, 'a random anonymous id');
  assert.equal(beacons[0].host_origin, SITE, 'the page\'s origin, for the allowed-domain check');
  assert.deepEqual(Object.keys(beacons[0]).sort(), ['host_origin', 'kind', 'visitor']);

  await frame.locator('.panel .close').click();
  await openFromLauncher(frame, page);
  assert.equal(beacons.length, 1, 'closing and opening again on the same page sends nothing more');
  ok('A: the launcher sends one open beacon (id, kind and origin only); opening again sends nothing more');

  const id = beacons[0].visitor;
  await page.reload();
  await frame.locator('#w-launcher').waitFor();
  await openFromLauncher(frame, page);
  assert.deepEqual(kinds(beacons), ['open', 'open'], 'a new page view: one more open (the server counts it once a day)');
  assert.equal(beacons[1].visitor, id, 'the same browser keeps its id');
  ok('A: after a reload the browser keeps the same anonymous id');
  await context.close();
}

// ---- B: the greeting card → one 'open' ----
{
  const { context, page, frame, beacons } = await openSite({ label: 'B' });
  const card = frame.locator('.callout');
  await card.waitFor({ timeout: 9000 }); // the greeting pops up after 5 s
  await card.locator('.callout-hit').click();
  await frame.locator('.panel').waitFor();
  await settle(page);
  assert.deepEqual(kinds(beacons), ['open']);
  ok('B: the greeting card sends one open beacon');
  await context.close();
}

// ---- C: a page flow from the launcher: one 'open', then one 'chat' for the first tap; messages add nothing ----
{
  const { context, page, frame, beacons } = await openSite({ label: 'C', flows: true });
  await frame.locator('#w-launcher').waitFor();
  await openFromLauncher(frame, page);
  assert.deepEqual(kinds(beacons), ['open']);

  await frame.locator('.fchip', { hasText: 'Ask a question' }).click();
  await frame.locator('#c-input').waitFor();
  await settle(page);
  assert.deepEqual(kinds(beacons), ['open', 'chat'], 'the first flow choice: one chat');
  assert.equal(beacons[1].visitor, beacons[0].visitor, 'the same visitor');
  ok('C: a flow choice sends one chat beacon');

  await frame.locator('#c-input').fill('Do you have oak tables?');
  await frame.locator('#c-send').click();
  await frame.locator('.bubble', { hasText: 'Great choice' }).waitFor();
  await frame.locator('#c-input').fill('And walnut?');
  await frame.locator('#c-send').click();
  await frame.locator('.bubble', { hasText: 'Yes, we do.' }).waitFor();
  await settle(page);
  assert.deepEqual(kinds(beacons), ['open', 'chat'], 'later messages send nothing more');
  ok('C: typed messages after it (…/flow/start, the live chat) send nothing more');
  await context.close();
}

// ---- D: a choice on the page flow's pop-up: one 'chat' ----
{
  const { context, page, frame, beacons } = await openSite({ label: 'D', flows: true });
  const card = frame.locator('.callout');
  await card.waitFor({ timeout: 9000 });
  await card.locator('.fchip', { hasText: 'Ask a question' }).click();
  await frame.locator('#c-input').waitFor();
  await settle(page);
  assert.deepEqual(kinds(beacons), ['chat'], 'one chat (the server counts it as opened too)');
  ok('D: a pop-up choice sends one chat beacon');
  await context.close();
}

// ---- E: preview mode sends none ----
{
  const { context, page, frame, beacons } = await openSite({ label: 'E1', flows: true, surface: 'preview' });
  await frame.locator('#w-launcher').waitFor();
  await openFromLauncher(frame, page);
  await frame.locator('.fchip', { hasText: 'Ask a question' }).click();
  await frame.locator('#c-input').waitFor();
  await frame.locator('#c-input').fill('Do you have oak tables?');
  await frame.locator('#c-send').click();
  await frame.locator('.bubble', { hasText: 'Great choice' }).waitFor();
  await settle(page);
  assert.equal(beacons.length, 0, 'a page marked surface=preview never counts');
  ok('E: a page marked as a Studio preview sends no beacon (open, tap, message)');
  await context.close();
}
{
  const { context, page, beacons } = await openSite({ label: 'E2', start: `${STUDIO}/preview.html` });
  const site = page.frame({ name: 'stasht-front-desk-preview' });
  await page.waitForTimeout(6500); // past the greeting's delay
  assert.ok(site, 'the customer\'s site loaded in the preview frame');
  assert.equal(await site.locator(`#stasht-widget-${WIDGET}`).count(), 0, 'no live widget in Studio\'s homepage preview');
  assert.equal(beacons.length, 0);
  ok('E: the customer\'s site in Studio\'s homepage preview frame gets no widget and sends no beacon');
  await context.close();
}

await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log('ALL PASS');
