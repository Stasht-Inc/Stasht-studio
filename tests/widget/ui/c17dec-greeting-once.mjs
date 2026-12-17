// Chris 17 Dec 2026 (point 7): the greeting card pops up by itself only in the visitor's first browser session.
// The real loader, embed and core from this checkout's public/ on a fake customer page; every request answered here.
//   1. First session: the card pops up after 5 s; a reload (same tab session) shows it again.
//   2. A new browser session (a new tab: fresh sessionStorage, same localStorage): no card; the launcher opens the chat.
//   3. First session, ✕ on the card: a reload shows no card.
//   4. First session, the chat opened and closed: no card after closing, nor after a reload.
//   5. Page flows (Context Flows) unchanged: a later session still gets the flow's own pop-up on its page.
//   node tests/widget/ui/c17dec-greeting-once.mjs     (GREETING_SHOTS: screenshot folder)
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.GREETING_SHOTS || '/private/tmp/claude-501/c17dec-greeting-once';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://woodshop.widget.test';
const WIDGET = 'w_greeting17';
mkdirSync(OUT, { recursive: true });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const hostPage = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wood Shop</title><style>body{margin:0;font:16px system-ui;background:#f6f3ee;color:#111}header{padding:20px 24px;background:#fff;
border-bottom:1px solid #e5e7eb;font-weight:800;font-size:22px}main{padding:32px 24px;max-width:760px}h1{font-size:32px;margin:0 0 12px}
p{color:#4b5563;line-height:1.6}</style></head><body><header>THE WOOD SHOP</header><main><h1>Solid wood furniture</h1>
<p>Visit our showroom or ask us anything below.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const config = {
  id: WIDGET, agent_name: 'Dana', callout_text: 'What can we help you with today?', welcome_subtext: null,
  theme: { primary_color: '#6B4F3A', logo_url: null, greeting_pages: 'all' },
  form_fields: [{ key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: true }],
  shown_paths: ['/*'], hide_paths: [], business_name: 'The Wood Shop', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true,
  page_flows: [{ id: 71, pages: ['/sofas'], ask_details: 'first', steps: [
    { id: 's1', type: 'buttons', prompt: 'Looking for a sofa?', next: 'next', options: [
      { id: 'a', label: 'Yes', next: 'next' }, { id: 'b', label: 'Just browsing', next: 'next' }] },
    { id: 's2', type: 'handoff', prompt: '', next: 'end', options: [] }] }],
};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function newContext(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: hostPage });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: config });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true } });
    if (p.startsWith('/api/')) return json({ success: true, data: {} });
    try {
      const file = path.join(ROOT, 'public', p);
      return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  return context;
}

async function visit(page, label, pathName = '/') {
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  if (page.url() === 'about:blank' || !page.url().endsWith(pathName)) await page.goto(`${SITE}${pathName}`);
  else await page.reload();
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(6000); // past the 5 s pop-up delay
  return frame;
}

const cardCount = (frame) => frame.locator('.callout').count();
const greetingCount = (frame) => frame.locator('.callout:not([data-page-flow])').count();

try {
  for (const [width, height, tag] of [[1280, 800, '1280'], [390, 844, '390']]) {
    console.log(`\n== ${tag} px`);
    // 1 + 2
    const ctx = await newContext(width, height);
    const tab1 = await ctx.newPage();
    let f = await visit(tab1, `${tag} first`);
    expect(await greetingCount(f) === 1, `${tag}: first session, the greeting pops up`);
    await tab1.screenshot({ path: `${OUT}/${tag}-1-first-session-greeting.png` });
    f = await visit(tab1, `${tag} reload`);
    expect(await greetingCount(f) === 1, `${tag}: first session, after a reload it still pops up`);

    const tab2 = await ctx.newPage();
    f = await visit(tab2, `${tag} new session`);
    expect(await cardCount(f) === 0, `${tag}: new browser session, no greeting`);
    expect(await f.locator('#w-launcher').isVisible(), `${tag}: new browser session, the launcher is there`);
    await tab2.screenshot({ path: `${OUT}/${tag}-2-new-session-no-greeting.png` });
    await f.locator('#w-launcher').click();
    await tab2.waitForTimeout(600);
    expect(await f.locator('.panel, [role="dialog"]').count() > 0, `${tag}: new browser session, the launcher opens the chat`);
    await tab2.screenshot({ path: `${OUT}/${tag}-3-new-session-launcher-opens.png` });

    // 5. Page flow still pops in the later session
    const tab3 = await ctx.newPage();
    f = await visit(tab3, `${tag} flow page`, '/sofas');
    expect(await f.locator('.callout[data-page-flow="71"]').count() === 1, `${tag}: new browser session, the page flow's own pop-up still shows on its page`);
    await tab3.screenshot({ path: `${OUT}/${tag}-4-new-session-page-flow-unchanged.png` });
    await ctx.close();

    // 3. ✕ then reload
    const ctx2 = await newContext(width, height);
    const t = await ctx2.newPage();
    f = await visit(t, `${tag} dismiss`);
    await f.locator('.callout .dismiss').click();
    f = await visit(t, `${tag} dismiss reload`);
    expect(await cardCount(f) === 0, `${tag}: first session, after ✕ a reload shows no greeting`);
    await ctx2.close();

    // 4. Open the chat, close it, then reload
    const ctx3 = await newContext(width, height);
    const o = await ctx3.newPage();
    f = await visit(o, `${tag} open`);
    await f.locator('#w-launcher').click();
    await o.waitForTimeout(500);
    const close = f.locator('button[aria-label="Close"], button[aria-label="Minimize"], button[aria-label="Close chat"]').first();
    if (await close.count()) await close.click();
    else await f.locator('#w-launcher').click();
    await o.waitForTimeout(500);
    expect(await cardCount(f) === 0, `${tag}: first session, after opening and closing the chat no greeting`);
    f = await visit(o, `${tag} open reload`);
    expect(await cardCount(f) === 0, `${tag}: first session, after opening the chat a reload shows no greeting`);
    await ctx3.close();
  }
} finally {
  await browser.close();
}

if (pageErrors.length) console.log('\nPage errors:\n ' + pageErrors.join('\n '));
console.log(`\n${failures.length ? 'FAILED: ' + failures.length : 'ALL PASSED'} (screenshots in ${OUT})`);
process.exit(failures.length || pageErrors.length ? 1 : 0);
