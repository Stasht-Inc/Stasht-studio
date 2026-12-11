// 7 Dec 2026 release (Chris's main + development): Billing opens (its credits state sat in App(), outside
// MainApp, so opening Billing threw a ReferenceError), and the app's "Add credits" handoff (/?sso=CODE) only takes
// the token for the account this browser is already signed in as. Mocked API: nothing leaves this machine.
// node tests/leads/ui/credits-handoff.mjs (dev server: SL_BASE, default http://localhost:5194).
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.SL_BASE || 'http://localhost:5194';
const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true };

const failures = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function run(name, { storedUser, appUserId, path }) {
  console.log(`\n${name}`);
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', locale: 'en-US' });
  const seed = storedUser ? { stasht_token: 'old-token', stasht_user: JSON.stringify(storedUser), view_type: 'personal' } : {};
  await context.addInitScript(([s]) => {
    if (!sessionStorage.getItem('sl-seeded')) {
      sessionStorage.setItem('sl-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }
  }, [seed]);
  let exchanged = 0;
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
    if (p === '/alvin/app-session') { exchanged++; return route.fulfill({ json: { success: true, data: { token: 'app-token', expires_at: '2026-12-14T00:00:00Z', user: { id: appUserId, name: 'App person' } } } }); }
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Business', total_storage_used_mb: 12.5, plan_storage_size_gb: 50, total_payment: 39 } } } });
    if (p === '/ai-credits/purchase-options') return route.fulfill({ json: { success: true, data: { packages: [{ id: 1, credits: 100, price: 10, price_per_credit: 0.1, name: '100 credits' }] } } });
    if (p.startsWith('/ai-credits/usage-history')) return route.fulfill({ json: { success: true, data: { summary: { total_credits_used: 0, by_service: { ai_captions: 0, ai_memory_wizard: 0 } }, usage: [], pagination: { current_page: 1, total_pages: 1, total_records: 0, per_page: 10 } } } });
    if (p === '/ai-credits/balance') return route.fulfill({ json: { success: true, data: { total_credits: 50, monthly_credits: { available: 50, allocation: 100, used_this_month: 50, usage_percentage: 50, next_reset_date: '2027-01-01', days_until_reset: 25 }, addon_credits: { available: 0, total_purchased: 0, breakdown: [] }, plan: { name: 'Business', monthly_allocation: 100 } } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}${path}`);
  await page.waitForTimeout(6000);
  const result = {
    url: new URL(page.url()).pathname,
    token: await page.evaluate(() => localStorage.getItem('stasht_token')),
    credits: await page.locator('h2', { hasText: 'Purchase AI Credits' }).first().isVisible().catch(() => false),
    exchanged,
    pageErrors,
  };
  await context.close();
  return result;
}

try {
  const billing = await run('Billing from the menu URL, signed in', { storedUser: OWNER, path: '/billing' });
  expect(billing.pageErrors.length === 0, `Billing opens with no page error (${billing.pageErrors.slice(0, 2).join(' | ')})`);
  expect(!billing.credits, 'plain /billing does not pop the credits screen');

  const same = await run('App handoff, same account already signed in', { storedUser: OWNER, appUserId: 959, path: '/?sso=abc123' });
  expect(same.exchanged >= 1, `code exchanged (${same.exchanged}; dev StrictMode runs effects twice)`);
  expect(same.token === 'app-token', `token taken (${same.token})`);
  expect(same.credits, 'Billing opens with Purchase AI Credits showing');
  expect(same.pageErrors.length === 0, `no page errors (${same.pageErrors.slice(0, 2).join(' | ')})`);

  const other = await run('App handoff, someone else signed in here', { storedUser: OWNER, appUserId: 1234, path: '/?sso=abc123' });
  expect(other.token === 'old-token', `the other account's token is NOT mixed in (${other.token})`);
  expect(!other.credits, 'no credits screen for the wrong account');

  const none = await run('App handoff, nobody signed in', { storedUser: null, appUserId: 959, path: '/?sso=abc123' });
  expect(none.token === null, `no half sign-in (token only) left behind (${none.token})`);
  expect(none.pageErrors.length === 0, `no page errors (${none.pageErrors.slice(0, 2).join(' | ')})`);
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASS');
process.exit(failures.length ? 1 : 0);
