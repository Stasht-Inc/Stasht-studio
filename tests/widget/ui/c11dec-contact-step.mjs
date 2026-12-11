// Front Desk Contact details node in the live widget (Chris, 11 Dec 2026, point 6: "I added these steps but they need to
// show up before sign up with a send inside chat box"). KHB-like page flow asking 'after':
//   bottom (no marker): the radio and the text question (chat box + Send) are answered before the form; /submit has both.
//   after step 1 (details_after on the radio): the form comes right after the radio answer; the text follows in the chat.
//
//   node tests/widget/ui/c11dec-contact-step.mjs
//
// The loader, embed and core come from this checkout's public/; every API call is answered here.
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C11DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c11dec-contact-step';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://khb.widget.test';
const WIDGET = 'w_khbelectri';
mkdirSync(OUT, { recursive: true });

const Q1 = 'What type of service are you looking for?';
const flowWith = (prompt, marker = false) => ({
  id: 10, pages: ['/'], ask_details: 'after',
  steps: [
    { id: 's1', type: 'radio', prompt, next: 'next', ...(marker ? { details_after: true } : {}), options: [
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

async function openSite({ width, height, label, marker }) {
  const state = { config: { ...baseConfig(), page_flows: [flowWith(Q1, marker)] }, configLoads: 0, submits: [] };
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
        replies: body.flow_answers?.length === 1 ? [msg({ body: 'Give us some details on what you are looking to get done.' })] : [msg({ body: 'Passing you to the team.' })],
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

async function fillForm(frame) {
  await frame.locator('#f-name').waitFor();
  await frame.locator('#f-name').fill('Chris Test');
  await frame.locator('#f-mobile').fill('');
  await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
  await frame.locator('#f-send').click();
  await frame.locator('.panel.chat').waitFor();
}

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  // --- Contact details at the bottom (Ask after, no marker): both questions are answered before the form -------------
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `bottom-${vp.tag}`, marker: false });
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel').waitFor();
    const chips = frame.locator('.panel .fchip');
    await chips.first().waitFor();
    assert.equal(await frame.locator('#f-name').count(), 0, 'no form before the questions');
    await chips.filter({ hasText: 'Residential' }).click();
    await frame.locator('.panel .msg.me .bubble', { hasText: 'Residential' }).waitFor();
    // The text question: a chat box with Send, still no form.
    const input = frame.locator('#p-input');
    await input.waitFor();
    assert.equal(await frame.locator('#f-name').count(), 0, 'still no form while the text question waits');
    assert.equal(await frame.locator('#p-send').isDisabled(), true, 'Send is off until something is typed');
    await shot(page, `widget-bottom-${vp.tag}-1-text-question`);
    await input.fill('Panel upgrade for a 2-storey house');
    await frame.locator('#p-send').click();
    await frame.locator('.panel .msg.me .bubble', { hasText: 'Panel upgrade' }).waitFor();
    await frame.locator('#f-name').waitFor();
    ok(`${vp.tag}: bottom: radio + text answered in the chat (text via the chat box + Send) before the form`);
    await shot(page, `widget-bottom-${vp.tag}-2-form`);
    await fillForm(frame);
    assert.equal(state.submits.length, 1);
    assert.equal(state.submits[0].flow_id, 10);
    assert.deepEqual(state.submits[0].flow_answers, [
      { step_id: 's1', option_ids: ['o-res'] }, { step_id: 's2', text: 'Panel upgrade for a 2-storey house' },
    ]);
    ok(`${vp.tag}: bottom: /submit flow_answers has both answers`);
    await context.close();
  }

  // --- Contact details after step 1 (details_after on the radio): the form right after the radio answer -------------
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `between-${vp.tag}`, marker: true });
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel').waitFor();
    const chips = frame.locator('.panel .fchip');
    await chips.first().waitFor();
    assert.equal(await frame.locator('#f-name').count(), 0, 'no form before the first question');
    await chips.filter({ hasText: 'Commercial' }).click();
    await frame.locator('#f-name').waitFor();
    assert.equal(await frame.locator('#p-input').count(), 0, 'the text question is not asked before the form');
    ok(`${vp.tag}: between: the form comes right after the radio answer`);
    await shot(page, `widget-between-${vp.tag}-1-form`);
    await fillForm(frame);
    assert.deepEqual(state.submits[0].flow_answers, [{ step_id: 's1', option_ids: ['o-com'] }]);
    await frame.locator('.panel.chat .msg', { hasText: 'Give us some details' }).first().waitFor();
    ok(`${vp.tag}: between: /submit sends only the radio answer; the text question follows in the chat`);
    await shot(page, `widget-between-${vp.tag}-2-chat`);
    await context.close();
  }
}

await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join('\n')}`);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
