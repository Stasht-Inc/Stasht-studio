// Chris, 9 Dec 2026 (second round): "we cant keep using solid purple everywhere. These are our button colors. This is
// confusing. This should be a opacity of purple." The Context flow builder's Test flow tab: the visitor's answer bubble
// is a purple tint (20%) with white text, not the solid button purple. Real app, every API mocked.
// node tests/leads/ui/c9dec-flow-tint.mjs  (TF_BASE = dev server, default http://localhost:5631; TF_SHOTS = screenshot dir)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.TF_BASE || 'http://localhost:5631';
const OUT = process.env.TF_SHOTS || '/private/tmp/claude-501/c9dec-flow-tint';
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
    if (sessionStorage.getItem('tf-seeded')) return;
    sessionStorage.setItem('tf-seeded', '1');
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
  for (const width of [1440, 390]) {
    const tag = String(width);
    console.log(tag);
    const { context, page, dlg } = await open({ width, height: width < 1024 ? 844 : 900, widgets: [widget(['body.example'])], sources: [READY] });
    const flows = dlg.locator('[data-context-flows]');
    await flows.scrollIntoViewIfNeeded();
    await flows.getByRole('button', { name: /Add/ }).click();
    const testTab = page.getByRole('button', { name: 'Test flow' }).filter({ visible: true }).first();
    await testTab.waitFor({ state: 'visible', timeout: 15000 });
    await testTab.click();
    await page.waitForTimeout(500);
    // The new flow's first step is a Radio buttons question: pick the first choice, then Continue.
    const radio = page.locator('input[name="test-answer"]').first();
    await radio.waitFor({ state: 'visible', timeout: 10000 });
    const label = (await radio.locator('xpath=..').textContent())?.trim();
    await radio.check();
    await page.getByRole('button', { name: /^Continue/ }).filter({ visible: true }).first().click();
    const answer = page.locator('[data-flow-answer]').first();
    await answer.waitFor({ state: 'visible', timeout: 10000 });
    const st = await answer.evaluate((el) => { const c = getComputedStyle(el); return { bg: c.backgroundColor, color: c.color, text: el.textContent }; });
    expect(st.text?.trim() === label, `${tag}: the answer bubble shows the tapped choice (${st.text} / ${label})`);
    expect(/rgba\(108, 96, 255, 0\.2\)/.test(st.bg) || /color\(srgb 0\.42\d* 0\.37\d* 1 \/ 0\.2\)/.test(st.bg) || /oklab|\/ 0\.2\)/.test(st.bg), `${tag}: the answer bubble is a purple tint, not solid purple (${st.bg})`);
    expect(st.bg !== 'rgb(108, 96, 255)', `${tag}: not solid button purple`);
    expect(st.color === 'rgb(255, 255, 255)', `${tag}: white text (${st.color})`);
    if (OUT) await page.screenshot({ path: `${OUT}/test-flow-${tag}.png` });
    await context.close();
  }
  expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall Test flow tint checks passed');
process.exit(failures.length ? 1 : 0);
