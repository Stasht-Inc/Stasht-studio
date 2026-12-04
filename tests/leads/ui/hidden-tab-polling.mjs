// Background tabs stop polling (4 Dec 2026): Studio tabs left open all day kept the server's CPU above its AWS
// Lightsail baseline. Mocked API, fake clock. node tests/leads/ui/hidden-tab-polling.mjs (dev server: SL_BASE,
// default http://localhost:5193).
// Visible: the sidebar's Leads count + unread badge and the catalogue watcher keep checking as before.
// Hidden: none of them ask the server. Visible again: each checks straight away.
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.SL_BASE || 'http://localhost:5193';
const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true };
const SOURCE = { host: 'royalwood.test', status: 'active', sync: null, last_sync_at: '2026-12-04T03:00:00Z', last_success_at: '2026-12-04T03:00:00Z', item_count: 5 };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const calls = { unread: 0, count: 0, catalogue: 0 };
const reset = () => { calls.unread = 0; calls.count = 0; calls.catalogue = 0; };

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', locale: 'en-US' });
  await context.addInitScript(([seed]) => {
    if (!sessionStorage.getItem('sl-seeded')) {
      sessionStorage.setItem('sl-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    // Test switch for the tab's visibility.
    let hidden = false;
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    window.__setHidden = (h) => { hidden = h; document.dispatchEvent(new Event('visibilitychange')); };
  }, [{ stasht_token: 'owner-token', stasht_user: OWNER, view_type: 'personal' }]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (!local && !url.pathname.startsWith('/api/react/')) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Business' } } } });
    if (p === '/leads/unread-count') { calls.unread++; return route.fulfill({ json: { total_unread: 2 } }); }
    if (p === '/leads' && req.method() === 'GET') { calls.count++; return route.fulfill({ json: { success: true, data: { total: 42, leads: [] } } }); }
    if (p === '/website-catalogue') { calls.catalogue++; if (process.env.DBG) console.log('  catalogue call at step', globalThis.step, url.search); return route.fulfill({ json: { success: true, data: { available: true, item_count: 5, source: SOURCE } } }); }
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.clock.install();
  await page.goto(`${BASE}/dashboard`);
  await page.waitForLoadState('networkidle');
  await page.clock.runFor(5_000);

  // Visible: 5 minutes.
  reset();
  for (let i = 0; i < 30; i++) await page.clock.runFor(10_000);
  await page.waitForTimeout(300);
  console.log('visible 5 min:', JSON.stringify(calls));
  expect(calls.unread >= 10, `visible: unread badge keeps checking (${calls.unread} in 5 min, ~10 expected)`);
  expect(calls.count >= 4, `visible: Leads count keeps checking (${calls.count} in 5 min, ~5 expected)`);
  expect(calls.catalogue >= 4, `visible: catalogue watcher keeps checking (${calls.catalogue} in 5 min, ~5 expected)`);

  // Hidden: 30 minutes.
  await page.evaluate(() => window.__setHidden(true));
  await page.clock.runFor(2_000);
  await page.waitForTimeout(300);
  reset();
  for (let i = 0; i < 180; i++) { globalThis.step = i; await page.clock.runFor(10_000); }
  await page.waitForTimeout(300);
  console.log('hidden 30 min:', JSON.stringify(calls));
  expect(calls.unread === 0, `hidden: no unread checks (${calls.unread})`);
  expect(calls.count === 0, `hidden: no Leads count checks (${calls.count})`);
  expect(calls.catalogue === 0, `hidden: no catalogue checks (${calls.catalogue})`);

  // Visible again: each checks at once.
  reset();
  await page.evaluate(() => window.__setHidden(false));
  await page.clock.runFor(1_000);
  await page.waitForTimeout(500);
  console.log('visible again:', JSON.stringify(calls));
  expect(calls.unread >= 1, `visible again: unread checked at once (${calls.unread})`);
  expect(calls.count >= 1, `visible again: Leads count checked at once (${calls.count})`);
  expect(calls.catalogue >= 1, `visible again: catalogue checked at once (${calls.catalogue})`);
  const badgeText = await page.locator('body').innerText();
  expect(/42/.test(badgeText), 'sidebar still shows the Leads count (42)');

  expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 3).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASS');
process.exit(failures.length ? 1 : 0);
