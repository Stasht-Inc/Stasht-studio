// tests/campaigns/ui/c25-moment-videos.mjs — (26 Nov 2026: "+" → Add Media, the window "Add Media") Deepak 25 Nov 2026: Add a Moment's picker greyed out videos (photos only).
// Now it takes photos AND videos; a video goes up as "+" → Video sends it (memories/upload-video purpose=moment, the web
// API keeps the first 30 s) and becomes a video moment. In the real app at 1280 and 390 (every API call answered here,
// every non-local request aborted: nothing leaves this machine).
//  1280 Create: Add a Moment → its file input accepts videos → a photo + a real 40 s MP4 → the video's first frame with a
//   play mark (it plays right there) → "Only the first 30 seconds will be used." → Add all (2) → the preview shows the
//   photo then the video (a loadable video, play mark) → nothing created yet → Save as Draft → upload-video purpose=moment
//   for the video only, upload-image-with-metadata for the photo, POST /memories carries both in order (video = its URL).
//  390 Create: Choose Files → a 40 s video → note → Add all (1) → step 2 lists it → Save as Draft sends it.
//  1280 / 390 campaign page: the "+" under a moment → Moment → Add a Moment → a 40 s video → note → Add all (1) →
//   upload-video purpose=moment, then upload-photos-after-creation with the video's URL after that moment → the timeline
//   shows the video moment.
// node tests/campaigns/ui/c25-moment-videos.mjs  (C25MV_BASE = dev server, default http://127.0.0.1:5198; C25MV_SHOTS)
import { mkdirSync, readFileSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.C25MV_BASE || 'http://127.0.0.1:5198';
const OUT = process.env.C25MV_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/c25-moment-videos-shots';
mkdirSync(OUT, { recursive: true });
const VIDEO_40S = readFileSync(new URL('./fixtures/storeel_40s.mp4', import.meta.url));

const LOGO = `${BASE}/cd-img/logo.png`;
const MAIN = { id: 70, external_user_id: 707, name: 'TheBodyPolitik', email: 'owner@bodypolitik.test', role: '2', status: 1, is_activated: true, profile_color: '#4A6B50', avatar: LOGO, profile_image: LOGO };
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#4A6B50"/><text x="40" y="230" font-size="70" fill="#F3EDE4" font-family="Georgia">TBP</text></svg>`;
const photoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#E8A27C"/><circle cx="300" cy="200" r="90" fill="#fff"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const VIDEO_URL = `${BASE}/cd-vid/Showroom_tour_1732_abc.mp4`;
const VIDEO_POSTER = `${BASE}/cd-vid/Showroom_tour_1732_abc.poster.jpg`;
const POSTER_JPG = readFileSync(new URL('./fixtures/IMG_9369.jpeg', import.meta.url));
const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');

const NEW_ID = 970;
const POST_ID = 5001;
const VIDEO_POST_ID = 5002;
const user = { id: 707, name: 'TheBodyPolitik', profile_image: LOGO, profile_color: '#4A6B50' };
const NEW_CAMPAIGN = {
  id: NEW_ID, title: 'Spring Open House', user_id: 707, published: 0, slug: 'spring-open-house', category: { id: 5, name: 'Campaigns' }, sub_category: null,
  photos: { count: 1 }, posts_count: 1, collaborators: [], user,
  created_at: '2026-11-24 10:00:00', location: '', tags: [], min_uploaded_img_date: '2026-11-24', max_uploaded_img_date: '2026-11-24', last_update_img: null, is_owner: true,
};
const post = (id, link, description, over = {}) => ({
  id, name: 'IMG_1.jpg', title: '', description, master_image_link: link, image_link: link, media_url: link, type: 'image',
  location: '', capture_date: '2026-11-24 10:00:00', uploaded_at: '2026-11-24 10:00:00', parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [], user, ...over,
});
const POST = post(POST_ID, img('uploaded'), 'Our new kitchen');
const VIDEO_POST = post(VIDEO_POST_ID, VIDEO_URL, 'Walk through the showroom', { name: 'Showroom_tour', title: 'Showroom tour', after_post_id: POST_ID });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

/** multipart body → { field: value } for the text fields, and the file names. */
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

async function open({ width, height, path = '/memories', created = false, withVideo = false, noPoster = false }) {
  const state = { log: [], created, videoUploads: [], momentUploads: [], photoUploads: [], posterHits: 0 };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024, permissions: ['camera', 'microphone'] });
  await context.addInitScript(([u]) => {
    try { if (window.top !== window || sessionStorage.getItem('cd-seeded')) return; } catch { return; }
    sessionStorage.setItem('cd-seeded', '1');
    if (location.pathname.startsWith('/published-memory')) return; // a visitor
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(u));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
  }, [MAIN]);
  const detail = () => {
    const posts = withVideo || state.videoSaved ? [POST, VIDEO_POST] : [POST];
    return { ...NEW_CAMPAIGN, posts, linked_memories: [], unified_order: posts.map((x) => ({ id: x.id, type: 'post' })) };
  };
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
    // The poster the web API stores next to a moment video (25 Nov 2026); noPoster = a video uploaded before that (S3: 403).
    if (url.pathname.startsWith('/cd-vid/') && url.pathname.endsWith('.poster.jpg')) {
      state.posterHits += 1;
      return noPoster ? route.fulfill({ status: 403, contentType: 'application/xml', body: '<Error><Code>AccessDenied</Code></Error>' }) : route.fulfill({ contentType: 'image/jpeg', body: POSTER_JPG });
    }
    if (url.pathname.startsWith('/cd-vid/')) return route.fulfill({ contentType: 'video/mp4', body: VIDEO_40S });
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
    if (p === '/memories' && m === 'GET') {
      const all = state.created ? [NEW_CAMPAIGN] : [];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: all.length, pagination: { current_page: 1, last_page: 1 } }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Campaigns', memory_count: all.length }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories' && m === 'POST') {
      state.log.push({ what: 'create', body });
      state.created = true;
      return route.fulfill({ json: { success: true, data: { id: NEW_ID, title: body?.title, slug: 'spring-open-house', category_id: body?.category_id } } });
    }
    if (p === '/memories/upload-video' && m === 'POST') {
      const f = parts(req);
      state.videoUploads.push(f);
      state.log.push({ what: 'upload-video', body: f });
      await new Promise((r) => setTimeout(r, 400));
      return route.fulfill({ json: { success: true, fileUrl: f.purpose === 'moment' ? VIDEO_URL : `${BASE}/cd-vid/intro.mp4`, originalSizeMB: 0.1, compressedSizeMB: 0.08, trimmed: f.purpose === 'moment', cut: 'cut_copy', cutTo: 30, ...(f.purpose === 'moment' ? { thumbnailUrl: VIDEO_POSTER } : {}) } });
    }
    if (p === '/memories/upload-photos-after-creation' && m === 'POST') {
      const f = parts(req);
      state.momentUploads.push(f);
      state.log.push({ what: 'moment', body: f });
      state.videoSaved = true;
      return route.fulfill({ json: { status: 1, message: 'Success.', data: [{ image: { ...VIDEO_POST, admin_approval: 1 } }] } });
    }
    if (p === '/user/upload-image-with-metadata' && m === 'POST') {
      state.photoUploads.push(parts(req));
      state.log.push({ what: 'upload-photo' });
      return route.fulfill({ json: { success: true, data: { fileUrl: img('uploaded'), originalSizeMB: 0.2, capture_date: '2026-11-24' } } });
    }
    if (p === `/memories/${NEW_ID}` && m === 'GET') { const d = detail(); return route.fulfill({ json: { status: 'success', data: { memory: d, linked_memories: [], unified_order: d.unified_order } } }); }
    if (p === `/memories/${NEW_ID}` && m === 'PUT') return route.fulfill({ json: { success: true, data: NEW_CAMPAIGN } });
    if (p === `/memories/${NEW_ID}/widgets` && m === 'GET') return route.fulfill({ json: { success: true, data: [] } });
    if (p === '/published-memories') return route.fulfill({ json: { success: true, data: { memory: { ...detail(), published: 1, widgets: [] }, order_by: 'asc' } } });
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
  await page.goto(`${BASE}${path}`);
  return { context, page, state };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const visible = (loc) => loc.filter({ visible: true }).first();

async function startCreate(page) {
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
  const create = page.getByRole('dialog', { name: 'Create Campaign' });
  await create.getByPlaceholder('Give your campaign a meaningful title').waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  await create.getByPlaceholder('Give your campaign a meaningful title').fill('Spring Open House');
  await create.locator('#st-step-campaign').getByRole('combobox').first().click();
  await page.getByRole('option', { name: 'Campaigns' }).click();
  await page.waitForTimeout(400);
  return create;
}
async function cardPick(page, create, kind) {
  await create.getByTestId('storeel-moments-add').scrollIntoViewIfNeeded();
  await create.getByTestId('storeel-moments-add').click();
  await visible(page.locator(`[data-testid="add-widget-chooser"] [data-widget-kind="${kind}"]`)).click();
  await page.waitForTimeout(500);
}
async function previewPick(page, label, kind) {
  const plus = page.getByTestId('storeel-preview-add').and(page.getByLabel(label));
  await plus.scrollIntoViewIfNeeded();
  await plus.click();
  await visible(page.locator(`[data-testid="add-widget-chooser"] [data-widget-kind="${kind}"]`)).click();
  await page.waitForTimeout(500);
}
async function addPhoto(page, create) {
  await cardPick(page, create, 'moment');
  await page.getByRole('heading', { name: 'Add Media' }).waitFor({ timeout: 10000 });
  await page.locator('#file-upload').setInputFiles({ name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: JPEG });
  await page.waitForTimeout(1500);
  await visible(page.getByPlaceholder('Describe this moment in detail...')).fill('Our new kitchen');
  await visible(page.getByRole('button', { name: /^Add all \(1\)/ })).click();
  await page.waitForTimeout(1200);
}
// Chris 26 Nov 2026: opened from a campaign / the Storeel "+" the window is "Add Media".
const modal = (page) => page.getByRole('heading', { name: 'Add Media' });
/** The poster <img> inside `scope` has loaded (drawn without playing anything). */
async function posterShown(scope) {
  const img = scope.locator('img[data-poster="1"]').first();
  await img.waitFor({ timeout: 8000 }).catch(() => {});
  if (!(await img.count())) return { ok: false, why: 'no poster img' };
  await img.evaluate((el) => (el.complete ? null : new Promise((r) => { el.onload = r; el.onerror = r; setTimeout(r, 4000); })));
  const r = await img.evaluate((el) => ({ src: el.getAttribute('src'), w: el.naturalWidth }));
  return { ok: r.w > 0 && r.src.endsWith('.poster.jpg'), ...r };
}
const VIDEO_FILE = { name: 'Showroom tour.mp4', mimeType: 'video/mp4', buffer: VIDEO_40S };
const PHOTO_FILE = { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: readFileSync(new URL('./fixtures/IMG_9369.jpeg', import.meta.url)) };

/** The open Add a Moment: its input accepts video; pick `files`; wait for the uploads; check the video thumb + note. */
async function pickInAddMoment(page, tag, files, inputId = '#file-upload') {
  await modal(page).waitFor({ timeout: 10000 });
  const accept = (await page.locator(inputId).getAttribute('accept')) || '';
  expect(/video\/\*/.test(accept) && /image\//.test(accept), `${tag}: Add a Moment's file input accepts photos AND videos (${accept})`);
  await page.locator(inputId).setInputFiles(files);
  const preview = page.getByTestId('add-moment-video-preview');
  await preview.first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.getByTestId('add-moment-video-note').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  expect(await preview.count() === 1, `${tag}: the video shows as a video in Add a Moment's list`);
  const note = await page.getByTestId('add-moment-video-note').innerText().catch(() => '');
  expect(note.endsWith('Only the first 30 seconds will be used.'), `${tag}: a 40 s video gets the note "Only the first 30 seconds will be used." (${note})`);
  // It plays right there (play mark → playing → pause).
  await page.getByTestId('add-moment-video-play').click();
  await page.waitForTimeout(900);
  const playing = await preview.evaluate((v) => !v.paused && v.currentTime > 0);
  expect(playing, `${tag}: the play mark plays the video in the list`);
  await page.getByTestId('add-moment-video-play').click({ force: true });
  await page.waitForTimeout(300);
  expect(await preview.evaluate((v) => v.paused), `${tag}: … and pauses it`);
  await preview.evaluate((v) => { v.currentTime = 0.1; });
  await page.waitForTimeout(300);
}

try {
  // ── 1280 Create: a photo + a 40 s video in one pick ────────────────────────────────────────────────────────────
  {
    const tag = '1280-create';
    console.log(`-- ${tag}`);
    const { page, context, state } = await open({ width: 1280, height: 900 });
    const create = await startCreate(page);
    await cardPick(page, create, 'moment');
    await pickInAddMoment(page, tag, [PHOTO_FILE, VIDEO_FILE]);
    const vu = state.videoUploads;
    expect(vu.length === 1 && vu[0].purpose === 'moment' && vu[0].video?.filename === 'Showroom tour.mp4' && vu[0].video.bytes > 1000, `${tag}: the video uploads with purpose=moment ${JSON.stringify(vu)}`);
    expect(state.photoUploads.length === 1 && state.photoUploads[0].image?.filename === 'IMG_1.jpg', `${tag}: the photo goes through the photo upload as before (${state.photoUploads.length})`);
    await visible(page.getByPlaceholder('Describe this moment in detail...')).fill('Walk through the showroom'); // the selected one = the video (last)
    await shot(page, `${tag}-01-add-moment-photo-and-video`);
    await visible(page.getByRole('button', { name: /^Add all \(2\)/ })).click();
    await page.waitForTimeout(1500);
    expect(await modal(page).count() === 0, `${tag}: Add all closes Add a Moment`);
    const items = page.locator('[data-testid="storeel-preview-moments"] > li[data-moment-kind="photo"]');
    expect(await items.count() === 2, `${tag}: the preview shows 2 moments`);
    expect(await items.nth(0).getByTestId('storeel-preview-moment-video').count() === 0 && await items.nth(1).getByTestId('storeel-preview-moment-video').count() === 1, `${tag}: … the photo first, then the video (play mark), in the picked order`);
    const pp = await posterShown(items.nth(1));
    expect(pp.ok, `${tag}: the preview's video moment shows its poster (not a grey box) ${JSON.stringify(pp)}`);
    const rowPoster = await posterShown(create.locator('[data-moment-row="photo"]').nth(1));
    expect(rowPoster.ok, `${tag}: step 2's row shows the poster too ${JSON.stringify(rowPoster)}`);
    expect((await items.nth(1).innerText()).includes('Walk through the showroom'), `${tag}: … with its description`);
    expect(state.log.filter((x) => x.what === 'create').length === 0, `${tag}: no Storeel made yet`);
    expect(await create.locator('[data-moment-row="photo"]').count() === 2, `${tag}: step 2 lists 2 moments`);
    await page.getByTestId('storeel-preview-screen').evaluate((el) => { const li = el.querySelector('[data-testid="storeel-preview-moment-video"]'); if (li) el.scrollTop = li.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 200; });
    await page.waitForTimeout(500);
    await page.locator('aside[aria-label="Storeel preview"]').screenshot({ path: `${OUT}/${tag}-02-preview-photo-and-video.png` });
    await create.getByRole('button', { name: 'Save as Draft', exact: true }).filter({ visible: true }).last().click();
    await page.waitForTimeout(3000);
    const order = state.log.map((x) => x.what);
    expect(order.indexOf('create') > order.indexOf('upload-video') && order.indexOf('upload-video') >= 0, `${tag}: API order: the uploads, then POST /memories ${JSON.stringify(order)}`);
    const photos = state.log.find((x) => x.what === 'create')?.body?.photos || [];
    expect(photos.length === 2 && photos[0].fileUrl === img('uploaded') && photos[1].fileUrl === VIDEO_URL && photos[1].description === 'Walk through the showroom',
      `${tag}: POST /memories carries the photo, then the video moment (its URL, description) ${JSON.stringify(photos.map((p) => [p.fileUrl, p.description]))}`);
    expect(await page.getByRole('dialog', { name: 'Create Campaign' }).count() === 0, `${tag}: Save as Draft closes`);
    await context.close();
  }

  // ── 390 Create: Choose Files → a video ────────────────────────────────────────────────────────────────────────
  {
    const tag = '390-create';
    console.log(`-- ${tag}`);
    const { page, context, state } = await open({ width: 390, height: 844 });
    const create = await startCreate(page);
    await cardPick(page, create, 'moment');
    await pickInAddMoment(page, tag, [VIDEO_FILE]);
    expect(state.videoUploads.length === 1 && state.videoUploads[0].purpose === 'moment' && state.photoUploads.length === 0, `${tag}: uploaded as a moment video, not as a photo`);
    await visible(page.getByPlaceholder('Describe this moment in detail...')).fill('Hello from the showroom');
    await shot(page, `${tag}-01-add-moment-video`);
    await visible(page.getByRole('button', { name: /^Add all \(1\)/ })).click();
    await page.waitForTimeout(1200);
    const rows = create.locator('[data-moment-row="photo"]');
    expect(await rows.count() === 1 && (await rows.first().innerText()).includes('Hello from the showroom'), `${tag}: step 2 lists the video moment`);
    await create.locator('#st-step-moments').scrollIntoViewIfNeeded();
    await shot(page, `${tag}-02-step2-video`);
    await create.getByRole('button', { name: 'Save as Draft', exact: true }).filter({ visible: true }).last().click();
    await page.waitForTimeout(3000);
    const photos = state.log.find((x) => x.what === 'create')?.body?.photos || [];
    expect(photos.length === 1 && photos[0].fileUrl === VIDEO_URL && photos[0].description === 'Hello from the showroom', `${tag}: Save as Draft sends it as a video moment ${JSON.stringify(photos)}`);
    await context.close();
  }

  // ── Campaign page: "+" → Moment → a video, saved at once ───────────────────────────────────────────────────────
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = `${width}-campaign`;
    console.log(`-- ${tag}`);
    const { page, context, state } = await open({ width, height, created: true });
    const card = page.getByText(/^Spring Open House/).filter({ visible: true }).first();
    await card.waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    await card.click();
    await page.getByText('Our new kitchen').filter({ visible: true }).first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1200);
    if (width >= 1024) {
      const plus = page.locator(`[data-testid="timeline-add-plus"][data-after-post-id="${POST_ID}"]`).first();
      await plus.scrollIntoViewIfNeeded();
      await plus.getByRole('button', { name: 'Add Widget' }).click();
      await visible(page.locator('[data-testid="add-widget-chooser"] [data-widget-kind="moment"]')).click();
    } else {
      const plusBtn = page.locator('button:has(svg path[d="M12 5v14M5 12h14"])').filter({ visible: true });
      await plusBtn.last().scrollIntoViewIfNeeded();
      await plusBtn.last().click();
      await page.waitForTimeout(500);
      await visible(page.getByRole('button', { name: /^Add Media Add photos or videos/ })).click();
    }
    await pickInAddMoment(page, tag, [VIDEO_FILE]);
    await visible(page.getByPlaceholder('Describe this moment in detail...')).fill('Walk through the showroom');
    await shot(page, `${tag}-01-add-moment-video`);
    await visible(page.getByRole('button', { name: /^Add all \(1\)/ })).click();
    await page.waitForTimeout(3000);
    const mu = state.momentUploads[0] || {};
    expect(state.momentUploads.length === 1 && mu.file === VIDEO_URL && mu.memory_id === String(NEW_ID) && mu.description === 'Walk through the showroom' && (width < 1024 || mu.after_post_id === String(POST_ID)),
      `${tag}: POST upload-photos-after-creation with the video's URL${width >= 1024 ? ', after the moment' : ''} ${JSON.stringify(mu)}`);
    const order = state.log.map((x) => x.what);
    expect(JSON.stringify(order) === JSON.stringify(['upload-video', 'moment']), `${tag}: API order: upload-video (purpose=${state.videoUploads[0]?.purpose}), then the moment ${JSON.stringify(order)}`);
    expect(state.videoUploads[0]?.purpose === 'moment' && state.videoUploads[0]?.memory_id === String(NEW_ID), `${tag}: … upload-video purpose=moment for this campaign`);
    const videoCard = page.getByTestId('post-card-video').filter({ visible: true });
    await videoCard.first().waitFor({ timeout: 8000 }).catch(() => {});
    expect(await videoCard.count() >= 1, `${tag}: the timeline shows the video moment with its play mark`);
    await videoCard.first().scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(800);
    const cp = await posterShown(videoCard.first());
    expect(cp.ok && await videoCard.first().locator('video').count() === 0, `${tag}: the timeline card shows the poster without playing (no <video> drawn) ${JSON.stringify(cp)}`);
    await shot(page, `${tag}-02-timeline-video`);
    if (width >= 1024) {
      // The Media panel tile (right sidebar): poster + Video badge, never a broken image.
      const tile = page.locator('h4', { hasText: 'Showroom_tour' }).first().locator('xpath=ancestor::*[.//img][1]');
      const mp = await posterShown(tile);
      expect(mp.ok, `${tag}: the Media panel tile shows the poster ${JSON.stringify(mp)}`);
      expect(await tile.getByTestId('media-item-video-badge').count() === 1, `${tag}: … with a Video badge`);
      await tile.scrollIntoViewIfNeeded().catch(() => {});
      await shot(page, `${tag}-03-media-tile-poster`);
    }
    await context.close();
  }

  // ── An older video with no poster: the first-frame fallback, and the published page ───────────────────────────
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    for (const noPoster of [false, true]) {
      const tag = `${width}-published${noPoster ? '-no-poster' : ''}`;
      console.log(`-- ${tag}`);
      const { page, context } = await open({ width, height, path: '/published-memory/spring-open-house', created: true, withVideo: true, noPoster });
      const thumb = page.getByTestId('published-moment-video').filter({ visible: true }).first();
      await thumb.waitFor({ timeout: 20000 }).catch(() => {});
      await thumb.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(1500);
      if (noPoster) {
        expect(await thumb.locator('img[data-poster="1"]').count() === 0 && await thumb.locator('video').count() === 1, `${tag}: no poster on S3 → the first frame is drawn, as before`);
      } else {
        const pp = await posterShown(thumb);
        expect(pp.ok, `${tag}: the published video moment shows its poster ${JSON.stringify(pp)}`);
      }
      await shot(page, `${tag}-01-video-moment`);
      await context.close();
    }
  }

  // ── 1280 campaign page with an older video (no poster): timeline + Media tile fall back to the first frame ────────
  {
    const tag = '1280-campaign-no-poster';
    console.log(`-- ${tag}`);
    const { page, context } = await open({ width: 1280, height: 900, created: true, withVideo: true, noPoster: true });
    const card = page.getByText(/^Spring Open House/).filter({ visible: true }).first();
    await card.waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    await card.click();
    const videoCard = page.getByTestId('post-card-video').filter({ visible: true }).first();
    await videoCard.waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    expect(await videoCard.locator('video').count() === 1, `${tag}: the timeline card falls back to the first frame`);
    const tile = page.locator('h4', { hasText: 'Showroom_tour' }).first().locator('xpath=ancestor::*[.//video][1]');
    expect(await tile.locator('video').count() === 1, `${tag}: the Media tile falls back to the first frame (not a broken image)`);
    await shot(page, `${tag}-01-fallback`);
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c25 moment-videos checks passed');
process.exit(failures.length || relevant.length ? 1 : 0);
