// Serpa Chrysler → Website Catalogue (24 Nov 2026), mocked API, 1280 + 390: a dealer that now has BOTH its old cars
// (the dealer sync keeps running) and its vehicles as Website Catalogue products.
//  A. The lead chat shows "+ Products"; it lists the vehicle products (photo, title, price), a real click picks the
//     Porsche, "Add" puts the drafted message with its campaign link in the box, and Send shares it.
//  B. The old cars are still one switch away in the same picker (Vehicles | Products), so nothing is lost.
// node tests/leads/ui/serpa-vehicle-products.mjs   (dev server: SV_BASE, default http://127.0.0.1:5471; SV_SHOTS = screenshot dir)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync, readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const HERE = dirname(fileURLToPath(import.meta.url));
const PNG = readFileSync(join(HERE, '../../../public/apple-touch-icon.png'));
const BASE = process.env.SV_BASE || 'http://127.0.0.1:5471';
const OUT = process.env.SV_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/serpa-catalogue-shots';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 889, external_user_id: 889, name: 'Serpa Chrysler', email: 'serpa@example.test', role: '2', status: 1, is_activated: true, profile_color: '#801245' };
const now = '2026-11-23T10:00:00Z';
const STUDIO = 'https://studio.stasht.com';
const PHOTO = `${BASE}/c23-img/half-arms.png`;
const COVER = 'https://127.0.0.1/c23-img/products-for-you.png'; // campaign covers must be https (the picker's httpsUrl)
const JEREMY = { id: 12, source: 'memory', user: { id: null, name: 'Jeremy Noonan', email: null, phone_number: '+12368892225' }, story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 1, sent_count: 1, received_count: 0, unread_count: 0, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now, last_activity_at: now, property_id: null, assignee: { id: 991201, name: 'TheBodyPolitik' }, latest_message: { body: 'Hey Jeremy', direction: 'outbound', channel: 'sms', sender_name: 'TheBodyPolitik', sent_at: now, attachment_name: null }, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false };
const MY_PROPS = [{ id: 10, name: 'TheBodyPolitik' }];
const FULL_ROWS = [{ id: 10, name: 'TheBodyPolitik', is_creator: true, account_type: 'internal', user_id: 991201 }];
// GET /newsletters/campaign-options?kind=campaign rows (Chris's screenshot).
const CAMPAIGNS = [
  { kind: 'campaign', id: 701, title: 'Products for you', description: 'Half Front Torso, Half Arms and Full Back.', cover_url: COVER, date: '2026-11-23', public_url: `${STUDIO}/published-memory/products-for-you-6b04697b9d3a6`, shareable: true, reason: null, price_text: null, meta: null, category: null },
  { kind: 'campaign', id: 702, title: 'November Specials', description: '', cover_url: COVER, date: '2026-11-21', public_url: null, shareable: false, reason: 'Publish it first to add it', price_text: null, meta: null, category: null },
  { kind: 'campaign', id: 703, title: 'Just 4 U - Jeremy Noonan', description: '', cover_url: null, date: '2026-11-21', public_url: `${STUDIO}/published-memory/just-4-u?viewonly=1`, shareable: true, reason: null, price_text: null, meta: null, category: null },
];
const manual = (id, title, price, over = {}) => ({ id, user_id: 991201, read_only: false, origin: 'manual', status: 'active', stock_status: 'in_stock', badge: 'active', title, price: String(price), compare_at_price: null, currency: 'CAD', price_label: `$${price} CAD`, compare_at_label: '', price_on_request: false, show_price: true, main_image: PHOTO, images_count: 2, category: null, categories: [{ id: 3, name: 'Body' }], sku: null, brand: null, url: null, updated_at: now, ...over });
const MANUAL = [
  manual(1001, 'Full Arms', 65),
  manual(1002, 'Full Back', 75),
  manual(1003, 'Half Front Torso', 45, { main_image: null, cover_removed: true }), // Remove cover: the brand, as its Products card
];
const VEHICLES = [
  { id: 28621, user_id: 889, read_only: false, title: '2024 Porsche Macan', price: '58995.00', currency: 'CAD', price_label: '$58,995 CAD', category: 'Preowned', url: 'https://www.serpachrysler.ca/used/vehicle/2024-porsche-macan-id15399316.htm', main_image: PHOTO, images_count: 26, spec_summary: 'STK# PC0120 / 43,604 km / 2.0L 4cyl' },
  { id: 28622, user_id: 889, read_only: false, title: '2026 Jeep Wrangler Sahara', price: '62938.00', currency: 'CAD', price_label: '$62,938 CAD', category: 'New', url: 'https://www.serpachrysler.ca/new/vehicle/2026-jeep-wrangler-sahara-id14787558.htm', main_image: PHOTO, images_count: 17, spec_summary: 'STK# 26-0062 / 90 km / 3.6L 6cyl' },
];
const CARS = [{ id: 901, year: 2024, make: 'Jeep', model: 'Wrangler', title: '2024 Jeep Wrangler (old car)', category: 'preowned', price: 45000, main_image: PHOTO, images: [] }];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }, sources) {
  const state = { starts: [], sends: [], options: [], posts: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([seed]) => {
    if (sessionStorage.getItem('c23-seeded')) return;
    sessionStorage.setItem('c23-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [{ stasht_token: 'owner-token', stasht_user: OWNER, view_type: 'personal' }]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    const remoteApi = !local && url.pathname.startsWith('/api/react/');
    if (!local && !remoteApi) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      return route.abort('blockedbyclient');
    }
    if (url.pathname.startsWith('/c23-img/')) return route.fulfill({ contentType: 'image/png', body: PNG });
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    if (req.method() !== 'GET') state.posts.push({ p, body: (() => { try { return req.postDataJSON(); } catch { return null; } })() });
    if (p === '/website-catalogue/items' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { items: VEHICLES, pagination: { current_page: 1, per_page: 500, total: VEHICLES.length, last_page: 1 } } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: true, reason: null, item_count: VEHICLES.length, source: { host: 'www.serpachrysler.ca', status: 'active' }, scan: null, limits: { item_limit: 500, sync_now_minutes: 15 } } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/properties' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { properties: FULL_ROWS, owned_properties: FULL_ROWS, shared_properties: [], owned_count: 1, shared_count: 0, total_count: 1 } } });
    if (p === '/storeels/my-properties') return route.fulfill({ json: { success: true, properties: MY_PROPS } });
    if (p === '/leads' && req.method() === 'GET') return route.fulfill({ json: { total: 1, status_counts: {}, messages_total: 0, tab_counts: { open: 1, closed: 0 }, leads: [JEREMY], team_leads: null } });
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    if (p === '/leads/campaign-sources') return route.fulfill({ json: { success: true, data: sources } });
    if (p === '/newsletters/campaign-options') {
      state.options.push(url.search);
      const kind = url.searchParams.get('kind') || 'campaign';
      const q = (url.searchParams.get('search') || '').toLowerCase();
      const rows = kind === 'campaign' ? CAMPAIGNS.filter((c) => !q || c.title.toLowerCase().includes(q)) : [];
      return route.fulfill({ json: { success: true, data: { data: rows, meta: { page: 1, total_pages: 1, total: rows.length, counts: { campaign: CAMPAIGNS.length, product: 3, vehicle: 0 }, categories: [] } } } });
    }
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: { pilot: true, available: true, reason: null, can_create: true, counts: { total: 2, manual: 0, website: 2 } } } });
    if (p === '/products' && req.method() === 'GET') {
      const items = url.searchParams.get('source') === 'manual' ? [] : VEHICLES.map((v) => ({ ...v, origin: 'website', status: 'active', stock_status: 'in_stock', badge: 'active', categories: [{ id: 941, name: v.category }] }));
      return route.fulfill({ json: { success: true, data: { items, pagination: { current_page: 1, per_page: 200, total: items.length, last_page: 1 } } } });
    }
    if (p === '/leads/campaign-draft' && req.method() === 'POST') {
      const b = req.postDataJSON();
      return route.fulfill({ json: { success: true, data: { body: `Here are ${b.ids.length} products picked for you: [campaign link]`, count: b.ids.length, placeholder: '[campaign link]' } } });
    }
    if (/^\/leads\/12\/messages\/(sms|email|chat)$/.test(p) && req.method() === 'POST') {
      const b = req.postDataJSON();
      state.sends.push(b);
      return route.fulfill({ json: { id: 2, direction: 'outbound', channel: 'sms', body: b.body, status: 'sent', sent_at: now, attachments: [] } });
    }
    if (p.startsWith('/cars')) return route.fulfill({ json: { success: true, data: { cars: CARS, filters: { categories: ['SUV'] }, pagination: { total: 1 } } } });
    if (p === '/leads/start-conversation' && req.method() === 'POST') {
      state.starts.push(req.postDataJSON());
      return route.fulfill({ json: { success: true, data: { lead_id: 12, created: false } } });
    }
    if (/^\/leads\/12\/messages$/.test(p)) return route.fulfill({ json: { messages: [{ id: 1, parent_message_id: null, direction: 'outbound', channel: 'sms', body: 'Hey Jeremy, here are 3 products picked for you', subject: null, status: 'sent', is_ai: false, is_read: true, sent_at: now, attachments: [] }], events: [], visitor_online: false, widget_ai: null } });
    if (/^\/leads\/\d+\/messages\/mark-read$/.test(p)) return route.fulfill({ json: { marked_read: 0 } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/leads`);
  return { context, page, state };
}

const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path, animations: 'disabled' }); console.log('shot', path); };
const existingPicker = (page) => page.getByRole('dialog', { name: 'Choose campaigns' });
const sharePicker = (page) => page.getByRole('dialog', { name: 'Share Campaign' });
const openLead = async (page) => {
  await page.getByText('Jeremy Noonan').filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 40000 });
  await page.getByText('Jeremy Noonan').filter({ visible: true }).first().click();
  const box = page.getByPlaceholder(/Type a message to Jeremy/).filter({ visible: true }).first();
  await box.waitFor({ state: 'visible', timeout: 20000 });
  return box;
};

try {
  for (const [width, height, tag] of [[1280, 900, 'd'], [390, 844, 'm']]) {
    const dealer = { vehicles: true, products: true, website_products: true, manual_products: false };

    // ---- A. "+ Products" → the vehicle products → pick the Porsche → Add → Send
    {
      const { page, context, state } = await open({ width, height }, dealer);
      const box = await openLead(page);
      const plus = page.getByRole('button', { name: 'Add products to your message' }).filter({ visible: true }).first();
      await plus.waitFor({ state: 'visible', timeout: 10000 });
      expect(await plus.isVisible(), `${tag}A: "+ Products" shows for the dealer`);
      await plus.click();
      const picker = sharePicker(page);
      const porsche = picker.getByRole('checkbox', { name: /2024 Porsche Macan/ });
      await porsche.waitFor({ state: 'visible', timeout: 15000 });
      expect(await picker.getByRole('checkbox', { name: /2026 Jeep Wrangler Sahara/ }).isVisible(), `${tag}A: both vehicle products are listed`);
      const text = await picker.innerText();
      expect(/\$58,995/.test(text), `${tag}A: the Porsche's price shows`);
      expect(await picker.locator(`img[src="${PHOTO}"]`).count() >= 2, `${tag}A: the vehicles show their photos`);
      await porsche.click({ timeout: 5000 });
      expect(await porsche.getAttribute('aria-checked') === 'true', `${tag}A: a real click picks the Porsche`);
      await page.waitForTimeout(800);
      await picker.screenshot({ path: `${OUT}/leads-${tag}1-products-picker-vehicles.png` });
      const add = picker.getByRole('button', { name: /^(Add|Share|Done|Use|Insert)/ }).filter({ visible: true }).last();
      await add.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
      const draft = state.posts.find((x) => x.p === '/leads/campaign-draft');
      expect(Boolean(draft && JSON.stringify(draft.body?.ids || draft.body?.catalog_item_ids || []).includes('28621')), `${tag}A: the draft asks for the Porsche (${JSON.stringify(draft?.body || null)})`);
      const value = await box.inputValue();
      expect(/products picked for you/.test(value), `${tag}A: the drafted message is in the box (${JSON.stringify(value)})`);
      await shot(page, `leads-${tag}2-message-with-vehicle`);
      await page.getByRole('button', { name: /^Send/ }).filter({ visible: true }).last().click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const sent = state.sends[0];
      expect(Boolean(sent), `${tag}A: Send posts the message (${JSON.stringify(sent || null)})`);
      expect(JSON.stringify(sent || {}).includes('28621'), `${tag}A: … with the Porsche to share (${JSON.stringify(sent || null)})`);
      await context.close();
    }

    // ---- B. The old cars are still in the same picker (Vehicles | Products)
    {
      const { page, context } = await open({ width, height }, dealer);
      await openLead(page);
      await page.getByRole('button', { name: 'Add products to your message' }).filter({ visible: true }).first().click();
      const picker = sharePicker(page);
      await picker.getByRole('checkbox', { name: /2024 Porsche Macan/ }).waitFor({ state: 'visible', timeout: 15000 });
      const vehiclesTab = picker.getByRole('button', { name: /^Vehicles/ }).or(picker.getByRole('radio', { name: /^Vehicles/ })).or(picker.getByRole('tab', { name: /^Vehicles/ })).first();
      expect(await vehiclesTab.count() > 0, `${tag}B: the picker offers Vehicles next to Products`);
      if (await vehiclesTab.count()) {
        await vehiclesTab.click();
        await picker.getByText('2024 Jeep Wrangler (old car)').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
        expect(await picker.getByText('2024 Jeep Wrangler (old car)').isVisible(), `${tag}B: … which lists the old cars`);
        await picker.screenshot({ path: `${OUT}/leads-${tag}3-old-cars-still-there.png` });
      }
      await page.keyboard.press('Escape');
      await context.close();
    }
  }
} finally {
  await browser.close();
}
const errs = pageErrors.filter((e) => !/ResizeObserver|Failed to fetch|NetworkError|blockedbyclient/i.test(e));
if (errs.length) { console.log('page errors:', errs); failures.push('page errors'); }
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
