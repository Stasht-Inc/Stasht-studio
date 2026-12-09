// Chris, 9 Dec 2026: "why is this pink? it is the KHB Electric account. It has an avatar image, so it should show up."
// Campaign 3232's chosen cover points at a photo whose file is missing from S3, so it failed to load and the cover
// fell back to the plain profile colour. Now a chosen cover that fails shows the account's logo (the brand) instead.
// In the real app with a mocked API: the owner view and the shared (collaborator) view, desktop and phone.
// node tests/leads/ui/c9dec-cover-missing.mjs (dev server: CM_BASE, default http://localhost:5199; CM_SHOTS: screenshot dir)
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import fs from 'node:fs';

const { chromium } = pw;
const BASE = process.env.CM_BASE || 'http://localhost:5199';
const SHOTS = process.env.CM_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const LOGO = 'https://logo.test/khb-logo.png';
const MISSING = 'https://stasht-data.test/images/missing-cover.jpg';
const LOGO_PNG = fs.readFileSync(new URL('./fixtures/cover-logo.png', import.meta.url));
const GOOD_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const OWNER = { id: 4242, name: 'KHB Electric Inc.', email: 'office@khb.test', role: '2', status: 1, is_activated: true, profile_color: '#EC4899' };
const VIEWER = { id: 5151, name: 'Christian', email: 'chris@viewer.test', role: '2', status: 1, is_activated: true, profile_color: '#6C60FF' };
const memory = (cover) => ({
  id: 3232, user_id: 4242, title: 'Hyundai - Retrofit Lights', description: '', last_update_img: cover, is_published: 0,
  category: { id: 1, name: 'Shared', color: '#EF4444' }, sub_category: null,
  user: { id: 4242, name: 'KHB Electric Inc.', email: 'office@khb.test', profile_image: LOGO, profile_color: '#EC4899' },
  posts: [], collaborator: [{ id: 1, user_id: 5151, status: 1, role: 'contributor', user: { id: 5151, email: 'chris@viewer.test', name: 'Christian' } }],
  non_user_collaborators: [], invites: [], linked_memories: [],
});

const failures = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(me, mem, viewport) {
  const pageErrors = [];
  const images = { logo: 0, missing: 0 };
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US' });
  const seed = { stasht_token: 'test-token', stasht_user: JSON.stringify(me), view_type: 'personal', stasht_campaigns_view: 'storeels' };
  await context.addInitScript(([s]) => {
    if (!sessionStorage.getItem('cm-seeded')) {
      sessionStorage.setItem('cm-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }
  }, [seed]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.href === LOGO) { images.logo++; return route.fulfill({ contentType: 'image/png', body: LOGO_PNG }); }
    if (url.href === 'https://stasht-data.test/images/good-cover.png') return route.fulfill({ contentType: 'image/png', body: GOOD_PNG });
    if (url.href === MISSING) { images.missing++; return route.fulfill({ status: 403, contentType: 'application/xml', body: '<Error><Code>AccessDenied</Code></Error>' }); }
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
      const listed = { ...mem, user: { ...mem.user } };
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: [listed], total: 1 }, latest_memories: [listed], sidebar: { categories: { items: [{ id: 1, name: 'Shared', memory_count: 1 }] }, labels: { items: [] } } } } });
    }
    if (p === `/memories/${mem.id}`) return route.fulfill({ json: { status: 'success', data: { memory: mem, linked_memories: [], unified_order: null } } });
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 1, name: 'Shared', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: false, reason: 'not_available', item_count: 0 } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Business', total_storage_used_mb: 1, plan_storage_size_gb: 50 } } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  const card = page.getByText(/^Hyundai - Retrofit Lights/).filter({ visible: true }).first();
  await card.waitFor({ state: 'visible', timeout: 30000 });
  await card.click();
  await page.waitForTimeout(6000);
  return { page, context, pageErrors, images };
}

// Visible <img> elements showing the logo, and visible ones still pointing at the missing file.
const shown = (page) => page.evaluate(([logo, missing]) => {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20 && el.offsetParent !== null; };
  const imgs = [...document.querySelectorAll('img')].filter(vis);
  const logoImgs = imgs.filter((i) => i.currentSrc === logo || i.src === logo);
  const bigLogo = logoImgs.some((i) => { const r = i.getBoundingClientRect(); return r.width >= 80 && i.complete && i.naturalWidth > 0; });
  return { logoImgs: logoImgs.length, bigLogo, missingShown: imgs.filter((i) => i.src === missing && i.naturalWidth > 0).length };
}, [LOGO, MISSING]);

try {
  for (const [who, me] of [['owner', OWNER], ['shared (collaborator)', VIEWER]]) {
    for (const [label, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
      console.log(`\nCover file missing — ${who}, ${label}`);
      const { page, context, pageErrors, images } = await open(me, memory(MISSING), viewport);
      await page.getByText('Hyundai - Retrofit Lights').first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
      const s = await shown(page);
      expect(images.missing > 0, `the chosen cover was requested (${images.missing})`);
      expect(s.bigLogo, `the account logo fills the cover instead of a plain colour (${JSON.stringify(s)})`);
      expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${who.split(' ')[0]}-${label}.png` });
      await context.close();
    }
  }
  console.log('\nCover file present — owner, desktop (unchanged: the chosen cover, not the logo)');
  const GOOD = 'https://stasht-data.test/images/good-cover.png';
  const { page, context } = await open(OWNER, memory(GOOD), { width: 1440, height: 900 });
  const good = await page.evaluate((g) => [...document.querySelectorAll('img')].some((i) => i.src === g && i.naturalWidth > 0 && i.getBoundingClientRect().width >= 80), GOOD);
  expect(good, 'a cover that loads is still shown');
  await context.close();
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASS');
process.exit(failures.length ? 1 : 0);
