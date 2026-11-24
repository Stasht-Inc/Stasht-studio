// tests/products/ui/serpa-vehicle-products.mjs — Serpa Chrysler → Website Catalogue (24 Nov 2026). A dealer's vehicles
// arrive as ordinary website products whose details carry the Studio car page's labels (admin-portal
// VehiclePageExtractor). In the real app, every API call answered here (shapes copied from the web API's own answers in
// stasht-database tests/Feature/WebsiteCatalogue/VehicleProductsTest), nothing leaves this machine. The walk, at 1280 and
// 390: Products → the vehicle cards (price, New / Preowned) next to a Royal Wood product and a manual product → open the
// Porsche → its page shows the vehicle details in the car layout (Mileage, Stock #, Engine … VIN, Location), the
// description, every photo, no extra Brand / SKU row → reload → still right → a photo opens the viewer with the same
// details → the manual and Royal Wood products still look as before.
// Needs the dev server: SV_BASE (default http://127.0.0.1:5471). Screenshots: SV_SHOTS.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.SV_BASE || 'http://127.0.0.1:5471';
const OUT = process.env.SV_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/serpa-catalogue-shots';
mkdirSync(OUT, { recursive: true });

const BRAND = '#801245';
const USER = { id: 889, external_user_id: 889, name: 'Serpa Chrysler', email: 'serpa@example.test', role: '2', status: 1, is_activated: true, profile_color: BRAND };
const photo = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${['#1d3557', '#457b9d', '#a8dadc', '#e63946'][n % 4]}"/><text x="400" y="320" font-size="80" text-anchor="middle" fill="#fff">${n}</text></svg>`;
const img = (n) => `${BASE}/sv-img/${n}.jpg`;
const WEBSITE = ['status', 'tags', 'collections', 'internal_notes', 'show_price', 'show_enquire', 'show_photos', 'category_ids', 'button_color'];
const MANUAL = ['title', 'short_description', 'description_html', 'brand', 'price', 'currency', 'status', 'attributes', 'category_ids', 'media'];

const MACAN_DETAILS = [
  ['Mileage', '43,604 km'], ['Stock #', 'PC0120'], ['Engine', '2.0L 4cyl'], ['Body Style', 'SUV'], ['Exterior Color', 'Black'],
  ['Interior Color', 'Beige'], ['Fuel Type', 'Gasoline'], ['Transmission', 'Automatic'], ['Drivetrain', 'All Wheel Drive'],
  ['Year', '2024'], ['Make', 'Porsche'], ['Model', 'Macan'], ['VIN', 'WP1AA2A52RLB13109'], ['Location', 'Aurora'],
].map(([label, value]) => ({ label, value }));
const JEEP_DETAILS = [
  ['Mileage', '90 km'], ['Stock #', '26-0062'], ['Engine', '3.6L 6cyl'], ['Body Style', 'SUV'], ['Exterior Color', 'White'], ['Interior Color', 'Black'],
  ['Fuel Type', 'Gasoline'], ['Transmission', 'Automatic'], ['Drivetrain', '4x4'], ['Trim', 'Sahara'], ['Year', '2026'], ['Make', 'Jeep'], ['Model', 'Wrangler'], ['VIN', '1C4PJXEG4TW228322'], ['Location', 'Toronto'],
].map(([label, value]) => ({ label, value }));

function product(id, over) {
  const media = Array.from({ length: over.photos ?? 2 }, (_, i) => ({ id: id * 100 + i, url: img(id * 100 + i), type: 'photo', sort_order: i }));
  return {
    id, user_id: 889, read_only: false, origin: 'website', status: 'active', stock_status: 'in_stock', badge: 'active', title: 'Item',
    price: null, compare_at_price: null, currency: 'CAD', price_label: '', compare_at_label: '', price_on_request: false, show_price: true, show_photos: true,
    cover_removed: false, cover_video: null, category: null, categories: [], sku: null, brand: null, url: null, updated_at: '2026-11-24T10:00:00Z',
    short_description: null, description: null, description_html: null, product_type: null, barcode: null, quantity: null, availability: 'available',
    options: [], variants: [], attributes: [], weight: null, weight_unit: null, dimensions: null, tags: [], collections: [],
    seo: { slug: null, title: null, description: null, share_image: null }, buy_url: null, buy_label: null, buy_button: 'Buy now', button_color: null,
    button_style: { background: BRAND, text: '#FFFFFF' }, brand_button_color: BRAND, show_enquire: true, can_hide_photos: true, internal_notes: null,
    ...over, media, main_image: media[0]?.url || null, images_count: media.length, editable_fields: (over.origin || 'website') === 'manual' ? MANUAL : WEBSITE,
  };
}

function world() {
  return {
    calls: [],
    products: [
      product(28621, {
        title: '2024 Porsche Macan', price: '58995.00', price_label: '$58,995 CAD', category: 'Preowned', categories: [{ id: 941, name: 'Preowned' }],
        url: 'https://www.serpachrysler.ca/used/vehicle/2024-porsche-macan-id15399316.htm', photos: 26,
        description: 'Welcoming our accident free, fully maintained 2024 Porsche Macan in stunning Jet Black Metallic with Mojave Beige Interior.', attributes: MACAN_DETAILS,
      }),
      product(28622, {
        title: '2026 Jeep Wrangler Sahara', price: '62938.00', price_label: '$62,938 CAD', category: 'New', categories: [{ id: 942, name: 'New' }],
        url: 'https://www.serpachrysler.ca/new/vehicle/2026-jeep-wrangler-sahara-id14787558.htm', photos: 17,
        description: 'New 2026 Jeep Wrangler Sahara. White exterior with Black interior. 3.6L 6cyl, Automatic, 4x4. Stock 26-0062.', attributes: JEEP_DETAILS,
      }),
      // Regression: a Royal Wood website product and a manual (TheBodyPolitik-style) product on the same grid.
      product(803, {
        title: 'WVF-WO-4X8-RIFT-POLY', category: 'Sheet Stock', categories: [{ id: 9, name: 'Sheet Stock' }], sku: 'WVF-WO-4X8-RIFT-POLY', brand: 'The Royal Wood Shop',
        url: 'https://royalwoodshop.example/p/wvf', description: "4' X 8' Flexible Wood Veneer Rift Cut White Oak",
        attributes: [{ label: 'Material', value: 'White Oak' }, { label: 'Size', value: "4' x 8'" }],
      }),
      product(801, { origin: 'manual', title: 'Half Arms', price: '45.00', price_label: '$45 CAD', categories: [{ id: 2, name: 'Body' }], photos: 1, description: 'Hard wax.' }),
    ],
  };
}
const summaryOf = (p) => ({ ...p });
const statusOf = (w) => ({ pilot: true, available: true, reason: null, can_create: true, counts: { total: w.products.length, manual: 1, website: 3, shopify: 0 }, default_currency: 'CAD' });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(w, { width, height, path = '/products' }) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript((user) => {
    if (sessionStorage.getItem('sv-seeded')) return;
    sessionStorage.setItem('sv-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'tok');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
  }, USER);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: STUB_STRIPE });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: STUB_GAPI });
      return route.abort('blockedbyclient');
    }
    if (url.pathname.startsWith('/sv-img/')) return route.fulfill({ contentType: 'image/svg+xml', body: photo(Number(url.pathname.match(/(\d+)/)?.[1] ?? 0)) });
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    w.calls.push({ m, p, q: url.search });
    if (p === '/brand-pictures') return route.fulfill({ json: { success: true, data: {}, pending: 0 } });
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: statusOf(w) } });
    if (p === '/products' && m === 'GET') return route.fulfill({ json: { success: true, data: { items: w.products.map(summaryOf), pagination: { current_page: 1, per_page: 48, total: w.products.length, last_page: 1 } } } });
    const one = /^\/products\/(\d+)$/.exec(p);
    if (one) {
      const found = w.products.find((x) => x.id === Number(one[1]));
      return found ? route.fulfill({ json: { success: true, data: found } }) : route.fulfill({ status: 404, json: { success: false, message: 'Product not found.' } });
    }
    if (p === '/product-categories' && m === 'GET') {
      return route.fulfill({ json: { success: true, data: { categories: [
        { id: 941, name: 'Preowned', from_website: true, product_count: 1, read_only: false }, { id: 942, name: 'New', from_website: true, product_count: 1, read_only: false },
        { id: 9, name: 'Sheet Stock', from_website: true, product_count: 1, read_only: false }, { id: 2, name: 'Body', from_website: false, product_count: 1, read_only: false },
      ], total: w.products.length } } });
    }
    if (p === '/memories' && m === 'GET') return route.fulfill({ json: { success: true, data: { latest_memories: [], sharedWith: [], published: [], shopify: { count: 0, collections: [] }, all_memories: { data: [], pagination: { current_page: 1, per_page: 50, total: 0, last_page: 1 } }, sidebar: { categories: { title: 'Categories', count: 1, items: [{ id: 5, name: 'Campaigns', color: '#6366F1', memory_count: 0, admin_id: null, memories: [] }] }, labels: { title: 'Labels', count: 0, items: [] } }, filters: { authors: [] } } } });
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0 } } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: true, reason: null, item_count: 3, source: { host: 'www.serpachrysler.ca', status: 'active' }, scan: null, limits: { item_limit: 500, sync_now_minutes: 15 } } } });
    // The old cars stay (the dealer sync keeps running): the Cars list still answers.
    if (p === '/cars') return route.fulfill({ json: { success: true, data: { cars: [], pagination: { last_page: 1 }, filters: {} } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 0, memory_limit: 50 } } } });
    if (p.startsWith('/dashboard')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
  await page.goto(`${BASE}${path}`);
  await page.waitForTimeout(3000);
  return { context, page };
}

const productPage = (page) => page.getByTestId('product-page');
const visible = (loc) => loc.filter({ visible: true });
async function isShown(loc) { return (await visible(loc).count()) > 0; }
async function specs(page) {
  const rows = visible(productPage(page).getByTestId('product-page-spec'));
  const out = [];
  for (let i = 0; i < await rows.count(); i++) out.push((await rows.nth(i).innerText()).replace(/\s+/g, ' ').trim());
  return out;
}

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = `${width}`;
    const phone = width < 768;
    const w = world();
    const { page, context } = await open(w, { width, height });

    // 1. Products: the vehicles are product cards with their price and New / Preowned, beside the other products.
    await page.getByTestId('products-page').waitFor({ timeout: 15000 }).catch(() => {});
    const macanCard = page.getByTestId('product-card').filter({ hasText: '2024 Porsche Macan' });
    const jeepCard = page.getByTestId('product-card').filter({ hasText: '2026 Jeep Wrangler Sahara' });
    expect(await macanCard.count() === 1 && await jeepCard.count() === 1, `${tag}: Products lists both vehicles`);
    expect(/\$58,995/.test(await macanCard.innerText()), `${tag}: the Porsche card shows its price`);
    expect(/Preowned/.test(await macanCard.getByTestId('product-card-category').innerText().catch(() => '')), `${tag}: … and "Preowned"`);
    expect(/New/.test(await jeepCard.getByTestId('product-card-category').innerText().catch(() => '')), `${tag}: the Jeep card says "New"`);
    expect(/26/.test(await macanCard.getByTestId('product-card-photos').innerText().catch(() => '')), `${tag}: the Porsche card counts its 26 photos`);
    expect(await page.getByTestId('product-card').filter({ hasText: 'Half Arms' }).count() === 1, `${tag}: the manual product is still listed`);
    expect(await page.getByTestId('product-card').filter({ hasText: 'WVF-WO-4X8-RIFT-POLY' }).count() === 1, `${tag}: the Royal Wood product is still listed`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${tag}-01-products-grid.png` });

    // 2. Open the Porsche: the car layout's details, description, no extra Brand / SKU row, the website link.
    await macanCard.locator('button').first().click();
    await productPage(page).waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const check = async (step) => {
      const rows = await specs(page);
      const text = rows.join(' | ');
      for (const d of MACAN_DETAILS) expect(rows.some((r) => r.toLowerCase() === `${d.label} ${d.value}`.toLowerCase()), `${tag} ${step}: detail "${d.label}: ${d.value}"`);
      const order = MACAN_DETAILS.map((d) => rows.findIndex((r) => r.toLowerCase().startsWith(d.label.toLowerCase() + ' ')));
      expect(order.every((v, i) => i === 0 || v > order[i - 1]), `${tag} ${step}: the details keep the car page's order (Mileage, Stock #, Engine …)`);
      expect(rows.some((r) => /^price \$58,995/i.test(r)), `${tag} ${step}: price row`);
      expect(rows.some((r) => /^category preowned$/i.test(r)), `${tag} ${step}: Category row "Preowned"`);
      expect(!rows.some((r) => /^(brand|sku) /i.test(r)), `${tag} ${step}: no Brand or SKU row repeating the make / stock (${text})`);
      const pageText = await productPage(page).innerText().catch(() => '');
      expect(/Welcoming our accident free/.test(pageText), `${tag} ${step}: the description shows`);
      expect(!/Untitled moment/.test(pageText), `${tag} ${step}: no "Untitled moment"`);
    };
    await check('page');
    await visible(productPage(page).getByTestId('product-page-details')).first().scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${tag}-02-vehicle-page-details.png` });

    // 3. Reload: still right.
    await page.reload();
    await productPage(page).waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await check('after reload');
    expect(w.calls.some((c) => c.m === 'GET' && c.p === '/products/28621'), `${tag}: the page reads /products/28621`);
    await page.screenshot({ path: `${OUT}/${tag}-03-vehicle-page-reloaded.png`, fullPage: phone });

    // 4. A photo opens the viewer, whose panel lists the same details (the Serpa car viewer's grid).
    if (!phone) {
      const cardImgs = visible(productPage(page).locator('img[src*="/sv-img/"]'));
      for (let i = (await cardImgs.count()) - 1; i >= 0 && !(await isShown(page.getByText(/Image \d+ of \d+/))); i--) {
        await cardImgs.nth(i).click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(1200);
      }
      expect(await isShown(page.getByText(/Image \d+ of \d+/)), `${tag}: the photo viewer opens from a vehicle photo`);
      expect(await isShown(page.getByText(/Image \d+ of 26/)), `${tag}: … over all 26 photos`);
      const viewer = await page.locator('body').innerText();
      expect(/STOCK #\s*PC0120/i.test(viewer) && /MILEAGE\s*43,604 km/i.test(viewer) && /VIN\s*WP1AA2A52RLB13109/i.test(viewer), `${tag}: viewer panel — the vehicle details show`);
      await page.screenshot({ path: `${OUT}/${tag}-04-viewer-panel.png` });
      await page.keyboard.press('Escape');
    }

    // 5. The other products are unchanged: the manual product's page and the Royal Wood product's page.
    await page.goto(`${BASE}/products`);
    await page.waitForTimeout(2500);
    await page.getByTestId('product-card').filter({ hasText: 'WVF-WO-4X8-RIFT-POLY' }).locator('button').first().click();
    await page.waitForTimeout(2500);
    const wood = await specs(page);
    expect(wood.some((r) => /^material white oak$/i.test(r)) && wood.some((r) => /^brand the royal wood shop$/i.test(r)) && wood.some((r) => /^sku /i.test(r)), `${tag}: Royal Wood page keeps Material, Brand and SKU (${wood.join(' | ')})`);
    await page.goto(`${BASE}/products`);
    await page.waitForTimeout(2500);
    await page.getByTestId('product-card').filter({ hasText: 'Half Arms' }).locator('button').first().click();
    await page.waitForTimeout(2500);
    expect(/Hard wax\./.test(await productPage(page).innerText().catch(() => '')), `${tag}: the manual product's page is unchanged`);
    await context.close();
  }
} finally {
  await browser.close();
}
const errs = pageErrors.filter((e) => !/ResizeObserver|Failed to fetch|NetworkError|blockedbyclient/i.test(e));
if (errs.length) { console.log('page errors:', errs); failures.push('page errors'); }
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
