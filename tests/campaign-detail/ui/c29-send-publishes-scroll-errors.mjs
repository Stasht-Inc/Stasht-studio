// Chris 29 Nov 2026, in the real app (App → Campaigns → campaign page → Send / Edit) at 1280 and 390:
// Point 1 ("we need to remove this step"): the Send card's top section is "Visibility" — View Only / Public / Private,
//   Public pre-selected, no "Publish now", no publish-first text. Save & Send publishes with the choice
//   (storeel-send publish_role), then the campaign page shows the green published box with its link. Save Changes
//   applies the choice only where a send can't: a live campaign switched to another mode, or Private (its link).
//   Unpublish stays.
// Point 2 ("Auto scroll to where the issue is!"): pressing Save & Send (top or bottom) while a reason stops it — or the
//   red "*To send now: …" line itself — scrolls to the field the reason is about, focuses it and flashes it
//   (data-st-flash). The buttons stay pressable (aria-disabled); the red line stays at the bottom.
// node tests/campaign-detail/ui/c29-send-publishes-scroll-errors.mjs   (needs the dev server: CD_BASE, default http://localhost:5351)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from './cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://localhost:5351';
const OUT = process.env.CD_SHOTS || '/private/tmp/claude-501/campaign-detail-ui/c29';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#6C60FF', '#F59E0B', '#10B981'][n % 3]}"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const post = (id, n) => ({
  id, name: `Moment ${n}`, title: `Moment ${n}`, description: '', master_image_link: img(n), image_link: img(n), media_url: img(n),
  capture_date: `2026-10-1${n} 10:00:00`, uploaded_at: `2026-10-1${n} 10:00:00`, parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [],
});
const LINK = `${BASE}/published-memory/thomas-jeeps`;
const BASE_CAMPAIGN = {
  id: 901, title: 'Thomas Jeeps Inventory', user_id: 707, slug: 'thomas-jeeps', category: { id: 5, name: 'Personal' }, sub_category: null, photos: { count: 2 },
  collaborators: [], user: { id: 707, name: 'Serpa Chrysler' }, created_at: '2026-10-01 10:00:00', location: 'Toronto, Canada', tags: [],
  min_uploaded_img_date: '2026-10-01', max_uploaded_img_date: '2026-10-01', last_update_img: null, share_message: null,
};

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }, { published = 0 } = {}) {
  const state = { published, url: published ? LINK : null, publishes: [], unpublishes: 0, puts: [], creates: 0, sendBodies: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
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
  const campaign = () => ({ ...BASE_CAMPAIGN, published: state.published, published_url: state.url });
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
      const all = [campaign()];
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: all, total: all.length }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Personal', memory_count: 1 }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories' && m === 'POST') { state.creates++; return route.fulfill({ json: { success: true, data: { id: 902, title: body?.title } } }); }
    if (p === '/memories/901' && m === 'GET') return route.fulfill({ json: { status: 'success', data: { memory: { ...campaign(), posts: [post(11, 1), post(12, 2)], linked_memories: [], widgets: [], unified_order: null } } } });
    if (p === '/memories/901' && m === 'PUT') { state.puts.push(body); return route.fulfill({ json: { success: true, data: campaign() } }); }
    if (p === '/memories/901/publish' && m === 'POST') {
      state.publishes.push(body);
      // As the API: a published campaign is toggled OFF unless switch_role asks to switch its mode.
      if (state.published && !body?.switch_role) { state.published = 0; state.url = null; return route.fulfill({ json: { status: 1, link: '', published: 0 } }); }
      state.published = Number(body?.role) || 1;
      state.url = state.published === 3 ? `${LINK}?access_token=tok123` : LINK;
      return route.fulfill({ json: { status: 1, link: state.url, published: state.published } });
    }
    if (p === '/memories/memory-unpublished' && m === 'POST') { state.unpublishes++; state.published = 0; state.url = null; return route.fulfill({ json: { success: true } }); }
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Personal', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/memories/901/storeel-audience-count') {
      const ch = body?.channels ?? [];
      return route.fulfill({ json: { success: true, data: { email: ch.includes('email') ? 1 : 0, sms: ch.includes('sms') ? 1 : 0, skipped: { no_email: 0, no_phone: 0, unsubscribed: 0, duplicate: 0 }, person: { email: null, sms: null, errors: {} } }, storeel: { max_messages: 1000, needed: ch.length, over_limit: false, sms: null, allowance: { plan: 'Professional', email_limit: 2500, sms_limit: 250, email_used: 0, sms_used: 0, email_pending: 0, sms_pending: 0, resets_at: '2026-12-01T05:00:00Z' } } } });
    }
    if (p === '/memories/901/storeel-send') {
      state.sendBodies.push(body);
      // As the API (StoreelBroadcasts::send): the mode asked for, else Public for an unpublished campaign; published in the send.
      const target = body?.publish_role ?? (state.published || 1);
      if (target === 3) return route.fulfill({ status: 422, json: { success: false, code: 'private_campaign', message: 'private' } });
      const publishedNow = !state.published;
      const switched = Boolean(state.published) && state.published !== target;
      state.published = target;
      state.url = LINK;
      const ch = { sent: 1, queued: 0, failed: 0 };
      return route.fulfill({ json: { success: true, data: { broadcast_id: `b-${state.sendBodies.length}`, memory_id: 901, status: 'sent', channels: ['sms'], subject: 'Thomas Jeeps Inventory', replayed: false, published_now: publishedNow, published: target, publish_switched: switched, texts_wait_until: null, counts: { recipients: 1, sent: 1, queued: 0, failed: 0, email: { sent: 0, queued: 0, failed: 0 }, sms: ch, skipped: { total: 0 } } } } });
    }
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 1, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p === '/newsletters/lead-options') return route.fulfill({ json: { success: true, data: { data: [], current_page: 1, last_page: 1, total: 0 } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(process.env.C29_STACK ? `${e.message} @ ${(e.stack || '').split('\n').slice(1, 4).join(' / ')}` : e.message));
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

const flow = (page) => page.getByRole('dialog', { name: 'Edit Campaign' });
const vis = (page) => flow(page).locator('#st-step-send #st-publishing');
const sendCard = (page) => flow(page).locator('#st-step-send');
const pageSend = (page) => page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first();
const bottomSend = (page) => flow(page).locator('#st-actions').getByRole('button', { name: 'Save & Send', exact: true });
const bottomSave = (page) => flow(page).locator('#st-actions').getByRole('button', { name: 'Save Changes', exact: true });
const topSend = (page) => flow(page).locator('[data-testid="st-top-send"]');
const checkedChoice = (page) => vis(page).locator('label:has(input[type="radio"]:checked)').evaluate((l) => l.querySelector('.font-semibold')?.textContent ?? '').catch(() => null);
const inViewport = async (page, loc) => {
  const box = await loc.boundingBox().catch(() => null);
  const vp = page.viewportSize();
  return Boolean(box && box.y >= -1 && box.x >= -1 && box.y + Math.min(box.height, 40) <= vp.height && box.x + box.width <= vp.width + 1);
};
const activeId = (page) => page.evaluate(() => document.activeElement?.id ?? '');
const flashed = (loc) => loc.evaluate((el) => el.hasAttribute('data-st-flash')).catch(() => false);
const toast = async (page, text) => { await page.getByText(text).first().waitFor({ timeout: 6000 }).catch(() => {}); return page.getByText(text).first().isVisible().catch(() => false); };
/** Scrolls the stepper so `loc` is far away (top or bottom), so a jump has to move it. */
const scrollAway = async (page, where) => {
  await flow(page).evaluate((el, w) => { const s = el.querySelector('.overflow-y-auto'); if (s) s.scrollTop = w === 'top' ? 0 : s.scrollHeight; }, where);
  await page.waitForTimeout(400);
};

async function openSend(page) {
  await pageSend(page).click();
  await flow(page).locator('#st-step-send').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);
    // ── Unpublished campaign: Send → Visibility, no Publish now; blocked Send jumps to the field; Send publishes ──
    {
      const { page, context, state } = await open({ width, height });
      await openCampaign(page);
      await openSend(page);
      expect(await flow(page).isVisible().catch(() => false), `${tag}: Send opens the stepper`);

      // Point 1: the section is Visibility, a plain choice; Public pre-selected; nothing about publishing first
      const vtext = (await vis(page).textContent().catch(() => '')) ?? '';
      expect(await vis(page).locator('#st-publishing-title').textContent() === 'Visibility', `${tag}: the section heading is "Visibility"`);
      expect(!(await flow(page).getByText('Publishing', { exact: true }).count()), `${tag}: no "Publishing" heading`);
      expect(!(await flow(page).getByRole('button', { name: /Publish now/ }).count()), `${tag}: no "Publish now" button`);
      expect(!/Publish now|Not published yet|publishes it with the option|applies right away/.test(vtext), `${tag}: no publish-first / right-away text (${vtext.slice(0, 160)})`);
      for (const [t, d] of [['View Only', 'Users can only view the campaign, no comments allowed'], ['Public', 'Anyone can view and leave comments'], ['Private', 'Only visible with a valid access token']]) {
        const card = vis(page).locator('label', { hasText: d });
        expect(await card.count() === 1 && ((await card.locator('.font-semibold').textContent()) ?? '') === t, `${tag}: card "${t}" — ${d}`);
      }
      expect(!/Publish as/.test(vtext), `${tag}: the cards are plain names (no "Publish as …")`);
      expect(await vis(page).getByRole('radiogroup').count() === 1 && await checkedChoice(page) === 'Public', `${tag}: Public is selected by default (${await checkedChoice(page)})`);
      expect(((await sendCard(page).textContent()) ?? '').includes('Optional — send it now or later from the campaign page.'), `${tag}: the optional-send line is kept`);
      await vis(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/${tag}-01-visibility-public-default.png` });

      // Point 2: Save & Send while nobody is chosen — the button is pressable (aria-disabled), the reason at the bottom
      const phone = sendCard(page).locator('#st-person-phone');
      const reason = flow(page).locator('#st-send-reason');
      expect(((await reason.textContent().catch(() => '')) ?? '') === '*To send now: Choose who gets this Storeel', `${tag}: the red line at the bottom says why (${await reason.textContent().catch(() => '')})`);
      expect(await bottomSend(page).getAttribute('aria-disabled') === 'true' && !(await bottomSend(page).evaluate((b) => b.disabled)), `${tag}: Save & Send is aria-disabled, not disabled`);
      expect(await bottomSend(page).getAttribute('aria-describedby') === 'st-send-reason', `${tag}: Save & Send is described by the reason`);
      await scrollAway(page, 'bottom');
      await page.screenshot({ path: `${OUT}/${tag}-02-blocked-reason-at-bottom.png` });
      await bottomSend(page).click({ force: true });
      await page.waitForTimeout(250);
      expect(await flashed(phone), `${tag}: bottom Save & Send → the phone box flashes`);
      await page.waitForTimeout(900);
      expect(await activeId(page) === 'st-person-phone', `${tag}: bottom Save & Send → the phone box is focused (${await activeId(page)})`);
      expect(await inViewport(page, phone), `${tag}: bottom Save & Send → the phone box is in the viewport`);
      // The Send card says the reason at its bottom (as Save & Send always did once tried): the person is told there too.
      expect(((await sendCard(page).locator('[data-nl-card-error]').textContent().catch(() => '')) ?? '') === 'Choose who gets this Storeel.', `${tag}: the Send card says the reason at its bottom`);
      expect(state.puts.length === 0 && state.sendBodies.length === 0, `${tag}: nothing saved or sent`);
      expect(((await reason.textContent().catch(() => '')) ?? '').includes('Choose who gets this Storeel'), `${tag}: the red line stays at the bottom`);
      await page.screenshot({ path: `${OUT}/${tag}-03-send-jumps-to-phone.png` });
      await page.waitForTimeout(1500);
      expect(!(await flashed(phone)), `${tag}: the flash goes after a moment`);

      // The red line itself
      await scrollAway(page, 'bottom');
      await flow(page).locator('[data-testid="st-send-reason-jump"]').click();
      await page.waitForTimeout(250);
      expect(await flashed(phone), `${tag}: red line → the phone box flashes`);
      await page.waitForTimeout(900);
      expect(await activeId(page) === 'st-person-phone' && await inViewport(page, phone), `${tag}: red line → the phone box is focused and in view`);
      await page.screenshot({ path: `${OUT}/${tag}-04-red-line-jumps-to-phone.png` });

      // The top Save & Send (Edit has it on phones too), from the top of the page (step 1): far from the Send card
      await scrollAway(page, 'top');
      await page.evaluate(() => document.activeElement?.blur());
      expect(!(await inViewport(page, phone)), `${tag}: (at the top of the page the phone box is off screen)`);
      await topSend(page).click({ force: true });
      await page.waitForTimeout(1100);
      expect(await activeId(page) === 'st-person-phone' && await inViewport(page, phone), `${tag}: top Save & Send → the phone box is focused and in view`);
      // Keyboard: Enter on the (aria-disabled) bottom button does the same
      await scrollAway(page, 'bottom');
      await bottomSend(page).focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(1100);
      expect(await activeId(page) === 'st-person-phone' && await inViewport(page, phone), `${tag}: keyboard Enter on Save & Send → the phone box`);

      // Other reasons go to their own field: the Message box…
      await phone.fill('4165550123');
      await page.waitForTimeout(1300);
      expect(((await reason.textContent().catch(() => '')) ?? '').includes('Write the message people will get with your campaign'), `${tag}: next reason: the message (${await reason.textContent().catch(() => '')})`);
      await scrollAway(page, 'top');
      await bottomSend(page).click({ force: true });
      await page.waitForTimeout(1100);
      const msgBox = sendCard(page).locator('#st-sms-text');
      expect(await activeId(page) === 'st-sms-text' && await inViewport(page, msgBox), `${tag}: no message → Save & Send goes to the Message box (${await activeId(page)})`);
      await page.screenshot({ path: `${OUT}/${tag}-05-send-jumps-to-message.png` });
      await msgBox.fill('New Jeeps in.');
      await page.waitForTimeout(900);
      // …and Private goes to the Visibility choice
      await vis(page).locator('label', { hasText: 'Only visible with a valid access token' }).click();
      await page.waitForTimeout(500);
      expect(((await vis(page).textContent()) ?? '').includes("A Private campaign can't be sent: only people with its private link can open it. Save Changes makes that link."), `${tag}: Private: the note says Save Changes makes its link`);
      expect(((await reason.textContent().catch(() => '')) ?? '').includes("Choose Public or View Only in Visibility. A Private campaign can't be sent"), `${tag}: Private → the reason names Visibility`);
      await scrollAway(page, 'bottom');
      await bottomSend(page).click({ force: true });
      await page.waitForTimeout(250);
      const privateCard = vis(page).locator('label', { hasText: 'Only visible with a valid access token' });
      expect(await flashed(privateCard), `${tag}: Private → Save & Send flashes the chosen Visibility card`);
      await page.waitForTimeout(900);
      expect(await page.evaluate(() => document.activeElement?.getAttribute('name') === 'st-publish-choice' && document.activeElement?.getAttribute('value') === '3'), `${tag}: Private → the Private choice is focused`);
      expect(await inViewport(page, privateCard), `${tag}: Private → the Visibility card is in view`);
      await page.screenshot({ path: `${OUT}/${tag}-06-send-jumps-to-visibility.png` });
      expect(state.puts.length === 0 && state.sendBodies.length === 0 && state.publishes.length === 0, `${tag}: still nothing saved, sent or published`);

      // Back to Public (the default) → Save & Send → the confirm → Send Now: published in the send, Public
      await vis(page).locator('label', { hasText: 'Anyone can view and leave comments' }).click();
      await page.waitForTimeout(600);
      expect(await bottomSend(page).getAttribute('aria-disabled') === null && !(await reason.count()), `${tag}: all filled in → Save & Send is on, no red line`);
      await bottomSend(page).click();
      const confirm = page.getByRole('dialog', { name: 'Send this Storeel now?' });
      await confirm.waitFor({ timeout: 8000 }).catch(() => {});
      expect(((await confirm.textContent().catch(() => '')) ?? '').includes('Sending publishes your campaign (Public), so people can open it.'), `${tag}: the confirm says sending publishes it (Public)`);
      await page.screenshot({ path: `${OUT}/${tag}-07-confirm-publishes-public.png` });
      await confirm.getByRole('button', { name: 'Send Now' }).click();
      await page.waitForTimeout(1800);
      expect(state.sendBodies.length === 1 && state.sendBodies[0]?.publish_role === 1, `${tag}: the send asks to publish Public (${JSON.stringify(state.sendBodies[0])})`);
      expect(state.publishes.length === 0, `${tag}: no separate publish call (the send publishes it)`);
      expect(state.published === 1, `${tag}: the campaign is published (Public)`);
      expect(await toast(page, 'Your campaign is now published (Public).'), `${tag}: the Sent toast says it is published (Public)`);
      expect(!(await flow(page).count()), `${tag}: sent → back on the campaign page`);
      // The green published box with the link, on the campaign page
      const box = page.getByText('Published Campaign').filter({ visible: true }).first();
      await box.waitFor({ timeout: 8000 }).catch(() => {});
      expect(await box.isVisible().catch(() => false), `${tag}: the green "Published Campaign" box shows`);
      const linkInput = page.locator(`input[value="${LINK}"]`).filter({ visible: true }).first();
      expect(await linkInput.count() > 0, `${tag}: the published link shows on the campaign page`);
      const green = await page.getByText('Published Campaign', { exact: true }).filter({ visible: true }).first().evaluate((el) => {
        for (let n = el; n; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (/gradient/.test(cs.backgroundImage)) return `${cs.borderTopColor} ${cs.backgroundImage.slice(0, 60)}`;
        }
        return null;
      }).catch(() => null);
      expect(Boolean(green && /rgb\(187, 247, 208\)/.test(green)), `${tag}: the published box is the green one (${green})`);
      await linkInput.scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `${OUT}/${tag}-08-sent-published-green-box.png` });

      // Reopen Send: Published · Public, Public selected, Unpublish + the link box kept, still no Publish now
      await openSend(page);
      const p2 = (await vis(page).textContent()) ?? '';
      expect(p2.includes('Published · Public') && await checkedChoice(page) === 'Public', `${tag}: reopened: Published · Public, Public selected`);
      expect(await vis(page).getByRole('button', { name: 'Unpublish', exact: true }).count() === 1 && p2.includes('Published Campaign'), `${tag}: reopened: Unpublish and the published box are kept`);
      expect(p2.includes("Unpublish applies right away. It doesn't need Save Changes."), `${tag}: reopened: Unpublish still applies right away`);
      expect(!(await flow(page).getByRole('button', { name: /Publish now/ }).count()), `${tag}: reopened: no Publish now`);
      await vis(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${OUT}/${tag}-09-reopened-published.png` });

      // A live campaign: choose View Only → Save Changes switches it (switch_role), no send
      await vis(page).locator('label', { hasText: 'Users can only view the campaign, no comments allowed' }).click();
      await page.waitForTimeout(400);
      expect(((await vis(page).textContent()) ?? '').includes('Save Changes or Save & Send changes it to View Only.'), `${tag}: live + View Only chosen: the note says Save Changes or Save & Send changes it`);
      expect(state.publishes.length === 0, `${tag}: choosing alone publishes nothing`);
      await bottomSave(page).click();
      await page.getByText('Public URL').first().waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(600);
      expect(state.puts.length >= 2 && JSON.stringify(state.publishes) === '[{"role":2,"switch_role":true}]', `${tag}: Save Changes → PUT, then POST /publish role 2 switch_role (${JSON.stringify(state.publishes)})`);
      expect(state.published === 2 && state.sendBodies.length === 1, `${tag}: now View Only, nothing sent`);
      await page.screenshot({ path: `${OUT}/${tag}-10-save-changes-switched-view-only.png` });
      await page.getByRole('button', { name: 'Done', exact: true }).filter({ visible: true }).last().click().catch(() => {});
      await page.waitForTimeout(800);
      expect(!(await flow(page).count()), `${tag}: Save Changes closed the stepper`);
      await context.close();
    }

    // ── Unpublished: Save Changes with Public (default) stays a draft; with Private it makes the private link ──
    {
      const { page, context, state } = await open({ width, height });
      await openCampaign(page);
      await openSend(page);
      await bottomSave(page).click();
      await page.getByText('Changes saved').first().waitFor({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(800);
      expect(state.puts.length === 1 && state.publishes.length === 0 && state.published === 0, `${tag}: unpublished + Public + Save Changes → saved, not published (${JSON.stringify(state.publishes)})`);
      await openSend(page);
      await vis(page).locator('label', { hasText: 'Only visible with a valid access token' }).click();
      await page.waitForTimeout(300);
      await bottomSave(page).click();
      // Chris 29 Nov 2026 (2b): Private shows no "Published!" modal — a "Private link saved" toast (c29b covers it all).
      expect(await toast(page, 'Private link saved'), `${tag}: Private + Save Changes → "Private link saved"`);
      await page.waitForTimeout(600);
      expect(!(await page.getByText('Public URL').filter({ visible: true }).count()), `${tag}: Private + Save Changes → no "Published!" modal`);
      expect(JSON.stringify(state.publishes) === '[{"role":3,"switch_role":true}]' && state.published === 3, `${tag}: unpublished + Private + Save Changes → POST /publish role 3 (${JSON.stringify(state.publishes)})`);
      expect(await page.locator(`input[value="${LINK}?access_token=tok123"]`).count() > 0 || await page.getByText(`${LINK}?access_token=tok123`).count() > 0, `${tag}: the private (access-token) link is shown`);
      await page.screenshot({ path: `${OUT}/${tag}-11-save-changes-private-link.png` });
      await context.close();
    }

    // ── Save reasons go to their field too: no title → Save Changes / Save & Send / the red line → the title ──
    {
      const { page, context, state } = await open({ width, height });
      await openCampaign(page);
      await openSend(page);
      const title = flow(page).getByPlaceholder('Give your campaign a meaningful title');
      await title.fill('');
      await page.waitForTimeout(300);
      const saveReason = flow(page).locator('#st-save-reason');
      expect(((await saveReason.textContent().catch(() => '')) ?? '') === '*Add a campaign title', `${tag}: no title → "*Add a campaign title" at the bottom`);
      expect(await bottomSave(page).getAttribute('aria-disabled') === 'true' && await bottomSend(page).getAttribute('aria-disabled') === 'true', `${tag}: no title → Save Changes and Save & Send are aria-disabled`);
      for (const [label, press] of [
        ['Save Changes', () => bottomSave(page).click({ force: true })],
        ['Save & Send', () => bottomSend(page).click({ force: true })],
        ['the red line', () => flow(page).locator('[data-testid="st-save-reason-jump"]').click()],
      ]) {
        await scrollAway(page, 'bottom');
        await page.evaluate(() => document.activeElement?.blur());
        await press();
        await page.waitForTimeout(250);
        const lit = await flashed(title);
        await page.waitForTimeout(900);
        const focused = await page.evaluate(() => document.activeElement?.getAttribute('placeholder') === 'Give your campaign a meaningful title');
        expect(lit && focused && await inViewport(page, title), `${tag}: no title → ${label} → the title is in view, focused, flashed`);
      }
      await page.screenshot({ path: `${OUT}/${tag}-12-no-title-jumps-to-title.png` });
      expect(state.puts.length === 0 && state.sendBodies.length === 0, `${tag}: nothing saved or sent without a title`);
      await context.close();
    }
  }

  // ── Create Campaign (new): no title → Save & Send goes to the title; no Publish now there (its Visibility: c29b) ──
  {
    const { page, context, state } = await open({ width: 1280, height: 900 });
    await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
    const create = page.getByRole('dialog', { name: 'Create Campaign' });
    await create.waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1500);
    expect(!(await create.getByRole('button', { name: /Publish now/ }).count()) && !(await create.getByText('Not published yet', { exact: false }).count()), '1280 create: no Publish now / publish-first text');
    const title = create.getByPlaceholder('Give your campaign a meaningful title');
    await title.fill('');
    await page.evaluate(() => document.activeElement?.blur());
    await create.locator('#st-actions').evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(400);
    await create.locator('#st-actions').getByRole('button', { name: 'Save & Send', exact: true }).click({ force: true });
    await page.waitForTimeout(250);
    const lit = await flashed(title);
    await page.waitForTimeout(900);
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('placeholder') === 'Give your campaign a meaningful title');
    expect(lit && focused && await inViewport(page, title), '1280 create: no title → Save & Send → the title is in view, focused, flashed');
    expect(state.creates === 0, '1280 create: nothing created');
    await page.screenshot({ path: `${OUT}/1280-13-create-no-title-jump.png` });
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c29 checks passed');
process.exit(failures.length ? 1 : 0);
