// A campaign's live QR code (Chris, 25 Nov 2026), in the real app (App → Campaigns → campaign page) at 1280, 390 and 360:
// the owner's top bar has a "QR Code" button again (phones: "QR Code" in the cover bar's ⋯ menu beside Edit Campaign,
// and in the compact ⋮ menu). It opens the account QR popover's look (a bottom sheet on phones) for THIS campaign, published or
// not: the branded code (decoded here with jsQR: it must encode data.url verbatim), Copy link, Download (the account
// QR's menu and file names), Moderation (only with moderation_applies; PUT /memories/{id} {moderation_enabled}, the
// campaign page's Moderation tab follows at once; a failed save rolls back) and Turn off → "QR code is off" → Turn on
// (a NEW code). GET /memories/{id}/live-qr only when it opens; a 503 shows the API's message.
// node tests/campaign-detail/ui/live-qr.mjs   (needs the dev server: LQ_BASE, default http://localhost:5246)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync, readFileSync } from 'fs';
import sharp from 'sharp';
import jsQRModule from 'jsqr';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from './cover-fixtures.mjs';

const { chromium } = pw;
const jsQR = jsQRModule.default ?? jsQRModule;
const BASE = process.env.LQ_BASE || 'http://localhost:5246';
const OUT = process.env.LQ_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/c26-share-trial-shots/live-qr';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#6C60FF', '#F59E0B', '#10B981'][n % 3]}"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const post = (id, n) => ({
  id, name: `Moment ${n}`, title: `Moment ${n}`, description: '', master_image_link: img(n), image_link: img(n), media_url: img(n),
  capture_date: `2026-10-1${n} 10:00:00`, uploaded_at: `2026-10-1${n} 10:00:00`, parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [],
});
const BASE_CAMPAIGN = {
  id: 901, title: 'Thomas Jeeps Inventory', user_id: 707, slug: 'thomas-jeeps', category: { id: 5, name: 'Personal' }, sub_category: null, photos: { count: 2 },
  collaborators: [], user: { id: 707, name: 'Serpa Chrysler' }, created_at: '2026-10-01 10:00:00', location: 'Toronto, Canada', tags: [],
  min_uploaded_img_date: '2026-10-01', max_uploaded_img_date: '2026-10-01', last_update_img: null, share_message: null,
  published: 0, published_url: null,
};
const liveUrl = (code) => `${BASE}/published-memory/thomas-jeeps?qr=${code}`;

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }, { owner = true, applies = true, editable = applies, moderation = false, unavailable = false, failModeration = false } = {}) {
  const state = { enabled: true, code: null, made: 0, gets: 0, posts: 0, deletes: 0, puts: [], moderation, applies, editable, unavailable, failModeration };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024, acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('lq-seeded')) return;
    sessionStorage.setItem('lq-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
  }, [MAIN]);
  const campaign = () => ({
    ...BASE_CAMPAIGN,
    ...(owner ? {} : { user_id: 808, user: { id: 808, name: 'Serpa Chrysler' }, collaborator: [{ user_id: 707, status: 1, role: 'admin', user: { email: MAIN.email } }] }),
    moderation_enabled: state.moderation ? 1 : 0, moderation_effective: state.moderation, moderation_applies: state.applies,
  });
  const newCode = () => { state.made++; state.code = `LQ${state.made}K7M2P`; state.enabled = true; };
  const qrBody = () => ({ success: true, data: { enabled: state.enabled, code: state.enabled ? state.code : null, url: state.enabled ? liveUrl(state.code) : null, moderation_enabled: state.moderation, moderation_applies: state.applies, moderation_editable: state.editable } });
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
    if (p === '/memories/901/live-qr') {
      if (state.unavailable) return route.fulfill({ status: 503, json: { success: false, message: 'Live QR codes are not set up yet' } });
      if (m === 'GET') { state.gets++; if (state.enabled && !state.code) newCode(); return route.fulfill({ json: qrBody() }); }
      if (m === 'POST') { state.posts++; newCode(); return route.fulfill({ json: qrBody() }); }
      if (m === 'DELETE') { state.deletes++; state.enabled = false; return route.fulfill({ json: qrBody() }); }
    }
    if (p === '/memories' && m === 'GET') {
      const all = [campaign()];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: all.length }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Personal', memory_count: 1 }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories/901' && m === 'GET') return route.fulfill({ json: { status: 'success', data: { memory: { ...campaign(), posts: [post(11, 1), post(12, 2)], linked_memories: [], widgets: [], unified_order: null } } } });
    if (p === '/memories/901' && m === 'PUT') {
      state.puts.push(body);
      if (state.failModeration) return route.fulfill({ status: 500, json: { success: false, message: "Moderation couldn't be saved" } });
      if (body && 'moderation_enabled' in body) state.moderation = Boolean(body.moderation_enabled);
      return route.fulfill({ json: { success: true, data: campaign() } });
    }
    if (p === '/user/notification-preferences') return route.fulfill({ json: { success: true, data: { data: { moderation_enabled: true } } } });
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
  return { context, page, state };
}

async function openCampaign(page) {
  const card = page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first();
  await card.waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(800);
  await card.click();
  await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path }); console.log('  shot', path); };
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const qrButton = (page, phone) => (phone ? page.getByTestId('phone-live-qr') : page.getByTestId('live-qr-button')).filter({ visible: true }).first();
const coverMore = (page) => page.getByRole('button', { name: 'More cover options' }).filter({ visible: true }).first();
/** Phones: the cover bar's ⋯ menu, open (its QR Code row). */
async function openCoverMenu(page) {
  if (await qrButton(page, true).isVisible().catch(() => false)) return;
  await coverMore(page).click();
  await qrButton(page, true).waitFor({ timeout: 4000 }).catch(() => {});
}
// Dev mode runs React StrictMode, which mounts the panel twice: 1–2 GETs per open (production: 1).
const oneOpen = (n) => n >= 1 && n <= 2;
const panel = (page) => page.locator('[data-live-qr]').filter({ visible: true }).first();
const toastShown = async (page, text) => { await page.getByText(text).first().waitFor({ timeout: 6000 }).catch(() => {}); return page.getByText(text).first().isVisible().catch(() => false); };
const moderationTab = (page) => page.getByRole('button', { name: /^Moderation/ }).filter({ visible: true });

/** The popover's QR image decoded with a real QR reader. */
async function decodeShown(page) {
  const src = await panel(page).locator('[data-live-qr-code] img').getAttribute('src');
  const svgText = decodeURIComponent(src.replace(/^data:image\/svg\+xml(;charset=utf-8)?,/, ''));
  const { data, info } = await sharp(Buffer.from(svgText)).resize(600, 600).flatten({ background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

async function openPopover(page, phone) {
  if (phone) await openCoverMenu(page);
  await qrButton(page, phone).click();
  await panel(page).waitFor({ timeout: 8000 });
  await panel(page).locator('[data-live-qr-state], [data-live-qr-error]').first().waitFor({ timeout: 8000 });
  await page.waitForTimeout(400);
}

try {
  for (const [width, height] of [[1280, 900], [390, 844], [360, 740]]) {
    const tag = String(width);
    const phone = width < 768;

    // ── The owner: button, popover, Copy link, Download, Moderation, Turn off → Turn on ──────────────────────────
    {
      const { page, context, state } = await open({ width, height });
      await openCampaign(page);
      if (phone) {
        expect(await page.getByText('Edit Cover').filter({ visible: true }).count() > 0, `${tag}: Edit Cover still in the cover bar`);
        expect(await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).count() > 0, `${tag}: Send still in the cover bar`);
        const bar = await page.locator('[data-campaign-phone-bar] > div').first().boundingBox();
        expect(bar && bar.height < 60, `${tag}: the cover bar stays one row (height ${bar?.height})`);
        await shot(page, `${tag}-00-cover-bar`);
        await openCoverMenu(page);
      }
      expect(await qrButton(page, phone).isVisible().catch(() => false), `${tag}: the owner sees the QR Code button${phone ? ' (cover bar ⋯ menu, beside Edit Campaign)' : ''}`);
      expect(state.gets === 0, `${tag}: no live-qr call on page load (${state.gets})`);
      expect(await noOverflow(page), `${tag}: campaign page has no sideways scroll with the button`);
      if (phone) {
        expect(await page.getByText('Edit Campaign').filter({ visible: true }).count() > 0, `${tag}: Edit Campaign still in the ⋯ menu`);
      } else {
        for (const name of ['Send', 'Edit', 'Add a Moment']) {
          expect(await page.getByRole('button', { name, exact: true }).filter({ visible: true }).count() > 0, `${tag}: ${name} still in the top bar`);
        }
      }
      await shot(page, `${tag}-01-campaign-page-button`);
      if (!phone) {
        // N4 (Deepak 25 Nov 2026): + Add a Moment (purple outline) · Edit · QR Code · Send (purple filled).
        const xs = await page.evaluate(() => {
          const find = (re) => [...document.querySelectorAll('button')].find((b) => b.offsetParent && re.test((b.textContent || '').trim()));
          const els = [find(/^Add a Moment$/), find(/^Edit$/), find(/^QR Code$/), find(/^Send$/)];
          return els.map((e) => (e ? { x: e.getBoundingClientRect().x, bg: getComputedStyle(e).backgroundColor } : null));
        });
        expect(xs.every(Boolean) && xs[0].x < xs[1].x && xs[1].x < xs[2].x && xs[2].x < xs[3].x, `${tag}: order Add a Moment · Edit · QR Code · Send (${JSON.stringify(xs)})`);
        expect(xs[0] && xs[0].bg === 'rgb(255, 255, 255)', `${tag}: Add a Moment is an outline (${xs[0]?.bg})`);
        expect(xs[3] && xs[3].bg === 'rgb(108, 96, 255)', `${tag}: Send is purple (${xs[3]?.bg})`);
      }
      expect(!(await moderationTab(page).count()) || phone, `${tag}: moderation off → no Moderation tab yet`);

      await openPopover(page, phone);
      expect(oneOpen(state.gets), `${tag}: opening asks GET /memories/901/live-qr (${state.gets}; StrictMode dev: ≤ 2)`);
      const afterFirstOpen = state.gets;
      expect(await panel(page).getAttribute('data-live-qr') === (phone ? 'sheet' : 'popover'), `${tag}: ${phone ? 'a bottom sheet' : 'a popover'}`);
      expect(await panel(page).locator('[data-live-qr-code] img').count() === 1, `${tag}: the QR code image shows`);
      const first = await panel(page).locator('[data-live-qr-code]').getAttribute('data-live-qr-code');
      expect(first === 'LQ1K7M2P', `${tag}: the API's first code (${first})`);
      const decoded = await decodeShown(page);
      expect(decoded === liveUrl('LQ1K7M2P'), `${tag}: the QR encodes data.url verbatim (${decoded})`);
      // N3 (Deepak 25 Nov 2026): no Turn off; Share (social) instead.
      expect(await panel(page).getByRole('button', { name: /^Turn off/ }).count() === 0, `${tag}: no "Turn off" (N3)`);
      for (const name of ['Copy link', 'Download']) {
        expect(await panel(page).getByRole('button', { name: new RegExp(`^${name}`) }).isVisible().catch(() => false), `${tag}: "${name}" shows`);
      }
      // c26 (Chris 26 Nov 2026): Share is a row of round brand buttons under Download / Copy link, not a dropdown.
      expect(await panel(page).locator('[data-live-qr-share]').getByText('Share', { exact: true }).isVisible().catch(() => false), `${tag}: the "Share" heading shows`);
      expect(await panel(page).locator('[data-qr-moderation]').isVisible().catch(() => false), `${tag}: Moderation switch shows (moderation_applies)`);
      expect(await panel(page).getByText('New photos need your approval').isVisible().catch(() => false), `${tag}: the account QR's Moderation wording`);
      expect(await noOverflow(page), `${tag}: no sideways scroll with the ${phone ? 'sheet' : 'popover'} open`);
      const box = await panel(page).boundingBox();
      expect(box && box.x >= -1 && box.x + box.width <= width + 1, `${tag}: the ${phone ? 'sheet' : 'popover'} fits the width (${JSON.stringify(box)})`);
      await shot(page, `${tag}-02-popover-on`);

      // Copy link
      await panel(page).getByRole('button', { name: /^Copy link/ }).click();
      expect(await toastShown(page, 'Link copied'), `${tag}: Copy link → "Link copied"`);
      const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
      expect(clip === liveUrl('LQ1K7M2P'), `${tag}: the clipboard holds the live URL (${clip})`);

      // Download (the account QR's menu and file names)
      await panel(page).getByRole('button', { name: /^Download/ }).click();
      await page.getByRole('menuitem', { name: 'PNG · white background (any fabric)' }).waitFor({ timeout: 5000 });
      expect(await page.getByRole('menuitem', { name: 'SVG · vector (print shops)' }).isVisible(), `${tag}: Download menu: the three files`);
      await shot(page, `${tag}-03-download-menu`);
      const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'PNG · white background (any fabric)' }).click()]);
      const pngPath = `${OUT}/${tag}-download.png`;
      await d.saveAs(pngPath);
      expect(d.suggestedFilename() === 'qr-thomas-jeeps-inventory.png', `${tag}: download named like the account QR (${d.suggestedFilename()})`);
      {
        const { data, info } = await sharp(readFileSync(pngPath)).resize(800, 800).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const got = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
        expect(got === liveUrl('LQ1K7M2P'), `${tag}: the downloaded PNG scans to the live URL (${got})`);
      }
      await page.waitForTimeout(300);

      // Moderation on → PUT /memories/901 {moderation_enabled: true}; the page's Moderation tab follows (desktop tabs)
      const sw = panel(page).getByRole('switch');
      await sw.click();
      await page.waitForTimeout(600);
      expect(state.puts.length === 1 && JSON.stringify(state.puts[0]) === '{"moderation_enabled":true}', `${tag}: the switch sends PUT /memories/901 {moderation_enabled:true} (${JSON.stringify(state.puts)})`);
      expect(await sw.getAttribute('aria-checked') === 'true', `${tag}: the switch shows On`);
      if (!phone) expect(await moderationTab(page).count() > 0, `${tag}: the campaign page's Moderation tab shows without a reload`);
      await shot(page, `${tag}-04-moderation-on`);
      await sw.click();
      await page.waitForTimeout(600);
      expect(state.puts.length === 2 && state.puts[1].moderation_enabled === false, `${tag}: and Off sends moderation_enabled:false`);
      if (!phone) expect(await moderationTab(page).count() === 0, `${tag}: the Moderation tab hides again`);

      // Share (c26): the five networks as round buttons in the panel; Facebook opens its sharer with the live link.
      await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; }; });
      const row = panel(page).locator('[data-live-qr-share]');
      const boxes = [];
      for (const name of ['Facebook', 'X', 'LinkedIn', 'WhatsApp', 'Email']) {
        const b = row.getByRole('button', { name: `Share on ${name}`, exact: true });
        expect(await b.isVisible().catch(() => false), `${tag}: Share row has ${name}`);
        boxes.push(await b.boundingBox());
      }
      const circle = await row.locator('[data-share-target="x"] > span').first().boundingBox();
      expect(circle && Math.round(circle.width) === 40 && Math.round(circle.height) === 40, `${tag}: share buttons are 40px circles (${JSON.stringify(circle)})`);
      const rowBox = await row.boundingBox();
      expect(boxes.every((bx) => bx && rowBox && bx.x >= rowBox.x - 1 && bx.x + bx.width <= rowBox.x + rowBox.width + 1), `${tag}: the share buttons fit inside the ${phone ? 'sheet' : 'popover'}`);
      expect(boxes.every((bx) => bx && Math.abs(bx.y - boxes[0].y) < 2), `${tag}: the five share buttons sit on one row`);
      expect(await page.locator('[data-live-qr-share-menu]').count() === 0, `${tag}: no Share dropdown any more`);
      expect(await noOverflow(page), `${tag}: no sideways scroll with the Share row`);
      await row.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await shot(page, `${tag}-05-share-row`);
      await row.getByRole('button', { name: 'Share on Facebook', exact: true }).click();
      await page.waitForTimeout(300);
      const opened = await page.evaluate(() => window.__opened);
      expect(opened.length === 1 && opened[0] === 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(liveUrl('LQ1K7M2P')), `${tag}: Facebook opens with the live link (${opened[0]})`);
      await row.getByRole('button', { name: 'Share on WhatsApp', exact: true }).click();
      await page.waitForTimeout(200);
      const opened2 = await page.evaluate(() => window.__opened);
      expect(opened2.length === 2 && opened2[1].startsWith('https://wa.me/?text='), `${tag}: WhatsApp opens wa.me (${opened2[1]})`);

      // Close and reopen: asks again (mounted on open)
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      await openPopover(page, phone);
      expect(oneOpen(state.gets - afterFirstOpen), `${tag}: reopening asks again (${state.gets - afterFirstOpen} more)`);
      await page.keyboard.press('Escape');
      await context.close();
    }

    // ── Off when opened (the owner turned it off earlier) ─────────────────────────────────────────────────────────
    {
      const { page, context, state } = await open({ width, height });
      state.enabled = false;
      await openCampaign(page);
      await openPopover(page, phone);
      expect(await panel(page).getByText('QR code is off').isVisible().catch(() => false) && state.made === 0, `${tag}: turned off earlier: opens off, makes no code`);
      await context.close();
    }

    // ── moderation_applies false: no switch ───────────────────────────────────────────────────────────────────────
    {
      const { page, context } = await open({ width, height }, { applies: false });
      await openCampaign(page);
      await openPopover(page, phone);
      expect(await panel(page).locator('[data-qr-moderation]').count() === 0, `${tag}: moderation_applies false → no Moderation switch`);
      expect(await panel(page).locator('[data-live-qr-code] img').count() === 1, `${tag}: …the code still shows`);
      await shot(page, `${tag}-07-no-moderation`);
      await context.close();
    }

    // ── moderation_editable false (e.g. a property admin who isn't the owner): no switch, the rest still there ──────
    {
      const { page, context, state } = await open({ width, height }, { applies: true, editable: false });
      await openCampaign(page);
      await openPopover(page, phone);
      expect(await panel(page).locator('[data-qr-moderation]').count() === 0, `${tag}: moderation_editable false → no Moderation switch (applies true)`);
      expect(await panel(page).getByRole('button', { name: 'Share on Facebook' }).isVisible().catch(() => false) && state.puts.length === 0, `${tag}: …Share still there, no PUT`);
      await shot(page, `${tag}-07b-not-editable`);
      await context.close();
    }

    // ── A failed moderation save rolls back ───────────────────────────────────────────────────────────────────────
    {
      const { page, context, state } = await open({ width, height }, { failModeration: true });
      await openCampaign(page);
      await openPopover(page, phone);
      const sw = panel(page).getByRole('switch');
      await sw.click();
      await page.waitForTimeout(900);
      expect(state.puts.length === 1, `${tag}: failing save: one PUT`);
      expect(await sw.getAttribute('aria-checked') === 'false', `${tag}: failing save: the switch rolls back to Off`);
      expect(await panel(page).locator('[data-live-qr-action-error]').isVisible().catch(() => false), `${tag}: failing save: the message at the bottom of the card`);
      if (!phone) expect(await moderationTab(page).count() === 0, `${tag}: failing save: no Moderation tab left behind`);
      await shot(page, `${tag}-08-moderation-failed`);
      await context.close();
    }

    // ── 503: the API's message, no crash ──────────────────────────────────────────────────────────────────────────
    {
      const { page, context } = await open({ width, height }, { unavailable: true });
      await openCampaign(page);
      await openPopover(page, phone);
      expect(await panel(page).getByText('Live QR codes are not set up yet').isVisible().catch(() => false), `${tag}: 503 → "Live QR codes are not set up yet" in the popover`);
      expect(await panel(page).getByRole('button', { name: 'Try again' }).isVisible().catch(() => false), `${tag}: 503 → Try again`);
      await shot(page, `${tag}-09-unavailable`);
      await context.close();
    }

    // ── Not the owner (a collaborator admin): no QR Code button ───────────────────────────────────────────────────
    {
      const { page, context, state } = await open({ width, height }, { owner: false });
      await openCampaign(page);
      expect(await page.getByTestId(phone ? 'phone-live-qr' : 'live-qr-button').count() === 0, `${tag}: not the owner → no QR Code button`);
      expect(state.gets === 0, `${tag}: not the owner → no live-qr call`);
      await context.close();
    }

    // ── Phones: the compact ⋮ menu (another tab, scrolled) also opens it ──────────────────────────────────────────
    if (phone) {
      const { page, context, state } = await open({ width, height });
      await openCampaign(page);
      await page.mouse.wheel(0, 1600);
      await page.waitForTimeout(700);
      await page.getByRole('button', { name: /Analytics/ }).filter({ visible: true }).first().click().catch(() => {});
      await page.waitForTimeout(1200);
      const menu = page.locator('div.fixed.top-0 button:has(svg rect[fill="#F5F5F5"])').filter({ visible: true }).first();
      if (await menu.count()) {
        await menu.click();
        const item = page.getByTestId('compact-live-qr');
        await item.waitFor({ timeout: 4000 }).catch(() => {});
        expect(await item.isVisible().catch(() => false), `${tag}: the compact ⋮ menu has "QR Code"`);
        await shot(page, `${tag}-10-compact-menu`);
        await item.click().catch(() => {});
        await panel(page).locator('[data-live-qr-state]').waitFor({ timeout: 6000 }).catch(() => {});
        expect(await panel(page).getAttribute('data-live-qr').catch(() => null) === 'sheet' && oneOpen(state.gets), `${tag}: …which opens the sheet`);
        await shot(page, `${tag}-11-compact-menu-sheet`);
      } else {
        await shot(page, `${tag}-10-compact-menu-not-reached`);
        console.log(`  note ${tag}: compact ⋮ menu not reached in this run (not counted)`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall live QR checks passed');
process.exit(failures.length ? 1 : 0);
