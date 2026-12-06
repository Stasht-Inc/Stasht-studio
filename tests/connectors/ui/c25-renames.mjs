// Chris 25 Nov 2026 (P6): "Contact Us Widget" is now "Front Desk" and "Website Catalogue" is now "Store Front".
// Connectors page at 1280 and 390: both cards carry the new names (and never the old ones), Manage Front Desk opens the
// widget manager headed "Front Desk", Manage Store Front opens the dialog headed "Store Front".
// node tests/connectors/ui/c25-renames.mjs   (dev server: RN_BASE, default http://127.0.0.1:5525; RN_SHOTS = screenshot dir)
// Every API call is answered here; every non-local request is aborted.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.RN_BASE || 'http://127.0.0.1:5525';
const OUT = process.env.RN_SHOTS || '/private/tmp/c25-renames-shots';
mkdirSync(OUT, { recursive: true });

const USER = { id: 650, external_user_id: 950, name: 'TheBodyPolitik', email: 'owner@bodypolitik.test', role: '3', status: 1, is_activated: true };
const WIDGET = { id: 'w_abcdefghij', name: 'Homepage', status: 'live', agent_name: 'Neo', callout_text: 'Hi', welcome_subtext: null, theme: { primary_color: '#6C60FF', logo_url: null, bubble_position: 'bottom-right' }, allowed_domains: ['body.example'], created_at: '2026-10-01T10:00:00Z', updated_at: '2026-10-01T10:00:00Z', leads_count: 0, installs: [] };
const SOURCE = {
  id: 7, url: 'https://body.example', host: 'body.example', status: 'active', status_reason: null, message: null, warning: null,
  item_count: 42, last_sync_at: '2026-11-24T10:00:00Z', last_success_at: '2026-11-24T10:00:00Z', connected_at: '2026-11-01T10:00:00Z',
  sync_requested: false, sync_now_available_in: 0, can_sync_now: true, can_pause: true, can_resume: false, blocked: null,
  domain: { verified: true, method: 'meta' }, item_limit: 500, sync: null,
};

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('rn-seeded')) return;
    sessionStorage.setItem('rn-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'body-token');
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
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_id: 1, plan_name: 'Business', ai_connects: 250, used_token: 0, plan_storage_size_gb: 500, total_storage_used_mb: 12, is_unlimited: false } } } });
    if (p === '/properties' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], owned_count: 0, shared_count: 0, total_count: 0 } } });
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [] } } });
    if (p === '/stripe/subscription') return route.fulfill({ json: { success: true, active_subscriptions: [] } });
    if (p === '/widgets' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: [WIDGET], team_options: [], business_plan_required: false } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: true, reason: null, item_count: 42, source: SOURCE, scan: null, limits: { item_limit: 500, sync_now_minutes: 15 } } } });
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0, active_collaborators: 0 } } } });
    if (p.startsWith('/dashboard')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    if (p === '/products/status') return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/marketplace`);
  await page.locator('[data-name="Main Nav"]').first().waitFor({ state: 'visible', timeout: 40000 });
  return { context, page };
}

const OLD = /Contact Us Widget|Contact Us widget|Website Catalogue|Website catalogue/;

try {
  for (const [w, h, tag] of [[1280, 900, 'desktop'], [390, 844, 'phone']]) {
    console.log(`Connectors (${tag})`);
    const { page, context } = await open(w, h);
    const desk = page.getByRole('button', { name: 'Manage Front Desk' }).first();
    const store = page.getByRole('button', { name: 'Manage Store Front' }).first();
    await desk.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
    await store.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
    expect(await page.getByText('Front Desk', { exact: true }).filter({ visible: true }).count() > 0, `${tag}: a card titled "Front Desk"`);
    expect(await page.getByText('Store Front', { exact: true }).filter({ visible: true }).count() > 0, `${tag}: a card titled "Store Front"`);
    expect(await desk.count() > 0 && await store.count() > 0, `${tag}: Manage Front Desk + Manage Store Front buttons`);
    const text = await page.locator('body').innerText();
    expect(!OLD.test(text), `${tag}: no old name on the Connectors page`);
    await page.screenshot({ path: `${OUT}/01-connectors-${tag}.png` });

    await desk.click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText('Homepage', { exact: true }).waitFor({ timeout: 15000 }).catch(() => {});
    expect(await dlg.getByRole('heading', { name: 'Front Desk' }).count() === 1, `${tag}: widget manager headed "Front Desk"`);
    expect(!OLD.test(await dlg.innerText()), `${tag}: no old name in the widget manager`);
    await page.screenshot({ path: `${OUT}/02-front-desk-${tag}.png` });
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});

    await store.click();
    const dlg2 = page.getByRole('dialog');
    await dlg2.first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    expect(await dlg2.getByText('Store Front', { exact: true }).count() > 0, `${tag}: catalogue dialog headed "Store Front"`);
    expect(!OLD.test(await dlg2.first().innerText()), `${tag}: no old name in the Store Front dialog`);
    await page.screenshot({ path: `${OUT}/03-store-front-${tag}.png` });
    await context.close();
  }
} finally {
  await browser.close();
}
if (pageErrors.length) console.log('page errors:', [...new Set(pageErrors)].slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
