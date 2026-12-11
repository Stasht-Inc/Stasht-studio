// Chris, 11 Dec 2026: "How are we tracking the ask us widget? We need that in the report." The Leads Report's "Ask us"
// section: tiles, top products and the split by surface, following the report's scope and From / To; empty state.
// Real app, every API mocked.
// node tests/leads/ui/c11dec-ask-report.mjs  (TF_BASE = dev server, default http://localhost:5632; TF_SHOTS = screenshot dir)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.TF_BASE || 'http://localhost:5632';
const OUT = process.env.TF_SHOTS || '/private/tmp/claude-501/c11dec-ask-report';
mkdirSync(OUT, { recursive: true });

const USER = { id: 650, external_user_id: 950, name: 'Royal Wood', email: 'owner@royalwood.test', role: '3', status: 1, is_activated: true };
const zeroRow = { sends: 4, delivered: 4, failed: 0, unconfirmed: 0, clicked: 2, click_rate: 0.5, viewed: 2, view_rate: 0.5, reached_100: 1, median_depth_pct: 80, replied: 1, reply_rate: 0.25, median_response_seconds: 600, answered_24h: 1, unanswered_24h: 0, said_yes: 0, yes_rate: 0, visited: 0, sold: 0 };
const ASK = {
  success: true,
  widget_count: 2,
  ready: { events: true, leads: true },
  totals: { card_views: 120, taps: 9, tap_rate: 0.075, ask_leads: 3, launcher_leads: 11 },
  products: [
    { id: 71, name: '4x8 White Oak Plywood', views: 64, taps: 5, leads: 2 },
    { id: 72, name: 'Shiplap 1x8 Pine', views: 40, taps: 3, leads: 1 },
    { id: 73, name: 'Walnut Live Edge Slab', views: 16, taps: 1, leads: 0 },
  ],
  surfaces: [
    { surface: 'storeel', views: 30, taps: 2, leads: 1 },
    { surface: 'newsletter', views: 20, taps: 1, leads: 0 },
    { surface: 'site', views: 70, taps: 6, leads: 2 },
    { surface: 'preview', views: 0, taps: 0, leads: 0 },
  ],
};
const EMPTY = { success: true, widget_count: 2, ready: { events: true, leads: true }, totals: { card_views: 0, taps: 0, tap_rate: null, ask_leads: 0, launcher_leads: 0 }, products: [], surfaces: ASK.surfaces.map((s) => ({ ...s, views: 0, taps: 0, leads: 0 })) };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { askCalls: [], reportCalls: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  context.setDefaultTimeout(30000);
  await context.addInitScript(([user]) => {
    try { if (window.top !== window || sessionStorage.getItem('tf-seeded')) return; } catch { return; }
    sessionStorage.setItem('tf-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'rw-token');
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
    if (p === '/storeels/report/ask-us') {
      state.askCalls.push(url.search);
      // Anything from December on is empty: the From date drives the empty state.
      const from = url.searchParams.get('from') || '';
      return route.fulfill({ json: from >= '2026-12-01' ? EMPTY : ASK });
    }
    if (p === '/storeels/report') {
      state.reportCalls.push(url.search);
      return route.fulfill({ json: { success: true, from: '', to: '', group_by: 'rep', rows: [{ key: 950, label: 'Royal Wood', ...zeroRow }], totals: zeroRow } });
    }
    if (p === '/storeels/my-properties') return route.fulfill({ json: { success: true, properties: [{ id: 31, name: 'Royal Wood Mississauga' }] } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_id: 1, plan_name: 'Business', ai_connects: 250, used_token: 0, plan_storage_size_gb: 500, total_storage_used_mb: 12, is_unlimited: false } } } });
    if (p === '/properties' && m === 'GET') return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], owned_count: 0, shared_count: 0, total_count: 0 } } });
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [] } } });
    if (p === '/stripe/subscription') return route.fulfill({ json: { success: true, active_subscriptions: [] } });
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0, active_collaborators: 0 } } } });
    if (p.startsWith('/dashboard')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    if (p === '/products/status') return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${BASE}/leads-report`);
  await page.getByRole('heading', { name: 'Leads Report' }).waitFor({ state: 'visible', timeout: 120000 });
  return { context, page, state, section: page.getByTestId('ask-us-report') };
}

try {
  for (const width of [1440, 390]) {
    const tag = String(width);
    console.log(tag);
    const { context, page, state, section } = await open({ width, height: width < 1024 ? 844 : 900 });
    await section.getByText('4x8 White Oak Plywood').waitFor({ timeout: 20000 });
    await section.scrollIntoViewIfNeeded();

    const text = await section.innerText();
    for (const want of ['Card views', '120', 'Taps', '9 (8%)', 'Ask us leads', 'Chat leads', '11']) expect(text.includes(want), `${tag}: shows "${want}"`);
    expect(await section.getByRole('row').filter({ hasText: 'Shiplap 1x8 Pine' }).innerText().then((t) => /40\s+3\s+1/.test(t)), `${tag}: product row Views · Taps · Leads`);
    for (const s of ['Storeel', 'Newsletter', 'Website']) expect(await section.getByRole('cell', { name: s, exact: true }).count() === 1, `${tag}: surface row ${s}`);
    expect(await section.getByRole('cell', { name: 'Preview', exact: true }).count() === 0, `${tag}: a surface with no activity is hidden`);
    const q = new URLSearchParams(state.askCalls.at(-1));
    expect(q.get('from') && q.get('to') && !q.get('property_id') && !q.get('group_by'), `${tag}: account-wide request with From / To (${state.askCalls.at(-1)})`);
    const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(noHScroll, `${tag}: no sideways page scroll`);
    await section.screenshot({ path: `${OUT}/ask-us-section-${tag}.png` });
    await page.screenshot({ path: `${OUT}/leads-report-${tag}.png`, fullPage: true });

    // Hint on a tile.
    if (width >= 1024) {
      await section.getByRole('button', { name: 'What does this mean?' }).nth(1).hover();
      const tip = page.getByRole('tooltip');
      await tip.first().waitFor({ timeout: 5000 }).catch(() => {});
      expect((await tip.count()) > 0, `${tag}: tile hint shows on hover`);
      await page.screenshot({ path: `${OUT}/ask-us-hint-${tag}.png` });
      await page.mouse.move(0, 0);
    }

    // By Campaign: the Ask us request is not repeated.
    const before = state.askCalls.length;
    await page.getByRole('button', { name: 'By Campaign' }).click();
    await page.waitForTimeout(500);
    expect(state.askCalls.length === before, `${tag}: switching By Campaign doesn't refetch Ask us`);

    // Property scope follows the selector.
    await page.locator('#storeel-report-scope').selectOption('31');
    await page.waitForTimeout(500);
    expect(new URLSearchParams(state.askCalls.at(-1)).get('property_id') === '31', `${tag}: property scope sent (${state.askCalls.at(-1)})`);

    // Empty state for a range with nothing in it.
    await page.locator('input[type="date"]').first().fill('2026-12-05');
    await section.getByText('No Ask us activity in this date range.').waitFor({ timeout: 10000 });
    expect(true, `${tag}: empty state`);
    expect(new URLSearchParams(state.askCalls.at(-1)).get('from') === '2026-12-05', `${tag}: From date sent`);
    await section.screenshot({ path: `${OUT}/ask-us-empty-${tag}.png` });
    await context.close();
  }
  expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall Ask us report checks passed');
process.exit(failures.length ? 1 : 0);
