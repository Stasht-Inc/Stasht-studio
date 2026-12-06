// Chris 29 Nov 2026, answers to the c29 questions, in the real app (App → Campaigns) at 1280 and 390:
// 1b "Yes, show Visibility choice" in Create Campaign: its Send card has the same Visibility section as the campaign
//    page (View Only / Public / Private, Public pre-selected). Save & Send creates the campaign and sends with the
//    choice as publish_role. Private can't be sent: the red "*To send now: …" line says so and takes you to Visibility.
//    Save as Draft with Private creates the campaign and makes its private link (POST /memories/{id}/publish role 3).
// 2b "Private should not show Published": a Private save shows no "Published!" modal and no "Published" word — a
//    "Private link saved" toast, and the page's green box ("Private link", Private badge) keeps the link to copy.
//    Public / View Only keep the "Published!" modal.
// node tests/campaign-detail/ui/c29b-create-visibility-private-save.mjs   (needs the dev server: CD_BASE, default http://localhost:5351)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from './cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://localhost:5351';
const OUT = process.env.CD_SHOTS || '/private/tmp/claude-501/campaign-detail-ui/c29b';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#6C60FF', '#F59E0B', '#10B981'][n % 3]}"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const post = (id, n) => ({
  id, name: `Moment ${n}`, title: `Moment ${n}`, description: '', master_image_link: img(n), image_link: img(n), media_url: img(n),
  capture_date: `2026-10-1${n} 10:00:00`, uploaded_at: `2026-10-1${n} 10:00:00`, parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [],
});
const linkFor = (slug) => `${BASE}/published-memory/${slug}`;
const base = (id, title, slug) => ({
  id, title, user_id: 707, slug, category: { id: 5, name: 'Personal' }, sub_category: null, photos: { count: 2 },
  collaborators: [], user: { id: 707, name: 'Serpa Chrysler' }, created_at: '2026-10-01 10:00:00', location: 'Toronto, Canada', tags: [],
  min_uploaded_img_date: '2026-10-01', max_uploaded_img_date: '2026-10-01', last_update_img: null, share_message: null,
});

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

/** The app with one campaign (901, published as given). POST /memories makes 902; every call is recorded. */
async function open({ width, height }, { published = 0 } = {}) {
  const camps = new Map([[901, { ...base(901, 'Thomas Jeeps Inventory', 'thomas-jeeps'), published, published_url: published ? linkFor('thomas-jeeps') + (published === 3 ? '?access_token=tok901' : '') : null }]]);
  const state = { camps, publishes: [], creates: [], puts: [], sendBodies: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await context.addInitScript(() => {
    const geo = { getCurrentPosition: () => {}, watchPosition: () => 0, clearWatch: () => {} };
    try { Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => geo }); } catch { /* ignore */ }
  });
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
      const all = [...camps.values()];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: all.length }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Personal', memory_count: all.length }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories' && m === 'POST') {
      state.creates.push(body);
      camps.set(902, { ...base(902, body?.title ?? 'New', 'spring-open-house'), published: Number(body?.published) || 0, published_url: null });
      return route.fulfill({ json: { success: true, data: { id: 902, title: body?.title } } });
    }
    const one = p.match(/^\/memories\/(\d+)(\/.*)?$/);
    if (one && camps.has(Number(one[1]))) {
      const id = Number(one[1]);
      const c = camps.get(id);
      const rest = one[2] ?? '';
      if (rest === '' && m === 'GET') return route.fulfill({ json: { status: 'success', data: { memory: { ...c, posts: [post(id * 10 + 1, 1), post(id * 10 + 2, 2)], linked_memories: [], widgets: [], unified_order: null } } } });
      if (rest === '' && m === 'PUT') { state.puts.push({ id, body }); return route.fulfill({ json: { success: true, data: c } }); }
      if (rest === '/publish' && m === 'POST') {
        state.publishes.push({ id, ...body });
        // As the API: a published campaign is toggled OFF unless switch_role asks to switch its mode.
        if (c.published && !body?.switch_role) { c.published = 0; c.published_url = null; return route.fulfill({ json: { status: 1, link: '', published: 0 } }); }
        c.published = Number(body?.role) || 1;
        c.published_url = linkFor(c.slug) + (c.published === 3 ? `?access_token=tok${id}` : '');
        return route.fulfill({ json: { status: 1, link: c.published_url, published: c.published } });
      }
      if (rest === '/storeel-audience-count') {
        const ch = body?.channels ?? [];
        return route.fulfill({ json: { success: true, data: { email: ch.includes('email') ? 1 : 0, sms: ch.includes('sms') ? 1 : 0, skipped: { no_email: 0, no_phone: 0, unsubscribed: 0, duplicate: 0 }, person: { email: null, sms: null, errors: {} } }, storeel: { max_messages: 1000, needed: ch.length, over_limit: false, sms: null, allowance: { plan: 'Professional', email_limit: 2500, sms_limit: 250, email_used: 0, sms_used: 0, email_pending: 0, sms_pending: 0, resets_at: '2026-12-01T05:00:00Z' } } } });
      }
      if (rest === '/storeel-send') {
        state.sendBodies.push({ id, ...body });
        // As the API (StoreelBroadcasts::send): the mode asked for, else Public for an unpublished campaign.
        const target = body?.publish_role ?? (c.published || 1);
        if (target === 3) return route.fulfill({ status: 422, json: { success: false, code: 'private_campaign', message: 'private' } });
        const publishedNow = !c.published;
        const switched = Boolean(c.published) && c.published !== target;
        c.published = target;
        c.published_url = linkFor(c.slug);
        const ch = { sent: 1, queued: 0, failed: 0 };
        return route.fulfill({ json: { success: true, data: { broadcast_id: `b-${state.sendBodies.length}`, memory_id: id, status: 'sent', channels: ['sms'], subject: c.title, replayed: false, published_now: publishedNow, published: target, publish_switched: switched, texts_wait_until: null, counts: { recipients: 1, sent: 1, queued: 0, failed: 0, email: { sent: 0, queued: 0, failed: 0 }, sms: ch, skipped: { total: 0 } } } } });
      }
    }
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Personal', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p === '/newsletters/lead-options') return route.fulfill({ json: { success: true, data: { data: [], current_page: 1, last_page: 1, total: 0 } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(800);
  return { context, page, state };
}

const inViewport = async (page, loc) => {
  const box = await loc.boundingBox().catch(() => null);
  const vp = page.viewportSize();
  return Boolean(box && box.y >= -1 && box.x >= -1 && box.y + Math.min(box.height, 40) <= vp.height && box.x + box.width <= vp.width + 1);
};
const flashed = (loc) => loc.evaluate((el) => el.hasAttribute('data-st-flash')).catch(() => false);
const toastShown = async (page, text) => { await page.getByText(text).first().waitFor({ timeout: 6000 }).catch(() => {}); return page.getByText(text).first().isVisible().catch(() => false); };
const choiceCard = (scope, desc) => scope.locator('#st-step-send #st-publishing label', { hasText: desc });
const VIEW_ONLY = 'Users can only view the campaign, no comments allowed';
const PUBLIC = 'Anyone can view and leave comments';
const PRIVATE = 'Only visible with a valid access token';
const checkedChoice = (scope) => scope.locator('#st-step-send #st-publishing label:has(input[type="radio"]:checked)').evaluate((l) => l.querySelector('.font-semibold')?.textContent ?? '').catch(() => null);
const scrollAway = async (dialog, where) => {
  await dialog.evaluate((el, w) => { const s = el.querySelector('.overflow-y-auto'); if (s) s.scrollTop = w === 'top' ? 0 : s.scrollHeight; }, where);
  await dialog.page().waitForTimeout(400);
};
/** The "Published!" modal (phones: its header; wider: "Memory Published Successfully!"), or its Public URL field. */
const publishedModalShown = async (page) => {
  for (const t of ['Published!', 'Memory Published Successfully!', 'Public URL']) {
    if (await page.getByText(t, { exact: true }).filter({ visible: true }).count()) return true;
  }
  return false;
};
/** Visible text on the page that says "Published" (word), outside the sidebar's category list. */
const visiblePublishedWords = (page) => page.evaluate(() => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent ?? '';
    if (!/\bPublished\b/.test(t)) continue;
    const el = n.parentElement;
    if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
    if (el.closest('nav, aside, [data-sidebar], [role="navigation"]')) continue;
    out.push(t.trim().slice(0, 60));
  }
  return out;
});

async function openCreate(page, width) {
  if (width >= 1024) {
    await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
  } else {
    // Phones: the bottom bar's + → Create a Campaign.
    await page.locator('nav.phone-bottom-bar-pin button.rounded-full').first().click();
    await page.getByRole('button', { name: /Create a Campaign/ }).filter({ visible: true }).first().click();
  }
  const create = page.getByRole('dialog', { name: 'Create Campaign' });
  await create.waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return create;
}

async function fillCreate(page, create, title) {
  await create.getByPlaceholder('Give your campaign a meaningful title').fill(title);
  await create.locator('#st-person-phone').fill('4165550123');
  await create.locator('#st-sms-text').fill('Come see our spring open house.');
  await page.waitForTimeout(900);
}

const actions = (dialog) => dialog.locator('#st-actions');

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);

    // ── (a) Create Campaign: Visibility, Public by default; View Only is sent as publish_role 2 ──
    {
      const { page, context, state } = await open({ width, height });
      const create = await openCreate(page, width);
      expect(await create.isVisible().catch(() => false), `${tag} create: Create Campaign opens`);
      const vis = create.locator('#st-step-send #st-publishing');
      expect(await vis.count() === 1, `${tag} create: the Send card has the Visibility section`);
      expect(await vis.locator('#st-publishing-title').textContent().catch(() => '') === 'Visibility', `${tag} create: its heading is "Visibility"`);
      for (const [t, d] of [['View Only', VIEW_ONLY], ['Public', PUBLIC], ['Private', PRIVATE]]) {
        const card = choiceCard(create, d);
        expect(await card.count() === 1 && ((await card.locator('.font-semibold').textContent()) ?? '') === t, `${tag} create: card "${t}" — ${d}`);
      }
      expect(await checkedChoice(create) === 'Public', `${tag} create: Public is selected by default (${await checkedChoice(create)})`);
      const vtext = (await vis.textContent()) ?? '';
      expect(!/Publish now|Not published yet|Published|Unpublish/.test(vtext), `${tag} create: no Publish now / published status / Unpublish (${vtext.slice(0, 120)})`);
      expect(!(await create.getByRole('button', { name: /Publish now/ }).count()), `${tag} create: no Publish now button`);
      await vis.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/${tag}-01-create-visibility-public-default.png` });

      await fillCreate(page, create, 'Spring Open House');
      await choiceCard(create, VIEW_ONLY).click();
      await page.waitForTimeout(400);
      expect(await checkedChoice(create) === 'View Only', `${tag} create: View Only chosen`);
      expect(!(await create.locator('#st-send-reason').count()), `${tag} create: View Only can be sent (no red send line)`);
      await actions(create).getByRole('button', { name: 'Save & Send', exact: true }).click();
      const confirm = page.getByRole('dialog', { name: 'Send this Storeel now?' });
      await confirm.waitFor({ timeout: 10000 }).catch(() => {});
      const ctext = (await confirm.textContent().catch(() => '')) ?? '';
      expect(ctext.includes('View Only'), `${tag} create: the confirm says it publishes View Only (${ctext.slice(0, 200)})`);
      expect(state.creates.length === 1 && !state.creates[0]?.published, `${tag} create: Save & Send created it unpublished (${JSON.stringify(state.creates[0]?.published)})`);
      await page.screenshot({ path: `${OUT}/${tag}-02-create-view-only-confirm.png` });
      await confirm.getByRole('button', { name: 'Send Now' }).click();
      await page.waitForTimeout(1800);
      expect(state.sendBodies.length === 1 && state.sendBodies[0].id === 902 && state.sendBodies[0].publish_role === 2, `${tag} create: storeel-send carries publish_role 2 (${JSON.stringify(state.sendBodies[0])})`);
      expect(state.publishes.length === 0, `${tag} create: no separate publish call`);
      expect(await toastShown(page, 'Your campaign is now published (View Only).'), `${tag} create: Sent toast says View Only`);
      await context.close();
    }

    // ── (a) Create Campaign: Public (the default) is sent as publish_role 1 ──
    {
      const { page, context, state } = await open({ width, height });
      const create = await openCreate(page, width);
      await fillCreate(page, create, 'Spring Open House');
      await actions(create).getByRole('button', { name: 'Save & Send', exact: true }).click();
      const confirm = page.getByRole('dialog', { name: 'Send this Storeel now?' });
      await confirm.waitFor({ timeout: 10000 }).catch(() => {});
      expect(((await confirm.textContent().catch(() => '')) ?? '').includes('Sending publishes your campaign (Public)'), `${tag} create: the confirm says it publishes Public`);
      await confirm.getByRole('button', { name: 'Send Now' }).click();
      await page.waitForTimeout(1800);
      expect(state.sendBodies.length === 1 && state.sendBodies[0].publish_role === 1, `${tag} create: storeel-send carries publish_role 1 (${JSON.stringify(state.sendBodies[0])})`);
      await context.close();
    }

    // ── (a) Create Campaign, Private: can't be sent — the clickable reason goes to Visibility; Save as Draft makes the link ──
    {
      const { page, context, state } = await open({ width, height });
      const create = await openCreate(page, width);
      await fillCreate(page, create, 'Spring Open House');
      const privateCard = choiceCard(create, PRIVATE);
      await privateCard.click();
      await page.waitForTimeout(500);
      const vtext = (await create.locator('#st-step-send #st-publishing').textContent()) ?? '';
      expect(vtext.includes("A Private campaign can't be sent: only people with its private link can open it. Save as Draft makes that link."), `${tag} create private: the note names Save as Draft`);
      const reason = create.locator('#st-send-reason');
      expect(((await reason.textContent().catch(() => '')) ?? '').includes("Choose Public or View Only in Visibility. A Private campaign can't be sent"), `${tag} create private: the red line at the bottom says why (${await reason.textContent().catch(() => '')})`);
      const send = actions(create).getByRole('button', { name: 'Save & Send', exact: true });
      expect(await send.getAttribute('aria-disabled') === 'true' && !(await send.evaluate((b) => b.disabled)), `${tag} create private: Save & Send is aria-disabled (pressable)`);
      // The red line itself → Visibility
      await scrollAway(create, 'top');
      await scrollAway(create, 'bottom');
      await page.evaluate(() => document.activeElement?.blur());
      await create.locator('[data-testid="st-send-reason-jump"]').click();
      await page.waitForTimeout(250);
      expect(await flashed(privateCard), `${tag} create private: red line → the Private card flashes`);
      await page.waitForTimeout(900);
      expect(await page.evaluate(() => document.activeElement?.getAttribute('name') === 'st-publish-choice' && document.activeElement?.getAttribute('value') === '3'), `${tag} create private: red line → the Private choice is focused`);
      expect(await inViewport(page, privateCard), `${tag} create private: red line → Visibility is in view`);
      await page.screenshot({ path: `${OUT}/${tag}-03-create-private-reason-jumps-to-visibility.png` });
      // Save & Send (from the top of the page) → Visibility too, nothing made
      await scrollAway(create, 'top');
      await page.evaluate(() => document.activeElement?.blur());
      await send.click({ force: true });
      await page.waitForTimeout(1100);
      expect(await page.evaluate(() => document.activeElement?.getAttribute('value') === '3') && await inViewport(page, privateCard), `${tag} create private: Save & Send → the Private choice, in view`);
      expect(state.creates.length === 0 && state.sendBodies.length === 0 && state.publishes.length === 0, `${tag} create private: nothing created, sent or published`);

      // Save as Draft → POST /memories, then POST /memories/902/publish role 3; no Published!, "Private link saved"
      await actions(create).getByRole('button', { name: 'Save as Draft', exact: true }).click();
      const saved = await toastShown(page, 'Private link saved');
      expect(saved, `${tag} create private: "Private link saved" toast`);
      expect(state.creates.length === 1 && JSON.stringify(state.publishes) === '[{"id":902,"role":3,"switch_role":true}]', `${tag} create private: created, then POST /memories/902/publish role 3 (${JSON.stringify(state.publishes)})`);
      expect(state.sendBodies.length === 0, `${tag} create private: nothing sent`);
      expect(!(await publishedModalShown(page)), `${tag} create private: no "Published!" modal`);
      expect(!(await page.getByText('Saved as a draft', { exact: false }).filter({ visible: true }).count()), `${tag} create private: not "Saved as a draft"`);
      await page.waitForTimeout(600);
      expect(!(await create.count()), `${tag} create private: Create Campaign closed`);
      await page.screenshot({ path: `${OUT}/${tag}-04-create-private-saved-toast.png` });

      // The new campaign's card says Private; its page shows the private link (no "Published")
      const card = page.getByText(/^Spring Open House/).filter({ visible: true }).first();
      await card.waitFor({ timeout: 15000 }).catch(() => {});
      expect(await card.isVisible().catch(() => false), `${tag} create private: the new campaign is in the list`);
      await card.click().catch(() => {});
      await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const privLink = page.locator(`input[value="${linkFor('spring-open-house')}?access_token=tok902"]`).filter({ visible: true }).first();
      expect(await privLink.count() > 0, `${tag} create private: its page shows the private link`);
      expect(await page.getByText('Private link', { exact: true }).filter({ visible: true }).count() > 0, `${tag} create private: the green box says "Private link"`);
      const words = await visiblePublishedWords(page);
      expect(!words.length, `${tag} create private: no "Published" on the campaign page (${JSON.stringify(words)})`);
      await privLink.scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `${OUT}/${tag}-05-create-private-campaign-page-link.png` });
      await context.close();
    }

    // ── (b) Campaign page, unpublished → Private + Save Changes: no Published!, the link is shown and copyable ──
    {
      const { page, context, state } = await open({ width, height });
      await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().click();
      await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click();
      const flow = page.getByRole('dialog', { name: 'Edit Campaign' });
      await flow.locator('#st-step-send').waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await choiceCard(flow, PRIVATE).click();
      await page.waitForTimeout(300);
      await actions(flow).getByRole('button', { name: 'Save Changes', exact: true }).click();
      const saved = await toastShown(page, 'Private link saved');
      await page.waitForTimeout(800);
      expect(saved, `${tag} page private: "Private link saved" toast`);
      expect(JSON.stringify(state.publishes) === '[{"id":901,"role":3,"switch_role":true}]', `${tag} page private: POST /publish role 3 (${JSON.stringify(state.publishes)})`);
      expect(!(await publishedModalShown(page)), `${tag} page private: no "Published!" modal`);
      expect(!(await page.getByText('Changes saved', { exact: true }).filter({ visible: true }).count()), `${tag} page private: one toast (not also "Changes saved")`);
      expect(!(await flow.count()), `${tag} page private: back on the campaign page`);
      const privLink = page.locator(`input[value="${linkFor('thomas-jeeps')}?access_token=tok901"]`).filter({ visible: true }).first();
      expect(await privLink.count() > 0, `${tag} page private: the private link is shown on the page`);
      expect(await page.getByText('Private link', { exact: true }).filter({ visible: true }).count() > 0, `${tag} page private: the green box's heading is "Private link"`);
      const words = await visiblePublishedWords(page);
      expect(!words.length, `${tag} page private: no "Published" on the page (${JSON.stringify(words)})`);
      await page.screenshot({ path: `${OUT}/${tag}-06-page-private-saved-no-published.png` });
      // Copy: the link goes to the clipboard
      const copyBtn = privLink.locator('xpath=..').getByRole('button').first();
      await copyBtn.click();
      expect(await toastShown(page, 'Link copied to clipboard'), `${tag} page private: Copy → "Link copied to clipboard"`);
      const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
      expect(clip === `${linkFor('thomas-jeeps')}?access_token=tok901`, `${tag} page private: the clipboard has the private link (${clip})`);
      // Reopen Send: no "Published · Private", the box says Private link, the line says Private link only
      await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click();
      await flow.locator('#st-step-send').waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const vis = flow.locator('#st-step-send #st-publishing');
      const vtext = (await vis.textContent()) ?? '';
      expect(!/Published/.test(vtext), `${tag} page private: the Visibility section never says "Published" (${vtext.slice(0, 160)})`);
      expect(vtext.includes("Private link only: it can't be sent.") && vtext.includes('Private link'), `${tag} page private: it says Private link only, and the box is "Private link"`);
      expect(await checkedChoice(flow) === 'Private', `${tag} page private: Private is selected`);
      expect(await vis.locator(`input[value="${linkFor('thomas-jeeps')}?access_token=tok901"]`).count() === 1, `${tag} page private: the private link is in the Send card too`);
      expect(await vis.getByRole('button', { name: 'Unpublish', exact: true }).count() === 1, `${tag} page private: Unpublish is kept`);
      await vis.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/${tag}-07-page-private-send-card.png` });
      await context.close();
    }

    // ── (c) Public still shows "Published!": a private campaign switched to Public with Save Changes ──
    {
      const { page, context, state } = await open({ width, height }, { published: 3 });
      // The grid card says Private (its own badge, unchanged)
      const cardBadge = page.locator('span', { hasText: /^Private$/ }).filter({ visible: true }).first();
      expect(await cardBadge.count() > 0, `${tag} public: the private campaign's card says "Private"`);
      await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().click();
      await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click();
      const flow = page.getByRole('dialog', { name: 'Edit Campaign' });
      await flow.locator('#st-step-send').waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await choiceCard(flow, PUBLIC).click();
      await page.waitForTimeout(300);
      await actions(flow).getByRole('button', { name: 'Save Changes', exact: true }).click();
      await page.getByText('Public URL').first().waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(600);
      expect(JSON.stringify(state.publishes) === '[{"id":901,"role":1,"switch_role":true}]', `${tag} public: POST /publish role 1 switch_role (${JSON.stringify(state.publishes)})`);
      expect(await publishedModalShown(page), `${tag} public: the "Published!" modal shows`);
      expect(!(await page.getByText('Private link saved').filter({ visible: true }).count()), `${tag} public: no "Private link saved"`);
      await page.screenshot({ path: `${OUT}/${tag}-08-public-still-published-modal.png` });
      await page.getByRole('button', { name: 'Done', exact: true }).filter({ visible: true }).last().click().catch(() => {});
      await page.waitForTimeout(800);
      expect(await page.getByText('Published Campaign', { exact: true }).filter({ visible: true }).count() > 0, `${tag} public: the green box says "Published Campaign"`);
      // (the "Published" detector used above does see the word when it is there)
      expect((await visiblePublishedWords(page)).some((w) => w.startsWith('Published Campaign')), `${tag} public: (detector sees "Published Campaign")`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c29b checks passed');
process.exit(failures.length ? 1 : 0);
