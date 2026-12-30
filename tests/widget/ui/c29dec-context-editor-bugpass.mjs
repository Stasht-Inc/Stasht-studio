// Context editor bug pass (29 Dec 2026). Every check is recorded PASS/FAIL (never stops at the first failure) and the
// results are written as a Markdown table for docs/superpowers/findings/2026-12-29-context-editor-bug-pass.md.
//   npx vite --port 5793 --strictPort --host 127.0.0.1 ; node tests/widget/ui/c29dec-context-editor-bugpass.mjs
//   (FLOW_FROM_BASE, default http://127.0.0.1:5793; C29DEC_SHOTS = output dir; ONLY=E1,P1 runs only those IDs)
//
// Three surfaces, every API answered here (nothing leaves this machine):
//   - the flow builder: fd-previews.html?view=builder&ask=1 (ContextFlowsSection + ContextFlowBuilder), as c29dec-flow-from;
//   - the homepage preview: fd-previews.html?view=home (FrontDeskPreviewChat), desktop only (as c28dec / c29dec: at phone
//     width the preview frame is too short for any panel), so preview steps always run in a 1440-wide context;
//   - the live widget: this checkout's public/ loader + embed + core on a fake host page, as c29dec-ask-flow.
// API-level parts (public config never carries an AI prompt, a hidden flow is in neither page_flows nor ask_flows, leads
// carry the answers) are covered by the web API's PHPUnit files listed in the findings, not here.
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const BASE = process.env.FLOW_FROM_BASE || 'http://127.0.0.1:5793';
const OUT = process.env.C29DEC_SHOTS || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c29dec-bugpass';
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
mkdirSync(OUT, { recursive: true });

const results = [];
async function check(id, area, width, fn) {
  if (ONLY && !ONLY.has(id)) return;
  try { await fn(); results.push({ id, area, width, result: 'PASS', note: '' }); console.log('PASS', id, width); }
  catch (e) { results.push({ id, area, width, result: 'FAIL', note: String(e.message).split('\n')[0] }); console.log('FAIL', id, width, e.message); }
}

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 5000, what = 'condition') => {
  for (let t = 0; t < ms; t += 100) { if (await fn()) return; await wait(100); }
  throw new Error(`timed out waiting for ${what}`);
};

// =====================================================================================================================
// The builder (view=builder&ask=1)
// =====================================================================================================================
const WID = 'w_abcdefghij';
const opt = (id, label, next = 'next') => ({ id, label, next });
const st = (id, type, title, prompt, options = [], extra = {}) => ({ id, type, title, prompt, next: 'next', options, ...extra });
const flowOf = (id, name, pages, ask, steps, extra = {}) => ({
  id, name, trigger_instruction: extra.starts_from === 'ask' ? 'When a visitor taps Ask us' : 'When a visitor opens this page',
  trigger_pages: pages, ask_details: ask, starts_from: 'launcher', is_enabled: true, updated_at: '2026-12-29T10:00:00Z', steps, ...extra,
});
const SHOP_STEPS = () => [
  st('r1', 'radio', 'Room', 'What room is it for?', [opt('k', 'Kitchen'), opt('b', 'Bath')]),
  st('t2', 'text', 'Details', 'Any details?'),
  st('a3', 'ai', 'AI response', 'Recommend a floor.', [], { next: 'end' }),
];
// The homepage preview's flow (fd-previews.tsx flowDef), for the Test tab / preview / live parity check.
const PARITY_STEPS = () => [
  st('s1', 'radio', 'What are you shopping for today?', 'What are you shopping for today?', [opt('s1o0', 'Hardwood flooring'), opt('s1o1', 'Sheet goods'), opt('s1o2', 'Veneer')]),
  st('s2', 'ai', 'Recommend products.', 'Recommend products.'),
];
const builderFlows = () => [
  flowOf(1, 'Kitchen flow', ['/shop'], 'after', SHOP_STEPS()),
  flowOf(2, 'Deals Ask us', ['/deals'], 'after', [st('x1', 'radio', 'Size', 'Size?', [opt('x1a', '4x8')]), st('x2', 'ai', 'AI response', 'Help.')], { starts_from: 'ask' }),
  flowOf(3, 'Blank flow', ['/blank'], 'first', [st('m1', 'message', 'Hello', 'Hello there.')]),
  flowOf(4, 'Never flow', ['/never'], 'never', [st('r1', 'radio', 'Room', 'What room is it for?', [opt('k', 'Kitchen'), opt('b', 'Bath')]), st('a2', 'ai', 'AI response', 'Help.')]),
  flowOf(5, 'Handoff flow', ['/team'], 'after', [st('r1', 'radio', 'Room', 'What room is it for?', [opt('k', 'Kitchen')]), st('h2', 'handoff', 'Team handoff', 'Passing you to the team.', [], { next: 'end', property_id: null })]),
  flowOf(6, 'Hidden flow', ['/hidden'], 'after', [st('r1', 'radio', 'Room', 'What room is it for?', [opt('k', 'Kitchen')])], { is_enabled: false }),
  ...['first', 'after', 'pricing', 'never'].map((v, i) => flowOf(11 + i, `Parity ${v}`, [`/p-${v}`], v, PARITY_STEPS())),
];

async function openBuilder(vp, { teams = [] } = {}) {
  const state = { flows: builderFlows(), saves: [], patches: [], deletes: [] };
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block', locale: 'en-US' });
  context.setDefaultTimeout(8000);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      const m = req.method();
      if (p === `/widgets/${WID}/flows` && m === 'GET') return json({ success: true, data: state.flows });
      if (p === `/widgets/${WID}/flow-targets`) return json({ success: true, data: { teams } });
      const fm = p.match(new RegExp(`^/widgets/${WID}/flows(?:/(\\d+))?$`));
      if (fm && (m === 'POST' || m === 'PUT')) {
        const body = JSON.parse(req.postData() || '{}');
        state.saves.push(body);
        const saved = { ...body, id: fm[1] ? Number(fm[1]) : 99, updated_at: '2026-12-30T10:00:00Z' };
        state.flows = state.flows.filter((f) => f.id !== saved.id).concat(saved);
        return json({ success: true, data: saved }, m === 'POST' ? 201 : 200);
      }
      if (fm && m === 'PATCH') {
        const body = JSON.parse(req.postData() || '{}');
        state.patches.push({ id: Number(fm[1]), ...body });
        const f = state.flows.find((x) => x.id === Number(fm[1]));
        if (f) f.is_enabled = body.is_enabled;
        return json({ success: true, data: f });
      }
      if (fm && m === 'DELETE') {
        state.deletes.push(Number(fm[1]));
        state.flows = state.flows.filter((x) => x.id !== Number(fm[1]));
        return json({ success: true });
      }
      return json({ success: true, data: {} });
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`builder ${vp.tag}: ${e.message}`));
  page.on('dialog', (d) => { state.lastDialog = d.message(); void d.accept(); });
  const root = page.locator('[data-cfb-root]');
  const reload = async () => {
    await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=builder&ask=1`);
    await page.locator('[data-flow-row]').first().waitFor({ timeout: 60000 });
  };
  const openFlow = async (name) => {
    await page.locator('[data-flow-row]').filter({ hasText: name }).getByRole('button').first().click();
    await root.waitFor();
    await wait(250);
  };
  // Save flow and wait for the PUT/POST (null when none was sent).
  const save = async () => {
    const before = state.saves.length;
    await root.getByRole('button', { name: /^Save flow$/ }).click();
    try { await until(() => state.saves.length > before, 2500, 'save'); } catch { return null; }
    await root.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    return state.saves.at(-1);
  };
  const fresh = async () => { state.flows = builderFlows(); state.saves.length = 0; state.patches.length = 0; state.deletes.length = 0; await reload(); };
  return { context, page, state, root, openFlow, save, fresh };
}

const order = (root) => root.locator('[data-main-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-main-item')));
const panelOf = (root) => root.getByRole('tabpanel');
const card = (root, id) => root.locator(`[data-step-card][data-step-id="${id}"]`);
const selectTexts = (loc) => loc.locator('option').allTextContents();

// The Test tab's walk: tokens Q (a question), CONTACT (Send details), AI (the AI line), END (Flow complete), choosing
// `pick` at every question and typing at every text step.
async function testTabWalk(page, root, pick) {
  await root.getByRole('tab', { name: 'Test flow' }).click();
  const tp = panelOf(root);
  const tokens = [];
  for (let i = 0; i < 12; i += 1) {
    await wait(150);
    if (await tp.locator('[data-contact-step]').count()) { tokens.push('CONTACT'); await tp.getByRole('button', { name: /Send details/ }).click(); continue; }
    if (await tp.getByText('AI would respond here', { exact: false }).count()) { tokens.push('AI'); break; }
    if (await tp.getByText('Flow complete.', { exact: false }).count()) { tokens.push('END'); break; }
    const choice = tp.locator('label', { hasText: pick });
    if (await choice.count()) { tokens.push('Q'); await choice.first().click(); await tp.getByRole('button', { name: /^Continue/ }).click(); continue; }
    if (await tp.getByLabel('Test response').count()) { tokens.push('T'); await tp.getByLabel('Test response').fill('Oak please'); await tp.getByRole('button', { name: /^Continue/ }).click(); continue; }
    if (await tp.getByRole('button', { name: /^Continue/ }).count()) { tokens.push('M'); await tp.getByRole('button', { name: /^Continue/ }).click(); continue; }
    break;
  }
  return tokens;
}

// =====================================================================================================================
// The homepage preview (view=home), always 1440 wide
// =====================================================================================================================
async function openPreview(query) {
  const api = { bodies: [], flowReplies: [] };
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', locale: 'en-US' });
  context.setDefaultTimeout(8000);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.hostname === 'floor.example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body><h1>Floor Company</h1></body>' });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      if (req.method() === 'POST') api.bodies.push({ p, body: JSON.parse(req.postData() || '{}') });
      if (p === `/widgets/${WID}/test-chat/flow-reply`) {
        const body = JSON.parse(req.postData() || '{}');
        api.flowReplies.push(body);
        return json({ success: true, data: { handover: false, intent: null, reply: 'Birch suits a kitchen.', products: [], team_closed: false } });
      }
      return json({ success: true, data: { teams: [], flow: null, reply: 'Thanks.', handover: false, products: [] } });
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`preview: ${e.message}`));
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&saved=1&${query}`);
  await page.locator('[data-fdp-root]').waitFor({ timeout: 60000 });
  const panel = page.locator('section[aria-label="Front Desk test chat"]');
  return { context, page, panel, api };
}

// Opens the preview's launcher (or taps Ask us) and walks: tokens OPENER / CONTACT / Q / AI, choosing `pick`.
async function previewWalk(page, panel, pick, { tap = false } = {}) {
  const tokens = [];
  if (tap) await page.locator('[data-test-ask]').click();
  else await page.getByRole('button', { name: 'Open Front Desk chat' }).click();
  await panel.waitFor();
  await wait(500);
  const form = () => panel.locator('form.intake input[name="name"]').count();
  const chip = panel.locator('.fchip, [data-flow-step] button', { hasText: pick });
  if (tap && await panel.locator('.bubble', { hasText: 'I want to know more about' }).count()) tokens.push('OPENER');
  if (await form()) tokens.push('CONTACT');
  if (await chip.count()) { tokens.push('Q'); await chip.first().click(); await wait(600); }
  if (!tokens.includes('CONTACT') && await form()) tokens.push('CONTACT');
  if (await form()) {
    await panel.locator('form.intake input[name="name"]').fill('Jordan Lee');
    await panel.locator('form.intake input[name="mobile"]').fill('4165550123');
    await panel.locator('form.intake button[type="submit"]').click();
    await wait(800);
  }
  if (await panel.locator('.composer textarea').count()) tokens.push('AI');
  return tokens;
}

// =====================================================================================================================
// The live widget (public/ loader + embed + core), as c29dec-ask-flow
// =====================================================================================================================
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://floors.widget.test';
const LWID = 'w_floorco123';
const PRODUCTS = { 101: { id: 101, name: 'Rift White Oak 4″', url: `${SITE}/hardwood/rift`, image: null, sku: 'HW-RWO-4', price: '$11.40', spec: '3/4 in', variants: [] } };
const liveConfig = (over = {}) => ({
  id: LWID, agent_name: 'Front Desk', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#1F5742', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'email', label: 'Email', required: false }, { key: 'message', label: 'Message', required: true },
  ],
  shown_paths: ['/hardwood'], hide_paths: [], business_name: 'The Floor Company', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null, ask: { label: 'Ask us…', variant: 'button' },
  ...over,
});
const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Floors</title></head>
<body style="margin:0;font:16px system-ui"><h1 style="padding:20px">The Floor Company</h1>
<button type="button" id="ask-101" style="margin:20px;height:40px">Ask us…</button>
<script>document.getElementById('ask-101').addEventListener('click', function () { window.StashtFrontDesk.ask({ id: 101, name: 'Rift White Oak 4″' }); });</script>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${LWID}" async></script></body></html>`;
const OPENER = 'I want to know more about Rift White Oak 4″.';
let nextMsg = 900;
const msg = (over) => ({ id: nextMsg++, from: 'team', body: '', sent_at: new Date().toISOString(), attachments: [], sender: null, is_ai: false, auto_reply: false, campaign: null, products: [], event: null, ...over });

async function openSite(vp, config, pagePath = '/hardwood', { launcher = true } = {}) {
  const api = { submits: [], flowReplies: [] };
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Toronto' });
  context.setDefaultTimeout(8000);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${LWID}/config`) return json({ success: true, data: config });
    if (p === `/api/react/widget-embed/${LWID}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
    if (p === `/api/react/widgets/${LWID}/ask/products/101`) return json({ success: true, data: PRODUCTS[101] });
    if (p === `/api/react/widgets/${LWID}/flow/reply` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      api.flowReplies.push(body);
      const last = String(body.turns?.at(-1)?.body || '');
      if (/how much|price/i.test(last)) return json({ success: true, data: { handover: true, intent: 'quote', reply: null, products: [], team_closed: false } });
      if (/install/i.test(last)) return json({ success: true, data: { handover: true, intent: 'handover', reply: null, products: [], team_closed: false } });
      return json({ success: true, data: { handover: false, intent: null, reply: 'Oak suits a kitchen.', products: [], team_closed: false } });
    }
    if (p === `/api/react/widgets/${LWID}/ask/reply`) return json({ success: true, data: { handover: true, reply: null, team_closed: false } });
    if (p === `/api/react/widgets/${LWID}/ask-events`) return route.fulfill({ status: 204, body: '' });
    if (p === `/api/react/widgets/${LWID}/submit` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      api.submits.push(body);
      return json({ success: true, data: { conversation_token: 'tok', message: msg({ from: 'visitor', body: body.message || '' }), replies: [msg({ is_ai: true, body: 'Thanks, the team has it.' })] } });
    }
    if (p === `/api/react/widgets/${LWID}/messages`) {
      if (req.method() === 'POST') return json({ success: true, data: { message: msg({ from: 'visitor' }), replies: [] } });
      return json({ success: true, data: { messages: [], has_more: false } });
    }
    if (p === `/api/react/widgets/${LWID}/end`) return json({ success: true });
    const file = path.join(ROOT, 'public', p);
    try { return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) }); }
    catch { return route.fulfill({ status: 404, body: '' }); }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`live ${vp.tag} ${pagePath}: ${e.message}`));
  await page.goto(`${SITE}${pagePath}`);
  const frame = page.frameLocator(`#stasht-widget-${LWID}`);
  if (launcher) await frame.locator('#w-launcher').waitFor({ timeout: 15000 });
  else await wait(1500);
  return { context, page, frame, api };
}

const ROOM = { id: 'q1', type: 'radio', prompt: 'What room is it for?', next: 'next', options: [{ id: 'k', label: 'Kitchen', next: 'next' }, { id: 'b', label: 'Bath', next: 'h1' }] };
const AI = { id: 'a1', type: 'ai', prompt: '', next: 'end', options: [] };
const HANDOFF = { id: 'h1', type: 'handoff', prompt: 'Passing you to the team.', next: 'end', options: [] };
const liveFlow = (ask, pages, steps = [ROOM, AI, HANDOFF], id = 41) => ({ id, pages, ask_details: ask, steps });
const formShown = (frame) => frame.locator('#f-name').count();
async function fillAndSend(frame) {
  await frame.locator('#f-name').fill('Sam Lee');
  await frame.locator('#f-mobile').pressSequentially('4165550122');
  await frame.locator('#f-send').click();
  await wait(700);
}
async function liveStart(page, frame, kind) {
  if (kind === 'ask') await page.click('#ask-101');
  else await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await wait(500);
}
const chipIn = (frame, label) => frame.locator('.panel .fchip, .panel [data-flow-step] button', { hasText: label }).first();
async function liveSend(frame, text) {
  await frame.locator('#c-input').fill(text);
  await frame.locator('#c-input').press('Enter');
  await wait(900);
}

// Live walk for the parity checks: tokens OPENER / CONTACT / Q / AI as previewWalk.
async function liveWalk(page, frame, kind, pick) {
  const tokens = [];
  await liveStart(page, frame, kind);
  if (kind === 'ask' && await frame.locator('.panel .bubble', { hasText: 'I want to know more about' }).count()) tokens.push('OPENER');
  if (await formShown(frame)) tokens.push('CONTACT');
  const chip = chipIn(frame, pick);
  if (await chip.count()) { tokens.push('Q'); await chip.click(); await wait(600); }
  if (!tokens.includes('CONTACT') && await formShown(frame)) tokens.push('CONTACT');
  if (await formShown(frame)) await fillAndSend(frame);
  if (await frame.locator('#c-input').count()) tokens.push('AI');
  return tokens;
}

// =====================================================================================================================
// Checks
// =====================================================================================================================
const VIEWPORTS = [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }];
for (const vp of VIEWPORTS) {
  const W = vp.tag;
  const B = await openBuilder(vp);
  const { page, root, state, openFlow, save, fresh } = B;

  await check('E1', 'Step types', W, async () => {
    await fresh();
    await openFlow('Blank flow');
    const labels = { radio: 'Radio buttons', checkbox: 'Checkboxes', buttons: 'Buttons', text: 'Text input', message: 'Message', ai: 'AI response', handoff: 'Team handoff' };
    for (const [type, label] of Object.entries(labels)) {
      const before = await root.locator('[data-step-card]').count();
      await root.locator('[data-palette] button').filter({ hasText: new RegExp(`^${label}`) }).first().click();
      await wait(150);
      assert.equal(await root.locator('[data-step-card]').count(), before + 1, `${label}: a card on the canvas`);
      const p = panelOf(root);
      assert.equal(await p.getByText('Step name', { exact: true }).count(), 1, `${label}: Step name`);
      assert.equal(await p.getByText(type === 'ai' ? 'AI instructions' : 'Message / question', { exact: true }).count(), 1, `${label}: message field label`);
    }
    const body = await save();
    assert.ok(body, 'Save sent the flow');
    const sent = new Set(body.steps.map((s) => s.type));
    for (const type of Object.keys(labels)) assert.ok(sent.has(type), `saved type ${type}`);
  });

  await check('E2', 'Radio buttons', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await card(root, 'r1').click();
    const p = panelOf(root);
    await p.getByRole('button', { name: 'Add option' }).click();
    await p.getByLabel('Option 3', { exact: true }).fill('Gamma');
    assert.ok((await card(root, 'r1').textContent()).includes('Gamma'), 'renamed option on the card');
    await p.getByRole('button', { name: 'Remove option 3' }).click();
    assert.equal(await p.getByLabel(/^Option \d$/).count(), 2, 'option removed');
    assert.deepEqual(await selectTexts(p.getByLabel('After option 1')), ['Next step', 'End flow', 'Details', 'AI response'], 'only later steps');
    await p.getByRole('button', { name: 'Add branch' }).first().click();
    await root.locator('[data-branch-segments]').waitFor();
    assert.equal(await root.locator('[data-segment] [data-step-card][aria-pressed="true"]').count(), 1, 'the new branch step is selected');
    await card(root, 'r1').click();
    await p.getByRole('button', { name: 'Edit branch' }).first().click();
    await wait(150);
    assert.equal(await root.locator('[data-segment] [data-step-card][aria-pressed="true"]').count(), 1, 'Edit branch reopens it');
  });

  await check('E3', 'Contact details', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    const contact = root.locator('[data-contact-card]');
    assert.equal(await contact.count(), 1, 'a Contact details card');
    await contact.click();
    const p = panelOf(root);
    assert.equal(await p.getByRole('button', { name: 'Delete step' }).count(), 0, 'no Delete step');
    const when = p.getByLabel('When to ask');
    assert.deepEqual(await selectTexts(when), ['Ask first', 'Ask after answers', 'Only for pricing']);
    const expectations = [['first', 'contact-details,r1,t2,a3'], ['after', 'r1,t2,contact-details,a3'], ['pricing', 'r1,t2,contact-details,a3']];
    for (const [value, expected] of expectations) {
      if (!(await root.count())) await openFlow('Kitchen flow');
      await root.locator('[data-contact-card]').click();
      await panelOf(root).getByLabel('When to ask').selectOption(value);
      assert.equal((await order(root)).join(), expected, `${value}: the card's place`);
      const body = await save();
      assert.equal(body?.ask_details, value, `${value}: saved ask_details`);
    }
    await openFlow('Kitchen flow');
    await root.locator('[data-contact-card]').click();
    await panelOf(root).getByLabel('When to ask').selectOption('after');
    await panelOf(root).getByRole('button', { name: 'Move contact details up' }).click();
    assert.equal((await order(root)).join(), 'r1,contact-details,t2,a3', 'moved up with the arrow');
    const body = await save();
    assert.equal(body?.ask_details, 'after');
    assert.ok(body.steps.find((s) => s.id === 'r1')?.details_after, 'details_after on the step above the card');
    assert.ok(!body.steps.find((s) => s.id === 't2')?.details_after, 'only there');
  });

  await check('E4', 'AI response', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await card(root, 'a3').click();
    const area = panelOf(root).locator('label', { hasText: 'AI instructions' }).locator('textarea');
    assert.equal(await area.getAttribute('maxlength'), '2000');
    const tokens = await testTabWalk(page, root, 'Kitchen');
    assert.equal(tokens.at(-1), 'AI', `the Test tab reaches the AI line (${tokens})`);
  });

  await check('E6', 'End', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await card(root, 'r1').click();
    await panelOf(root).getByLabel('After option 1').selectOption('end');
    const tokens = await testTabWalk(page, root, 'Kitchen');
    assert.equal(tokens.at(-1), 'END', `Flow complete after the option (${tokens})`);
    assert.ok(!tokens.includes('T'), 'the later text step was skipped');
  });

  await check('A5', 'Ask details (builder)', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await root.locator('[data-contact-card]').click();
    await root.getByRole('button', { name: 'Remove contact form' }).click();
    assert.equal(await root.locator('[data-contact-card]').count(), 0, 'Remove takes the card off');
    let body = await save();
    assert.equal(body?.ask_details, 'never', 'Remove saves never');
    await openFlow('Kitchen flow');
    const add = root.locator('[data-cfb-canvas]').getByRole('button', { name: 'Add step' }).last();
    await add.click();
    await page.locator('[data-add-contact]').click();
    await root.locator('[data-contact-card]').waitFor();
    body = await save();
    assert.notEqual(body?.ask_details, 'never', 'Add step → Contact form brings it back');
    assert.equal(body?.ask_details, 'after');
    // The Test tab of a never flow: no contact step.
    await openFlow('Never flow');
    const tokens = await testTabWalk(page, root, 'Kitchen');
    assert.deepEqual(tokens, ['Q', 'AI'], 'never: the Test tab shows no contact step');
  });

  await check('P3', 'Query strings', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await root.locator('[data-trigger-card]').click();
    await page.locator('#cfb-page-url').fill('https://floor.example.test/shop?x=1#y');
    const body = await save();
    assert.deepEqual(body?.trigger_pages, ['/shop']);
  });

  await check('P4', 'Similar pages', W, async () => {
    await fresh();
    await openFlow('Blank flow');
    await root.locator('[data-trigger-card]').click();
    await page.locator('#cfb-page-url').fill('https://floor.example.test/Shop');
    assert.equal(await save(), null, 'a launcher flow on /Shop is refused (Kitchen flow has /shop)');
    await page.locator('#cfb-page-error', { hasText: 'Another flow already uses this page.' }).waitFor();
    await page.locator('select[data-flow-from]').selectOption('ask');
    const body = await save();
    assert.equal(body?.starts_from, 'ask', 'as an Ask us flow /Shop is free');
    assert.deepEqual(body?.trigger_pages, ['/Shop']);
    await fresh();
    await openFlow('Blank flow');
    await root.locator('[data-trigger-card]').click();
    await page.locator('select[data-flow-from]').selectOption('ask');
    await page.locator('#cfb-page-url').fill('https://floor.example.test/DEALS');
    assert.equal(await save(), null, 'an Ask us flow on /DEALS is refused (Deals Ask us has /deals)');
    await page.locator('#cfb-page-error', { hasText: 'Another flow already uses this page.' }).waitFor();
  });

  await check('T1', 'Turn on/off', W, async () => {
    await fresh();
    const row = page.locator('[data-flow-row]').filter({ hasText: 'Kitchen flow' });
    await row.getByRole('button', { name: 'Hide Kitchen flow' }).click();
    await page.getByText('Flow hidden', { exact: true }).waitFor();
    assert.deepEqual(state.patches.at(-1), { id: 1, is_enabled: false });
    assert.ok((await row.textContent()).includes('Hidden'), 'the row says Hidden');
    await row.getByRole('button', { name: 'Show Kitchen flow' }).click();
    await page.getByText('Flow shown', { exact: true }).waitFor();
    assert.deepEqual(state.patches.at(-1), { id: 1, is_enabled: true });
    await openFlow('Hidden flow');
    await root.getByRole('button', { name: /^Preview$/ }).click();
    await page.getByText('Show this flow to preview it.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.body.dataset.previewed ?? null), null, 'no preview opened');
  });

  await check('R1', 'Rename', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await root.getByLabel('Flow name').fill('Kitchen helper');
    assert.ok(await save(), 'saved');
    await page.locator('[data-flow-row]').filter({ hasText: 'Kitchen helper' }).waitFor();
    await openFlow('Kitchen helper');
    await root.getByLabel('Flow name').fill('');
    assert.equal(await save(), null, 'an empty name is refused');
    await page.locator('#cfb-name-error', { hasText: 'Add a flow name.' }).waitFor();
  });

  await check('O1', 'Reorder', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await card(root, 't2').click();
    await panelOf(root).getByRole('button', { name: 'Move step up' }).click();
    assert.equal((await order(root)).join(), 't2,r1,contact-details,a3', 'main-path step moved; the card keeps the lowest slot');
    // A segment step: a branch with two steps, the second moved up.
    await card(root, 'r1').click();
    await panelOf(root).getByRole('button', { name: 'Add branch' }).first().click();
    const seg = root.locator('[data-segment]').first();
    await seg.getByRole('button', { name: 'Add step' }).click();
    await page.getByRole('menuitem').filter({ hasText: /^Message/ }).click();
    await wait(200);
    const ids = () => seg.locator('[data-step-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-step-id')));
    const before = await ids();
    assert.equal(before.length, 2, 'two steps in the segment');
    await seg.locator(`[data-step-card][data-step-id="${before[1]}"]`).click();
    await panelOf(root).getByRole('button', { name: 'Move step up' }).click();
    assert.deepEqual(await ids(), [before[1], before[0]], 'segment step moved within its segment');
    // Flows: no reorder control on the rows (open, show/hide, remove only).
    await root.getByRole('button', { name: 'Back to widget settings' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    const buttons = await page.locator('[data-flow-row]').first().getByRole('button').count();
    assert.equal(buttons, 3, 'a flow row has open / show-hide / remove only');
  });

  await check('D1', 'Delete', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    await card(root, 'r1').click();
    await panelOf(root).getByLabel('After option 1').selectOption('a3');
    await card(root, 'a3').click();
    await panelOf(root).getByRole('button', { name: 'Delete step' }).click();
    assert.equal(await card(root, 'a3').count(), 0, 'the card goes');
    await card(root, 'r1').click();
    assert.equal(await panelOf(root).getByLabel('After option 1').inputValue(), 'next', 'a route to it falls back to Next step');
    await root.getByRole('button', { name: 'Back to widget settings' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await page.locator('[data-flow-row]').filter({ hasText: 'Kitchen flow' }).getByRole('button', { name: 'Remove Kitchen flow' }).click();
    await page.getByText('Flow deleted', { exact: true }).waitFor();
    assert.equal(state.lastDialog, 'Delete "Kitchen flow"? This can\'t be undone.');
    assert.deepEqual(state.deletes, [1]);
    assert.equal(await page.locator('[data-flow-row]').filter({ hasText: 'Kitchen flow' }).count(), 0);
  });

  await check('U1', 'Unsaved changes', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    assert.equal((await root.locator('footer').textContent()).includes('Saved'), true, 'Saved');
    await root.getByLabel('Flow name').fill('Kitchen flow 2');
    assert.ok((await root.locator('footer').textContent()).includes('Unsaved changes · Save flow to keep them'));
    await root.getByRole('button', { name: /^Preview$/ }).click();
    await page.getByText('Save the flow to preview it.', { exact: true }).waitFor();
    await root.getByRole('button', { name: 'Back to widget settings' }).click();
    await page.getByRole('alertdialog').getByText('Discard changes?').waitFor();
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await wait(200);
    assert.equal(await root.getByLabel('Flow name').inputValue(), 'Kitchen flow 2', 'Keep editing keeps the edits');
    await page.keyboard.press('Escape');
    await page.getByRole('alertdialog').getByText('Discard changes?').waitFor();
    await page.getByRole('button', { name: 'Discard' }).click();
    await root.waitFor({ state: 'detached' });
  });

  await check('X0', 'Layout', W, async () => {
    await fresh();
    await openFlow('Kitchen flow');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `no horizontal scroll (${overflow})`);
  });
  await B.context.close();

  // E5 needs a property list.
  {
    const T = await openBuilder(vp, { teams: [{ property_id: 7, name: 'Showroom' }] });
    await check('E5', 'Hand-off', W, async () => {
      await T.fresh();
      await T.openFlow('Handoff flow');
      await card(T.root, 'h2').click();
      const p = panelOf(T.root);
      const after = p.getByLabel('After this step');
      assert.equal(await after.isDisabled(), true, 'After this step is locked');
      assert.equal(await after.inputValue(), 'end', 'End flow');
      assert.equal(await T.save(), null, 'Save without a property is refused');
      await p.getByText('Choose a property.', { exact: true }).waitFor();
      await p.getByLabel('Property').selectOption('7');
      const tokens = await testTabWalk(T.page, T.root, 'Kitchen');
      assert.ok(tokens.includes('Q'), `walked (${tokens})`);
      await panelOf(T.root).getByText('Handed to Showroom', { exact: true }).waitFor();
    });
    await T.context.close();
  }

  // ---- Live widget: ask-details values, launcher flow and Ask us flow -------------------------------------------
  for (const [n, v] of [[1, 'first'], [2, 'after'], [3, 'pricing'], [4, 'never']]) {
    for (const kind of ['launcher', 'ask']) {
      await check(`A${n}`, `Ask details ${v} (${kind})`, W, async () => {
        const flow = liveFlow(v, kind === 'ask' ? ['/*'] : ['/hardwood']);
        const config = liveConfig(kind === 'ask' ? { ask_flows: [flow] } : { page_flows: [flow] });
        const { context, page, frame, api } = await openSite(vp, config);
        let askFirstChip = false;
        try {
          await liveStart(page, frame, kind);
          if (v === 'first') {
            assert.ok(await formShown(frame), 'the form first');
            if (kind === 'ask') assert.equal(await frame.locator('#f-message').inputValue(), OPENER, 'the opener in the message box');
            else assert.equal(await frame.locator('#f-message').evaluate((el) => el.required), false, 'the message is optional');
            // Ask first: the first question's answers above the form (launcher); an Ask us flow's form carries the opener and
            // its questions run after the form (startAskSession), so there may be none to tap.
            askFirstChip = (await chipIn(frame, 'Kitchen').count()) > 0;
            if (askFirstChip) await chipIn(frame, 'Kitchen').click();
            await fillAndSend(frame);
          } else {
            assert.equal(await formShown(frame), 0, 'no form before the questions');
            if (kind === 'ask') assert.ok(await frame.locator('.panel .bubble', { hasText: OPENER }).count(), 'the opener first');
            await chipIn(frame, 'Kitchen').click();
            await wait(600);
            if (v === 'after') {
              assert.ok(await formShown(frame), 'after: the form before the AI step');
              await fillAndSend(frame);
            } else {
              assert.equal(await formShown(frame), 0, `${v}: the chat at the AI step, no form`);
              assert.ok(await frame.locator('#c-input').count(), `${v}: the typing box`);
              await liveSend(frame, v === 'pricing' ? 'How much is a box?' : 'Can you install it?');
              assert.ok(await formShown(frame), v === 'pricing' ? 'pricing: the form on a price question' : 'never: the form when the AI hands over');
              await fillAndSend(frame);
            }
          }
          const sent = api.submits.at(-1);
          assert.ok(sent, '/submit sent');
          assert.equal(sent.flow_id, 41);
          assert.deepEqual(sent.flow_answers, v === 'first' && !askFirstChip ? [] : [{ step_id: 'q1', option_ids: ['k'] }], `L1: /submit carries flow_answers (${JSON.stringify(sent.flow_answers)})`);
          if (v === 'first' && kind === 'launcher') assert.ok(askFirstChip, 'launcher Ask first: the first question above the form');
          if (kind === 'ask') assert.equal(sent.product_id, 101, 'the product');
          if (v === 'never') {
            // Right before a Team hand-off step, the form shows.
            await context.close();
            const again = await openSite(vp, config);
            await liveStart(again.page, again.frame, kind);
            await chipIn(again.frame, 'Bath').click();
            await wait(600);
            assert.ok(await formShown(again.frame), 'never: the form before a Team hand-off');
            await again.context.close();
          }
        } finally { await context.close().catch(() => {}); }
      });
    }
  }

  // ---- Page matching: live widget --------------------------------------------------------------------------------
  const ROOM_ONLY = [ROOM, AI];
  const popsUp = async (pages, pagePath) => {
    const { context, page, frame } = await openSite(vp, liveConfig({ shown_paths: ['/*'], page_flows: [liveFlow('after', pages, ROOM_ONLY)] }), pagePath);
    try {
      await liveStart(page, frame, 'launcher');
      return (await frame.locator('.panel', { hasText: 'What room is it for?' }).count()) > 0;
    } finally { await context.close(); }
  };
  await check('P1', 'Page matching: home (live)', W, async () => {
    const got = {};
    for (const p of ['/', '/index.html', '/?utm=x']) got[p] = await popsUp(['/'], p);
    assert.deepEqual(got, { '/': true, '/index.html': true, '/?utm=x': true });
  });
  await check('P2', 'Sub-page (live)', W, async () => {
    const got = {};
    for (const p of ['/shop', '/Shop/', '/shop/oak', '/shopping']) got[`/shop ${p}`] = await popsUp(['/shop'], p);
    for (const p of ['/shop', '/shop/oak']) got[`/shop/* ${p}`] = await popsUp(['/shop/*'], p);
    assert.deepEqual(got, { '/shop /shop': true, '/shop /Shop/': true, '/shop /shop/oak': false, '/shop /shopping': false, '/shop/* /shop': true, '/shop/* /shop/oak': true });
  });
  await check('P5', 'All pages (live)', W, async () => {
    const ALLQ = { id: 'qa', type: 'radio', prompt: 'All pages question?', next: 'next', options: [{ id: 'y', label: 'Yes', next: 'next' }] };
    const SHOPQ = { id: 'qs', type: 'radio', prompt: 'Shop question?', next: 'next', options: [{ id: 'y', label: 'Yes', next: 'next' }] };
    const config = liveConfig({ ask_flows: [liveFlow('after', ['/*'], [ALLQ, AI], 51), liveFlow('after', ['/shop'], [SHOPQ, AI], 52)] });
    const got = {};
    for (const p of ['/', '/shop', '/a/b']) {
      const { context, page, frame } = await openSite(vp, config, p, { launcher: p === '/' });
      try {
        await page.click('#ask-101');
        await frame.locator('.panel').waitFor();
        await wait(500);
        got[p] = (await frame.locator('.panel', { hasText: 'Shop question?' }).count()) ? 'shop' : (await frame.locator('.panel', { hasText: 'All pages question?' }).count()) ? 'all' : 'none';
      } finally { await context.close(); }
    }
    assert.deepEqual(got, { '/': 'all', '/shop': 'shop', '/a/b': 'all' });
  });

  // ---- Test tab vs preview vs live (X1), Ask us (X2) -------------------------------------------------------------
  const PARITY_LABELS = Object.fromEntries(PARITY_STEPS()[0].options.map((o) => [o.id, o.label]));
const labelsOf = (answers) => answers.flatMap((a) => a.option_ids.map((id) => PARITY_LABELS[id] ?? id));
  const expectedX1 = { first: ['CONTACT', 'Q', 'AI'], after: ['Q', 'CONTACT', 'AI'], pricing: ['Q', 'AI'], never: ['Q', 'AI'] };
  for (const v of ['first', 'after', 'pricing', 'never']) {
    await check('X1', `Test chat vs preview vs live (${v})`, W, async () => {
      const Bx = await openBuilder(vp);
      let testTokens;
      try {
        await Bx.fresh();
        await Bx.openFlow(`Parity ${v}`);
        testTokens = await testTabWalk(Bx.page, Bx.root, 'Sheet goods');
      } finally { await Bx.context.close(); }
      const P = await openPreview(`flow=${v}`);
      let prevTokens; let prevAnswers;
      try {
        prevTokens = await previewWalk(P.page, P.panel, 'Sheet goods');
        if (prevTokens.at(-1) === 'AI') {
          await P.panel.locator('.composer textarea').fill('Tell me more');
          await P.panel.locator('.composer textarea').press('Enter');
          await wait(800);
        }
        // Ask first / after: the preview's chat goes on through test-chat/reply (answers as {prompt, answer}); the walk-first
        // chats through test-chat/flow-reply (flow_answers): both as the chosen labels.
        const fr = P.api.flowReplies.at(-1)?.flow_answers;
        const tr = P.api.bodies.filter((b) => b.p.endsWith('/test-chat/reply') && b.body.flow?.answers).at(-1)?.body.flow.answers;
        prevAnswers = fr ? labelsOf(fr) : tr ? tr.map((a) => a.answer) : null;
      } finally { await P.context.close(); }
      const flow = { id: 7, pages: ['/hardwood'], ask_details: v, steps: PARITY_STEPS().map(({ title, ...s }) => s) };
      const L = await openSite(vp, liveConfig({ page_flows: [flow] }));
      let liveTokens; let liveAnswers;
      try {
        liveTokens = await liveWalk(L.page, L.frame, 'launcher', 'Sheet goods');
        if (v === 'pricing' || v === 'never') { await liveSend(L.frame, 'Tell me more'); liveAnswers = L.api.flowReplies.at(-1)?.flow_answers ?? null; }
        else liveAnswers = L.api.submits.at(-1)?.flow_answers ?? null;
      } finally { await L.context.close(); }
      const want = expectedX1[v];
      assert.deepEqual({ test: testTokens, preview: prevTokens, live: liveTokens }, { test: want, preview: want, live: want }, 'same prompts and contact position');
      assert.deepEqual(prevAnswers, labelsOf(liveAnswers ?? []), `same answers (preview ${JSON.stringify(prevAnswers)} / live ${JSON.stringify(liveAnswers)})`);
      assert.deepEqual(liveAnswers, [{ step_id: 's1', option_ids: ['s1o1'] }]);
    });
  }

  const expectedX2 = { after: ['OPENER', 'Q', 'CONTACT', 'AI'], pricing: ['OPENER', 'Q', 'AI'], first: ['CONTACT', 'Q', 'AI'] };
  for (const v of ['after', 'pricing', 'first']) {
    await check('X2', `Ask us parity (${v})`, W, async () => {
      const P = await openPreview(`flow=ask-${v}&tap=1`);
      let prevTokens; let prevProduct;
      try {
        prevTokens = await previewWalk(P.page, P.panel, 'Sheet goods', { tap: true });
        if (prevTokens.at(-1) === 'AI') {
          await P.panel.locator('.composer textarea').fill('Tell me more');
          await P.panel.locator('.composer textarea').press('Enter');
          await wait(800);
        }
        prevProduct = P.api.bodies.filter((b) => 'product_id' in b.body).at(-1)?.body.product_id ?? null;
      } finally { await P.context.close(); }
      const flow = { id: 7, pages: ['/*'], ask_details: v, steps: PARITY_STEPS().map(({ title, ...s }) => s) };
      const L = await openSite(vp, liveConfig({ ask_flows: [flow] }));
      let liveTokens; let liveProduct;
      try {
        liveTokens = await liveWalk(L.page, L.frame, 'ask', 'Sheet goods');
        if (v === 'pricing') { await liveSend(L.frame, 'Tell me more'); liveProduct = L.api.flowReplies.at(-1)?.product_id ?? null; }
        else liveProduct = L.api.submits.at(-1)?.product_id ?? null;
      } finally { await L.context.close(); }
      const want = expectedX2[v];
      assert.deepEqual({ preview: prevTokens, live: liveTokens }, { preview: want, live: want }, 'same opener and prompts');
      assert.deepEqual([prevProduct, liveProduct], [55, 101], 'product_id sent in both');
    });
  }
}

// ---- Preview-only checks (desktop) -------------------------------------------------------------------------------
await check('P1', 'Page matching: home (preview)', '1440', async () => {
  const P = await openPreview('flow=after');
  try {
    const got = await P.page.evaluate(async () => {
      const m = await import('/components/widgets/flows/flowModel.ts');
      const f = { id: 1, name: 'x', trigger_instruction: '', is_enabled: true, trigger_pages: ['/'], steps: [] };
      return Object.fromEntries(['/', '/index.html'].map((p) => [p, !!m.launcherFlowForPage([f], p)]));
    });
    assert.deepEqual(got, { '/': true, '/index.html': true });
    await P.page.getByRole('button', { name: 'Open Front Desk chat' }).click();
    await P.panel.getByText('What are you shopping for today?', { exact: false }).first().waitFor();
  } finally { await P.context.close(); }
});
await check('P2', 'Sub-page (preview)', '1440', async () => {
  const P = await openPreview('flow=after&pages=/shop&path=/shop');
  try {
    const got = await P.page.evaluate(async () => {
      const m = await import('/components/widgets/flows/flowModel.ts');
      const f = (pages) => ({ id: 1, name: 'x', trigger_instruction: '', is_enabled: true, trigger_pages: pages, steps: [] });
      const out = {};
      for (const p of ['/shop', '/Shop/', '/shop/oak', '/shopping']) out[`/shop ${p}`] = !!m.launcherFlowForPage([f(['/shop'])], p);
      for (const p of ['/shop', '/shop/oak']) out[`/shop/* ${p}`] = !!m.launcherFlowForPage([f(['/shop/*'])], p);
      return out;
    });
    assert.deepEqual(got, { '/shop /shop': true, '/shop /Shop/': true, '/shop /shop/oak': false, '/shop /shopping': false, '/shop/* /shop': true, '/shop/* /shop/oak': true });
    await P.page.getByRole('button', { name: 'Open Front Desk chat' }).click();
    await P.panel.getByText('What are you shopping for today?', { exact: false }).first().waitFor();
  } finally { await P.context.close(); }
});
await check('P5', 'All pages (preview)', '1440', async () => {
  const P = await openPreview('flow=after');
  try {
    const got = await P.page.evaluate(async () => {
      const m = await import('/components/widgets/flows/flowModel.ts');
      const f = (id, pages) => ({ id, name: 'x', trigger_instruction: '', is_enabled: true, trigger_pages: pages, starts_from: 'ask', steps: [] });
      const flows = [f(1, ['/*']), f(2, ['/shop'])];
      return Object.fromEntries(['/', '/shop', '/a/b'].map((p) => [p, m.askFlowForPage(flows, p)?.id ?? null]));
    });
    assert.deepEqual(got, { '/': 1, '/shop': 2, '/a/b': 1 });
  } finally { await P.context.close(); }
});
await check('T1', 'Hidden flow never pops up (preview)', '1440', async () => {
  const P = await openPreview('flow=after&hidden=1');
  try {
    await wait(6000); // past the pop-up delay
    assert.equal(await P.page.locator('.pchips').count(), 0, 'no pop-up');
    await P.page.getByRole('button', { name: 'Open Front Desk chat' }).click();
    await P.panel.waitFor();
    assert.equal(await P.panel.getByText('What are you shopping for today?', { exact: false }).count(), 0, 'not the hidden flow');
  } finally { await P.context.close(); }
});
await check('A5', 'Ask details never (preview)', '1440', async () => {
  const P = await openPreview('flow=never');
  try {
    const tokens = await previewWalk(P.page, P.panel, 'Sheet goods');
    assert.deepEqual(tokens, ['Q', 'AI'], 'never: no form in the homepage preview');
  } finally { await P.context.close(); }
});

await check('Z1', 'No page errors', 'all', async () => { assert.deepEqual(pageErrors, []); });

await browser.close();
writeFileSync(`${OUT}/results.md`, ['| ID | Area | Width | Result | Note |', '|---|---|---|---|---|',
  ...results.map((r) => `| ${r.id} | ${r.area} | ${r.width} | ${r.result} | ${r.note.replace(/\|/g, '/')} |`)].join('\n'));
console.log(`${results.filter((r) => r.result === 'FAIL').length} failing of ${results.length}; table: ${OUT}/results.md`);
process.exit(results.some((r) => r.result === 'FAIL') ? 1 : 0);
