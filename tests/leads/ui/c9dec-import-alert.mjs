// Chris, 9 Dec 2026: "when they go to edit their widget, this should be an alert on the top with import link to
// activate. It is fine that it is at the bottom too, but they need to do this for Front Desk to work properly so we
// need the alert in their face." In the real app (Apps → Manage Front Desk → Edit), every API mocked:
//  - 1280, a widget with no website: "Import your website" alert at the top (above Widget name), in view on open;
//    "Import now" (address known from the allowed domain) runs the import (start → pages → finish) on that widget;
//    the alert goes away and the bottom "Your website" row shows Ready + Re-import (unchanged).
//  - 1280, a widget whose website is imported: no alert. A blocked website: the alert shows.
//  - 390, a widget with no domain (no address): the alert fits the screen (no sideways scroll); "Import now" takes
//    the owner to the website field (focused, in view) and starts nothing.
//  - 390, a brand-new widget (no widgets yet): the alert shows on the setup form too.
// node tests/leads/ui/c9dec-import-alert.mjs  (IA_BASE = dev server, default http://localhost:5631; IA_SHOTS = screenshot dir)
// Every API call is answered here; every non-local request is aborted.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.IA_BASE || 'http://localhost:5631';
const OUT = process.env.IA_SHOTS || '/private/tmp/claude-501/c9dec-import-alert';
mkdirSync(OUT, { recursive: true });

const USER = { id: 650, external_user_id: 950, name: 'TheBodyPolitik', email: 'owner@bodypolitik.test', role: '3', status: 1, is_activated: true };
const WID = 'w_importalt1';
const widget = (domains) => ({
  id: WID, name: 'Homepage', status: 'live', agent_name: 'Chip', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#6C60FF', logo_url: null, bubble_position: 'bottom-right' }, allowed_domains: domains,
  created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', leads_count: 0, installs: [], lead_recipients: [],
  ai_enabled: true, faq_notes: '', business_hours: null, timezone: null,
});
const READY = { id: 12, kind: 'website', name: 'https://body.example', status: 'ready', error: null, chars: 5400, pages: 2, imported_at: '2026-12-01T10:00:00Z' };
const BLOCKED = { id: 12, kind: 'website', name: 'https://body.example', status: 'blocked', error: null, chars: 0, pages: null, imported_at: null };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height, widgets, sources }) {
  const state = { widgets, sources, calls: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  context.setDefaultTimeout(30000);
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('ia-seeded')) return;
    sessionStorage.setItem('ia-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'body-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_alvin_intro_seen_950', '1');
  }, [USER]);
  const usage = () => ({ used_chars: state.sources.reduce((n, s) => n + s.chars, 0), limit_chars: 60000 });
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
    if (p.startsWith('/widgets')) state.calls.push(`${m} ${p}`);
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_id: 1, plan_name: 'Business', ai_connects: 250, used_token: 0, plan_storage_size_gb: 500, total_storage_used_mb: 12, is_unlimited: false } } } });
    if (p === '/properties' && m === 'GET') return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], owned_count: 0, shared_count: 0, total_count: 0 } } });
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [] } } });
    if (p === '/stripe/subscription') return route.fulfill({ json: { success: true, active_subscriptions: [] } });
    if (p === '/widgets' && m === 'GET') return route.fulfill({ json: { success: true, data: state.widgets, team_options: [], business_plan_required: false } });
    let mm = p.match(/^\/widgets\/([^/]+)$/);
    if (mm && m === 'GET') return route.fulfill({ json: { success: true, data: state.widgets[0] } });
    mm = p.match(/^\/widgets\/([^/]+)\/knowledge(\/.*)?$/);
    if (mm) {
      const rest = mm[2] || '';
      if (rest === '' && m === 'GET') return route.fulfill({ json: { success: true, data: { sources: state.sources, ...usage() } } });
      if (rest === '/website/start') {
        await new Promise((r) => setTimeout(r, 300)); // a real round trip: the alert shows it's busy
        return route.fulfill({ json: { success: true, data: { status: 'importing', import_id: 'imp_1', pages: ['https://body.example/', 'https://body.example/about'], source: { ...READY, status: 'importing', chars: 0, pages: null, imported_at: null } } } });
      }
      if (rest === '/website/page') return route.fulfill({ json: { success: true, data: { url: req.postDataJSON().url, chars: 2700, status: 'ok' } } });
      if (rest === '/website/finish') {
        state.sources = state.sources.filter((s) => s.kind !== 'website').concat(READY);
        return route.fulfill({ json: { success: true, data: READY, ...usage() } });
      }
    }
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0, active_collaborators: 0 } } } });
    if (p.startsWith('/dashboard')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    if (p === '/products/status') return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${BASE}/marketplace`);
  await page.locator('[data-name="Main Nav"]').first().waitFor({ state: 'visible', timeout: 120000 });
  const desk = page.getByRole('button', { name: /^(Connect|Manage) Front Desk$/ }).first();
  await desk.waitFor({ state: 'visible', timeout: 30000 });
  await desk.click();
  const dlg = page.getByRole('dialog');
  if (widgets.length) {
    await dlg.getByRole('button', { name: 'Edit Homepage' }).click();
  } else {
    await dlg.getByText('New widget', { exact: true }).waitFor({ timeout: 15000 });
  }
  const section = dlg.locator('[data-section="after-hours"]');
  if (widgets.length) await page.waitForResponse((r) => r.url().includes(`/widgets/${WID}/knowledge`)).catch(() => {});
  await page.waitForTimeout(600);
  return { context, page, state, dlg, section, alert: dlg.getByTestId('website-import-alert') };
}

const inView = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth; });
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const knowledgeStarts = (state) => state.calls.filter((c) => c.includes('/knowledge/website/'));

try {
  // 1. Desktop, no website, address known: alert at the top; Import now runs the import; the alert goes away.
  {
    const tag = '1280-no-website';
    console.log(tag);
    const { page, context, state, dlg, section, alert } = await open({ width: 1280, height: 900, widgets: [widget(['body.example'])], sources: [] });
    await alert.waitFor({ state: 'visible', timeout: 10000 });
    expect(await alert.isVisible(), `${tag}: "Import your website" alert shows`);
    expect(await alert.getByText('Import your website', { exact: true }).isVisible(), `${tag}: title "Import your website"`);
    expect(await alert.getByText('Front Desk needs it to answer questions.', { exact: true }).isVisible(), `${tag}: line "Front Desk needs it to answer questions."`);
    const nameBox = await dlg.getByLabel(/Widget name/).boundingBox();
    const alertBox = await alert.boundingBox();
    expect(!!alertBox && !!nameBox && alertBox.y + alertBox.height <= nameBox.y, `${tag}: the alert is above Widget name (alert ${alertBox?.y}, name ${nameBox?.y})`);
    expect(await inView(alert), `${tag}: the alert is in view when the editor opens`);
    expect(await section.getByRole('button', { name: 'Import', exact: true }).count() === 1, `${tag}: the bottom Import button is still there`);
    expect(await section.getByLabel('Your website').inputValue() === 'https://body.example', `${tag}: the address is filled from the domain`);
    await page.screenshot({ path: `${OUT}/${tag}-1-alert.png` });

    // Chris 9 Dec 2026 (second round): "we are over using purple" — a secondary button in the alert's own colours.
    const btn = await alert.getByRole('button', { name: 'Import now' }).evaluate((b) => { const c = getComputedStyle(b); return { bg: c.backgroundColor, color: c.color, border: c.borderTopColor }; });
    expect(btn.bg === 'rgb(255, 255, 255)', `${tag}: Import now is a secondary (white) button, not purple (${btn.bg})`);
    expect(btn.color === 'rgb(120, 53, 15)', `${tag}: its text is the alert's dark amber (${btn.color})`);
    expect(btn.border === 'rgb(252, 211, 77)', `${tag}: its border is amber (${btn.border})`);
    await alert.getByRole('button', { name: 'Import now' }).click();
    await page.waitForTimeout(100);
    const busyShown = await alert.getByRole('button', { name: 'Importing…' }).isVisible().catch(() => false);
    expect(busyShown, `${tag}: the alert's button shows Importing… while it runs`);
    await section.getByText(/Ready · 2 pages · 5,400 characters/).waitFor({ timeout: 10000 });
    expect(['start', 'page', 'finish'].every((s) => state.calls.some((c) => c === `POST /widgets/${WID}/knowledge/website/${s}`)), `${tag}: Import now ran start → page → finish on the widget (${JSON.stringify(knowledgeStarts(state))})`);
    expect(state.calls.filter((c) => c.endsWith('/website/start')).length === 1, `${tag}: one import, started once`);
    await page.waitForTimeout(300);
    expect(await alert.count() === 0, `${tag}: the alert goes away once imported`);
    expect(await section.getByRole('button', { name: 'Re-import' }).isVisible(), `${tag}: the bottom section shows Re-import (unchanged)`);
    expect(await inView(section.locator('[data-section="website-import"]')), `${tag}: Import now brought "Your website" into view`);
    await page.screenshot({ path: `${OUT}/${tag}-2-imported.png` });
    await context.close();
  }

  // 2. Desktop, website imported: no alert.
  {
    const tag = '1280-imported';
    console.log(tag);
    const { page, context, section, alert } = await open({ width: 1280, height: 900, widgets: [widget(['body.example'])], sources: [READY] });
    await section.getByText(/Ready · 2 pages · 5,400 characters/).waitFor({ timeout: 10000 });
    expect(await alert.count() === 0, `${tag}: no alert when the website is imported`);
    await page.screenshot({ path: `${OUT}/${tag}.png` });
    await context.close();
  }

  // 3. Desktop, website blocked: the alert shows (not ready).
  {
    const tag = '1280-blocked';
    console.log(tag);
    const { page, context, section, alert } = await open({ width: 1280, height: 900, widgets: [widget(['body.example'])], sources: [BLOCKED] });
    await section.getByText(/blocked our reader/).waitFor({ timeout: 10000 });
    expect(await alert.isVisible(), `${tag}: the alert shows for a blocked website`);
    await page.screenshot({ path: `${OUT}/${tag}.png` });
    await context.close();
  }

  // 4. Phone, no website and no address: fits the screen; Import now focuses the website field, starts nothing.
  {
    const tag = '390-no-address';
    console.log(tag);
    const { page, context, state, section, alert } = await open({ width: 390, height: 844, widgets: [widget([])], sources: [] });
    await alert.waitFor({ state: 'visible', timeout: 10000 });
    expect(await inView(alert), `${tag}: the alert is fully on screen`);
    expect(await noSideways(page), `${tag}: no sideways scroll`);
    const btn = alert.getByRole('button', { name: 'Import now' });
    const bb = await btn.boundingBox();
    expect(!!bb && bb.x >= 0 && bb.x + bb.width <= 390 && bb.height >= 28, `${tag}: Import now fits and is tappable (${JSON.stringify(bb)})`);
    await page.screenshot({ path: `${OUT}/${tag}-1-alert.png` });
    await btn.click();
    await page.waitForTimeout(1200);
    const urlInput = section.getByLabel('Your website');
    expect(await urlInput.evaluate((el) => el === document.activeElement), `${tag}: the website field is focused`);
    expect(await inView(urlInput), `${tag}: the website field is in view`);
    expect(knowledgeStarts(state).length === 0, `${tag}: nothing imported without an address`);
    expect(await alert.isVisible(), `${tag}: the alert stays until imported`);
    await page.screenshot({ path: `${OUT}/${tag}-2-focused.png` });
    await context.close();
  }

  // 5. Phone, brand-new widget (first setup): the alert shows there too.
  {
    const tag = '390-new-widget';
    console.log(tag);
    const { page, context, state, alert } = await open({ width: 390, height: 844, widgets: [], sources: [] });
    await alert.waitFor({ state: 'visible', timeout: 10000 });
    expect(await alert.isVisible(), `${tag}: the alert shows on a new widget`);
    expect(await noSideways(page), `${tag}: no sideways scroll`);
    expect(state.calls.every((c) => !c.includes('/knowledge')), `${tag}: nothing loaded or sent for an unsaved widget`);
    await page.screenshot({ path: `${OUT}/${tag}.png` });
    await context.close();
  }
} catch (e) {
  failures.push(`crashed: ${e.message}`);
  console.error(e);
} finally {
  await browser.close();
}
const relevant = [...new Set(pageErrors)].filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c9dec import alert checks passed');
process.exit(failures.length ? 1 : 0);
