// Alvin v2 (ClickUp wdy2xh3man, Studio S1–S6) in the real app, every API mocked, nothing leaves this machine:
//  - 1280: the Media panel's Alvin AI button opens Alvin on the campaign: "Working on: Fall Promo" strip + chips from
//    GET /alvin/context; a chip sends context + cards:2; the card draws every new field type; ticks/edits are sent
//    in the contract's shapes; Done fires alvin-action-done (the campaign reloads) and its result button opens the item.
//  - 1280 with create_actions false: the AI Campaign Wizard button stays (fallback).
//  - 390: the account menu's Alvin AI opens the panel; the timeline + menu's Alvin AI opens it on the campaign.
//  - Fix round (21 Nov): confirm/cancel/conversation send cards=2; leaving the campaign or opening Alvin from the header
//    drops the old context; a 404 context clears the strip even with a name; a running card has no confirm (Check
//    again); a partly done card shows what was made; one /alvin/status request per refresh; credits refresh after done.
// node tests/campaign-detail/ui/alvin-v2.mjs  (CD_BASE = the dev server, CD_SHOTS = screenshots folder)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://localhost:5197';
const OUT = process.env.CD_SHOTS || '/private/tmp/claude-501/campaign-detail-ui/alvin-v2';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="${['#6C60FF', '#F59E0B', '#10B981'][n % 3]}"/></svg>`;
const post = (id, n) => ({
  id, name: `Moment ${n}`, title: `Moment ${n}`, description: '', master_image_link: img(n), image_link: img(n), media_url: img(n),
  capture_date: `2026-10-1${n} 10:00:00`, uploaded_at: `2026-10-1${n} 10:00:00`, parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [],
});
const camp = (id, title) => ({
  id, title, user_id: 707, published: 1, slug: `c-${id}`, category: { id: 5, name: 'Campaigns' }, photos: { count: 3 },
  collaborators: [], user: { id: 707, name: 'Main Dealer' }, created_at: '2026-10-01 10:00:00', location: 'Toronto, ON', tags: [],
});
const CAMPAIGNS = [camp(901, 'Fall Promo'), camp(701, 'Open House Weekend')];
const detail = (c) => ({ ...c, posts: [post(11, 1), post(12, 2), post(13, 3)], linked_memories: [], widgets: [], unified_order: null });

const now = '2026-11-21T10:00:00Z';
const FIELDS = [
  { key: 'moments', label: 'Moments', type: 'checklist', required: true, value: [
    { key: 'm1', title: 'Front porch', description: 'The house from the street', count: 4, checked: true },
    { key: 'm2', title: 'Kitchen', description: 'Island and new cabinets', count: 5, checked: true },
    { key: 'm3', title: 'Backyard', count: 3, checked: true },
  ] },
  { key: 'photos', label: 'Photos', type: 'media', value: [{ id: '501', url: img(1), name: 'a.jpg' }, { id: '502', url: img(2), name: 'b.jpg' }, { id: '503', url: img(3), name: 'c.jpg' }] },
  { key: 'sections', label: 'Sections', type: 'sections', value: [
    { key: 'header', label: 'Header', checked: true }, { key: 'text', label: 'Text', summary: 'Fall is here — see what is new.', checked: true }, { key: 'button', label: 'Button', checked: true },
  ] },
  { key: 'price', label: 'Price', type: 'money', value: { amount: '1299', currency: 'CAD' }, options: [{ value: 'CAD', label: 'CAD' }, { value: 'USD', label: 'USD' }] },
  { key: 'stock', label: 'In stock', type: 'number', value: '4' },
  { key: 'starts', label: 'Starts', type: 'date', value: '2026-11-28' },
  { key: 'header_image', label: 'Generate a header image (+5 credits)', type: 'toggle', value: '0' },
];
const cardA = { id: 'a1', type: 'group_campaign_photos', title: 'Add moments to this campaign', confirm_label: 'Add 3 moments', fields: FIELDS,
  notes: ['Moments go at the end of the timeline.'], credits: 2, credits_breakdown: '2 for the moments', credits_left: 30, status: 'proposed', needs_cards: 2 };
const cardB = { id: 'b1', type: 'create_campaign', title: 'Create a campaign', confirm_label: 'Create campaign',
  fields: [{ key: 'name', label: 'Name', type: 'text', value: 'Spring Open House', required: true }], credits: 2, credits_left: 28, status: 'proposed' };
// A card that still needs a pick (Deepak 1 Dec 2026: it should open ready to edit).
const cardPick = { id: 'p1', type: 'add_photos_to_campaign', title: 'Add photos to a campaign', confirm_label: 'Add 1 photo',
  fields: [{ key: 'campaign', label: 'Campaign', type: 'select', value: '', required: true, options: [{ value: '', label: 'Choose a campaign' }, { value: '901', label: 'Fall Promo' }] },
    { key: 'moment_title', label: 'Moment title', type: 'text', value: 'Shots', required: false }], credits: 2, credits_left: 28, status: 'proposed' };
const msg = (id, role, body, meta = {}) => ({ id, role, body, meta, created_at: now });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height, createActions = true, goTo = 'campaign', conversation = () => [] }) {
  const state = { sends: [], confirms: [], detailGets: { 901: 0, 701: 0 }, contextGets: 0, nextId: 100, statusGets: 0, limitGets: 0, conversationGets: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('cd-seeded')) return;
    sessionStorage.setItem('cd-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
    localStorage.setItem(`stasht_alvin_intro_seen_${user.external_user_id}`, '1');
  }, [MAIN]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      return route.abort('blockedbyclient');
    }
    if (url.pathname.startsWith('/cd-img/')) return route.fulfill({ contentType: 'image/svg+xml', body: svg(Number(url.pathname.match(/(\d+)/)?.[1] ?? 0)) });
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
    // Multipart (a message with files): the fields the tests look at, and how many files.
    if (!body && req.postData()) {
      const raw = req.postData();
      const field = (name) => { const mm = new RegExp(`name="${name.replace(/[[\]]/g, '\\$&')}"\\r\\n\\r\\n([^\\r]*)`).exec(raw); return mm ? mm[1] : undefined; };
      const ct = field('context[type]');
      body = { message: field('message') ?? '', cards: Number(field('cards') ?? 0), files: (raw.match(/name="files\[\]"/g) || []).length,
        ...(ct ? { context: { type: ct, id: Number(field('context[id]')) } } : {}) };
    }
    if (p === '/memories' && m === 'GET') {
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: CAMPAIGNS, total: 2 }, latest_memories: CAMPAIGNS, sidebar: { categories: { items: [{ id: 5, name: 'Campaigns', memory_count: 2 }] }, labels: { items: [] } } } } });
    }
    const dm = /^\/memories\/(901|701)$/.exec(p);
    if (dm && m === 'GET') {
      state.detailGets[dm[1]]++;
      return route.fulfill({ json: { status: 'success', data: { memory: detail(CAMPAIGNS.find((c) => String(c.id) === dm[1])) } } });
    }
    if (p === '/alvin/status') {
      state.statusGets++;
      return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [], create_actions: createActions } } });
    }
    if (p === '/user/check-memory-limit') state.limitGets++;
    if (p === '/alvin/conversation') {
      state.conversationGets.push(url.search);
      return route.fulfill({ json: { success: true, data: { messages: conversation(state.conversationGets.length), suggestions: ['How do I create a new campaign?'], questions_left_today: 30 } } });
    }
    if (p === '/alvin/context') {
      state.contextGets++;
      if (url.searchParams.get('id') !== '901') return route.fulfill({ status: 404, json: { success: false } });
      return route.fulfill({ json: { success: true, data: { type: 'campaign', id: 901, name: 'Fall Promo', photo_count: 12, suggestions: ['Group these photos into moments', 'Make campaigns from these photos', 'Write my own idea'] } } });
    }
    if (p === '/alvin/messages' && m === 'POST') {
      state.sends.push(body);
      const n = state.sends.length;
      const card = /one of my campaigns/.test(body.message || '') ? cardPick : n === 1 ? cardA : cardB;
      const q = msg(state.nextId++, 'user', body.message);
      const a = msg(state.nextId++, 'assistant', n === 1 ? 'Here is how I would group them.' : 'Here you go.', { action: { ...card, id: String(state.nextId) }, context: { type: 'campaign', id: 901, name: 'Fall Promo' } });
      return route.fulfill({ json: { success: true, data: { question: q, answer: a, questions_left_today: 29 } } });
    }
    const cm = /^\/alvin\/actions\/(\d+)\/confirm$/.exec(p);
    if (cm && m === 'POST') {
      state.confirms.push(body);
      const first = state.confirms.length === 1;
      const base = first ? cardA : cardB;
      const result = first ? { kind: 'campaign', id: 901, label: 'Open campaign' } : { kind: 'campaign', id: 701, label: 'Open campaign' };
      const card = msg(Number(cm[1]), 'assistant', first ? 'Here is how I would group them.' : 'Here you go.', { action: { ...base, status: 'done', result } });
      const done = msg(state.nextId++, 'assistant', first ? 'Added 2 moments to Fall Promo.' : 'Created Spring Open House.');
      return route.fulfill({ json: { success: true, data: { card, done } } });
    }
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: { pilot: true, available: true, reason: null, can_create: true, counts: { total: 0, manual: 0, website: 0 }, default_currency: 'CAD' } } });
    if (p === '/products' && m === 'GET') return route.fulfill({ json: { success: true, data: { items: [], pagination: { current_page: 1, last_page: 1, total: 0, per_page: 24 } } } });
    if (p === '/product-categories') return route.fulfill({ json: { success: true, data: { categories: [], total: 0 } } });
    if (p === '/ai-credits/check') return route.fulfill({ json: { success: true, data: { has_sufficient_credits: true, total_available: 50 } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  if (goTo === 'campaign') {
    const card = page.getByText('Fall Promo', { exact: true }).filter({ visible: true }).first();
    await card.waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(800);
    await card.click();
    await page.getByText('Moment 1').first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2000);
  }
  return { context, page, state };
}

const panel = (page) => page.locator('[data-name="AlvinAIPanel"]');
const strip = (page) => page.locator('[data-name="AlvinContextStrip"]');
const alvinBtn = (page) => page.locator('[data-name="CampaignAlvinButton"]').filter({ visible: true });
const wizardBtn = (page) => page.getByRole('button', { name: /AI Campaign Wizard/ }).filter({ visible: true });

try {
  // ---------- 1280: Media panel button → strip, chips, card, confirm, refresh, result ----------
  {
    const { page, context, state } = await open({ width: 1280, height: 900 });
    expect(await alvinBtn(page).count() === 1, `1280: Media panel shows one Alvin AI button (${await alvinBtn(page).count()})`);
    expect(await wizardBtn(page).count() === 0, '1280: no AI Campaign Wizard button while Alvin can create');
    await page.screenshot({ path: `${OUT}/1280-media-panel-alvin-button.png` });
    await alvinBtn(page).first().click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(900);
    expect(/Working on:\s*Fall Promo/.test(await strip(page).innerText().catch(() => '')), '1280: "Working on: Fall Promo" strip');
    const chips = page.locator('[data-name="AlvinContextChips"] button');
    expect(await chips.count() === 3, `1280: 3 context chips (${await chips.count()})`);
    await page.screenshot({ path: `${OUT}/1280-panel-working-on-strip.png` });

    await chips.first().click();
    await page.locator('[data-name="AlvinActionCard"]').first().waitFor({ state: 'visible', timeout: 8000 });
    const s1 = state.sends[0];
    expect(s1?.cards === 2 && s1?.context?.type === 'campaign' && s1?.context?.id === 901 && s1?.message === 'Group these photos into moments',
      `1280: chip sends context {campaign, 901} + cards:2 (${JSON.stringify(s1)})`);
    expect(await page.locator('[data-name="AlvinContextChips"]').count() === 0, '1280: chips go away after the first message');
    const card = page.locator('[data-name="AlvinActionCard"]').first();
    for (const t of ['checklist', 'media', 'sections', 'money', 'number', 'date', 'toggle']) {
      expect(await card.locator(`[data-field-type="${t}"]`).count() === 1, `1280: card draws a ${t} field`);
    }
    const text = await card.innerText();
    expect(/CAD 1299/.test(text) && /Nov 28, 2026/.test(text) && /Uses 2 AI credits \(2 for the moments\) · you have 30/.test(text), '1280: money / date summary + credits_breakdown line');
    await card.screenshot({ path: `${OUT}/1280-card-new-fields-readonly.png` });

    // Untick Kitchen → the button says "Add 2 moments"; remove a photo; untick a section; toggle on.
    await card.getByRole('checkbox', { name: 'Kitchen' }).uncheck();
    expect(await card.getByRole('button', { name: 'Add 2 moments' }).count() === 1, '1280: confirm label follows the ticks (Add 2 moments)');
    await card.getByRole('button', { name: 'Remove b.jpg' }).click();
    await card.locator('[data-field-type="sections"]').getByRole('checkbox').nth(2).uncheck();
    await card.locator('[data-field-type="toggle"]').getByRole('checkbox').check();
    // Change details: rename a moment, price, currency, number, date.
    await card.getByRole('button', { name: 'Change details' }).click();
    await card.getByLabel('Title 1').fill('  Curb appeal ');
    await card.locator('#alvin-field-price').fill('1,499.50');
    await card.getByLabel('Currency').selectOption('USD');
    await card.locator('#alvin-field-stock').fill('7x');
    await card.locator('#alvin-field-starts').fill('2026-12-01');
    await card.screenshot({ path: `${OUT}/1280-card-new-fields-editing.png` });
    const before901 = state.detailGets[901];
    const statusBefore = state.statusGets;
    const limitBefore = state.limitGets;
    await card.getByRole('button', { name: 'Add 2 moments' }).click();
    await page.locator('[data-name="AlvinResultButton"]').first().waitFor({ state: 'visible', timeout: 8000 });
    expect(state.confirms[0]?.cards === 2, `1280: confirm sends cards:2 (${state.confirms[0]?.cards})`);
    expect(state.conversationGets.length > 0 && state.conversationGets.every((q) => new URLSearchParams(q).get('cards') === '2'), `1280: GET /alvin/conversation?cards=2 (${state.conversationGets.join(',')})`);
    const f = state.confirms[0]?.fields ?? {};
    expect(Array.isArray(f.moments) && f.moments.length === 3 && f.moments[0].title === 'Curb appeal' && f.moments[1].checked === false && f.moments[2].checked === true,
      `1280: checklist edits = rows (title trimmed, Kitchen unticked) ${JSON.stringify(f.moments)}`);
    expect(JSON.stringify(f.photos) === JSON.stringify(['501', '503']), `1280: media edits = ids kept ${JSON.stringify(f.photos)}`);
    expect(JSON.stringify(f.sections) === JSON.stringify(['header', 'text']), `1280: sections edits = ticked keys ${JSON.stringify(f.sections)}`);
    expect(f.price?.amount === '1499.50' && f.price?.currency === 'USD', `1280: money edits = {amount, currency} ${JSON.stringify(f.price)}`);
    expect(f.stock === '7' && f.starts === '2026-12-01' && f.header_image === '1', `1280: number/date/toggle edits ${JSON.stringify({ stock: f.stock, starts: f.starts, header_image: f.header_image })}`);
    await page.waitForTimeout(1500);
    expect(state.detailGets[901] > before901, `1280: alvin-action-done reloads the campaign (GET /memories/901 ${before901} → ${state.detailGets[901]})`);
    expect(state.statusGets - statusBefore === 1, `1280: one /alvin/status request after the action (${state.statusGets - statusBefore})`);
    expect(state.limitGets > limitBefore, `1280: the top bar's AI credits are read again after the action (${limitBefore} → ${state.limitGets})`);
    await page.locator('[data-name="AlvinActionCard"]').first().screenshot({ path: `${OUT}/1280-card-done-result.png` });

    // A second card whose result is another campaign: its button opens that campaign.
    await page.locator('#alvin-message').fill('Make a campaign for spring');
    await page.keyboard.press('Enter');
    await page.locator('[data-name="AlvinActionCard"]').nth(1).waitFor({ state: 'visible', timeout: 8000 });
    expect(state.sends[1]?.context?.id === 901 && state.sends[1]?.cards === 2, '1280: typed messages carry the context + cards:2 too');
    await page.locator('[data-name="AlvinActionCard"]').nth(1).getByRole('button', { name: 'Create campaign' }).click();
    const open701 = page.locator('[data-name="AlvinResultButton"]').nth(1);
    await open701.waitFor({ state: 'visible', timeout: 8000 });
    await open701.click();
    await page.waitForTimeout(2500);
    expect(state.detailGets[701] > 0, `1280: "Open campaign" opens campaign 701 (GET /memories/701 ×${state.detailGets[701]})`);
    expect(await page.getByText('Open House Weekend').filter({ visible: true }).count() > 0, '1280: Open House Weekend shows');
    await page.screenshot({ path: `${OUT}/1280-result-opened-campaign.png` });
    // Review #4: Fall Promo's page went away, so Alvin is no longer "Working on" it.
    expect(await strip(page).count() === 0, '1280: leaving Fall Promo drops its Working on strip');

    // Review #7: 701's Media panel button passes a name, but GET /alvin/context says 404 → no strip.
    await page.getByRole('button', { name: 'Close Alvin' }).click();
    await page.waitForTimeout(300);
    if (await alvinBtn(page).count()) {
      await alvinBtn(page).first().click();
      await page.waitForTimeout(1200);
      expect(await strip(page).count() === 0, '1280: a 404 context clears the strip even when a name was passed');
    }

    // × clears the context.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('alvin-open', { detail: { context: { type: 'campaign', id: 901, name: 'Fall Promo' } } })));
    await strip(page).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await strip(page).getByRole('button', { name: 'Stop working on this' }).click();
    expect(await strip(page).count() === 0, '1280: × clears the Working on strip');

    // Review #4: opening Alvin from the header (no item) drops an old context.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('alvin-open', { detail: { context: { type: 'campaign', id: 901, name: 'Fall Promo' } } })));
    await strip(page).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await page.getByRole('button', { name: 'Close Alvin' }).click();
    await page.waitForTimeout(300);
    await page.locator('[data-name="AlvinAIButton"]').filter({ visible: true }).first().click();
    await panel(page).waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(500);
    expect(await strip(page).count() === 0, '1280: the header Alvin button opens without the old context');
    await context.close();
  }

  // ---------- Photos dropped / attached with nothing typed (Deepak 1 Dec 2026): what to do with them ----------
  {
    const { page, context, state } = await open({ width: 1280, height: 900 });
    // Opened from the header (no "Working on"): the campaign page still says which campaign this is.
    await page.locator('[data-name="AlvinAIButton"]').filter({ visible: true }).first().click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(800);
    const sentBefore = state.sends.length;
    const pic = (n) => ({ name: `shot-${n}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(`fake-jpeg-${n}`) });
    await panel(page).locator('input[type="file"]').setInputFiles([pic(1), pic(2)]);
    const opts = page.locator('[data-name="AlvinPhotoOptions"] button');
    await opts.first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    expect(state.sends.length === sentBefore, '1280 photos: attaching sends nothing');
    expect(/What should I do with these 2 photos\?/.test(await page.locator('[data-name="AlvinPhotoOptions"]').innerText().catch(() => '')), '1280 photos: asks what to do with these 2 photos');
    const labels = (await opts.allInnerTexts()).map((t) => t.trim());
    expect(JSON.stringify(labels) === JSON.stringify(['Add to \u201CFall Promo\u201D', 'Make a new campaign', 'Add to another campaign', 'Add as a product']), `1280 photos: campaign page options (${labels.join(' | ')})`);
    await page.screenshot({ path: `${OUT}/1280-photo-options-campaign.png` });
    // Typing hides them (they said what they want); clearing brings them back.
    const box = panel(page).locator('textarea').first();
    await box.fill('put these in');
    expect(await opts.count() === 0, '1280 photos: typing hides the options');
    await box.fill('');
    // 2+ photos into a campaign: one moment or one each first (Deepak 1 Dec 2026), nothing sent yet; Back returns.
    await opts.first().click();
    await page.waitForTimeout(300);
    const choice = page.locator('[data-name="AlvinMomentChoice"] button');
    const cl = (await choice.allInnerTexts()).map((t) => t.trim());
    expect(JSON.stringify(cl) === JSON.stringify(['One moment with all 2 photos', 'A moment for each photo', '← Back']), `1280 photos: asks one moment or one each (${cl.join(' | ')})`);
    expect(/How should I add these 2 photos\?/.test(await page.locator('[data-name="AlvinPhotoOptions"]').innerText()), '1280 photos: "How should I add these 2 photos?"');
    expect(state.sends.length === sentBefore, '1280 photos: still nothing sent');
    await page.screenshot({ path: `${OUT}/1280-photo-moments-choice.png` });
    await choice.filter({ hasText: 'Back' }).click();
    expect(await opts.count() === 4 && await choice.count() === 0, '1280 photos: Back shows the 4 options again');
    await opts.first().click();
    await choice.filter({ hasText: 'A moment for each photo' }).click();
    await page.waitForTimeout(1200);
    const sent = state.sends.at(-1);
    expect(sent?.message === 'Add these photos to this campaign, a separate moment for each photo' && sent?.files === 2 && sent?.context?.type === 'campaign' && sent?.context?.id === 901,
      `1280 photos: "Add to Fall Promo" + one each sends the photos about campaign 901 (${JSON.stringify(sent)})`);
    expect(await opts.count() === 0, '1280 photos: options go once used');

    // Products page: "Add as a product" first; "Add to a campaign" goes about no item.
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('app-navigate', { detail: 'products' })));
    await page.waitForTimeout(1500);
    if (!(await panel(page).isVisible())) await page.locator('[data-name="AlvinAIButton"]').filter({ visible: true }).first().click();
    await panel(page).waitFor({ state: 'visible', timeout: 5000 });
    await panel(page).locator('input[type="file"]').setInputFiles([pic(3)]);
    await opts.first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const pl = (await opts.allInnerTexts()).map((t) => t.trim());
    expect(JSON.stringify(pl) === JSON.stringify(['Add as a product', 'Make a new campaign', 'Add to a campaign']), `1280 photos: Products page options (${pl.join(' | ')})`);
    expect(/What should I do with this photo\?/.test(await page.locator('[data-name="AlvinPhotoOptions"]').innerText().catch(() => '')), '1280 photos: one photo says "this photo"');
    await page.screenshot({ path: `${OUT}/1280-photo-options-products.png` });
    await opts.filter({ hasText: 'Add to a campaign' }).click();
    await page.waitForTimeout(1200);
    const s2 = state.sends.at(-1);
    expect(s2?.message === 'Add this photo to one of my campaigns' && s2?.files === 1 && !s2?.context, `1280 photos: "Add to a campaign" about no item (${JSON.stringify(s2)})`);
    // Its card still needs the campaign: it opens ready to edit, the picker showing, Add disabled until picked.
    const pickCard = panel(page).locator('[data-name="AlvinActionCard"]').last();
    await pickCard.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const picker = pickCard.locator('select#alvin-field-campaign');
    expect(await picker.isVisible().catch(() => false), '1280 photos: a card that needs a campaign opens in edit mode (picker showing)');
    expect(await pickCard.getByRole('button', { name: 'Done editing' }).count() === 1, '1280 photos: its button reads "Done editing"');
    const pickerOpts = (await picker.locator('option').allInnerTexts()).map((t) => t.trim());
    expect(JSON.stringify(pickerOpts) === JSON.stringify(['Choose a campaign', 'Fall Promo']), `1280 photos: one "choose" line in the picker (${pickerOpts.join(' | ')})`);
    expect(await pickCard.getByRole('button', { name: 'Add 1 photo' }).isDisabled(), '1280 photos: Add is off until a campaign is picked');
    await page.screenshot({ path: `${OUT}/1280-card-needs-campaign-edit-mode.png` });
    await picker.selectOption('901');
    expect(!(await pickCard.getByRole('button', { name: 'Add 1 photo' }).isDisabled()), '1280 photos: picking one turns Add on');
    await context.close();
  }

  // ---------- 1280: a running card and a partly done card from the saved chat ----------
  {
    const running = msg(50, 'assistant', 'Here is how I would group them.', { action: { ...cardA, id: 'r1', status: 'running' } });
    const partial = msg(51, 'assistant', 'Here you go.', { action: { ...cardB, id: 'p1', status: 'done', partial: true,
      problem: 'I added **Walnut Desk** as a Draft, but something went wrong with the photos.', result: { kind: 'campaign', id: 701, label: 'Open campaign' } } });
    const { page, context } = await open({ width: 1280, height: 900, goTo: 'list',
      conversation: (n) => n === 1 ? [running, partial] : [msg(50, 'assistant', 'Here is how I would group them.', { action: { ...cardA, id: 'r1', status: 'done' } }), partial] });
    await page.waitForTimeout(2000);
    await page.locator('[data-name="AlvinAIButton"]').filter({ visible: true }).first().click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    const cards = page.locator('[data-name="AlvinActionCard"]');
    await cards.first().waitFor({ state: 'visible', timeout: 8000 });
    const run = cards.first();
    expect(/Working…/.test(await run.innerText()) && await run.getByRole('button', { name: /Add \d moments|Try again/ }).count() === 0,
      '1280: a running card shows Working… and no confirm button');
    expect(/something went wrong with the photos/.test(await cards.nth(1).innerText()), '1280: a partly done card shows what was made');
    await page.screenshot({ path: `${OUT}/1280-running-and-partial-cards.png` });
    await run.getByRole('button', { name: 'Check again' }).click();
    await page.waitForTimeout(800);
    expect(/Done/.test(await cards.first().innerText()) && !/Working…/.test(await cards.first().innerText()), '1280: Check again shows the card done');
    await context.close();
  }

  // ---------- 1280, create actions off: the wizard stays ----------
  {
    const { page, context } = await open({ width: 1280, height: 900, createActions: false });
    expect(await alvinBtn(page).count() === 0 && await wizardBtn(page).count() === 1, '1280 create_actions false: AI Campaign Wizard button (fallback), no Alvin AI button');
    await page.screenshot({ path: `${OUT}/1280-create-actions-off-wizard.png` });
    await context.close();
  }

  // ---------- 390: account menu + timeline + menu ----------
  {
    const { page, context, state } = await open({ width: 390, height: 844 });
    expect(await alvinBtn(page).count() === 0, '390: no Media panel button on phones (no media section), as before');
    // Timeline "+" (phone) → Alvin AI.
    const plus = page.locator('[data-testid="phone-add-plus"]').filter({ visible: true }).first();
    await plus.scrollIntoViewIfNeeded();
    await plus.click();
    await page.waitForTimeout(400);
    const item = page.getByRole('button', { name: /^Alvin AI Ask Alvin to write it/ }).filter({ visible: true });
    expect(await item.count() === 1, `390: + menu has Alvin AI next to AI Creator (${await item.count()})`);
    expect(await page.getByRole('button', { name: /^AI Creator/ }).filter({ visible: true }).count() === 1, '390: AI Creator still in the + menu');
    await page.screenshot({ path: `${OUT}/390-plus-menu-alvin.png` });
    await item.click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    await page.locator('[data-name="AlvinActionCard"]').first().waitFor({ state: 'visible', timeout: 8000 });
    expect(state.sends[0]?.message === 'Write something to add to this campaign' && state.sends[0]?.context?.id === 901, `390: + menu Alvin AI asks with the campaign context (${JSON.stringify(state.sends[0])})`);
    expect(/Working on:\s*Fall Promo/.test(await strip(page).innerText().catch(() => '')), '390: strip shows on the phone panel');
    await page.screenshot({ path: `${OUT}/390-panel-card.png` });
    const box = await panel(page).boundingBox();
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(box && box.width <= 390 && sw <= 390, `390: panel fits the screen (panel ${box?.width}, page ${sw})`);
    await page.getByRole('button', { name: 'Close Alvin' }).click();
    await page.waitForTimeout(300);
    await context.close();
  }
  {
    // Account menu → Alvin AI (Campaigns list, where the phone top bar shows the avatar).
    const { page, context } = await open({ width: 390, height: 844, goTo: 'list' });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${OUT}/390-campaigns-top-bar.png` });
    const avatar = page.locator('div.rounded-full.cursor-pointer').filter({ visible: true }).first();
    await avatar.click();
    await page.waitForTimeout(500);
    const menuItem = page.getByRole('button', { name: 'Alvin AI', exact: true }).filter({ hasText: 'Alvin AI' }).filter({ visible: true }); // the menu item (the compact top-bar button has no words)
    const count = await menuItem.count();
    await page.screenshot({ path: `${OUT}/390-account-menu.png` });
    expect(count === 1, `390: account menu has Alvin AI (${count})`);
    if (count) {
      await menuItem.click();
      await page.waitForTimeout(600);
      expect(await panel(page).isVisible(), '390: account menu Alvin AI opens the panel');
      await page.screenshot({ path: `${OUT}/390-account-menu-opened-panel.png` });
    }
    await context.close();
  }

  const NEWSLETTER_CHIPS = ['Draft a newsletter about my newest products', 'Draft a newsletter about…', 'How do I send a test email?', 'How do I use my own HTML email?'];
  const CAMPAIGN_CHIPS = ['Build a campaign with my newest products', 'Build a campaign with my latest photos', 'Build a campaign about…', 'How do I publish and share a campaign?'];
  const PRODUCT_CHIPS = ['Add a product from photos…', 'Make a campaign with my newest products', 'Draft a newsletter about my newest products', 'How do I import products from my website?'];
  // ---------- "Ask Alvin" buttons (S3; Deepak 1 Dec 2026) at 1280 and 390 ----------
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);
    const { page, context, state } = await open({ width, height, goTo: 'list' });
    await page.waitForTimeout(2500);
    const openCreate = async () => {
      // Phones: the bottom bar's round "+" opens the menu with Create a Campaign.
      if (width < 768) { await page.locator('nav.phone-bottom-bar-pin button.w-24').click(); await page.waitForTimeout(500); }
      const create = page.getByRole('button', { name: /Create a Campaign/ }).filter({ visible: true }).first();
      if (!(await create.count())) { console.log(`  (${tag}: no visible Create a Campaign button)`); return false; }
      await create.click();
      await page.waitForTimeout(1500);
      return true;
    };
    const composerOpen = () => page.locator('#nl-composer-title').filter({ visible: true }).count();
    const storeelOpen = () => page.locator('#storeel-create-title').filter({ visible: true }).count();
    const switchTo = async (label) => {
      await page.getByRole('radiogroup', { name: 'Campaign type' }).filter({ visible: true }).first().getByText(label, { exact: true }).click();
      await page.waitForTimeout(1200);
    };
    // Deepak 1 Dec 2026: one "Ask Alvin" button (the Media panel's Alvin AI style) in each top bar; Alvin opens ON TOP of
    // the window, which stays open (no jump to another page). Escape closes Alvin only. When Alvin shows another page
    // (alvin-leave-layers), the window closes.
    // Deepak 1 Dec 2026 (2): opening sends NOTHING; Alvin shows "Try asking" chips for that screen. A complete chip is
    // asked as it is; a "…" chip goes into the message box (the Products photo one also opens the photo chooser).
    const chips = () => panel(page).locator('[data-name="AlvinViewSuggestions"] button');
    const checkChips = async (what, labels, sendLabel, fillLabel, fillText) => {
      const before = state.sends.length;
      await panel(page).locator('[data-name="AlvinViewSuggestions"]').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(600);
      expect(state.sends.length === before, `${tag}: opening Alvin from ${what} sends nothing (${state.sends.length - before} sent)`);
      const got = await chips().allInnerTexts();
      expect(JSON.stringify(got.map((t) => t.trim())) === JSON.stringify(labels), `${tag}: ${what} chips (${got.join(' | ')})`);
      await page.screenshot({ path: `${OUT}/${tag}-${what.split(' ')[0].toLowerCase()}-suggestions.png` });
      if (fillLabel) {
        await chips().filter({ hasText: fillLabel }).first().click();
        await page.waitForTimeout(400);
        const box = panel(page).locator('textarea').first();
        expect((await box.inputValue()) === fillText && state.sends.length === before, `${tag}: "${fillLabel}" fills the box, sends nothing (${await box.inputValue()})`);
        expect(await page.evaluate(() => document.activeElement?.id === 'alvin-message'), `${tag}: the cursor is in the box`);
        expect((await chips().count()) === 0, `${tag}: chips go once one is used`);
        await box.fill('');
        return;
      }
      await chips().filter({ hasText: sendLabel }).first().click();
      await page.waitForTimeout(1200);
      expect(state.sends.at(-1)?.message === sendLabel, `${tag}: tapping "${sendLabel}" asks it (${state.sends.at(-1)?.message})`);
      expect((await chips().count()) === 0, `${tag}: chips go once one is asked`);
    };
    const tryLink = async (labels, what, isOpen, chipPlan) => {
      const link = page.locator('[data-name="AskAlvinButton"]').filter({ visible: true });
      await link.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      expect(await link.count() === 1, `${tag}: ${what} has one Ask Alvin button`);
      expect((await link.first().innerText().catch(() => '')).trim() === 'Ask Alvin', `${tag}: ${what} button says just "Ask Alvin"`);
      await page.screenshot({ path: `${OUT}/${tag}-${what.split(' ')[0].toLowerCase()}-ask-alvin.png` });
      if (!(await link.count())) return;
      const pathBefore = await page.evaluate(() => location.pathname);
      await link.first().click();
      await panel(page).waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(1200);
      expect((await isOpen()) === 1, `${tag}: ${what} stays open under Alvin`);
      expect(await page.evaluate(() => location.pathname) === pathBefore, `${tag}: no page change (${pathBefore})`);
      const onTop = await page.evaluate(() => {
        const p = document.querySelector('[data-name="AlvinAIPanel"]');
        if (!p) return false;
        const r = p.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && p.contains(hit));
      });
      expect(onTop, `${tag}: Alvin shows on top of ${what}`);
      await checkChips(what, labels, ...chipPlan);
      // Typing in Alvin works over the window (its focus trap lets go).
      const box = panel(page).locator('textarea').first();
      await box.click().catch(() => {});
      await page.keyboard.type('hi');
      expect(await page.evaluate(() => document.activeElement?.closest('[data-name="AlvinAIPanel"]') !== null), `${tag}: focus stays in Alvin over ${what}`);
      await page.screenshot({ path: `${OUT}/${tag}-${what.split(' ')[0].toLowerCase()}-alvin-on-top.png` });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(500);
      expect(!(await panel(page).isVisible()) && (await isOpen()) === 1, `${tag}: Escape closes Alvin only; ${what} stays`);
      // Alvin opened over it, then shows another page: the window closes.
      await link.first().click();
      await panel(page).waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      await page.evaluate(() => window.dispatchEvent(new Event('alvin-leave-layers')));
      await page.waitForTimeout(1500);
      expect((await isOpen()) === 0, `${tag}: Alvin leaving for another page closes ${what}`);
      if (await panel(page).isVisible()) await page.getByRole('button', { name: 'Close Alvin' }).click();
      await page.waitForTimeout(400);
    };
    for (const want of ['newsletter', 'storeel']) {
      if (!(await openCreate())) continue;
      if (want === 'newsletter' && (await storeelOpen())) await switchTo('Newsletter');
      if (want === 'storeel' && (await composerOpen())) await switchTo('Storeel');
      if (want === 'newsletter') await tryLink(NEWSLETTER_CHIPS, 'Newsletter composer', composerOpen, ['How do I send a test email?']);
      else await tryLink(CAMPAIGN_CHIPS, 'Create-a-Campaign Storeel', storeelOpen, [null, 'Build a campaign about…', 'Build a campaign about ']);
    }
    // Products: "Ask Alvin to add it".
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('app-navigate', { detail: 'products' })));
    const add = page.locator('[data-name="AskAlvinButton"]').filter({ hasText: 'Ask Alvin' }).filter({ visible: true });
    await add.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    expect(await add.count() === 1, `${tag}: Products has "Ask Alvin"`);
    await page.screenshot({ path: `${OUT}/${tag}-products-ask-alvin.png` });
    if (await add.count()) {
      await add.click();
      await panel(page).waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
      const chooser = page.waitForEvent('filechooser', { timeout: 3000 }).then(() => true).catch(() => false);
      await checkChips('Products', PRODUCT_CHIPS, null, 'Add a product from photos…', 'Add this as a product. Price: ');
      expect(await chooser, `${tag}: "Add a product from photos…" opens the photo chooser`);
    }
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall Alvin v2 checks passed');
process.exit(failures.length ? 1 : 0);
