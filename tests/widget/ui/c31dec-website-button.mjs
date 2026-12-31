// "From: Website button or link" (Chris, 31 Dec 2026, Paneless Glass: "Get a Quote"): a link ending #stasht-quote, or a
// button with data-stasht-flow="quote", on the customer's own page opens Front Desk on the quote flow's first question
// (not the page's launcher flow), without navigating. A page opened with #stasht-quote opens it too (and the hash leaves
// the address). It works with the launcher hidden (genie). An unknown handle does nothing. /submit carries the flow.
// At 1440 and 390.
//
//   node tests/widget/ui/c31dec-website-button.mjs     (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
//
// The loader, embed and core come from this checkout's public/; every API call is answered here. Nothing leaves this machine.
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C31DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c31dec-website-button';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://paneless.widget.test';
const WIDGET = 'w_panelessgl';
mkdirSync(OUT, { recursive: true });

const QUOTE_Q = 'What is the glass for?';
const HOME_Q = 'Hi! What brings you in today?';
const QUOTE = { id: 'q1', type: 'radio', prompt: QUOTE_Q, next: 'next', options: [
  { id: 'shower', label: 'Shower door', next: 'next' }, { id: 'rail', label: 'Railing', next: 'next' }] };
const HOME = { id: 'h1', type: 'radio', prompt: HOME_Q, next: 'next', options: [
  { id: 'look', label: 'Just looking', next: 'end' }] };
const AI = { id: 'a1', type: 'ai', prompt: '', next: 'end', options: [] };
const config = (theme = {}) => ({
  id: WIDGET, agent_name: 'Front Desk', callout_text: 'Need a hand with glass?', welcome_subtext: null,
  theme: { primary_color: '#0E5A8A', logo_url: null, bubble_position: 'bottom-right', ...theme },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'Paneless Glass', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null,
  // The home page's launcher flow: a website button must open the quote flow instead.
  page_flows: [{ id: 14, pages: ['/'], ask_details: 'after', steps: [HOME, AI] }],
  link_flows: [{ id: 21, handle: 'quote', ask_details: 'after', steps: [QUOTE, AI] }],
});
const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Paneless Glass</title><style>body{margin:0;font:16px system-ui}header{display:flex;gap:16px;align-items:center;padding:18px 24px;border-bottom:1px solid #ddd}
a,button{font:inherit}main{padding:24px}</style></head>
<body><header><strong>Paneless Glass</strong><a id="quote-link" href="#stasht-quote">Get a Quote</a>
<button id="quote-button" type="button" data-stasht-flow="quote">Request a quote</button>
<button id="nope-button" type="button" data-stasht-flow="nope">Old button</button>
<a id="nope-link" href="#stasht-nope">Old link</a></header>
<main><h1>Custom glass</h1><p>Shower doors, railings and mirrors.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const checks = [];
const ok = (what) => { checks.push(what); console.log('PASS', what); };

async function openSite({ width, height, tag, cfg, hash = '' }) {
  const api = { submits: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: cfg });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
    if (p === `/api/react/widgets/${WIDGET}/submit` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      api.submits.push(body);
      const now = new Date().toISOString();
      return json({ success: true, data: { conversation_token: `tok-${tag}`, message: { id: 501, from: 'visitor', body: 'Started from /', sent_at: now, attachments: [], sender: null }, replies: [] } });
    }
    if (p.startsWith('/api/')) return json({ success: true, data: { messages: [], has_more: false } });
    const file = path.join(ROOT, 'public', p);
    try {
      return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pageErrors.push(`${tag} console: ${m.text()}`); });
  await page.goto(`${SITE}/${hash}`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  // Opened with the hash, the panel opens at once: no launcher to wait for.
  if (!hash && (cfg.theme?.launcher_style || 'circle') !== 'genie') await frame.locator('#w-launcher').waitFor();
  else if (!hash) await page.waitForTimeout(1200);
  return { context, page, frame, api };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const quoteQuestion = (frame) => frame.locator('.panel .bubble', { hasText: QUOTE_Q });
const panelOpen = async (frame) => (await frame.locator('.panel').count()) > 0;

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  const T = vp.tag;

  // A. The link and the button open the quote flow (not the home page's flow), without navigating; /submit carries it.
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-A`, cfg: config() });
    await page.click('#quote-link');
    await quoteQuestion(frame).waitFor();
    assert.equal(await frame.locator('.panel', { hasText: HOME_Q }).count(), 0, "not the page's launcher flow");
    assert.equal(new URL(page.url()).hash, '', 'the link did not navigate');
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Shower door' }).waitFor();
    ok(`${T} A: a link ending #stasht-quote opens the quote flow's first question`);
    await shot(page, `${T}-A-link`);

    // Closed, then the button: the same flow opens again (nothing answered yet, so it is the same question).
    await frame.locator('.panel button.close').first().click();
    await frame.locator('.panel').waitFor({ state: 'detached' });
    await page.click('#quote-button');
    await quoteQuestion(frame).waitFor();
    assert.equal(await quoteQuestion(frame).count(), 1, 'the question shows once');
    ok(`${T} A: a data-stasht-flow="quote" button opens it too`);

    // The walk, then the form; /submit carries the link flow.
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Shower door' }).click();
    await frame.locator('#f-name').waitFor();
    await frame.locator('#f-name').fill('Sam Lee');
    await frame.locator('#f-mobile').fill('4165550122');
    await frame.locator('.panel button[type="submit"]').click();
    await page.waitForTimeout(600);
    const sent = api.submits.at(-1);
    assert.deepEqual([sent.flow_id, sent.page_path], [21, '/']);
    assert.deepEqual(sent.flow_answers, [{ step_id: 'q1', option_ids: ['shower'] }]);
    ok(`${T} A: its answers and the form go to /submit with the link flow's id`);
    await context.close();
  }

  // B. A page opened with #stasht-quote (a link from another page) opens the flow, and the hash leaves the address.
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-B`, cfg: config(), hash: '#stasht-quote' });
    await quoteQuestion(frame).waitFor();
    assert.equal(new URL(page.url()).hash, '', 'the hash is taken out of the address');
    ok(`${T} B: a page loaded with #stasht-quote opens the quote flow`);
    await shot(page, `${T}-B-hash`);
    await context.close();
  }

  // C. Genie (no launcher): the button still opens it.
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-C`, cfg: config({ launcher_style: 'genie' }) });
    assert.equal(await frame.locator('#w-launcher').count(), 0, 'no launcher');
    await page.click('#quote-button');
    await quoteQuestion(frame).waitFor();
    ok(`${T} C: with the launcher hidden, the button opens the quote flow`);
    await shot(page, `${T}-C-genie`);
    await context.close();
  }

  // D. An unknown handle does nothing: no panel; the link behaves as an ordinary link.
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-D`, cfg: config({ launcher_style: 'genie' }) });
    await page.click('#nope-button');
    await page.click('#nope-link');
    await page.waitForTimeout(800);
    assert.equal(await panelOpen(frame), false, 'nothing opened');
    assert.equal(new URL(page.url()).hash, '#stasht-nope', 'an unknown handle\'s link is left alone');
    ok(`${T} D: an unknown handle does nothing`);
    await context.close();
  }
}

await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
