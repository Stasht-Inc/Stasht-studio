// Chris, 11 Dec 2026, Front Desk flow builder: (3) drag to reorder the steps on the canvas; (4) the contact form is a
// "Contact details" card in the flow that can be moved, not deleted. Its place is saved as ask_details + details_after.
// Real app, every API mocked: mouse drags at 1440, touch drags at 390, keyboard moves on the grip.
// node tests/leads/ui/c11dec-contact-step.mjs  (TF_BASE = dev server, default http://127.0.0.1:5741; TF_SHOTS = screenshot dir)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.TF_BASE || 'http://127.0.0.1:5741';
const OUT = process.env.TF_SHOTS || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c11dec-contact-step';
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
  await desk.waitFor({ state: 'visible', timeout: 30000 }).catch(async (e) => { await page.screenshot({ path: `${OUT}/debug-${width}.png` }); throw e; });
  await desk.click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Edit Homepage' }).click();
  const root = page.locator('[data-cfb-root]');
  // Chris 13 Dec 2026: a saved flow and an Allowed domain are the same card (purple outline, faint purple), actions inside.
  const flowCard = dlg.locator('[data-flow-row]').first();
  await flowCard.waitFor({ timeout: 15000 });
  await flowCard.scrollIntoViewIfNeeded();
  const cards = await dlg.locator('[data-flow-row], ul[aria-label="Allowed domains"] > li').evaluateAll((els) => els.map((e) => {
    const cs = getComputedStyle(e);
    const b = e.getBoundingClientRect();
    const inside = [...e.querySelectorAll('button')].every((btn) => { const r = btn.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right; });
    return { border: cs.borderTopColor, bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, inside, buttons: e.querySelectorAll('button').length };
  }));
  expect(cards.length >= 2, `${width}: flow + domain cards found`);
  expect(cards.every((c) => c.border === cards[0].border && c.bg === cards[0].bg && c.radius === cards[0].radius), `${width}: cards share one style`);
  expect(cards[0].border === 'rgb(108, 96, 255)' && cards[0].bg === 'rgb(245, 244, 255)', `${width}: purple outline + faint purple`);
  expect(cards[0].buttons === 3 && cards.every((c) => c.inside), `${width}: view and X inside the flow card`);
  await dlg.locator('[data-context-flows]').screenshot({ path: `${OUT}/editor-${width}-cards-flow.png` });
  await dlg.locator('ul[aria-label="Allowed domains"]').screenshot({ path: `${OUT}/editor-${width}-cards-domain.png` });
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
const numbers = (root) => root.locator('[data-main-item] [data-step-number]').allTextContents();

// Drag a grip onto a main-path item (just above or below its middle) with the mouse, or a finger (CDP touch events,
// which Chrome turns into pointer events; the grip has touch-action: none). The target is re-measured on every move,
// and while it is off screen the pointer rests at the screen's edge so the canvas scrolls (as a person would drag).
async function dragTo(page, cdp, grip, root, id, where) {
  await grip.scrollIntoViewIfNeeded();
  const box = await grip.boundingBox();
  const x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  const vh = page.viewportSize().height;
  const target = async () => {
    const b = await root.locator(`[data-main-item="${id}"]`).boundingBox();
    return where === 'above' ? b.y + b.height / 2 - 8 : b.y + b.height / 2 + 8;
  };
  const down = (yy) => (cdp ? cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: yy }] }) : page.mouse.move(x, yy).then(() => page.mouse.down()));
  const move = (yy) => (cdp ? cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: yy }] }) : page.mouse.move(x, yy));
  const up = () => (cdp ? cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) : page.mouse.up());
  await down(y);
  for (let i = 0; i < 160; i += 1) {
    const t = await target();
    const reachable = t > 70 && t < vh - 70;
    const goal = reachable ? t : (t <= 70 ? 20 : vh - 20);
    const stepY = Math.abs(goal - y) <= 24 ? goal : y + Math.sign(goal - y) * 24;
    y = stepY;
    await move(y);
    await page.waitForTimeout(16);
    if (reachable && Math.abs(y - t) < 1) break;
  }
  await move(await target());
  await up();
  await page.waitForTimeout(250);
}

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
    const how = width < 1024 ? 'touch' : 'mouse';
    console.log(tag);
    const { context, page, state, root, cdp, reopen } = await open({ width, height: width < 1024 ? 844 : 900 });
    const contact = root.locator('[data-contact-card]');
    expect(await contact.isVisible(), `${tag}: the page flow shows a Contact details card`);
    expect((await order(root)).join() === 'r1,t2,contact-details,h3', `${tag}: asked after: the card sits right above the handoff (${await order(root)})`);
    expect((await numbers(root)).join() === '01,02,03', `${tag}: steps numbered 01-03, the card has no number`);
    await contact.click();
    const panel = root.getByRole('tabpanel');
    expect(await panel.getByText("Drag it to choose when it's asked. It can't be removed.", { exact: false }).isVisible(), `${tag}: selected: the short explanation shows`);
    expect(await root.getByRole('button', { name: /Delete step/ }).count() === 0, `${tag}: no delete for Contact details`);
    expect(await root.getByLabel('Contact details', { exact: true }).count() === 0, `${tag}: the old "Contact details" dropdown is gone`);
    await page.screenshot({ path: `${OUT}/builder-${tag}-1-contact-selected.png`, fullPage: false });

    // The card dragged between steps 1 and 2.
    const grip = (id) => root.locator(`[data-drag-handle="${id}"]`);
    await dragTo(page, cdp, grip('contact-details'), root, 't2', 'above');
    expect((await order(root)).join() === 'r1,contact-details,t2,h3', `${tag}: ${how}: dragged between steps 1 and 2 (${await order(root)})`);
    await contact.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/builder-${tag}-2-contact-between.png` });
    let body = await save(page, root, state, reopen);
    expect(body?.ask_details === 'after' && body.steps[0].details_after === true && !body.steps.slice(1).some((s) => s.details_after),
      `${tag}: saved: ask_details after + details_after on step 1 (${JSON.stringify(body?.steps.map((s) => s.details_after ?? null))})`);

    // To the top: ask first.
    await dragTo(page, cdp, grip('contact-details'), root, 'r1', 'above');
    expect((await order(root)).join() === 'contact-details,r1,t2,h3', `${tag}: ${how}: dragged to the top (${await order(root)})`);
    body = await save(page, root, state, reopen);
    expect(body?.ask_details === 'first' && !body.steps.some((s) => 'details_after' in s), `${tag}: saved: ask_details first, no marker`);

    // Below the handoff: it can't go there (clamped right above it).
    await dragTo(page, cdp, grip('contact-details'), root, 'h3', 'below');
    expect((await order(root)).join() === 'r1,t2,contact-details,h3', `${tag}: ${how}: dropped below the handoff, it stays above it (${await order(root)})`);
    body = await save(page, root, state, reopen);
    expect(body?.ask_details === 'after' && !body.steps.some((s) => s.details_after), `${tag}: saved: after, no marker (bottom)`);

    // A step card dragged: Details above Service type; numbers follow.
    await dragTo(page, cdp, grip('t2'), root, 'r1', 'above');
    expect((await order(root)).join() === 't2,r1,contact-details,h3', `${tag}: ${how}: step 2 dragged above step 1 (${await order(root)})`);
    const firstTitle = await root.locator('[data-main-item]').first().locator('[data-step-card]').textContent();
    expect(/Details/.test(firstTitle) && (await numbers(root)).join() === '01,02,03', `${tag}: the moved step is now 01`);
    await root.locator('[data-main-item="t2"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/builder-${tag}-3-step-moved.png` });

    // Keyboard: ArrowDown on the focused grip moves the step back down; the focus stays on its grip.
    await grip('t2').focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    expect((await order(root)).join() === 'r1,t2,contact-details,h3', `${tag}: keyboard: ArrowDown on the grip moves the step down (${await order(root)})`);
    expect(await grip('t2').evaluate((el) => el === document.activeElement), `${tag}: keyboard: the focus stays on the moved grip`);
    // Move up / Move down in the Contact details settings.
    await contact.click();
    await root.getByRole('button', { name: 'Move contact details up' }).click();
    expect((await order(root)).join() === 'r1,contact-details,t2,h3', `${tag}: settings: Move up moves the card`);
    expect(await root.getByRole('button', { name: 'Move contact details down' }).isEnabled(), `${tag}: settings: Move down is available`);
    await root.getByRole('button', { name: 'Move contact details down' }).click();
    expect(await root.getByRole('button', { name: 'Move contact details down' }).isDisabled(), `${tag}: settings: Move down is off right above the handoff`);
    body = await save(page, root, state, reopen);
    expect(body?.steps.map((s) => s.id).join() === 'r1,t2,h3', `${tag}: saved order r1,t2,h3`);

    // Nothing wider than the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const canvasOverflow = await root.locator('[data-cfb-canvas]').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow <= 0 && canvasOverflow <= 0, `${tag}: no horizontal overflow (page ${overflow}, canvas ${canvasOverflow})`);
    await root.locator('[data-main-item="r1"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/builder-${tag}-4-canvas.png` });

    // A message flow (no Page URL) has no Contact details card.
    await root.locator('[data-trigger-card]').click();
    await root.locator('#cfb-page-url').fill('');
    await page.waitForTimeout(150);
    expect(await contact.count() === 0, `${tag}: a message flow has no Contact details card`);
    await context.close();
  }
  expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall contact-step builder checks passed');
process.exit(failures.length ? 1 : 0);
