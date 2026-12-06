// tests/campaigns/ui/c26-labels-colours.mjs — Chris 26 Nov 2026, in the real app at 1280 and 390 (every API call answered
// here, every non-local request aborted: nothing leaves this machine).
//  Label: one box like Category — empty shows "Add a label"; opening lists the account's labels; typing a new name offers
//   Create "X"; picking it shows it in the box; × clears it; picking an existing one; Save as Draft sends sub_category.
//   No "Existing:" / "Selected:" rows.
//  Preview (1280): the yellow pill is the label (not the year), only when set; the category pill is in the category's colour.
//  Colours: the Campaigns sidebar saves the automatic colour of an own category with custom_color null, once.
// node tests/campaigns/ui/c26-labels-colours.mjs  (C26_BASE = dev server, default http://127.0.0.1:5226; C26_SHOTS)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { STUB_STRIPE, STUB_GAPI } from '../../campaign-detail/ui/cover-fixtures.mjs';

const { chromium } = pw;
const BASE = process.env.C26_BASE || 'http://127.0.0.1:5226';
const OUT = process.env.C26_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/c26-labels-shots';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Chris Farms', email: 'owner@farms.test', role: '2', status: 1, is_activated: true, profile_color: '#4A6B50' };
const LABELS = [{ id: 1, name: 'Keepsakes' }, { id: 2, name: 'Summer' }];
const CATS = [{ id: 5, name: 'Combine', memory_count: 0, admin_id: 707, custom_color: null }, { id: 6, name: 'Tractors', memory_count: 0, admin_id: 707, custom_color: '#EC4899' }];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { creates: [], colors: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([u]) => {
    try { if (window.top !== window || sessionStorage.getItem('cd-seeded')) return; } catch { return; }
    sessionStorage.setItem('cd-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(u));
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
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }
    if (p === '/memories' && m === 'GET') {
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: [], total: 0, pagination: { current_page: 1, last_page: 1 } }, latest_memories: [], sidebar: { categories: { items: CATS }, labels: { items: LABELS } } } } });
    }
    if (p === '/memories' && m === 'POST') {
      state.creates.push(body);
      return route.fulfill({ json: { success: true, data: { id: 971, title: body?.title, slug: 'x', category_id: body?.category_id } } });
    }
    const color = /^\/categories\/(\d+)\/color$/.exec(p);
    if (color && m === 'POST') {
      state.colors.push({ id: color[1], color: body?.color });
      return route.fulfill({ json: { id: Number(color[1]), name: 'Combine', custom_color: body?.color } });
    }
    if (p === '/memories/categories-labels') return route.fulfill({ json: { success: true, data: { categories: CATS.map((c) => ({ ...c, is_owner: true, can_add_story: true })), labels: LABELS } } });
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: { pilot: false, available: false, reason: null, can_create: false, counts: { total: 0, manual: 0, website: 0 } } } });
    if (p === '/website-catalogue') return route.fulfill({ json: { success: true, data: { available: false, reason: 'not_available', item_count: 0 } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/user/check-memory-limit') return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 0, memory_limit: 50 } } } });
    if (p === '/lead-groups') return route.fulfill({ json: { groups: [] } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  return { context, page, state };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

try {
  for (const [width, height] of [[1280, 860], [390, 844]]) {
    const tag = String(width);
    console.log(`-- ${tag}`);
    const { page, context, state } = await open({ width, height });
    await page.waitForTimeout(3000);
    expect(state.colors.length === 1 && state.colors[0].id === '5' && /^#[0-9A-F]{6}$/.test(state.colors[0].color),
      `${tag}: the sidebar saved Combine's automatic colour once (${JSON.stringify(state.colors)}); Tractors (picked) untouched`);
    await page.getByRole('button', { name: /^Create( a Campaign)?$/ }).filter({ visible: true }).last().click();
    const create = page.getByRole('dialog', { name: 'Create Campaign' });
    await create.getByPlaceholder('Give your campaign a meaningful title').waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await create.getByPlaceholder('Give your campaign a meaningful title').fill('Harvest Days');
    await create.locator('#st-step-campaign').getByRole('combobox').first().click();
    await page.getByRole('option', { name: 'Combine' }).click();
    await page.waitForTimeout(300);
    await create.getByRole('button', { name: /Advanced filters/ }).click();
    const trigger = create.getByTestId('label-picker-trigger');
    await trigger.scrollIntoViewIfNeeded();
    expect((await trigger.innerText()).trim() === 'Add a label', `${tag}: empty Label box shows "Add a label"`);
    expect(await create.getByText('Existing:').count() === 0 && await create.getByText('Selected:').count() === 0, `${tag}: no Existing / Selected rows`);
    if (width >= 1024) {
      expect(await page.getByTestId('storeel-preview-label').count() === 0, `${tag}: no yellow pill without a label (no year)`);
      const bg = await page.getByTestId('storeel-preview-category').evaluate((el) => getComputedStyle(el).backgroundColor);
      const expected = state.colors[0]?.color;
      const hex = '#' + (bg.match(/\d+/g) || []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
      expect(hex === expected, `${tag}: preview category pill uses the category colour (${hex} = ${expected}), not fixed purple`);
    }
    await shot(page, `${tag}-01-label-empty`);
    await trigger.click();
    const list = page.getByTestId('label-picker-list');
    await list.waitFor({ timeout: 5000 });
    expect(await list.getByTestId('label-picker-option').count() === 2, `${tag}: opening lists the 2 existing labels`);
    await shot(page, `${tag}-02-label-open`);
    await page.getByTestId('label-picker-search').fill('Harvest 2026');
    expect((await list.getByTestId('label-picker-create').innerText()).includes('Create “Harvest 2026”'), `${tag}: typing offers Create “Harvest 2026”`);
    await shot(page, `${tag}-03-label-create`);
    await list.getByTestId('label-picker-create').click();
    await page.waitForTimeout(300);
    expect((await create.getByTestId('label-picker-value').innerText()) === 'Harvest 2026', `${tag}: the new label shows in the box`);
    if (width >= 1024) {
      expect((await page.getByTestId('storeel-preview-label').innerText()) === 'Harvest 2026', `${tag}: the preview's yellow pill is the label`);
    }
    await shot(page, `${tag}-04-label-set`);
    await create.getByTestId('label-picker-clear').click();
    await page.waitForTimeout(200);
    expect((await trigger.innerText()).trim() === 'Add a label', `${tag}: × clears the label`);
    if (width >= 1024) expect(await page.getByTestId('storeel-preview-label').count() === 0, `${tag}: cleared: no yellow pill`);
    await trigger.click();
    await page.getByTestId('label-picker-search').fill('keep');
    await page.getByTestId('label-picker-search').press('Enter');
    await page.waitForTimeout(200);
    expect((await create.getByTestId('label-picker-value').innerText()) === 'Keepsakes', `${tag}: typing + Enter picks the existing Keepsakes`);
    await shot(page, `${tag}-05-label-existing`);
    await create.getByRole('button', { name: 'Save as Draft' }).filter({ visible: true }).first().click();
    await page.waitForTimeout(1500);
    const sent = state.creates[0];
    expect(Array.isArray(sent?.sub_category) && sent.sub_category[0] === 'Keepsakes' && sent.sub_category.length === 1, `${tag}: Save as Draft sends sub_category ["Keepsakes"] (${JSON.stringify(sent?.sub_category)})`);
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall c26 label/colour checks passed');
process.exit(failures.length || relevant.length ? 1 : 0);
