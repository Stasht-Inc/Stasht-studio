// tests/campaigns/ui/c26-add-media.mjs — Chris, 26 Nov 2026 (points 5, 8): the campaign "+" offers ONE "Add Media"
// (photos or videos; no "Moment", no "Video"), and its window is just "Add Media" (no "Campaigns (optional)", no
// "Choose a Moment"). Storeel step 2's "+ Campaigns" still opens the Campaigns list. A visitor's Request a Moment takes
// a photo OR a video (POST /public/upload-moment-video, then submit-photo with its URL).
// In the real app at 1280 and 390 (every API call answered here, every non-local request aborted).
// node tests/campaigns/ui/c26-add-media.mjs  (C26AM_BASE = dev server, default http://127.0.0.1:5241; C26AM_SHOTS)
import { mkdirSync, readFileSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.C26AM_BASE || 'http://127.0.0.1:5241';
const OUT = process.env.C26AM_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/c26-add-media-shots';
mkdirSync(OUT, { recursive: true });
const VIDEO_40S = readFileSync(new URL('./fixtures/storeel_40s.mp4', import.meta.url));
const POSTER_JPG = readFileSync(new URL('./fixtures/IMG_9369.jpeg', import.meta.url));

const LOGO = `${BASE}/cd-img/logo.png`;
const MAIN = { id: 70, external_user_id: 707, name: 'TheBodyPolitik', email: 'owner@bodypolitik.test', role: '2', status: 1, is_activated: true, profile_color: '#4A6B50', avatar: LOGO, profile_image: LOGO };
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#4A6B50"/><text x="40" y="230" font-size="70" fill="#F3EDE4" font-family="Georgia">TBP</text></svg>`;
const photoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#E8A27C"/><circle cx="300" cy="200" r="90" fill="#fff"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const VIDEO_URL = `${BASE}/cd-vid/Showroom_tour_1732_abc.mp4`;
const GUEST_VIDEO_URL = `${BASE}/cd-vid/IMG_0042_1764_guest.mp4`;

const ID = 970;
const POST_ID = 5001;
const user = { id: 707, name: 'TheBodyPolitik', profile_image: LOGO, profile_color: '#4A6B50' };
const CAMPAIGN = {
  id: ID, title: 'Spring Open House', user_id: 707, published: 1, slug: 'spring-open-house', category: { id: 5, name: 'Campaigns' }, sub_category: null,
  photos: { count: 1 }, posts_count: 1, collaborators: [], user, created_at: '2026-11-24 10:00:00', location: '', tags: [],
  min_uploaded_img_date: '2026-11-24', max_uploaded_img_date: '2026-11-24', last_update_img: null, is_owner: true, guest_moments: true,
};
const POST = {
  id: POST_ID, name: 'IMG_1.jpg', title: '', description: 'Our new kitchen', master_image_link: img('uploaded'), image_link: img('uploaded'), media_url: img('uploaded'), type: 'image',
  location: '', capture_date: '2026-11-24 10:00:00', uploaded_at: '2026-11-24 10:00:00', parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [], user,
};

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

function parts(req) {
  const buf = req.postDataBuffer();
  if (!buf) return {};
  const text = buf.toString('latin1');
  const out = {};
  for (const m of text.matchAll(/name="([^"]+)"(?:; filename="([^"]*)")?\r\n(?:Content-Type: [^\r]+\r\n)?\r\n([\s\S]*?)\r\n--/g)) {
    out[m[1]] = m[2] !== undefined ? { filename: m[2], bytes: m[3].length } : m[3];
  }
  return out;
}

async function open({ width, height, path = '/memories', moderated = false, query = '' }) {
  const state = { videoUploads: [], momentUploads: [], guestVideoUploads: [], submits: [], memoriesQueries: 0 };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([u]) => {
    try { if (window.top !== window || sessionStorage.getItem('cd-seeded')) return; } catch { return; }
    sessionStorage.setItem('cd-seeded', '1');
    if (location.pathname.startsWith('/published-memory')) { localStorage.clear(); return; } // a visitor
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(u));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
  }, [MAIN]);
  const detail = () => ({ ...CAMPAIGN, posts: [POST], linked_memories: [], unified_order: [{ id: POST_ID, type: 'post' }] });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: STUB_STRIPE });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: STUB_GAPI });
      return route.abort('blockedbyclient');
    }
    if (url.pathname === '/cd-img/logo.png') return route.fulfill({ contentType: 'image/svg+xml', body: logoSvg });
    if (url.pathname.startsWith('/cd-img/')) return route.fulfill({ contentType: 'image/svg+xml', body: photoSvg });
    if (url.pathname.startsWith('/cd-vid/') && url.pathname.endsWith('.poster.jpg')) return route.fulfill({ contentType: 'image/jpeg', body: POSTER_JPG });
    if (url.pathname.startsWith('/cd-vid/')) return route.fulfill({ contentType: 'video/mp4', body: VIDEO_40S });
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    if (p === '/memories' && m === 'GET') {
      state.memoriesQueries += 1;
      const all = [CAMPAIGN];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: all.length, pagination: { current_page: 1, last_page: 1 } }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Campaigns', memory_count: all.length }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories/upload-video' && m === 'POST') {
      const f = parts(req);
      state.videoUploads.push(f);
      await new Promise((r) => setTimeout(r, 300));
      return route.fulfill({ json: { success: true, fileUrl: VIDEO_URL, originalSizeMB: 0.1, compressedSizeMB: 0.08, trimmed: true, cut: 'cut_copy', cutTo: 30, thumbnailUrl: VIDEO_URL.replace(/\.mp4$/, '.poster.jpg') } });
    }
    if (p === '/public/upload-moment-video' && m === 'POST') {
      const f = parts(req);
      state.guestVideoUploads.push({ ...f, auth: req.headers()['authorization'] || null });
      await new Promise((r) => setTimeout(r, 300));
      return route.fulfill({ json: { success: true, fileUrl: GUEST_VIDEO_URL, originalSizeMB: 0.1, compressedSizeMB: 0.08, trimmed: true, cut: 'cut_copy', cutTo: 30, thumbnailUrl: GUEST_VIDEO_URL.replace(/\.mp4$/, '.poster.jpg') } });
    }
    if (p === '/memories/submit-photo' && m === 'POST') {
      state.submits.push(JSON.parse(req.postData() || 'null'));
      return route.fulfill({ json: { success: true, message: 'Video submitted successfully', data: { id: 99, admin_approval: moderated ? 0 : 1 } } });
    }
    if (p === '/memories/upload-photos-after-creation' && m === 'POST') {
      state.momentUploads.push(parts(req));
      return route.fulfill({ json: { status: 1, message: 'Success.', data: [{ image: { ...POST, id: 5002, image_link: VIDEO_URL } }] } });
    }
    if (p === `/memories/${ID}` && m === 'GET') { const d = detail(); return route.fulfill({ json: { status: 'success', data: { memory: d, linked_memories: [], unified_order: d.unified_order } } }); }
    if (p === `/memories/${ID}/widgets` && m === 'GET') return route.fulfill({ json: { success: true, data: [] } });
    if (p === '/published-memories') return route.fulfill({ json: { success: true, data: { memory: { ...detail(), widgets: [], moderation_enabled: moderated }, order_by: 'asc', guest_moments: true } } });
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Campaigns', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: { pilot: true, available: true, reason: null, can_create: true, counts: { total: 0, manual: 0, website: 0 }, default_currency: 'CAD' } } });
    if (p === '/products' && m === 'GET') return route.fulfill({ json: { success: true, data: { items: [], pagination: { current_page: 1, per_page: 200, total: 0, last_page: 1 } } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: false, reason: 'not_available', item_count: 0 } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('popup', (pp) => pp.close().catch(() => {}));
  await page.goto(`${BASE}${path}${query}`);
  return { context, page, state };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const visible = (loc) => loc.filter({ visible: true }).first();
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const VIDEO_FILE = { name: 'Showroom tour.mp4', mimeType: 'video/mp4', buffer: VIDEO_40S };

/** The open window is the simplified Add Media one. */
async function checkAddMediaWindow(page, tag) {
  await heading(page, 'Add Media').waitFor({ timeout: 10000 });
  expect(await heading(page, 'Add a Moment').count() === 0, `${tag}: the window is titled "Add Media" (not "Add a Moment")`);
  expect(await page.getByTestId('moment-campaigns').count() === 0, `${tag}: no "Campaigns (optional)" list`);
  expect(await page.getByText('Choose a Moment', { exact: true }).count() === 0, `${tag}: no "Choose a Moment" picker`);
  const accept = (await page.locator('#file-upload').getAttribute('accept')) || '';
  const capture = await page.locator('#file-upload').getAttribute('capture');
  expect(/video\//.test(accept) && /image\//.test(accept) && capture === null, `${tag}: its picker takes photos AND videos, no capture (camera or library) (${accept})`);
  expect(await visible(page.getByPlaceholder('Describe this moment in detail...')).count() === 1, `${tag}: Description kept`);
}

async function openCampaign(page) {
  const card = page.getByText(/^Spring Open House/).filter({ visible: true }).first();
  await card.waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  await card.click();
  await page.getByText('Our new kitchen').filter({ visible: true }).first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
}

try {
  // ── Campaign page: "+" → Add Media (one option) → the simplified window → a video, saved at once ─────────────
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = `${width}-campaign`;
    console.log(`-- ${tag}`);
    const { page, context, state } = await open({ width, height });
    await openCampaign(page);
    if (width >= 1024) {
      const plus = page.locator(`[data-testid="timeline-add-plus"][data-after-post-id="${POST_ID}"]`).first();
      await plus.scrollIntoViewIfNeeded();
      await plus.getByRole('button', { name: 'Add Widget' }).click();
      const chooser = visible(page.getByTestId('add-widget-chooser'));
      await chooser.waitFor({ timeout: 5000 });
      const labels = await chooser.locator('[role=menuitem] p.font-medium').allInnerTexts();
      expect(labels[0] === 'Add Media' && !labels.includes('Moment') && !labels.includes('Video'), `${tag}: the "+" chooser offers "Add Media" first, no Moment / Video (${labels.join(', ')})`);
      expect((await chooser.locator('[data-widget-kind="moment"]').innerText()).includes('Add photos or videos'), `${tag}: … "Add photos or videos"`);
      await shot(page, `${tag}-01-plus-menu`);
      await chooser.locator('[data-widget-kind="moment"]').click();
      // The top bar's button opens the same window: "Add Media".
      expect(await page.getByRole('button', { name: 'Add Media' }).filter({ visible: true }).count() >= 1, `${tag}: the campaign top bar button says "Add Media"`);
    } else {
      const plus = page.locator(`[data-testid="phone-add-plus"][data-after-post-id="${POST_ID}"] > button`).first();
      await plus.scrollIntoViewIfNeeded();
      await plus.click();
      await page.waitForTimeout(500);
      const menu = page.locator(`[data-testid="phone-add-plus"][data-after-post-id="${POST_ID}"]`);
      const opt = visible(menu.locator('[data-widget-kind="moment"]'));
      expect((await opt.innerText()).includes('Add Media') && (await opt.innerText()).includes('Add photos or videos'), `${tag}: the phone "+" menu offers "Add Media"`);
      expect(await menu.locator('[data-widget-kind="video"]').count() === 0 && await menu.getByText('Upload or record a video').count() === 0, `${tag}: … and no separate Video`);
      expect(await menu.getByText('Moment', { exact: true }).count() === 0, `${tag}: … and no "Moment"`);
      await shot(page, `${tag}-01-plus-menu`);
      await opt.click();
    }
    await checkAddMediaWindow(page, tag);
    await page.waitForTimeout(500);
    await shot(page, `${tag}-02-add-media-window`);
    await page.locator('#file-upload').setInputFiles([VIDEO_FILE]);
    await page.getByTestId('add-moment-video-preview').first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    expect(state.videoUploads.length === 1 && state.videoUploads[0].purpose === 'moment', `${tag}: a picked video uploads as a moment video (purpose=moment)`);
    await visible(page.getByPlaceholder('Describe this moment in detail...')).fill('Walk through the showroom');
    await shot(page, `${tag}-03-add-media-video-picked`);
    await visible(page.getByRole('button', { name: /^Add all \(1\)/ })).click();
    await page.waitForTimeout(2500);
    const mu = state.momentUploads[0] || {};
    expect(state.momentUploads.length === 1 && mu.file === VIDEO_URL && mu.memory_id === String(ID) && !mu.parent_image_id && (width < 1024 || mu.after_post_id === String(POST_ID)),
      `${tag}: added into this campaign as its own moment${width >= 1024 ? ' at the "+"' : ''} (no parent) ${JSON.stringify(mu)}`);
    await context.close();
  }

  // ── Storeel step 2: "+ Campaigns" still opens the Campaigns list; "Add a Moment" → Add Media hides it ─────────
  {
    const tag = '1280-storeel';
    console.log(`-- ${tag}`);
    const { page, context } = await open({ width: 1280, height: 900 });
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
    const create = page.getByRole('dialog', { name: 'Create Campaign' });
    await create.getByPlaceholder('Give your campaign a meaningful title').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await create.getByPlaceholder('Give your campaign a meaningful title').fill('Winter Event');
    await create.locator('#st-step-campaign').getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Campaigns' }).click();
    await page.waitForTimeout(400);
    await create.getByTestId('storeel-moments-campaigns').scrollIntoViewIfNeeded();
    await create.getByTestId('storeel-moments-campaigns').click();
    await page.getByTestId('moment-campaigns').waitFor({ timeout: 8000 }).catch(() => {});
    expect(await page.getByTestId('moment-campaigns').count() === 1, `${tag}: "+ Campaigns" still shows the Campaigns list`);
    await shot(page, `${tag}-01-plus-campaigns-kept`);
    // Close it with its header X.
    await page.locator('h2', { hasText: /^Add (Media|a Moment)$/ }).locator('xpath=ancestor::div[contains(@class,"justify-between")][1]/button').click();
    await page.waitForTimeout(600);
    expect(await page.getByTestId('moment-campaigns').count() === 0, `${tag}: … closed`);
    // Step 2's Add a Moment → the chooser → Add Media: the simplified window.
    await create.getByTestId('storeel-moments-add').scrollIntoViewIfNeeded();
    await create.getByTestId('storeel-moments-add').click();
    const chooser = visible(page.getByTestId('add-widget-chooser'));
    await chooser.waitFor({ timeout: 5000 });
    const labels = await chooser.locator('[role=menuitem] p.font-medium').allInnerTexts();
    expect(labels[0] === 'Add Media' && !labels.includes('Video'), `${tag}: step 2's chooser: Add Media, no Video (${labels.join(', ')})`);
    await chooser.locator('[data-widget-kind="moment"]').click();
    await checkAddMediaWindow(page, tag);
    await shot(page, `${tag}-02-add-media-window`);
    await context.close();
  }

  // ── Visitor: Request a Moment with a video (public page) ────────────────────────────────────────────────────
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    for (const moderated of [false, true]) {
      const tag = `${width}-visitor${moderated ? '-moderated' : ''}`;
      console.log(`-- ${tag}`);
      const { page, context, state } = await open({ width, height, path: '/published-memory/spring-open-house', moderated, query: moderated ? '' : '?qr=LABCDEFGHJ' });
      const bar = page.getByRole('button', { name: 'Add a moment', exact: true });
      await bar.waitFor({ timeout: 20000 });
      await page.waitForTimeout(600);
      await bar.click();
      const dialog = page.getByRole('dialog');
      await dialog.waitFor({ timeout: 8000 });
      await page.waitForTimeout(400);
      const intro = await dialog.getByTestId('request-moment-intro').innerText();
      expect(/photo or video/.test(intro) && (moderated ? /reviewed/.test(intro) : !/review/.test(intro)), `${tag}: intro ${moderated ? 'says it is reviewed' : 'makes no review claim'} (${intro})`);
      expect(await dialog.getByText('Photo or video').count() >= 1 && await dialog.getByText('Choose a photo or video').count() === 1, `${tag}: "Photo or video" / "Choose a photo or video"`);
      const input = dialog.locator('#request-moment-file');
      const accept = (await input.getAttribute('accept')) || '';
      expect(/video\//.test(accept) && /image\//.test(accept) && (await input.getAttribute('capture')) === null, `${tag}: the picker takes photos and videos, no capture (${accept})`);
      if (!moderated) await shot(page, `${tag}-01-form`);
      await input.setInputFiles({ name: 'IMG_0042.mp4', mimeType: 'video/mp4', buffer: VIDEO_40S });
      await dialog.getByTestId('request-moment-video-preview').waitFor({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1200);
      const gu = state.guestVideoUploads[0] || {};
      expect(state.guestVideoUploads.length === 1 && gu.memory_id === String(ID) && gu.video?.filename === 'IMG_0042.mp4' && gu.auth === null && (moderated ? !gu.qr : gu.qr === 'LABCDEFGHJ'),
        `${tag}: the video goes to POST /public/upload-moment-video (this campaign${moderated ? '' : ', its QR code'}, no token) ${JSON.stringify({ ...gu, video: gu.video })}`);
      expect(await dialog.getByTestId('request-moment-video-preview').count() === 1, `${tag}: the picked video shows as a video`);
      await dialog.getByPlaceholder('Tell us about this moment...').fill('Loved the tour');
      await dialog.getByPlaceholder('Your name').fill('Jamie Guest');
      await page.waitForTimeout(300);
      if (!moderated) await shot(page, `${tag}-02-video-picked`);
      const submit = dialog.getByRole('button', { name: 'Submit', exact: true });
      for (let i = 0; i < 40 && (await submit.isDisabled()); i++) await page.waitForTimeout(100);
      await submit.click();
      for (let i = 0; i < 40 && state.submits.length === 0; i++) await page.waitForTimeout(100);
      const sent = state.submits[0] || {};
      expect(sent.image_url === GUEST_VIDEO_URL && sent.memory_id === ID && sent.name === 'Jamie Guest' && sent.caption === 'Loved the tour', `${tag}: submit-photo sends the video's URL as image_url ${JSON.stringify(sent)}`);
      await page.getByText(moderated ? 'Thanks! Your moment was submitted for review.' : 'Thanks! Your moment was added.').first().waitFor({ timeout: 5000 }).catch(() => failures.push(`${tag}: thanks message`));
      await context.close();
    }
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c26 add-media checks passed');
process.exit(failures.length || relevant.length ? 1 : 0);
