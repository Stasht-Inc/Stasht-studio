// Chris, 9 Dec 2026: the "Add Before & After" window had its own UI (plain "Add caption..." boxes) and no solid
// background (the campaign page showed through it and the page's round "+" sat on its Cancel). In the real app
// (Campaigns → campaign page), every API mocked, at 1280 and 390:
//  - "+" after Moment 1 → Before & After opens the window: white panel, nothing from the page on top of it, Cancel and
//    Save not covered.
//  - Each photo has the moment card's "+ Add caption" and "AI suggest" links (AddCaptionLinks, as PostCard).
//  - AI suggest checks credits (/ai-credits/check), asks for the tone, and calls the moment caption endpoint
//    (/memory-images/suggested-description) with the photo; the answer fills the caption; Retry AI Assist shows.
//  - "+ Add caption" opens a caption box; Save uploads both photos and sends both captions.
// node tests/leads/ui/c9dec-before-after-dialog.mjs  (CD_BASE = dev server, default http://localhost:5198;
//   CD_SHOTS = screenshot dir; CD_ONLY = one width only)
import { mkdirSync } from 'fs';
import { deflateSync } from 'zlib';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://localhost:5198';
const OUT = process.env.CD_SHOTS || '/private/tmp/claude-501/c9dec-dialog';
mkdirSync(OUT, { recursive: true });

// A small solid-colour PNG (the caption endpoint takes JPEG/PNG/WebP data URLs).
function png(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#DC2626', '#F59E0B', '#10B981'][n % 3]}"/></svg>`;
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
const AI_TEXT = 'A tired old kitchen before the makeover.';

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { widgets: [], widgetPosts: [], photoUploads: 0, creditChecks: [], suggestCalls: [], nextWidget: 8000 };
  const posts = [post(11, 1), post(12, 2), post(13, 3)];
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US' });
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
    if (p === '/memories/901/widgets/photo' && m === 'POST') {
      state.photoUploads++;
      return route.fulfill({ json: { success: true, data: { url: `${BASE}/cd-img/${state.photoUploads}.jpg` } } });
    }
    if (p === '/memories/901/widgets' && m === 'POST') {
      const w = { id: state.nextWidget++, widget_type: body.widget_type, after_post_id: body.after_post_id, widget_order: body.widget_order ?? 0, widget_data: body.widget_data, admin_approval: 1, is_visible: true, created_at: '2026-12-09 10:00:00' };
      state.widgets.push(w);
      state.widgetPosts.push(body);
      return route.fulfill({ json: { success: true, data: w } });
    }
    // AICreditController@checkCredits / MediaController@suggestedDescription shapes.
    if (p === '/ai-credits/check') { state.creditChecks.push(body); return route.fulfill({ json: { status: 1, data: { has_sufficient_credits: true, total_available: 50, credits_needed: 1 } } }); }
    if (p === '/memory-images/suggested-description') { state.suggestCalls.push(body); return route.fulfill({ json: { status: 1, description: body?.no_credit ? `${AI_TEXT} (again)` : AI_TEXT } }); }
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

// Every sampled point inside the panel hits the panel itself (nothing from the page drawn over it).
const coverage = (dialog) => dialog.evaluate((el) => {
  const r = el.getBoundingClientRect();
  const misses = [];
  for (const fx of [0.05, 0.25, 0.5, 0.75, 0.95]) for (const fy of [0.03, 0.25, 0.5, 0.75, 0.97]) {
    const x = r.left + r.width * fx; const y = r.top + r.height * fy;
    if (y < 0 || y >= window.innerHeight || x < 0 || x >= window.innerWidth) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !el.contains(hit)) misses.push(`${Math.round(x)},${Math.round(y)}:${hit?.tagName}.${(hit?.className || '').toString().slice(0, 40)}`);
  }
  return { bg: getComputedStyle(el).backgroundColor, misses };
});
const unobstructed = (btn) => btn.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit); });

try {
  // 390: the phone "+" menu
  // has no Before & After (only the timeline "+" does), so the window is opened at 1280 and the screen narrowed.
  for (const [width, height, phoneAfter] of (process.env.CD_ONLY ? [[Number(process.env.CD_ONLY), 1112]] : [[1280, 900], [1280, 900, [390, 844]]])) {
    const tag = phoneAfter ? String(phoneAfter[0]) : String(width);
    const { page, context, state } = await open({ width, height });
    await openCampaign(page);

    // Reference: the moment card's own "+ Add description" / "AI suggest" (Moment 1 has no caption).
    const momentLinks = page.getByRole('button', { name: /Add description/ }).filter({ visible: true }).first();
    if (await momentLinks.count()) {
      await momentLinks.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(400);
      const box = await momentLinks.locator('xpath=ancestor::div[1]/ancestor::div[1]').boundingBox().catch(() => null);
      if (box) await page.screenshot({ path: `${OUT}/${tag}-moment-caption-links.png`, clip: { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 120), width: Math.min(width - Math.max(0, box.x - 20), box.width + 40), height: box.height + 160 } }).catch(() => {});
    }
    expect(await momentLinks.count() > 0, `${tag}: the moment card shows "+ Add description" (the pattern being reused)`);

    // "+" after Moment 1 → Before & After.
    const phonePlus = page.locator('[data-testid="phone-add-plus"][data-after-post-id="11"][data-after-widget-id=""]').filter({ visible: true }).first();
    if (await phonePlus.count()) {
      await phonePlus.scrollIntoViewIfNeeded().catch(() => {});
      await phonePlus.locator('button').first().click();
      await page.waitForTimeout(500);
      await page.locator('button, [role="menuitem"]').filter({ hasText: /^Before & After/ }).filter({ visible: true }).first().click();
    } else {
      const plus = page.locator('[data-testid="timeline-add-plus"][data-after-post-id="11"][data-after-widget-id=""]').filter({ visible: true }).first();
      await plus.scrollIntoViewIfNeeded().catch(() => {});
      await plus.getByRole('button', { name: 'Add Widget' }).click();
      await page.getByTestId('add-widget-chooser').getByRole('menuitem', { name: /^Before & After/ }).filter({ visible: true }).first().click();
    }
    const dialog = page.getByTestId('before-after-dialog');
    await dialog.waitFor({ state: 'visible', timeout: 8000 });
    if (phoneAfter) { await page.setViewportSize({ width: phoneAfter[0], height: phoneAfter[1] }); await page.waitForTimeout(600); }
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${tag}-1-opened.png` });

    let cov = await coverage(dialog);
    expect(cov.bg === 'rgb(255, 255, 255)', `${tag}: the panel is solid white (${cov.bg})`);
    expect(cov.misses.length === 0, `${tag}: nothing from the page is drawn over the panel (${cov.misses.slice(0, 3).join(' | ')})`);

    for (const side of ['before', 'after']) {
      const slot = dialog.getByTestId(`before-after-${side}`);
      expect(await slot.getByTestId(`before-after-${side}-add-caption`).isVisible(), `${tag}: ${side}: "+ Add caption" link`);
      expect((await slot.getByTestId(`before-after-${side}-add-caption`).innerText()).replace(/\s+/g, ' ').trim() === '+ Add caption', `${tag}: ${side}: it reads "+ Add caption"`);
      expect(await slot.getByTestId(`before-after-${side}-ai-suggest`).isVisible(), `${tag}: ${side}: "AI suggest" link`);
      expect(await slot.getByTestId(`before-after-${side}-ai-suggest`).isDisabled(), `${tag}: ${side}: AI suggest waits for a photo`);
      expect(await slot.getByPlaceholder('Add caption...').count() === 0, `${tag}: ${side}: the old plain "Add caption..." box is gone`);
    }

    // Photos.
    await dialog.locator('#before-after-before-file').setInputFiles({ name: 'before.png', mimeType: 'image/png', buffer: png(80, 60, [180, 40, 40]) });
    await dialog.locator('#before-after-after-file').setInputFiles({ name: 'after.png', mimeType: 'image/png', buffer: png(80, 60, [40, 140, 80]) });
    await page.waitForTimeout(400);

    // Before: AI suggest → tone → filled.
    const beforeSlot = dialog.getByTestId('before-after-before');
    await beforeSlot.getByTestId('before-after-before-ai-suggest').click();
    const tone = page.getByText('What tone would you like to use?');
    await tone.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    expect(await tone.isVisible(), `${tag}: AI suggest opens the moment tone chooser`);
    await page.screenshot({ path: `${OUT}/${tag}-2-tone.png` });
    await page.getByRole('button', { name: /Personal/ }).filter({ visible: true }).first().click();
    const beforeCaption = beforeSlot.getByTestId('before-after-before-caption');
    await beforeCaption.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    expect(await dialog.isVisible(), `${tag}: the window stays open after picking a tone`);
    expect(state.creditChecks.length === 1 && state.creditChecks[0]?.operation_type === 'ai_captions', `${tag}: credits checked like the moment flow (${JSON.stringify(state.creditChecks)})`);
    const call = state.suggestCalls[0];
    expect(!!call && /^data:image\/png;base64,/.test(call.image) && call.tone === 'personal' && String(call.memory_id) === '901' && !call.no_credit,
      `${tag}: /memory-images/suggested-description called with the photo, tone and campaign (${call ? JSON.stringify({ ...call, image: call.image?.slice(0, 30) }) : 'none'})`);
    expect(await beforeCaption.inputValue() === AI_TEXT, `${tag}: the AI caption fills the Before caption (${await beforeCaption.inputValue().catch(() => '')})`);
    const retry = beforeSlot.getByTestId('before-after-before-retry');
    expect(await retry.isVisible(), `${tag}: "Retry AI Assist" shows after the suggestion`);
    await retry.click();
    await page.waitForTimeout(600);
    expect(state.suggestCalls.length === 2 && state.suggestCalls[1].no_credit === 1, `${tag}: Retry asks again with no_credit (${JSON.stringify(state.suggestCalls.map((c) => c.no_credit ?? 0))})`);
    expect(await beforeCaption.inputValue() === `${AI_TEXT} (again)`, `${tag}: the retried caption replaces it`);

    // After: "+ Add caption" → typed.
    const afterSlot = dialog.getByTestId('before-after-after');
    await afterSlot.getByTestId('before-after-after-add-caption').click();
    const afterCaption = afterSlot.getByTestId('before-after-after-caption');
    expect(await afterCaption.isVisible(), `${tag}: "+ Add caption" opens the caption box`);
    await afterCaption.fill('Brand new kitchen');
    await page.waitForTimeout(300);

    cov = await coverage(dialog);
    expect(cov.misses.length === 0, `${tag}: filled in, still nothing over the panel (${cov.misses.slice(0, 3).join(' | ')})`);
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true }).last();
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    await save.scrollIntoViewIfNeeded().catch(() => {});
    expect(await unobstructed(cancel), `${tag}: Cancel is not covered by anything`);
    expect(await unobstructed(save), `${tag}: Save is not covered by anything`);
    await dialog.getByTestId('before-after-before').scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: `${OUT}/${tag}-3-filled.png` });
    await save.scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: `${OUT}/${tag}-4-footer.png` });

    await save.click();
    await page.waitForTimeout(2000);
    const sent = state.widgetPosts[0];
    expect(state.photoUploads === 2, `${tag}: both photos uploaded (${state.photoUploads})`);
    expect(!!sent && sent.widget_type === 'before_after' && String(sent.after_post_id) === '11', `${tag}: the widget was saved after Moment 1 (${JSON.stringify(sent && [sent.widget_type, sent.after_post_id])})`);
    expect(sent?.widget_data?.before_caption === `${AI_TEXT} (again)` && sent?.widget_data?.after_caption === 'Brand new kitchen', `${tag}: Save sends both captions (${JSON.stringify(sent?.widget_data)})`);
    expect(!(await dialog.isVisible().catch(() => false)), `${tag}: the window closes after Save`);
    await page.screenshot({ path: `${OUT}/${tag}-5-saved.png` });
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c9dec before-after dialog checks passed');
process.exit(failures.length ? 1 : 0);
