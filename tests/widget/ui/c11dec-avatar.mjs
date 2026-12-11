// Front Desk avatar (Chris, 11 Dec 2026, points 1-2): with an agent picture uploaded and the AI on, the stack is the
// people online then the picture as the AI's face (no square mark, no chat glyph; the owner whose photo defaults to the
// picture shows initials), on the greeting card and in the header; the disc beside the opening message is the picture.
//
//   node tests/widget/ui/c11dec-avatar.mjs
//
// The loader, embed and core come from this checkout's public/; every API call is answered here.
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C11DEC_AVATAR_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/avatar-check';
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
  theme: { primary_color: '#000000', logo_url: 'https://studio.widget.test/apple-touch-icon.png', bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'company', label: 'Company Name', required: false }, { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'KHB Electric Inc.', chat_timeout_minutes: 30,
  team_online: [{ name: 'Chris', avatar_url: 'https://studio.widget.test/apple-touch-icon.png', initials: 'CB', color: '#D35400' }], assistant_online: true, team_back_at: null,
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
      return json({ success: true, data: { team_online: [{ name: 'Chris', avatar_url: 'https://studio.widget.test/apple-touch-icon.png', initials: 'CB', color: '#D35400' }], assistant_online: true, team_back_at: null } });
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
    const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.png') ? 'image/png' : 'text/html';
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
  const { context, page, frame } = await openSite({ ...vp, label: vp.tag });
  // Closed card (the page flow's pop-up after 5 s): Chris's initials, then the picture as the AI; no mark, no glyph.
  await frame.locator('.callout').waitFor({ timeout: 9000 });
  for (const where of ['.callout', '.panel .head']) {
    if (where === '.panel .head') await frame.locator('#w-launcher').click();
    const discs = frame.locator(`${where} .stack .disc`);
    await discs.first().waitFor();
    const kinds = await discs.evaluateAll((els) => els.map((e) => `${e.className}:${e.querySelector('img') ? 'img' : e.querySelector('.ini') ? 'ini' : 'svg'}`));
    assert.deepEqual(kinds, ['disc:ini', 'disc ai has-img:img'], `${where} ${kinds}`);
    ok(`${vp.tag} ${where}: people then the picture as the AI face, no square mark, no chat glyph (${kinds.join(', ')})`);
    await page.screenshot({ path: `${OUT}/stack-${vp.tag}-${where === '.callout' ? 'card' : 'head'}.png` });
  }
  await frame.locator('.panel .prompt .pdisc img').first().waitFor();
  const box = await frame.locator('.panel .prompt .pdisc').first().boundingBox();
  assert.ok(box && Math.round(box.width) === Math.round(box.height) && box.width >= 28 && box.width <= 34, JSON.stringify(box)); // 28 px, 31 after Chris's 10% bigger
  ok(`${vp.tag}: the message icon is the agent picture, round, disc-sized`);
  await page.screenshot({ path: `${OUT}/avatar-${vp.tag}.png` });
  await context.close();
}
await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
