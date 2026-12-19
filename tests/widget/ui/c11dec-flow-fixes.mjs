// Front Desk page-flow fixes (Chris, 11 Dec 2026, on khbelectric.com):
//   A. Opened from the launcher, the flow's first question had no answers (plain text, then the form): its
//      Commercial / Residential buttons now show above the form, and a pick goes to /submit as the first answer.
//   B. Flow edits only reached an open page after a reload: the widget fetches its config again when the chat opens
//      (and when the tab comes back into view), and an unanswered flow takes the new question.
//   C. After a chat the greeting card fell back to "Hi there! Have a question?": the card keeps the flow's question
//      during the chat, and once the chat ends the flow's pop-up (with its answers) comes back.
//
//   node tests/widget/ui/c11dec-flow-fixes.mjs
//
// KHB's real flow (page flow on "/", Ask first): the loader, embed and core come from this checkout's public/, and every
// API call is answered here: nothing leaves this machine. Screenshots: C11DEC_SHOTS (default: the session scratchpad).
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C11DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c11dec-flow-fixes';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://khb.widget.test';
const WIDGET = 'w_khbelectri';
mkdirSync(OUT, { recursive: true });

const Q1 = 'What type of service are you looking for?';
const flowWith = (prompt) => ({
  id: 10, pages: ['/'], ask_details: 'first',
  steps: [
    { id: 's1', type: 'radio', prompt, next: 'next', options: [
      { id: 'o-com', label: 'Commercial', next: 'next' }, { id: 'o-res', label: 'Residential', next: 'next' }] },
    { id: 's2', type: 'text', prompt: 'Give us some details on what you are looking to get done.', next: 'next', options: [] },
    { id: 's3', type: 'handoff', prompt: '', next: 'end', options: [] },
  ],
});
const baseConfig = () => ({
  id: WIDGET, agent_name: 'KHB Support', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#F7931E', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'company', label: 'Company Name', required: false }, { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'KHB Electric Inc.', chat_timeout_minutes: 30,
  team_online: [], assistant_online: false, team_back_at: '9:00 AM EST today',
  page_flows: [flowWith(Q1)],
});

const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>KHB Electric</title><style>body{margin:0;font:16px system-ui;background:#F7931E;color:#111}main{padding:40px 24px}</style></head>
<body><main><h1>KHB Electric</h1><p>Commercial and residential electricians.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const now = () => new Date().toISOString();
let nextId = 700;
const msg = (over) => ({
  id: nextId++, from: 'team', body: '', sent_at: now(), attachments: [], sender: null, is_ai: false, auto_reply: false,
  campaign: null, products: [], event: null, ...over,
});

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const checks = [];
const ok = (what) => { checks.push(what); console.log('PASS', what); };

async function openSite({ width, height, label }) {
  const state = { config: baseConfig(), configLoads: 0, submits: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Toronto', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) {
      state.configLoads++;
      return json({ success: true, data: state.config });
    }
    if (p === `/api/react/widget-embed/${WIDGET}/team`) {
      return json({ success: true, data: { team_online: [], assistant_online: false, team_back_at: '9:00 AM EST today' } });
    }
    if (p === `/api/react/widgets/${WIDGET}/submit` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      state.submits.push(body);
      return json({ success: true, data: {
        conversation_token: 'tok-khb', message: msg({ from: 'visitor', body: body.message || '' }),
        replies: [msg({ body: 'Give us some details on what you are looking to get done.' })],
      } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages`) return json({ success: true, data: { messages: [], has_more: false } });
    if (p === `/api/react/widgets/${WIDGET}/end`) return json({ success: true });
    const file = path.join(ROOT, 'public', p);
    const type = file.endsWith('.js') ? 'text/javascript' : 'text/html';
    try {
      return route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  page.on('requestfailed', (r) => { if (new URL(r.url()).origin === STUDIO) pageErrors.push(`${label} failed: ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pageErrors.push(`${label} console: ${m.text()}`); });
  await page.goto(`${SITE}/`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(400);
  return { context, page, frame, state };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  // --- A: launcher before the pop-up, then the first question's buttons above the form -----------------------------
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `A-${vp.tag}` });
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel').waitFor();
    const chips = frame.locator('.panel .flow .fchip');
    await chips.first().waitFor();
    assert.deepEqual((await chips.allTextContents()).map((t) => t.trim()), ['Commercial', 'Residential']);
    assert.match(await frame.locator('.panel .prompt p').first().textContent(), /What type of service/);
    ok(`${vp.tag}: opened from the launcher, the first question shows Commercial / Residential above the form`);
    await shot(page, `A-${vp.tag}-1-launcher-open`);

    await chips.filter({ hasText: 'Commercial' }).click();
    await frame.locator('.panel .msg.me .bubble', { hasText: 'Commercial' }).waitFor();
    assert.equal(await frame.locator('.panel .flow .fchip').count(), 0, 'the buttons give way to the answer');
    ok(`${vp.tag}: tapping Commercial shows it as the visitor's answer`);
    await shot(page, `A-${vp.tag}-2-answered`);

    await frame.locator('#f-name').fill('Chris Test');
    await frame.locator('#f-mobile').fill('');
    await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
    await frame.locator('#f-send').click();
    await frame.locator('.panel.chat').waitFor();
    assert.equal(state.submits.length, 1);
    assert.equal(state.submits[0].flow_id, 10);
    assert.deepEqual(state.submits[0].flow_answers, [{ step_id: 's1', option_ids: ['o-com'] }]);
    ok(`${vp.tag}: /submit carries the flow and the Commercial answer`);

    // --- C: during the chat the closed card keeps the flow's question; after End chat the pop-up returns ----------
    await frame.locator('.panel .close').click();
    await frame.locator('#end-no').click();
    await page.waitForTimeout(5600);
    const during = await frame.locator('.callout .ctitle').allTextContents();
    assert.ok(!during.some((t) => /Hi there/.test(t)), `no default greeting during the chat (${during})`);
    const launcherLabel = await frame.locator('#w-launcher').getAttribute('aria-label');
    assert.match(launcherLabel, /What type of service/);
    ok(`${vp.tag}: chat closed with Keep chatting: no "Hi there!" (card: ${JSON.stringify(during)})`);
    await shot(page, `C-${vp.tag}-1-closed-during-chat`);

    await frame.locator('#w-launcher').click();
    await frame.locator('.panel.chat').waitFor();
    await frame.locator('.panel .close').click();
    await frame.locator('#end-yes').click();
    await page.waitForTimeout(800);
    if (await frame.locator('.panel').count()) await frame.locator('.panel .close').click();
    await page.waitForTimeout(5600);
    await frame.locator('.callout .ctitle', { hasText: Q1 }).waitFor({ timeout: 4000 });
    assert.deepEqual((await frame.locator('.callout .fchip').allTextContents()).map((t) => t.trim()), ['Commercial', 'Residential']);
    assert.equal(await frame.locator('.callout .ctitle', { hasText: 'Hi there' }).count(), 0);
    ok(`${vp.tag}: after End chat the flow's pop-up comes back with its question and buttons, not "Hi there!"`);
    await shot(page, `C-${vp.tag}-2-after-end-chat`);
    await context.close();
  }

  // --- B: a flow edited while the page is open reaches it without a reload ----------------------------------------
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `B-${vp.tag}` });
    const loadsAtStart = state.configLoads;
    state.config = { ...baseConfig(), page_flows: [flowWith('Is this for a home or a business?')] };
    await page.waitForTimeout(10500); // the refresh's minimum gap
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel .prompt p', { hasText: 'Is this for a home or a business?' }).waitFor({ timeout: 5000 });
    assert.ok(state.configLoads > loadsAtStart, 'the config was fetched again');
    assert.equal(await frame.locator('.panel .flow .fchip').count(), 2);
    ok(`${vp.tag}: the edited question shows on opening, without a reload (${state.configLoads - loadsAtStart} refetch)`);
    await shot(page, `B-${vp.tag}-1-edited-flow`);
    await context.close();
  }
}

await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
