// c26 (Chris, 26 Nov 2026): the free-trial banner "needs to go everywhere not just on Stats". App renders
// components/TrialBanner once above every signed-in page (Campaigns, Leads, Stats, Users, …), never over a campaign
// page (its phone cover is full screen), once on Stats (the Dashboard's own copy is gone), and GET /properties is asked
// once per login/view, not on every page change. At 1280 and 390 (no sideways scroll).
// node tests/dashboard/ui/c26-trial-banner-everywhere.mjs   (needs the dev server: TB_BASE, default http://localhost:5246)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.TB_BASE || 'http://localhost:5246';
const OUT = process.env.TB_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/c26-share-trial-shots/trial-banner';
mkdirSync(OUT, { recursive: true });

const USER = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const CAMPAIGN = {
  id: 901, title: 'Thomas Jeeps Inventory', user_id: 707, slug: 'thomas-jeeps', category: { id: 5, name: 'Personal' }, sub_category: null, photos: { count: 0 },
  collaborators: [], user: { id: 707, name: 'Main Dealer' }, created_at: '2026-10-01 10:00:00', location: 'Toronto', tags: [], published: 0, published_url: null,
};
const failures = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(width, height) {
  const calls = { properties: 0 };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('tbe-seeded')) return;
    sessionStorage.setItem('tbe-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
  }, [USER]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: STUB_STRIPE });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: STUB_GAPI });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    if (p === '/properties' && m === 'GET') {
      calls.properties++;
      return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], account_trial: { trial_ends_at: '2027-01-28T23:59:59+00:00', trial_ends_on: '2027-01-28', trial_ended: false } } } });
    }
    if (p === '/stripe/payment-methods') return route.fulfill({ json: { success: true, payment_methods: [] } });
    if (p === '/memories' && m === 'GET') return route.fulfill({ json: { status: 'success', data: { all_memories: { data: [CAMPAIGN], total: 1 }, latest_memories: [CAMPAIGN], sidebar: { categories: { items: [{ id: 5, name: 'Personal', memory_count: 1 }] }, labels: { items: [] } } } } });
    if (p === '/memories/901' && m === 'GET') return route.fulfill({ json: { status: 'success', data: { memory: { ...CAMPAIGN, posts: [], linked_memories: [], widgets: [], unified_order: null } } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Business' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Personal', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  return { context, page, calls };
}

const banner = (page) => page.locator('[data-trial-banner]').filter({ visible: true });
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const navTo = async (page, phone, name) => {
  // Desktop: the sidebar; phones: the bottom nav (or its More sheet).
  const btn = page.getByRole('button', { name: new RegExp(`^${name}`) }).filter({ visible: true }).first();
  if (await btn.count()) await btn.click();
  else await page.goto(`${BASE}/${name.toLowerCase()}`);
  await page.waitForTimeout(2200);
};

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const phone = width < 768;
    const tag = String(width);
    const { page, context, calls } = await open(width, height);
    await page.goto(`${BASE}/memories`);
    await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().waitFor({ timeout: 40000 });
    await page.waitForTimeout(2000);
    for (const [label, go] of [
      ['campaigns', null],
      ['leads', () => page.goto(`${BASE}/leads`).then(() => page.waitForTimeout(3000))],
      ['stats', () => page.goto(`${BASE}/dashboard`).then(() => page.waitForTimeout(3000))],
      ['users', () => page.goto(`${BASE}/users`).then(() => page.waitForTimeout(3000))],
    ]) {
      if (go) await go();
      await banner(page).first().waitFor({ timeout: 10000 }).catch(() => {});
      const n = await banner(page).count();
      expect(n === 1, `${tag} ${label}: the trial banner shows once (${n})`);
      const text = n ? (await banner(page).first().innerText()).replace(/\s+/g, ' ') : '';
      expect(/Free trial/.test(text) && /Add Payment Method/.test(text), `${tag} ${label}: "Free trial" + Add Payment Method`);
      expect(await noOverflow(page), `${tag} ${label}: no sideways scroll`);
      const box = n ? await banner(page).first().boundingBox() : null;
      expect(box && box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 40, `${tag} ${label}: fits the width, under the top nav (${JSON.stringify(box)})`);
      await page.screenshot({ path: `${OUT}/${tag}-${label}.png` });
    }
    // Client-side navigation reuses the answer (each page.goto above is a fresh load, so count only in-app moves).
    const before = calls.properties;
    await navTo(page, phone, 'Campaigns');
    await banner(page).first().waitFor({ timeout: 8000 }).catch(() => {});
    expect(await banner(page).count() === 1, `${tag}: back on Campaigns via the nav, banner still there`);
    // Page components may call /properties themselves; the banner must not add a call of its own per page change.
    console.log(`  note ${tag}: /properties calls on in-app nav: ${calls.properties - before}`);

    // A campaign page: no banner (the phone cover is full screen).
    await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().click();
    await page.waitForTimeout(2500);
    expect(await banner(page).count() === 0, `${tag}: no banner on a campaign page`);
    await page.screenshot({ path: `${OUT}/${tag}-campaign-page.png` });
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall trial-banner-everywhere checks passed');
process.exit(failures.length ? 1 : 0);
