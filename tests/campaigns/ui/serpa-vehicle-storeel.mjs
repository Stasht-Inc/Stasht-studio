// tests/campaigns/ui/serpa-vehicle-storeel.mjs — Serpa Chrysler → Website Catalogue (24 Nov 2026): a product campaign
// (Storeel) made from VEHICLE products, in the real app at 1280 and 390 (every API call answered here with the web API's
// own shapes — stasht-database VehicleProductsTest — and every non-local request aborted). Create → title + category →
// + Products → tick the Porsche and the Jeep → Add all (2) → step 2 rows with their photos → the preview's cards (1280):
// photo, the price badge, the vehicle details, "View on website" → Save as Draft → POST /memories carries both ids in
// order → the owner's campaign page: the Storeel product cards → the published page a customer opens: the same cards.
// node tests/campaigns/ui/serpa-vehicle-storeel.mjs  (SV_BASE = dev server, default http://127.0.0.1:5471; SV_SHOTS)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.SV_BASE || 'http://127.0.0.1:5471';
const OUT = process.env.SV_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/serpa-catalogue-shots';
mkdirSync(OUT, { recursive: true });

const LOGO = `${BASE}/cd-img/logo.png`;
const MAIN = { id: 889, external_user_id: 889, name: 'Serpa Chrysler', email: 'serpa@example.test', role: '2', status: 1, is_activated: true, profile_color: '#801245', avatar: LOGO, profile_image: LOGO };
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#801245"/><text x="40" y="230" font-size="80" fill="#F3EDE4" font-family="Georgia">SERPA</text></svg>`;
const photoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#E8A27C"/><rect x="80" y="220" width="440" height="80" fill="#fff"/></svg>`;
const img = (n) => `${BASE}/cd-img/${n}.jpg`;
// As production judges TheBodyPolitik's logo (BrandPictures): a logo on its own green.
const BRAND_PICTURES = { [`${BASE}/cd-img/logo.png`]: { kind: 'logo', color: '#801245', gradient: null } };

const SERPA = 'https://www.serpachrysler.ca';
const VEHICLES = [
  { id: 28621, title: '2024 Porsche Macan', price_label: '$58,995 CAD', category: 'Preowned', main_image: img(1), images_count: 26, url: `${SERPA}/used/vehicle/2024-porsche-macan-id15399316.htm`,
    description: 'Welcoming our accident free, fully maintained 2024 Porsche Macan.',
    details: [['Mileage', '43,604 km'], ['Stock #', 'PC0120'], ['Engine', '2.0L 4cyl'], ['Body Style', 'SUV']] },
  { id: 28622, title: '2026 Jeep Wrangler Sahara', price_label: '$62,938 CAD', category: 'New', main_image: img(2), images_count: 17, url: `${SERPA}/new/vehicle/2026-jeep-wrangler-sahara-id14787558.htm`,
    description: 'New 2026 Jeep Wrangler Sahara. White exterior with Black interior.',
    details: [['Mileage', '90 km'], ['Stock #', '26-0062'], ['Engine', '3.6L 6cyl'], ['Body Style', 'SUV']] },
];
const PRODUCTS = VEHICLES;
const base = { read_only: false, origin: 'website', status: 'active', stock_status: 'in_stock', badge: 'active', compare_at_label: '', price_on_request: false, show_price: true, sku: null, brand: null, updated_at: null, user_id: 889 };
const summary = (v) => ({ ...base, id: v.id, title: v.title, price_label: v.price_label, category: v.category, categories: [{ id: v.category === 'New' ? 942 : 941, name: v.category }], main_image: v.main_image, images_count: v.images_count, url: v.url });
const detail = (v) => ({
  ...summary(v), short_description: null, description: v.description, description_html: null, buy_url: null, buy_label: null, buy_button: 'Buy now',
  show_enquire: true, media: [{ id: v.id * 10, url: v.main_image, type: 'photo', sort_order: 0 }], editable_fields: [], tags: [], options: [], variants: [],
  attributes: v.details.map(([label, value]) => ({ label, value })),
});
const catalogueItem = (v) => ({ id: v.id, user_id: 889, read_only: false, title: v.title, price: null, currency: 'CAD', price_label: v.price_label, category: v.category, url: v.url, main_image: v.main_image, images_count: v.images_count, spec_summary: `STK# ${v.details[1][1]} / ${v.details[0][1]} / ${v.details[2][1]}`,
  description: v.description, images: [{ id: v.id * 10, url: v.main_image }], attributes: v.details.map(([label, value]) => ({ label, value })), sku: null, brand: null });

// What the web API makes of them (CatalogSnapshotWriter, verified in VehicleProductsTest): the description, the price
// line and the first four details as the caption; a "View on website" button with the price in the card.
const NEW_ID = 960;
const momentText = (v) => [v.description, `Price: ${v.price_label}`, ...v.details.map(([l, val]) => `${l}: ${val}`)].join('\n');
const savedPost = (v, i) => ({
  id: 3000 + i, name: null, title: v.title, description: momentText(v), type_id: `catalog_${v.id}_0_1795499273`,
  master_image_link: v.main_image, image_link: v.main_image, media_url: v.main_image, location: 'Toronto, Canada',
  capture_date: '2026-11-24 10:00:00', uploaded_at: '2026-11-24 10:00:00', parent_id: null, after_post_id: null, admin_approval: 1,
  comments: [], comments_count: 0, sub_images: [], user: { id: 889, name: 'Serpa Chrysler', profile_image: LOGO, profile_color: '#801245' },
});
const picked = VEHICLES;
const POSTS = picked.map(savedPost);
const WIDGETS = POSTS.map((p, i) => ({
  id: 700 + i, memory_id: NEW_ID, widget_type: 'cta', after_post_id: p.id, widget_order: 0, is_visible: true, admin_approval: 1, in_card: true,
  widget_data: { title: picked[i].price_label, buttonText: 'View on website', buttonLink: picked[i].url, icon: 'ExternalLink', placement: 'in_card' },
  created_at: '2026-11-24T10:00:00Z', updated_at: '2026-11-24T10:00:00Z',
}));
const ENQUIRE = POSTS.map((p, i) => ({ post_id: p.id, title: picked[i].title }));
const NEW_CAMPAIGN = {
  id: NEW_ID, title: 'Vehicles Just for You', user_id: 889, published: 0, slug: 'vehicles-just-for-you', category: { id: 5, name: 'Campaigns' }, sub_category: null,
  photos: { count: 2 }, posts_count: 2, collaborators: [], user: { id: 889, name: 'Serpa Chrysler', profile_image: LOGO, profile_color: '#801245' },
  created_at: '2026-11-24 10:00:00', location: 'Toronto, Canada', tags: [], min_uploaded_img_date: '2026-11-24', max_uploaded_img_date: '2026-11-24', last_update_img: null,
};
const NEW_DETAIL = { ...NEW_CAMPAIGN, posts: POSTS, linked_memories: [], unified_order: POSTS.map((p) => ({ id: p.id, type: 'post' })) };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height, visitor = false, path = '/memories' }) {
  const state = { creates: [], created: false, detailGets: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([user, isVisitor]) => {
    if (sessionStorage.getItem('cd-seeded')) return;
    sessionStorage.setItem('cd-seeded', '1');
    localStorage.clear();
    if (isVisitor) return;
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
  }, [MAIN, visitor]);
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
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
    if (p === '/memories' && m === 'GET') {
      const all = state.created ? [NEW_CAMPAIGN] : [];
      return route.fulfill({ json: { status: 'success', brand_pictures: BRAND_PICTURES, data: { all_memories: { data: all, total: all.length, pagination: { current_page: 1, last_page: 1 } }, latest_memories: all, sidebar: { categories: { items: [{ id: 5, name: 'Campaigns', memory_count: all.length }] }, labels: { items: [] } } } } });
    }
    if (p === '/memories' && m === 'POST') {
      state.creates.push(body);
      state.created = true;
      return route.fulfill({ json: { success: true, data: { id: NEW_ID, title: body?.title, slug: 'november-specials', category_id: body?.category_id, catalog: { moments: (body?.catalog_item_ids || []).length, skipped_item_ids: [] } } } });
    }
    if (p === `/memories/${NEW_ID}` && m === 'GET') { state.detailGets.push(p); return route.fulfill({ json: { status: 'success', data: { memory: NEW_DETAIL, linked_memories: [], unified_order: NEW_DETAIL.unified_order, enquire_products: ENQUIRE } } }); }
    if (p === `/memories/${NEW_ID}` && m === 'PUT') return route.fulfill({ json: { success: true, message: 'Memory updated successfully.', data: NEW_CAMPAIGN } });
    if (p === `/memories/${NEW_ID}/widgets` && m === 'GET') return route.fulfill({ json: { success: true, data: WIDGETS } });
    if (p === `/memories/${NEW_ID}/moment-order` || p === `/memories/${NEW_ID}/order`) return route.fulfill({ json: { success: true } });
    if (p === '/published-memories') return route.fulfill({ json: { success: true, brand_pictures: BRAND_PICTURES, data: { memory: { ...NEW_DETAIL, published: 1, widgets: WIDGETS, enquire_products: ENQUIRE }, widgets: WIDGETS, enquire_products: ENQUIRE, order_by: 'asc' } } });
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: [{ id: 5, name: 'Campaigns', is_owner: true, can_add_story: true }], labels: [] } } });
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: { pilot: true, available: true, reason: null, can_create: true, counts: { total: PRODUCTS.length, manual: 0, website: PRODUCTS.length }, default_currency: 'CAD' } } });
    if (p === '/products' && m === 'GET') {
      const items = url.searchParams.get('source') === 'manual' ? [] : PRODUCTS.map(summary);
      return route.fulfill({ json: { success: true, data: { items, pagination: { current_page: 1, per_page: 200, total: items.length, last_page: 1 } } } });
    }
    const pd = /^\/products\/(\d+)$/.exec(p);
    if (pd && m === 'GET') {
      const x = PRODUCTS.find((y) => y.id === Number(pd[1]));
      return x ? route.fulfill({ json: { success: true, data: detail(x) } }) : route.fulfill({ status: 404, json: { success: false } });
    }
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: true, reason: null, item_count: PRODUCTS.length, source: { host: 'www.serpachrysler.ca', status: 'active' }, scan: null, limits: { item_limit: 500, sync_now_minutes: 15 } } } });
    if (p === '/website-catalogue/items') return route.fulfill({ json: { success: true, data: { items: PRODUCTS.map(catalogueItem), pagination: { current_page: 1, per_page: 500, total: PRODUCTS.length, last_page: 1 } } } });
    const ci = /^\/website-catalogue\/items\/(\d+)$/.exec(p);
    if (ci) { const v = PRODUCTS.find((y) => y.id === Number(ci[1])); return v ? route.fulfill({ json: { success: true, data: catalogueItem(v) } }) : route.fulfill({ status: 404, json: { success: false } }); }
    if (p === '/cars' && m === 'GET') return route.fulfill({ json: { success: true, data: { cars: [], pagination: { last_page: 1 }, filters: {} } } });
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

const addAll = (page, n) => page.getByRole('button', { name: `Add all (${n})` });

async function checkCards(scope, tag, where) {
  const text = await scope.innerText();
  expect(text.includes('2024 Porsche Macan') && text.includes('2026 Jeep Wrangler Sahara'), `${tag} ${where}: both vehicles have a card`);
  const badges = (await scope.getByTestId('product-price-badge').filter({ visible: true }).allInnerTexts()).map((b) => b.trim());
  expect(badges.includes('$58,995 CAD') && badges.includes('$62,938 CAD'), `${tag} ${where}: the prices are badges ${JSON.stringify(badges)}`);
  expect(/Stock #:?\s*PC0120/.test(text) && /Mileage:?\s*43,604 km/.test(text), `${tag} ${where}: the vehicle details are in the card`);
  expect(!/Price: \$/.test(text), `${tag} ${where}: no "Price: …" line (the badge shows it)`);
  const buttons = await scope.locator('[data-product-card-button]').filter({ visible: true }).allInnerTexts();
  expect(buttons.filter((b) => /View on website/.test(b)).length >= 2, `${tag} ${where}: "View on website" on each card ${JSON.stringify(buttons)}`);
}

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);
    const desktop = width >= 1024;
    const { page, context, state } = await open({ width, height });

    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
    const create = page.getByRole('dialog', { name: 'Create Campaign' });
    await create.getByPlaceholder('Give your campaign a meaningful title').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await create.getByPlaceholder('Give your campaign a meaningful title').fill('Vehicles Just for You');
    await create.locator('#st-step-campaign').getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Campaigns' }).click();
    await page.waitForTimeout(400);
    await create.getByTestId('storeel-moments-products').scrollIntoViewIfNeeded();
    await create.getByTestId('storeel-moments-products').click();
    await page.getByRole('heading', { name: 'Add a Moment' }).waitFor({ timeout: 10000 });
    for (const name of ['2024 Porsche Macan', '2026 Jeep Wrangler Sahara']) {
      const box = page.getByRole('checkbox', { name: new RegExp(name) });
      await box.waitFor({ timeout: 10000 });
      await box.click();
    }
    await page.screenshot({ path: `${OUT}/storeel-${tag}-01-picker-vehicles-ticked.png` });
    await addAll(page, 2).click();
    await page.waitForTimeout(1500);

    const rows = create.locator('[data-moment-row="product"]');
    expect(await rows.count() === 2, `${tag}: step 2 lists 2 vehicle moments (got ${await rows.count()})`);
    const order = await rows.evaluateAll((els) => els.map((e) => e.querySelector('p')?.textContent?.trim()));
    expect(JSON.stringify(order) === JSON.stringify(['2024 Porsche Macan', '2026 Jeep Wrangler Sahara']), `${tag}: … in the order ticked ${JSON.stringify(order)}`);
    expect(await rows.nth(0).locator('img[src*="/cd-img/1.jpg"]').count() === 1, `${tag}: the Porsche's row shows its photo`);
    await create.locator('#st-step-moments').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/storeel-${tag}-02-step2-rows.png` });

    await create.getByRole('button', { name: 'Save as Draft', exact: true }).filter({ visible: true }).last().click();
    await page.waitForTimeout(2500);
    const sent = state.creates[0] || {};
    expect(JSON.stringify(sent.catalog_item_ids) === '[28621,28622]', `${tag}: Save as Draft sends both vehicles in order (catalog_item_ids ${JSON.stringify(sent.catalog_item_ids)})`);

    // The owner's campaign page: the Storeel product cards.
    await page.goto(`${BASE}/memories`);
    const card = page.getByText(/^Vehicles Just for You/).filter({ visible: true }).first();
    await card.waitFor({ timeout: 30000 });
    await page.waitForTimeout(800);
    await card.click();
    await page.getByText('2024 Porsche Macan').filter({ visible: true }).first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    await checkCards(page.locator('body'), tag, 'owner page');
    await page.getByTestId('product-price-badge').filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/storeel-${tag}-03-owner-vehicle-card.png` });
    await context.close();

    // Published: what the customer opens.
    const pub = await open({ width, height, visitor: true, path: '/published-memory/vehicles-just-for-you' });
    const pp = pub.page;
    await pp.getByText('2024 Porsche Macan').filter({ visible: true }).first().waitFor({ timeout: 30000 });
    await pp.waitForTimeout(1500);
    await checkCards(pp.locator('body'), tag, 'published');
    await pp.getByTestId('product-price-badge').filter({ visible: true }).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await pp.waitForTimeout(800);
    await pp.screenshot({ path: `${OUT}/storeel-${tag}-04-published-vehicle-card.png` });
    await pub.context.close();
  }
} finally {
  await browser.close();
}
const errs = pageErrors.filter((e) => !/ResizeObserver|Failed to fetch|NetworkError|blockedbyclient/i.test(e));
if (errs.length) { console.log('page errors:', errs); failures.push('page errors'); }
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
