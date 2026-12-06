// Chris 29 Nov 2026: "I just sent a storeel to me@cbeckermann.com. It said it was sent, but after you send it, it should
// take you to the leads window ... SMS does not work that way. It sends the text and shows up in leads." In the real app
// (App → Campaigns) at 1280 and 390. Chris 30 Nov 2026: "It should take you to the leads screen, and show it as a new
// lead row as pending. We can show it as yellow and then after a few seconds, it converts to white."
//  A. Campaign page → Send → a Single person → Save & Send → Send Now: the Sent toast as before, then the Leads LIST (no
//     conversation open) with that person's row in view and yellow; ~4s later it is back to its usual background;
//     clicking the row still opens the conversation.
//  B. Create Campaign → Save & Send to a Single person: the same.
//  C. A send that answers no lead_id (bulk sends, or an older API): stays on the campaign page, green published box shown.
//  D. The list as filtered doesn't have the lead (GET /leads without lead_id answers none): it is looked up by lead_id
//     and put at the top, flashing.
// node tests/campaign-detail/ui/c29-storeel-send-to-leads.mjs   (needs the dev server: CD_BASE, default http://localhost:5361;
//   CD_SHOTS = screenshot dir). Every API call is answered here and every non-local request is aborted.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from './cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://localhost:5361';
const OUT = process.env.CD_SHOTS || '/private/tmp/claude-501/campaign-detail-ui/c29-leads';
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

const now = new Date().toISOString();
/** The person's lead as GET /leads lists it once the send assigned it to the sender (a direct lead: no campaign). */
const leadRow = (id) => ({
  id, source: 'memory', user: { id: null, name: null, email: 'me@cbeckermann.example', phone_number: '+14165550123' },
  story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [],
  messages_count: 1, sent_count: 1, received_count: 0, unread_count: 0, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now,
  last_activity_at: now, property_id: null, assignee: { id: 707, name: 'Main Dealer' },
  latest_message: { body: 'Come see our spring open house.', direction: 'outbound', channel: 'sms', sender_name: 'Main Dealer', sent_at: now, attachment_name: null },
  notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null,
  claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false,
});
const messagesFor = () => [
  { id: 334, parent_message_id: null, direction: 'outbound', channel: 'sms', body: 'Come see our spring open house.\n\nhttps://restapi.stasht.com/s/abc', subject: null, status: 'sent', is_ai: false, is_read: true, sent_at: now, sender_name: 'Main Dealer', attachments: [] },
];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

/** The app with campaign 901 (unpublished). POST /memories makes 902. storeel-send answers `leadId` (null: none;
 *  `omitLeadId`: no lead_id key at all, as an older API). */
async function open({ width, height }, { leadId = null, omitLeadId = false, hiddenByFilters = false } = {}) {
  const camps = new Map([[901, { ...base(901, 'Thomas Jeeps Inventory', 'thomas-jeeps'), published: 0, published_url: null }]]);
  const state = { camps, creates: [], sendBodies: [], leadsQueries: [], messageLoads: [] };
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
      camps.set(902, { ...base(902, body?.title ?? 'New', 'spring-open-house'), published: 0, published_url: null });
      return route.fulfill({ json: { success: true, data: { id: 902, title: body?.title } } });
    }
    const one = p.match(/^\/memories\/(\d+)(\/.*)?$/);
    if (one && camps.has(Number(one[1]))) {
      const id = Number(one[1]);
      const c = camps.get(id);
      const rest = one[2] ?? '';
      if (rest === '' && m === 'GET') return route.fulfill({ json: { status: 'success', data: { memory: { ...c, posts: [post(id * 10 + 1, 1), post(id * 10 + 2, 2)], linked_memories: [], widgets: [], unified_order: null } } } });
      if (rest === '' && m === 'PUT') return route.fulfill({ json: { success: true, data: c } });
      if (rest === '/storeel-audience-count') {
        const ch = body?.channels ?? [];
        return route.fulfill({ json: { success: true, data: { email: ch.includes('email') ? 1 : 0, sms: ch.includes('sms') ? 1 : 0, skipped: { no_email: 0, no_phone: 0, unsubscribed: 0, duplicate: 0 }, person: { email: null, sms: null, errors: {} } }, storeel: { max_messages: 1000, needed: ch.length, over_limit: false, sms: null, allowance: { plan: 'Professional', email_limit: 2500, sms_limit: 250, email_used: 0, sms_used: 0, email_pending: 0, sms_pending: 0, resets_at: '2026-12-01T05:00:00Z' } } } });
      }
      if (rest === '/storeel-send') {
        state.sendBodies.push({ id, ...body });
        // As the API (StoreelBroadcasts::send): published in the send; a Single person send answers its lead_id.
        const target = body?.publish_role ?? (c.published || 1);
        const publishedNow = !c.published;
        c.published = target;
        c.published_url = linkFor(c.slug);
        const data = { broadcast_id: `b-${state.sendBodies.length}`, memory_id: id, status: 'sent', channels: ['sms'], subject: c.title, replayed: false, published_now: publishedNow, published: target, publish_switched: false, texts_wait_until: null, counts: { recipients: 1, sent: 1, queued: 0, failed: 0, email: { sent: 0, queued: 0, failed: 0 }, sms: { sent: 1, queued: 0, failed: 0 }, skipped: { total: 0 } } };
        if (!omitLeadId) data.lead_id = leadId;
        return route.fulfill({ json: { success: true, data } });
      }
    }
    if (p === '/leads' && m === 'GET') {
      state.leadsQueries.push(url.search);
      // hiddenByFilters: only the by-id lookup (lead_id=) finds it.
      const leads = leadId && (!hiddenByFilters || url.searchParams.get('lead_id') === String(leadId)) ? [leadRow(leadId)] : [];
      return route.fulfill({ json: { total: leads.length, status_counts: {}, messages_total: leads.length, tab_counts: { open: leads.length, closed: 0 }, leads, team_leads: null, meta: { total_pages: 1 } } });
    }
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    const msgs = p.match(/^\/leads\/(\d+)\/messages$/);
    if (msgs) { state.messageLoads.push(Number(msgs[1])); return route.fulfill({ json: { messages: messagesFor(), events: [], visitor_online: false, widget_ai: null } }); }
    if (/^\/leads\/\d+\/messages\/mark-read$/.test(p)) return route.fulfill({ json: { marked_read: 0 } });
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

const toastShown = async (page, text) => { await page.getByText(text).first().waitFor({ timeout: 6000 }).catch(() => {}); return page.getByText(text).first().isVisible().catch(() => false); };
const edit = (page) => page.getByRole('dialog', { name: 'Edit Campaign' });
const actions = (dialog) => dialog.locator('#st-actions');
const noHorizontalScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function openCampaignSend(page) {
  await page.getByText(/^Thomas Jeeps Inventory/).filter({ visible: true }).first().click();
  await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Send', exact: true }).filter({ visible: true }).first().click();
  await edit(page).locator('#st-step-send').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return edit(page);
}

async function openCreate(page, width) {
  if (width >= 1024) {
    await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
  } else {
    await page.locator('nav.phone-bottom-bar-pin button.rounded-full').first().click();
    await page.getByRole('button', { name: /Create a Campaign/ }).filter({ visible: true }).first().click();
  }
  const create = page.getByRole('dialog', { name: 'Create Campaign' });
  await create.waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return create;
}

async function fillPerson(page, dialog) {
  await dialog.locator('#st-person-phone').fill('4165550123');
  await dialog.locator('#st-sms-text').fill('Come see our spring open house.');
  await page.waitForTimeout(1000);
}

async function sendNow(page, dialog) {
  await actions(dialog).getByRole('button', { name: 'Save & Send', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Send this Storeel now?' });
  await confirm.waitFor({ timeout: 10000 }).catch(() => {});
  await confirm.getByRole('button', { name: 'Send Now' }).click();
}

const AMBER_100 = 'rgb(254, 243, 199)';
const rowOf = (page, id) => page.locator(`[data-lead-row="${id}"]`).filter({ visible: true }).first();
const bgOf = (loc) => loc.evaluate((el) => getComputedStyle(el).backgroundColor).catch(() => '');
const inViewport = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }).catch(() => false);
const conversationBubble = (page) => page.locator('[data-outbound-bubble]').filter({ visible: true, hasText: 'Come see our spring open house.' }).first();

/** On the Leads LIST with lead `id`'s row in view and flashing yellow, then (after ~4s) back to its usual background;
 *  clicking it opens the conversation as usual. `shot` names the yellow / white screenshots (null: none). */
async function expectRowFlash(page, state, id, tag, shot) {
  await page.waitForURL(/\/leads(\?|$)/, { timeout: 10000 }).catch(() => {});
  expect(new URL(page.url()).pathname === '/leads', `${tag}: on the Leads page (${page.url()})`);
  const row = rowOf(page, id);
  await row.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  expect(await row.isVisible().catch(() => false), `${tag}: the lead's row is in the list`);
  const seenAt = Date.now();
  expect(await row.getAttribute('data-flash').catch(() => null) === 'on', `${tag}: the row is marked just added`);
  await page.waitForTimeout(400);
  const yellow = await bgOf(row);
  expect(yellow === AMBER_100, `${tag}: the row is yellow (${yellow})`);
  expect(await inViewport(row), `${tag}: the row is scrolled into view`);
  expect(!(await conversationBubble(page).isVisible().catch(() => false)) && !state.messageLoads.includes(id), `${tag}: the conversation is NOT opened (${JSON.stringify(state.messageLoads)})`);
  // The desktop table shows the phone (Phone / Email share a column at this width), the phone card both.
  const rowText = (await row.innerText().catch(() => '')).replace(/\s+/g, ' ');
  expect(/Come see our spring open house\./.test(rowText) && /416|cbeckermann/.test(rowText), `${tag}: the row shows the person and the Storeel (${rowText.slice(0, 120)})`);
  expect(await noHorizontalScroll(page), `${tag}: no horizontal page scroll`);
  if (shot) await page.screenshot({ path: `${OUT}/${shot}-yellow.png` });
  await page.waitForTimeout(Math.max(0, 4300 - (Date.now() - seenAt)));
  const after = await bgOf(row);
  const mark = await row.getAttribute('data-flash').catch(() => 'x');
  expect(mark === null, `${tag}: the just-added mark is gone ~4.3s after the row showed (${mark}, ${Date.now() - seenAt}ms)`);
  expect(after === 'rgba(0, 0, 0, 0)' || after === 'rgb(255, 255, 255)', `${tag}: the row faded back to white (${after})`);
  if (shot) await page.screenshot({ path: `${OUT}/${shot}-white.png` });
  await row.click();
  await conversationBubble(page).waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  expect(await conversationBubble(page).isVisible().catch(() => false) && state.messageLoads.includes(id), `${tag}: clicking the row opens the conversation`);
}

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);

    // ── A. Campaign page → Send → Single person → on to Leads with the conversation open ──
    {
      const { page, context, state } = await open({ width, height }, { leadId: 2700 });
      const dialog = await openCampaignSend(page);
      await fillPerson(page, dialog);
      await page.screenshot({ path: `${OUT}/${tag}-A1-campaign-send-single-person.png` });
      await sendNow(page, dialog);
      expect(await toastShown(page, 'Your campaign is now published (Public).'), `${tag} A: the Sent toast is shown as before`);
      expect(state.sendBodies.length === 1 && state.sendBodies[0].id === 901, `${tag} A: one storeel-send for campaign 901`);
      expect(!(await edit(page).count()), `${tag} A: the stepper closed`);
      await expectRowFlash(page, state, 2700, `${tag} A`, `${tag}-A2-leads-row`);
      await context.close();
    }

    // ── B. Create Campaign → Save & Send to a Single person → on to Leads with the conversation open ──
    {
      const { page, context, state } = await open({ width, height }, { leadId: 2701 });
      const create = await openCreate(page, width);
      await create.getByPlaceholder('Give your campaign a meaningful title').fill('Spring Open House');
      await fillPerson(page, create);
      await sendNow(page, create);
      expect(await toastShown(page, 'Your campaign is now published (Public).'), `${tag} B: the Sent toast is shown as before`);
      expect(state.creates.length === 1 && state.sendBodies.length === 1 && state.sendBodies[0].id === 902, `${tag} B: created 902 and sent it once`);
      expect(!(await page.getByRole('dialog', { name: 'Create Campaign' }).count()), `${tag} B: Create Campaign closed`);
      await expectRowFlash(page, state, 2701, `${tag} B`, null);
      await context.close();
    }

    // ── C. No lead_id (bulk send / older API): stays on the campaign page with the green published box ──
    for (const [label, opts] of [['null', { leadId: null }], ['absent', { omitLeadId: true }]]) {
      const { page, context, state } = await open({ width, height }, opts);
      const dialog = await openCampaignSend(page);
      await fillPerson(page, dialog);
      await sendNow(page, dialog);
      expect(await toastShown(page, 'Your campaign is now published (Public).'), `${tag} C ${label}: the Sent toast is shown`);
      await page.waitForTimeout(1500);
      expect(new URL(page.url()).pathname !== '/leads', `${tag} C ${label}: not taken to Leads (${page.url()})`);
      const box = page.getByText('Published Campaign').filter({ visible: true }).first();
      await box.waitFor({ timeout: 8000 }).catch(() => {});
      expect(await box.isVisible().catch(() => false), `${tag} C ${label}: the green "Published Campaign" box shows on the campaign page`);
      expect(state.messageLoads.length === 0, `${tag} C ${label}: no lead thread opened`);
      if (label === 'null') await page.screenshot({ path: `${OUT}/${tag}-C-no-lead-id-stays-on-campaign.png` });
      await context.close();
    }

    // ── D. The filtered list lacks the lead: looked up by lead_id, put at the top, flashing ──
    {
      const { page, context, state } = await open({ width, height }, { leadId: 2702, hiddenByFilters: true });
      const dialog = await openCampaignSend(page);
      await fillPerson(page, dialog);
      await sendNow(page, dialog);
      await page.waitForURL(/\/leads(\?|$)/, { timeout: 10000 }).catch(() => {});
      const row = rowOf(page, 2702);
      await row.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
      expect(await row.isVisible().catch(() => false), `${tag} D: the row is put in the list`);
      expect(state.leadsQueries.some((q) => q.includes('lead_id=2702')), `${tag} D: looked up by lead_id (${JSON.stringify(state.leadsQueries)})`);
      expect(await row.getAttribute('data-flash').catch(() => null) === 'on', `${tag} D: it flashes`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c29 send-to-leads checks passed');
process.exit(failures.length ? 1 : 0);
