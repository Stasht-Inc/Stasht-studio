// Chris, 29 Dec 2026, Front Desk flow builder: the Contact details card can be removed (a client wants no contact form).
// Real app, every API mocked: Remove on the card's settings takes it off the canvas (ask_details 'never' saved); the
// help text says it can be removed; Add step's "Contact form" (canvas menu, and the palette) brings it back at the
// lowest slot ('after').
//   npx vite --port 5793 --strictPort --host 127.0.0.1    (in this checkout), then
//   node tests/widget/ui/c29dec-flow-no-contact-editor.mjs  (TF_BASE, default http://127.0.0.1:5793; TF_SHOTS = screenshot dir)
import { mkdirSync } from 'fs';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.TF_BASE || 'http://127.0.0.1:5793';
const OUT = process.env.TF_SHOTS || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/no-contact-form/editor';
mkdirSync(OUT, { recursive: true });

const USER = { id: 650, external_user_id: 950, name: 'KHB Electric', email: 'owner@khb.test', role: '3', status: 1, is_activated: true };
const WID = 'w_khbelectri';
const widget = {
  id: WID, name: 'Homepage', status: 'live', agent_name: 'KHB Support', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#F7931E', logo_url: null, bubble_position: 'bottom-right' }, allowed_domains: ['khb.example'],
  created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', leads_count: 0, installs: [], lead_recipients: [],
  ai_enabled: true, faq_notes: '', business_hours: null, timezone: null,
};
const opt = (id, label) => ({ id, label, next: 'next' });
const savedFlow = () => ({
  id: 31, name: 'KHB services', trigger_instruction: 'When a visitor opens this page', is_enabled: true, updated_at: '2026-12-10T10:00:00Z',
  trigger_pages: ['/services'], ask_details: 'after',
  steps: [
    { id: 'r1', type: 'radio', title: 'Service type', prompt: 'What type of service are you looking for?', next: 'next', options: [opt('o-com', 'Commercial'), opt('o-res', 'Residential')] },
    { id: 't2', type: 'text', title: 'Details', prompt: 'Give us some details on what you are looking to get done.', next: 'next', options: [] },
    { id: 'h3', type: 'handoff', title: 'Team handoff', prompt: 'Passing you to the team.', next: 'end', options: [], property_id: null },
  ],
});

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { flows: [savedFlow()], saves: [] };
  const touch = width < 1024;
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: touch, isMobile: touch });
  context.setDefaultTimeout(30000);
  await context.addInitScript(([user]) => {
    try { if (window.top !== window || sessionStorage.getItem('tf-seeded')) return; } catch { return; }
    sessionStorage.setItem('tf-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'khb-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_alvin_intro_seen_950', '1');
  }, [USER]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^.*\/api\/react/, '');
    const m = req.method();
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_id: 1, plan_name: 'Business', ai_connects: 250, used_token: 0, plan_storage_size_gb: 500, total_storage_used_mb: 12, is_unlimited: false } } } });
    if (p === '/properties' && m === 'GET') return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], owned_count: 0, shared_count: 0, total_count: 0 } } });
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [] } } });
    if (p === '/stripe/subscription') return route.fulfill({ json: { success: true, active_subscriptions: [] } });
    if (p === '/widgets' && m === 'GET') return route.fulfill({ json: { success: true, data: [widget], team_options: [], business_plan_required: false } });
    if (p === `/widgets/${WID}` && m === 'GET') return route.fulfill({ json: { success: true, data: widget } });
    if (p === `/widgets/${WID}/flows` && m === 'GET') return route.fulfill({ json: { success: true, data: state.flows } });
    if (p === `/widgets/${WID}/knowledge` && m === 'GET') return route.fulfill({ json: { success: true, data: { sources: [], used_chars: 0, limit_chars: 60000 } } });
    if (p === `/widgets/${WID}/flow-targets`) return route.fulfill({ json: { success: true, data: { teams: [] } } });
    const fm = p.match(new RegExp(`^/widgets/${WID}/flows(?:/(\\d+))?$`));
    if (fm && (m === 'PUT' || m === 'POST')) {
      const body = req.postDataJSON();
      state.saves.push({ method: m, body });
      const saved = { ...body, id: fm[1] ? Number(fm[1]) : 99, updated_at: '2026-12-11T10:00:00Z' };
      state.flows = state.flows.filter((f) => f.id !== saved.id).concat(saved);
      return route.fulfill({ status: m === 'POST' ? 201 : 200, json: { success: true, data: saved } });
    }
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0, active_collaborators: 0 } } } });
    if (p.startsWith('/dashboard')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    if (p === '/products/status') return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => { pageErrors.push(`${width}: ${e.message}`); if (process.env.TF_DEBUG) console.log(e.stack); });
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${BASE}/marketplace`);
  await page.locator('[data-name="Main Nav"]').first().waitFor({ state: 'visible', timeout: 120000 });
  const desk = page.getByRole('button', { name: /^(Connect|Manage) Front Desk$/ }).first();
  // Studio may land on Campaigns first: open Connectors from the nav.
  if (!(await desk.isVisible().catch(() => false))) {
    await desk.waitFor({ state: 'visible', timeout: 4000 }).catch(async () => {
      const nav = page.getByRole('button', { name: /^Connectors/ }).filter({ visible: true }).first();
      if (await nav.count()) await nav.click();
      else await page.getByText('Connectors', { exact: true }).filter({ visible: true }).first().click();
    });
  }
  await desk.waitFor({ state: 'visible', timeout: 30000 }).catch(async (e) => { await page.screenshot({ path: `${OUT}/debug-${width}.png` }); throw e; });
  await desk.click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Edit Homepage' }).click();
  const root = page.locator('[data-cfb-root]');
  // Chris 13 Dec 2026: a saved flow and an Allowed domain are the same card (purple outline, faint purple), actions inside.
  const flowCard = dlg.locator('[data-flow-row]').first();
  await flowCard.waitFor({ timeout: 15000 });
  await flowCard.scrollIntoViewIfNeeded();
  const reopen = async () => {
    const row = dlg.locator('[data-flow-row]').filter({ hasText: 'KHB services' }).getByRole('button').first();
    await row.waitFor({ timeout: 15000 });
    await row.scrollIntoViewIfNeeded();
    await row.click();
    await root.waitFor();
    await page.waitForTimeout(400);
  };
  await reopen();
  const cdp = touch ? await context.newCDPSession(page) : null;
  return { context, page, state, root, cdp, reopen };
}

const order = (root) => root.locator('[data-main-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-main-item')));

async function save(page, root, state, reopen) {
  const before = state.saves.length;
  await root.getByRole('button', { name: 'Save flow' }).click();
  for (let i = 0; i < 50 && state.saves.length === before; i += 1) await page.waitForTimeout(100);
  await root.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  await reopen();
  return state.saves[state.saves.length - 1]?.body;
}

try {
  for (const width of [1440, 390]) {
    const tag = String(width);
    console.log(tag);
    const { context, page, state, root, reopen } = await open({ width, height: width < 1024 ? 844 : 900 });
    const contact = root.locator('[data-contact-card]');
    expect(await contact.isVisible(), `${tag}: the page flow shows a Contact details card`);
    await contact.click();
    const panel = root.getByRole('tabpanel');
    expect(await panel.getByText("Visitors leave their name and number here. Drag it to choose when it's asked, or remove it.").isVisible(), `${tag}: the help text says it can be removed`);
    expect(await panel.getByText("It can't be removed", { exact: false }).count() === 0, `${tag}: no "It can't be removed"`);
    const remove = root.getByRole('button', { name: 'Remove contact form' });
    expect(await remove.isVisible(), `${tag}: a Remove button (trash) beside Move up / Move down`);
    await page.screenshot({ path: `${OUT}/${tag}-1-contact-selected.png` });

    // Menu before: no "Contact form" choice while the card is there.
    const addStep = root.locator('[data-cfb-canvas]').getByRole('button', { name: 'Add step' }).last();
    await addStep.scrollIntoViewIfNeeded();
    await addStep.click();
    expect(await page.locator('[data-add-contact]').count() === 0, `${tag}: Add step has no "Contact form" while the card is on the canvas`);
    await page.keyboard.press('Escape');

    await remove.click();
    await page.waitForTimeout(200);
    expect(await contact.count() === 0, `${tag}: Remove takes the card off the canvas`);
    expect((await order(root)).join() === 'r1,t2,h3', `${tag}: the steps stay (${await order(root)})`);
    await page.screenshot({ path: `${OUT}/${tag}-2-removed.png` });
    let body = await save(page, root, state, reopen);
    expect(body?.ask_details === 'never' && !body.steps.some((s) => 'details_after' in s), `${tag}: saved: ask_details never, no marker`);
    expect(await contact.count() === 0, `${tag}: reopened: still no card`);

    // Add step → "Contact form" brings it back.
    await addStep.scrollIntoViewIfNeeded();
    await addStep.click();
    const choice = page.locator('[data-add-contact]');
    await choice.waitFor();
    expect(/Contact form/.test(await choice.textContent()), `${tag}: Add step lists "Contact form"`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${tag}-3-add-step-menu.png` });
    await choice.click();
    await contact.waitFor();
    expect((await order(root)).join() === 'r1,t2,contact-details,h3', `${tag}: back at the lowest slot, above the handoff (${await order(root)})`);
    expect(await panel.getByText("or remove it.", { exact: false }).isVisible(), `${tag}: and selected`);
    await page.screenshot({ path: `${OUT}/${tag}-4-added-back.png` });
    body = await save(page, root, state, reopen);
    expect(body?.ask_details === 'after', `${tag}: saved: ask_details after`);

    // The palette's "Contact form" (left column) does the same.
    await contact.click();
    await root.getByRole('button', { name: 'Remove contact form' }).click();
    const tile = root.locator('[data-palette-contact]');
    await tile.scrollIntoViewIfNeeded();
    expect(await tile.isVisible(), `${tag}: the palette offers "Contact form" once removed`);
    await tile.click();
    await contact.waitFor();
    expect(await root.locator('[data-palette-contact]').count() === 0, `${tag}: palette tile gone once it is back`);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow <= 0, `${tag}: no horizontal overflow (${overflow})`);
    await context.close();
  }
  expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall no-contact-form editor checks passed');
process.exit(failures.length ? 1 : 0);
