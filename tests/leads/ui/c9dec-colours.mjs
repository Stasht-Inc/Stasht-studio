// Chris, 9 Dec 2026 — point 3: a campaign with no cover shows the owner's initial on the owner's AVATAR colour
// (profile_color), not the category colour / shared red ("It should be orange"); point 7: on the profile view every
// social link (TikTok, Instagram, LinkedIn, Facebook) is the Website link's colour ("why is instagram red?").
// Mocked API: nothing leaves this machine.
// node tests/leads/ui/c9dec-colours.mjs (dev server: SL_BASE, default http://localhost:5199; SL_SHOTS: screenshot dir)
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import fs from 'node:fs';

const { chromium } = pw;
const BASE = process.env.SL_BASE || 'http://localhost:5199';
const SHOTS = process.env.SL_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const ORANGE = 'rgb(249, 115, 22)'; // #F97316
const PURPLE = 'rgb(108, 96, 255)'; // #6C60FF — the Website link
const OWNER = { id: 4242, name: 'KHB Electric Inc.', email: 'office@khb.test', role: '2', status: 1, is_activated: true, profile_color: '#F97316' };
// GET /memories/{id} carries no profile_color for the owner (web API's show() select) — as in production.
const MEMORY = {
  id: 9001, user_id: 4242, title: 'Panel upgrades', description: '', last_update_img: null, is_published: 0,
  category: { id: 1, name: 'Shared', color: '#EF4444' }, sub_category: null,
  user: { id: 4242, name: 'KHB Electric Inc.', email: 'office@khb.test', profile_image: null },
  posts: [], collaborator: [], non_user_collaborators: [], invites: [], linked_memories: [],
};
const PROFILE = {
  id: 4242, name: 'KHB Electric Inc.', email: 'office@khb.test', phone: '+1 555 0100', website: 'https://khb.test',
  location: 'Calgary, AB', tiktok_url: 'https://www.tiktok.com/@khb', instagram_url: 'https://www.instagram.com/khb',
  linkedin_url: 'https://www.linkedin.com/company/khb', facebook_url: 'https://www.facebook.com/khb', profile_color: '#F97316',
};

const failures = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(path, viewport) {
  const pageErrors = [];
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US' });
  const seed = { stasht_token: 'test-token', stasht_user: JSON.stringify(OWNER), view_type: 'personal', stasht_campaigns_view: 'storeels' };
  await context.addInitScript(([s]) => {
    if (!sessionStorage.getItem('sl-seeded')) {
      sessionStorage.setItem('sl-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }
  }, [seed]);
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
    if (p === '/memories' && req.method() === 'GET') {
      // The campaign list does carry the owner's profile_color (index(): user:id,name,profile_image,profile_color,email).
      const listed = { ...MEMORY, user: { ...MEMORY.user, profile_color: 'F97316' } };
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: [listed], total: 1 }, latest_memories: [listed], sidebar: { categories: { items: [{ id: 1, name: 'Shared', memory_count: 1 }] }, labels: { items: [] } } } } });
    }
    if (p === `/memories/${MEMORY.id}`) return route.fulfill({ json: { status: 'success', data: { memory: MEMORY, linked_memories: [], unified_order: null } } });
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 1, name: 'Shared', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: false, reason: 'not_available', item_count: 0 } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p === '/user/profile') return route.fulfill({ json: { success: true, data: { user: PROFILE } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Business', total_storage_used_mb: 1, plan_storage_size_gb: 50 } } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}${path}`);
  await page.waitForTimeout(7000);
  return { page, context, pageErrors };
}

// The visible "K" initial on the cover, and the background behind it.
const coverInitial = (page) => page.evaluate(() => {
  const spans = [...document.querySelectorAll('span.text-6xl')].filter((el) => el.textContent?.trim() === 'K' && el.offsetParent !== null);
  const el = spans[0];
  if (!el) return null;
  return { bg: getComputedStyle(el.parentElement).backgroundColor, count: spans.length };
});

try {
  for (const [label, viewport, shot] of [['desktop', { width: 1440, height: 900 }, 'campaign-desktop.png'], ['phone', { width: 390, height: 844 }, 'campaign-phone.png']]) {
    console.log(`\nCampaign with no cover (${label})`);
    const { page, context, pageErrors } = await open('/memories', viewport);
    const card = page.getByText(/^Panel upgrades/).filter({ visible: true }).first();
    await card.waitFor({ state: 'visible', timeout: 30000 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/grid-${label}.png` });
    await card.click();
    await page.waitForTimeout(4000);
    const cover = await coverInitial(page);
    expect(!!cover, `the initial cover shows (${JSON.stringify(cover)})`);
    expect(cover?.bg === ORANGE, `its background is the avatar's orange, not the category / shared red (${cover?.bg})`);
    expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${shot}` });
    await context.close();
  }

  console.log('\nProfile view links');
  const { page, context, pageErrors } = await open('/', { width: 1440, height: 1100 });
  // Header: KHB Electric Inc. ▾ → Settings (the profile view with the social links).
  await page.locator('[data-name="Dropdown"] > *').filter({ visible: true }).first().click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Settings', exact: true }).filter({ visible: true }).first().click();
  await page.getByText('Instagram:').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const links = await page.evaluate(() => Object.fromEntries(
    ['khb.test', 'tiktok.com', 'instagram.com', 'linkedin.com', 'facebook.com'].map((host) => {
      const a = [...document.querySelectorAll('a[href]')].find((x) => x.getAttribute('href')?.includes(host) && x.textContent?.includes(host));
      return [host, a ? getComputedStyle(a).color : null];
    }),
  ));
  expect(links['khb.test'] === PURPLE, `Website link is Studio purple (${links['khb.test']})`);
  for (const host of ['tiktok.com', 'instagram.com', 'linkedin.com', 'facebook.com']) {
    expect(links[host] === links['khb.test'], `${host} link matches the Website link (${links[host]})`);
  }
  const igIcon = await page.evaluate(() => document.querySelector('path[stroke="#E4405F"]') !== null);
  expect(igIcon, 'the Instagram brand icon keeps its brand colour');
  expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
  if (SHOTS) {
    const card = page.locator('text=Instagram:').first();
    await card.scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: `${SHOTS}/profile-links.png` });
  }
  await context.close();
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASS');
process.exit(failures.length ? 1 : 0);
