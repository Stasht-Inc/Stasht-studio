// Chris, 26 Nov 2026 — points 6 + 7, in the real app (everything mocked, nothing leaves this machine):
//  6. A campaign card's count badge is just the number (no "moments"); the campaign page's "Timeline • N" counts its
//     photos + videos + YouTube videos (2 photos + 2 YouTube → 4), on phone and desktop.
//  7. Phone (390×844): the open campaign's cover is full-bleed (no white side border), dark to the very top (black
//     theme-color / page background behind the status bar), and leaving the campaign restores the purple theme-color.
//     Desktop (1280) unchanged: the cover stays in its rounded frame next to the sidebar.
// ENGINE=chromium|webkit CD_BASE=http://localhost:5326 node tests/campaign-detail/ui/c26-count-cover.mjs
import { mkdirSync } from 'fs';
import sharp from 'sharp';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from './cover-fixtures.mjs';

const ENGINE = process.env.ENGINE || 'chromium';
const BASE = process.env.CD_BASE || 'http://localhost:5326';
const OUT = process.env.CD_SHOTS || `/private/tmp/claude-501/campaign-detail-ui/c26-count-cover/${ENGINE}`;
const TAG = process.env.CD_TAG || 'after';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
// A dark-ish photo cover so a white border or a pale band at the top shows up in the pixels.
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#1E3A8A', '#7C2D12', '#065F46'][n % 3]}"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const post = (id, n) => ({
  id, name: `Moment ${n}`, title: `Moment ${n}`, description: '', master_image_link: img(n), image_link: img(n), media_url: img(n),
  capture_date: `2026-10-1${n} 10:00:00`, uploaded_at: `2026-10-1${n} 10:00:00`, parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [],
});
const CAMPAIGN = {
  id: 901, title: 'Fall service event', user_id: 707, slug: 'fall-service', category: { id: 5, name: 'Personal' }, sub_category: null,
  photos: { count: 4 }, // the web API: 2 photos + 2 YouTube videos
  collaborators: [], user: { id: 707, name: 'Main Dealer' }, created_at: '2026-11-09 10:00:00', location: 'Toronto', tags: [],
  min_uploaded_img_date: '2026-11-09', max_uploaded_img_date: '2026-11-09', last_update_img: img(0), share_message: null, published: 0, published_url: null,
};
const YT = (id, after) => ({ id, memory_id: 901, widget_type: 'youtube', after_post_id: after, widget_order: 0, is_visible: true, admin_approval: 1,
  widget_data: { title: 'Walkaround', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', videoId: 'dQw4w9WgXcQ' }, created_at: '2026-11-09 10:00:00' });
const WIDGETS = [YT(31, 11), YT(32, 12), { ...YT(33, 12), is_visible: false }, { ...YT(34, 12), admin_approval: 0 }];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await pw[ENGINE].launch(ENGINE === 'chromium' ? { headless: true, channel: 'chrome' } : { headless: true });

async function open({ width, height }) {
  const phone = width < 768;
  const context = await browser.newContext({
    viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US',
    ...(phone ? { hasTouch: true, isMobile: ENGINE !== 'firefox', deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' } : {}),
  });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('cd-seeded')) return;
    sessionStorage.setItem('cd-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
    localStorage.setItem('pwa-install-dismissed', '1');
  }, [MAIN]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: STUB_STRIPE });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: STUB_GAPI });
      return route.abort('blockedbyclient');
    }
    if (url.pathname.startsWith('/cd-img/')) return route.fulfill({ contentType: 'image/svg+xml', body: svg(Number(url.pathname.match(/(\d+)/)?.[1] ?? 0)) });
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    if (p === '/memories' && m === 'GET') {
      const all = [CAMPAIGN];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: 1 }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Personal', memory_count: 1 }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories/901' && m === 'GET') {
      return route.fulfill({ json: { status: 'success', data: { memory: { ...CAMPAIGN, posts: [post(11, 1), post(12, 2)], linked_memories: [], widgets: WIDGETS, unified_order: null } } } });
    }
    if (p === '/memories/901/widgets' && m === 'GET') return route.fulfill({ json: { success: true, data: WIDGETS } });
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Personal', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  return { context, page };
}

const card = (page) => page.getByText(/^Fall service event/).filter({ visible: true }).first();
async function openCampaign(page) {
  await card(page).waitFor({ state: 'visible', timeout: 40000 });
  await page.waitForTimeout(800);
  await card(page).click();
  await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
}
const themeColor = (page) => page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content')).join(','));
// RGB of a CSS pixel in a screenshot taken at the context's device scale.
async function pixels(buf, points, scale) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  return points.map(([x, y]) => { const i = (Math.round(y * scale) * info.width + Math.round(x * scale)) * info.channels; return [data[i], data[i + 1], data[i + 2]]; });
}
const dark = ([r, g, b]) => r + g + b < 3 * 140;
const visibleText = (page, re) => page.evaluate((src) => {
  const rx = new RegExp(src);
  return [...document.querySelectorAll('span,p,h3,div')].filter((e) => e.getBoundingClientRect().height > 0 && e.children.length === 0 && rx.test(e.textContent || '')).map((e) => e.textContent.trim());
}, re.source);

// ── Phone ──────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log(`[${ENGINE}] phone 390×844`);
{
  const { context, page } = await open({ width: 390, height: 844 });
  await card(page).waitFor({ state: 'visible', timeout: 40000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${TAG}-phone-list.png` });
  const before = await themeColor(page);
  const badge = await page.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.getBoundingClientRect().height > 0 && /^\s*4( moments?)?\s*$/.test(d.textContent || '') && d.className.includes('shadow-md')).map((d) => d.textContent.trim()));
  if (TAG === 'after') expect(badge.length > 0 && badge.every((t) => t === '4'), `phone card badge is the bare number (${JSON.stringify(badge)})`);
  expect(!/moment/i.test(await page.locator('[class*="shadow-md"]').filter({ hasText: /^\s*4/ }).first().innerText().catch(() => '')), 'no "moment" word in the count badge');

  await openCampaign(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const shot = await page.screenshot({ path: `${OUT}/${TAG}-phone-campaign-top.png` });
  const [topLeft, topMid, topRight, leftEdge, rightEdge] = await pixels(shot, [[2, 2], [195, 3], [387, 2], [1, 300], [388, 300]], 2);
  console.log('  pixels', JSON.stringify({ topLeft, topMid, topRight, leftEdge, rightEdge }));
  const theme = await themeColor(page);
  const bodyBg = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor]);
  console.log('  theme-color', before, '→', theme, '| html/body bg', JSON.stringify(bodyBg));
  const coverBox = await page.evaluate(() => { const r = document.querySelector('[data-campaign-cover-phone]')?.getBoundingClientRect() ?? null; return r && { left: r.left, right: r.right, top: r.top }; });
  console.log('  cover box', JSON.stringify(coverBox));
  if (TAG === 'after') {
    expect(dark(topLeft) && dark(topMid) && dark(topRight), 'dark at the very top (no pale band)');
    expect(dark(leftEdge) && dark(rightEdge), 'no white border down the sides of the cover');
    expect(coverBox && Math.abs(coverBox.left) < 0.5 && Math.abs(coverBox.right - 390) < 0.5 && coverBox.top <= 0.5, 'cover spans 0–390 from the top');
    expect(theme.split(',').every((c) => c.toLowerCase() === '#000000'), `theme-color black while the campaign is open (${theme})`);
    expect(bodyBg.some((c) => c === 'rgb(0, 0, 0)'), 'page background behind the status bar is black');
    const tl = await visibleText(page, /^\s*(•\s*)?\d+( moments?)?\s*$/);
    expect(tl.includes('4'), `"Timeline • 4" (2 photos + 2 YouTube; hidden/pending not counted): ${JSON.stringify(tl)}`);
    // Back · Edit Cover · Send stay below the status bar (safe-area padding) and work.
    const back = page.getByRole('button', { name: 'Back', exact: true }).filter({ visible: true }).first();
    const bb = await back.boundingBox();
    expect(bb && bb.y >= 8, `Back sits inside the bar (${bb && Math.round(bb.y)})`);
    await page.evaluate(() => window.scrollTo(0, 1400));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${TAG}-phone-campaign-scrolled.png` });
    // The bottom of the page: no black showing below the content.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(500);
    const end = await page.screenshot({ path: `${OUT}/${TAG}-phone-campaign-end.png` });
    const [endLeft, endMid] = await pixels(end, [[3, 700], [195, 740]], 2);
    expect(!(endLeft[0] < 20 && endLeft[1] < 20 && endLeft[2] < 20) && !(endMid[0] < 20 && endMid[1] < 20 && endMid[2] < 20), `no black below the content at the end (${JSON.stringify([endLeft, endMid])})`);
    await back.click();
    await card(page).waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForTimeout(600);
    const restored = await themeColor(page);
    const bg2 = await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor]);
    expect(restored === before, `theme-color restored on leaving (${restored})`);
    expect(!bg2.includes('rgb(0, 0, 0)'), `page background restored on leaving (${JSON.stringify(bg2)})`);
    await page.screenshot({ path: `${OUT}/${TAG}-phone-back-to-list.png` });
  }
  await context.close();
}

// ── Desktop ────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log(`[${ENGINE}] desktop 1280×800`);
{
  const { context, page } = await open({ width: 1280, height: 800 });
  await card(page).waitFor({ state: 'visible', timeout: 40000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${TAG}-desktop-list.png` });
  if (TAG === 'after') {
    const badge = await page.evaluate(() => [...document.querySelectorAll('div.hidden.md\\:flex.shadow-md')].filter((d) => d.getBoundingClientRect().height > 0).map((d) => d.textContent.trim()));
    expect(badge.includes('4'), `desktop card badge "4" (${JSON.stringify(badge)})`);
  }
  await openCampaign(page);
  await page.screenshot({ path: `${OUT}/${TAG}-desktop-campaign.png` });
  if (TAG === 'after') {
    const tl = await visibleText(page, /^\s*•\s*\d+\s*$/);
    expect(tl.some((t) => /4$/.test(t)), `desktop "Timeline • 4" (${JSON.stringify(tl)})`);
    const theme = await themeColor(page);
    expect(theme === '#6C60FF', `desktop theme-color unchanged (${theme})`);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg !== 'rgb(0, 0, 0)', `desktop page background unchanged (${bg})`);
  }
  await context.close();
}

await browser.close();
if (pageErrors.length) console.log('page errors:', pageErrors.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED` : '\nall passed', `— shots in ${OUT}`);
process.exit(failures.length ? 1 : 0);
