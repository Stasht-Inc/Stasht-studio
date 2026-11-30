// Chris, 30 Nov 2026: "again with this purple outline when you add a button...." (a just-added Button widget drew a
// thick purple rounded outline in the campaign timeline: CTAWidgetCard's "active item" border; a new Button lands in the
// timeline's active band, so it always had it). In the real app (Campaigns → campaign page), every API mocked, at 1280
// and 390:
//  - "+" after Moment 1 → Call to Action → "Book Now" → Add: the card shows, is the timeline's active item
//    (data-active="true"), and has the plain 1px gray border of the other cards, never the purple one.
//  - Scrolled into the active band again (and, on desktop, its left timeline entry clicked): still no purple border.
//  - Its ⋮ (phone card / desktop timeline entry) still opens with Edit and Delete.
// node tests/campaign-detail/ui/c30-button-no-outline.mjs  (CD_BASE = the dev server, default http://localhost:5361;
//   CD_SHOTS = screenshot dir; CD_SHOT_TAG = a word in the screenshot names, e.g. "before" / "after")
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from './cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://localhost:5361';
const OUT = process.env.CD_SHOTS || '/private/tmp/claude-501/campaign-detail-ui/c30-button-no-outline';
const SHOT = process.env.CD_SHOT_TAG || 'after';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#6C60FF', '#F59E0B', '#10B981'][n % 3]}"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const post = (id, n) => ({
  id, name: `Moment ${n}`, title: `Moment ${n}`, description: '', master_image_link: img(n), image_link: img(n), media_url: img(n),
  capture_date: `2026-10-1${n} 10:00:00`, uploaded_at: `2026-10-1${n} 10:00:00`, parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [],
});
const CAMPAIGN = {
  id: 901, title: 'Fall Promo', user_id: 707, published: 1, slug: 'fall-promo', category: { id: 5, name: 'Campaigns' }, sub_category: null, photos: { count: 3 },
  collaborators: [], user: { id: 707, name: 'Main Dealer' }, created_at: '2026-10-01 10:00:00', location: 'Toronto, ON', tags: ['fall'],
  min_uploaded_img_date: '2026-10-01', max_uploaded_img_date: '2026-10-01', last_update_img: null,
};
const PURPLE = 'rgb(108, 96, 255)';

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { widgets: [], widgetPosts: [], nextWidget: 8000 };
  const posts = [post(11, 1), post(12, 2), post(13, 3)];
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('cd-seeded')) return;
    sessionStorage.setItem('cd-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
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
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
    if (p === '/memories' && m === 'GET') {
      const all = [CAMPAIGN];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: all.length }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Campaigns', memory_count: all.length }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories/901' && m === 'GET') {
      return route.fulfill({ json: { status: 'success', data: { memory: { ...CAMPAIGN, posts, widgets: [], photos: { count: posts.length } }, linked_memories: [], unified_order: null } } });
    }
    if (p === '/memories/901/widgets' && m === 'GET') return route.fulfill({ json: { success: true, data: state.widgets } });
    if (p === '/memories/901/widgets' && m === 'POST') {
      const w = { id: state.nextWidget++, widget_type: body.widget_type, after_post_id: body.after_post_id, widget_order: body.widget_order ?? 0, widget_data: body.widget_data, admin_approval: 1, is_visible: true, created_at: '2026-11-30 10:00:00' };
      state.widgets.push(w);
      state.widgetPosts.push(body);
      return route.fulfill({ json: { success: true, data: w } });
    }
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Campaigns', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: false, reason: 'not_available', item_count: 0 } } });
    if (p === '/cars' && m === 'GET') return route.fulfill({ json: { success: true, data: { cars: [], pagination: { last_page: 1 }, filters: {} } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  return { context, page, state };
}

async function openCampaign(page) {
  const card = page.getByText(/^Fall Promo/).filter({ visible: true }).first();
  await card.waitFor({ state: 'visible', timeout: 60000 });
  await page.waitForTimeout(800);
  await card.click();
  await page.waitForTimeout(2500);
}

const borderOf = (loc) => loc.evaluate((el) => {
  const s = getComputedStyle(el);
  return { width: s.borderTopWidth, color: s.borderTopColor, left: s.borderLeftColor, outline: s.outlineStyle === 'none' ? 'none' : `${s.outlineWidth} ${s.outlineColor}`, shadow: s.boxShadow, active: el.getAttribute('data-active') };
}).catch(() => null);
const plain = (b) => !!b && b.width === '1px' && b.color !== PURPLE && b.left !== PURPLE && b.outline === 'none' && !b.shadow.includes(PURPLE);

// Put the card in the timeline's active band (20–40% down its scroll area), as after adding it.
async function intoActiveBand(page, card) {
  await card.evaluate((el) => {
    let sc = el.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    const top = sc ? sc.getBoundingClientRect().top : 0;
    const h = sc ? sc.clientHeight : window.innerHeight;
    const delta = el.getBoundingClientRect().top - (top + h * 0.25);
    if (sc) sc.scrollBy(0, delta); else window.scrollBy(0, delta);
  });
  await page.waitForTimeout(900);
}

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);
    const desk = width >= 1024;
    const phone = !desk; // below lg: the phone timeline, its cards with their own ⋮
    const { page, context, state } = await open({ width, height });
    await openCampaign(page);

    // "+" after Moment 1 → Call to Action (phones: the phone "+"; tablet and desktop: the timeline "+" and its chooser).
    const phonePlus = page.locator('[data-testid="phone-add-plus"][data-after-post-id="11"][data-after-widget-id=""]').filter({ visible: true }).first();
    if (await phonePlus.count()) {
      await phonePlus.scrollIntoViewIfNeeded().catch(() => {});
      await phonePlus.locator('button').first().click();
      await page.waitForTimeout(500);
      await page.locator('button, [role="menuitem"]').filter({ hasText: /^Call to Action/ }).filter({ visible: true }).first().click();
    } else {
      const plus = page.locator('[data-testid="timeline-add-plus"][data-after-post-id="11"][data-after-widget-id=""]').filter({ visible: true }).first();
      await plus.scrollIntoViewIfNeeded().catch(() => {});
      await plus.getByRole('button', { name: 'Add Widget' }).click();
      await page.getByTestId('add-widget-chooser').getByRole('menuitem', { name: /^Call to Action/ }).filter({ visible: true }).first().click();
    }
    await page.waitForTimeout(700);
    const dialog = page.getByRole('dialog').filter({ has: page.getByPlaceholder('e.g. Book Now') });
    await dialog.waitFor({ timeout: 8000 }).catch(() => {});
    await dialog.getByPlaceholder('e.g. Book Now').fill('Book Now');
    await dialog.getByPlaceholder('https://example.com').fill('https://example.com/book');
    await dialog.getByRole('button', { name: 'Add Call to Action' }).click();
    await page.waitForTimeout(1800);
    expect(state.widgetPosts.length === 1 && state.widgetPosts[0].widget_type === 'cta' && String(state.widgetPosts[0].after_post_id) === '11', `${tag}: the Button was added after Moment 1 (${JSON.stringify(state.widgetPosts.map((b) => [b.widget_type, b.after_post_id]))})`);

    const card = page.locator('[data-cta-widget-id="8000"]').filter({ visible: true }).first();
    await card.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
    expect(await card.isVisible().catch(() => false) && ((await card.textContent()) ?? '').includes('Book Now'), `${tag}: the added "Book Now" card shows in the timeline`);
    await card.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(600);
    let b = await borderOf(card);
    expect(plain(b), `${tag}: just added, no purple border (${JSON.stringify(b)})`);

    await intoActiveBand(page, card);
    b = await borderOf(card);
    // Desktop: the scroll-spy marks it the active item (the state that drew the outline). Below lg the cards aren't
    // observed, but they take the same isActive: the outline is gone from the card itself, so neither can draw it.
    if (desk) expect(b?.active === 'true', `${tag}: in the active band it is the timeline's active item (data-active ${b?.active})`);
    expect(plain(b), `${tag}: …and still no purple border (${JSON.stringify(b)})`);
    await page.screenshot({ path: `${OUT}/${tag}-button-${SHOT}.png` });

    if (!phone) {
      // Its left timeline entry picked: still plain; the entry's ⋮ keeps Edit / Delete.
      const entry = page.locator('[data-testid="sidebar-slot"] > div').filter({ hasText: 'Call to Action' }).filter({ visible: true }).first();
      await entry.click().catch(() => {});
      await page.waitForTimeout(1200);
      b = await borderOf(card);
      expect(plain(b), `${tag}: its timeline entry picked, no purple border (${JSON.stringify(b)})`);
      await entry.locator('[aria-haspopup="dialog"]').first().click();
    } else {
      await card.locator('[aria-haspopup="dialog"]').first().click();
    }
    await page.waitForTimeout(400);
    const menu = page.locator('[data-radix-popper-content-wrapper]').filter({ visible: true }).last();
    const items = (await menu.innerText().catch(() => '')).split('\n').map((s) => s.trim()).filter(Boolean);
    expect(items.includes('Edit') && items.includes('Delete'), `${tag}: the ⋮ menu still opens with Edit and Delete (${items.join(', ')})`);
    await page.keyboard.press('Escape');
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c30 button-no-outline checks passed');
process.exit(failures.length ? 1 : 0);
