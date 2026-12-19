// Chris 17 Dec 2026: "screenshot thumbnail needs to appear inside of the message, so they can make sure the right image is
// attached". An image attached in a lead's reply box shows a preview; a PDF keeps the paperclip. Mocked API, 1280 + 390.
// Chris 16 Nov 2026 (C1, C2), mocked API, 1280 + 390:
//  C1. "+ Send Message": "Send as" (not "Send from"), placeholder "Choose a sender" (20 Nov), the hint under it, and it starts on
//      the business's own property (Royal Wood's shop) in the main account — still changeable; Send carries it.
//  C2. "+ Products" (green) to the LEFT of "+ Campaign" (light purple) in "+ Send Message" and in the lead chat
//      composer; "+ Products" opens the picker on its Products tab, "+ Campaign" as before (Vehicles first).
// node tests/leads/ui/attachment-thumbs-17dec.mjs   (dev server: SM_BASE, default http://localhost:5402; SM_SHOTS = screenshot dir)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.SM_BASE || 'http://localhost:5402';
const OUT = process.env.SM_SHOTS || '/private/tmp/claude-501/attachment-thumbs-17dec/shots';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true };
const now = '2026-11-16T10:00:00Z';
const KIM = { id: 12, source: 'memory', user: { id: null, name: 'Kim Lee', email: 'kim@example.test', phone_number: '+14165550298' }, story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 1, sent_count: 0, received_count: 1, unread_count: 0, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now, last_activity_at: now, property_id: null, assignee: { id: 959, name: 'TheRoyalWoodShop' }, latest_message: { body: 'Do you have MDF panels?', direction: 'inbound', channel: 'sms', sender_name: null, sent_at: now, attachment_name: null }, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false };
// Royal Wood's main account: a team property it was added to first, Chris Becks' External account, then its own shop.
const MY_PROPS = [{ id: 11, name: 'Other store' }, { id: 12, name: 'Chris Becks' }, { id: 10, name: 'TheRoyalWoodShop' }];
const FULL_ROWS = [
  { id: 10, name: 'TheRoyalWoodShop', is_creator: true, account_type: 'internal', user_id: 959 },
  { id: 11, name: 'Other store', is_creator: false, account_type: 'internal', user_id: 400 },
  { id: 12, name: 'Chris Becks', is_creator: false, account_type: 'external', account_created_for_property: true, user_id: 1300 },
];
const ITEMS = [{ id: 501, title: 'Fine Line Router Carved MDF', category: 'MDF', price_label: '$120', main_image: null }];
const CARS = [{ id: 901, year: 2024, make: 'Jeep', model: 'Wrangler', title: '2024 Jeep Wrangler', category: 'SUV', price: 45000, images: [] }];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { starts: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([seed]) => {
    if (sessionStorage.getItem('at-seeded')) return;
    sessionStorage.setItem('at-seeded', '1');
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
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/properties' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { properties: FULL_ROWS, owned_properties: FULL_ROWS.slice(0, 1), shared_properties: FULL_ROWS.slice(1), owned_count: 1, shared_count: 2, total_count: 3 } } });
    if (p === '/storeels/my-properties') return route.fulfill({ json: { success: true, properties: MY_PROPS } });
    if (p === '/leads' && req.method() === 'GET') return route.fulfill({ json: { total: 1, status_counts: {}, messages_total: 0, tab_counts: { open: 1, closed: 0 }, leads: [KIM], team_leads: null } });
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    // Both kinds, so the picker has its Vehicles / Products switch.
    if (p === '/leads/campaign-sources') return route.fulfill({ json: { success: true, data: { vehicles: true, products: true } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: true, item_count: ITEMS.length } } });
    if (p === '/website-catalogue/items') return route.fulfill({ json: { success: true, data: { items: ITEMS, pagination: { last_page: 1 } } } });
    if (p.startsWith('/cars')) return route.fulfill({ json: { success: true, data: { cars: CARS, filters: { categories: ['SUV'] }, pagination: { total: 1 } } } });
    if (p === '/leads/start-conversation' && req.method() === 'POST') {
      const b = req.postDataJSON();
      state.starts.push(b);
      return route.fulfill({ json: { success: true, data: { lead_id: 12, created: false } } });
    }
    if (/^\/leads\/12\/messages$/.test(p)) return route.fulfill({ json: { messages: [{ id: 1, parent_message_id: null, direction: 'inbound', channel: 'sms', body: 'Do you have MDF panels?', subject: null, status: 'received', is_ai: false, is_read: true, sent_at: now, attachments: [] }], events: [], visitor_online: false, widget_ai: null } });
    if (/^\/leads\/\d+\/messages\/mark-read$/.test(p)) return route.fulfill({ json: { marked_read: 0 } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/leads`);
  return { context, page, state };
}

const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path }); console.log('shot', path); };
const colours = (loc) => loc.evaluate((el) => { const s = getComputedStyle(el); return `${s.backgroundColor}|${s.color}|${s.borderColor}`; });
// The Products page's Active badge (utils/products BADGE_CLASS.active): emerald-50 bg, emerald-700 words, emerald-200 border.
const isGreen = (c) => /236, 253, 245/.test(c) && /4, 120, 87/.test(c) && /167, 243, 208/.test(c);
const isLightPurple = (c) => /250, 245, 255/.test(c) && /90, 79, 229/.test(c); // purple-50 bg, #5A4FE5 words
const leftOf = async (a, b) => { const [x, y] = [await a.boundingBox(), await b.boundingBox()]; return x && y && x.x + x.width <= y.x + 1 && Math.abs(x.y - y.y) < 4; };


const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8DwHxkzEFcAAF9jB/kxgPOLAAAAAElFTkSuQmCC', 'base64');
try {
  for (const [width, height, tag] of [[1280, 900, 'd'], [390, 844, 'm']]) {
    const { page, context } = await open({ width, height });
    await page.getByText('Kim Lee').filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 40000 });
    await page.getByText('Kim Lee').filter({ visible: true }).first().click();
    const box = page.getByPlaceholder(/Type a message/).filter({ visible: true }).first();
    await box.waitFor({ state: 'visible', timeout: 20000 });
    const input = page.locator('input[type=file]').first();
    await input.setInputFiles([
      { name: 'Screenshot 2026-12-17 at 9.41.10 AM.png', mimeType: 'image/png', buffer: PNG },
      { name: 'spec-sheet.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') },
    ]);
    const chips = page.getByTestId('attachment-chip').filter({ visible: true });
    await chips.first().waitFor({ state: 'visible', timeout: 10000 });
    expect(await chips.count() === 2, `${tag}: two chips`);
    const img = chips.nth(0).locator('img');
    expect(await img.count() === 1, `${tag}: the image chip shows a thumbnail`);
    const loaded = await img.evaluate((el) => el.complete && el.naturalWidth > 0);
    expect(loaded, `${tag}: the thumbnail loads`);
    const bb = await img.boundingBox();
    expect(bb && bb.width >= 38 && bb.height >= 38, `${tag}: thumbnail is visible size (${bb && bb.width}x${bb && bb.height})`);
    expect(await chips.nth(1).locator('img').count() === 0, `${tag}: the PDF chip keeps the paperclip, no image`);
    expect(/spec-sheet\.pdf/.test(await chips.nth(1).innerText()), `${tag}: PDF name shown`);
    await shot(page, `at17-${tag}-chips`);
    await chips.nth(0).getByRole('button', { name: 'Remove attachment' }).click();
    expect(await chips.count() === 1, `${tag}: remove still works`);
    await context.close();
  }
} catch (e) {
  failures.push('crash: ' + e.message);
  console.log(e);
} finally {
  await browser.close();
}
if (pageErrors.length) console.log('page errors:', pageErrors);
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASS');
process.exit(failures.length ? 1 : 0);
