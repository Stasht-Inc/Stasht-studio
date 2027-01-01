// Apps page API keys (stasht-database spec 2026-12-29, Part 1 + owner's 29 Dec UI fixes): ONE "Create API Key" button
// that first asks what the key is for (app / AI assistant); AI keys: Read fixed, Edit/Delete/Send off by default, expiry
// 30/90/365 in Studio's dropdown, key shown once with Copy; ONE "Your API Keys" list with an App / AI assistant tag;
// cards and the sidebar's Apps badge count both kinds; revoke and delete.
// node tests/apps/ui/api-keys-mcp.mjs   (PLAYWRIGHT_CORE = playwright-core index.js; dev server: APIKEYS_BASE, default http://127.0.0.1:5624; APIKEYS_SHOTS = dir)
// Every API call is answered here; every non-local request is aborted.
import { mkdirSync } from 'fs';
// PLAYWRIGHT_CORE overrides where playwright-core's index.js lives (the default path is the one the other UI checks use).
const { default: pw } = await import(process.env.PLAYWRIGHT_CORE || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js');

const { chromium } = pw;
const BASE = process.env.APIKEYS_BASE || 'http://127.0.0.1:5624';
const OUT = process.env.APIKEYS_SHOTS || '/private/tmp/claude-501/api-keys-mcp/shots';
mkdirSync(OUT, { recursive: true });

const USER = { id: 1501, external_user_id: 1601, name: 'Royal Wood Shop', email: 'owner@royalwood.example', role: '2', status: 1, is_activated: true, profile_color: 'c026d3' };
const KEY = 'stasht_sk_' + 'A'.repeat(36) + 'Wx9Z';
const row = (over = {}) => ({ id: 7, name: 'Claude', type: 'key', last_four: 'Wx9Z', scopes: ['read', 'edit'], created_at: '2026-12-29T12:00:00+00:00', last_used_at: null, last_used_ip: null, expires_at: '2027-03-29T12:00:00+00:00', expired: false, created_by: null, ...over });

const APP = (over = {}) => ({ id: 3, name: 'Website', client_id: 'cid_' + 'x'.repeat(28), client_secret: 'sec_' + 'y'.repeat(28), status: 1, created_at: '2026-11-01T10:00:00.000000Z', ...over });

const failures = [];
const pageErrors = [];
const consoleErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(width, height, init = {}) {
  const state = { calls: [], keys: [], apps: [APP()], posted: null };
  Object.assign(state, init);
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      // The app loads Stripe.js and Google's api.js on every route: do-nothing stubs (as tests/newsletter/ui/mock-api.mjs does).
      if (url.hostname === 'js.stripe.com') {
        return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      }
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') {
        return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      }
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    state.calls.push(`${req.method()} ${p}`);
    if (p === '/send-otp') return route.fulfill({ json: { success: true, message: 'OTP sent', channel: 'email' } });
    if (p === '/verify-otp') return route.fulfill({ json: { success: true, verification_token: 'vt-1' } });
    if (p === '/login' && req.method() === 'POST') {
      return route.fulfill({ json: { success: true, data: { user: USER, token: 'owner-token', collaborators: [], partial_admin_access: [], owned_properties: [], shared_properties: [] } } });
    }
    if (p === '/user/profile') return route.fulfill({ json: { success: true, data: { user: USER } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional', used_storage_gb: 1, total_storage_gb: 100 } } } });
    if (p === '/user/api-keys') return route.fulfill({ json: { success: true, data: { apps: state.apps } } });
    if (p === '/user/my-app-create-key' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      state.apps = [APP({ id: 4, name: body.name, created_at: '2026-12-29T13:00:00.000000Z' }), ...state.apps];
      return route.fulfill({ json: { success: true } });
    }
    if (/^\/user\/api-key\/\d+$/.test(p) && req.method() === 'DELETE') {
      const id = Number(p.split('/').pop());
      state.apps = state.apps.filter((a) => a.id !== id);
      return route.fulfill({ json: { success: true } });
    }
    if (p === '/api-keys' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { enabled: true, max_active: 10, keys: state.keys } } });
    if (p === '/api-keys' && req.method() === 'POST') {
      state.posted = JSON.parse(req.postData() || '{}');
      state.posts = (state.posts || 0) + 1;
      await new Promise((r) => setTimeout(r, 800)); // slow enough to check the in-flight state
      const created = row({ scopes: ['read', ...state.posted.scopes] });
      state.keys = [created, ...state.keys.filter((k) => k.id !== created.id)];
      return route.fulfill({ status: 201, json: { success: true, data: { ...created, key: KEY } } });
    }
    if (p === '/api-keys/7' && req.method() === 'DELETE') { state.deletes = (state.deletes || 0) + 1; await new Promise((r) => setTimeout(r, 800)); state.keys = state.keys.filter((k) => k.id !== 7); return route.fulfill({ json: { success: true } }); }
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
  // Requests this script aborts on purpose (outside hosts, S3, SSO) log "Failed to load resource": not app errors.
  // Counted from the Apps page on. The mocked landing page (MemoriesPage) logs its own "Maximum update depth" warning
  // with this mock data; that is unrelated to the Apps page and filtered out.
  page.on('console', (m) => { if (page.__onApps && m.type() === 'error' && !/Failed to load resource|ERR_BLOCKED_BY_CLIENT|at MemoriesPageContent/.test(m.text())) consoleErrors.push(`${width}: ${m.text()}`); });
  await page.goto(`${BASE}/login?prefill_email=${encodeURIComponent(USER.email)}`);
  return { context, page, state };
}

async function signIn(page) {
  const field = page.locator('input[type=email]').filter({ visible: true }).first();
  await field.waitFor({ state: 'visible', timeout: 60000 });
  await field.fill(USER.email);
  await page.getByRole('button', { name: /Send OTP|Send code|Send verification code/i }).filter({ visible: true }).first().click();
  const otp = page.locator('#otp');
  await otp.waitFor({ state: 'visible', timeout: 10000 });
  await otp.fill('123456');
  await page.getByRole('button', { name: /Verify & Sign In|Sign In/ }).filter({ visible: true }).first().click();
  await page.getByText('Campaigns', { exact: true }).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 40000 });
}

// fullPage resizes the window, which closes an open dropdown: { fullPage: false } for those.
const shot = async (page, file, fullPage = true) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path, fullPage }); console.log('  shot', path); };
const createButtons = (page) => page.getByRole('button', { name: /create (api )?key/i }).filter({ visible: true }).count();
const appsBadge = async (page) => (await page.locator('button').filter({ hasText: /^\s*Apps/ }).filter({ visible: true }).first().innerText()).replace(/\s+/g, ' ').trim();
const tags = (page) => page.getByTestId('key-kind').allInnerTexts();
const stat = (page, id) => page.getByTestId(id).innerText();
const openApps = async (page) => {
  page.__onApps = true;
  await page.getByText('Apps', { exact: true }).filter({ visible: true }).first().click();
  await page.getByText('Your API Keys', { exact: true }).waitFor({ state: 'visible', timeout: 20000 });
};
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
  // Desktop opens Apps from the sidebar; the same page is then resized to a phone (the in-app router keeps the page).
  const { page, state, context } = await open(1440, 900);
  await signIn(page);
  await openApps(page);
  await page.getByTestId('app-key-row').first().waitFor({ state: 'visible', timeout: 20000 });
  expect(state.calls.includes('GET /api-keys'), '1440: AI key list loaded');
  expect((await createButtons(page)) === 1, `1440: one create button (got ${await createButtons(page)})`);
  expect((await page.getByTestId('assistant-key-create').count()) === 0 && (await page.getByTestId('assistant-keys').count()) === 0, '1440: no separate AI section or its button');
  expect(JSON.stringify(await tags(page)) === '["App"]', `1440: app row tagged App (got ${JSON.stringify(await tags(page))})`);
  expect(await page.getByTitle('Copy Client ID').isVisible() && await page.getByTitle('Copy Client Secret').isVisible() && await page.getByTitle('Delete key').isVisible(), '1440: app row keeps copy id/secret + delete');
  await page.waitForFunction(() => /Apps\s*1\b/.test([...document.querySelectorAll('button')].map((b) => b.innerText).join('|')), null, { timeout: 15000 }).catch(() => {});
  expect(/^Apps 1$/.test(await appsBadge(page)), `1440: sidebar Apps badge 1 (got "${await appsBadge(page)}")`);
  await shot(page, '1440-start');

  // Step 1: what is this key for?
  await page.getByRole('button', { name: 'Create API Key' }).click();
  await page.getByText('What is this key for?', { exact: true }).waitFor({ state: 'visible' });
  expect(await page.getByTestId('api-key-kind-app').isVisible() && await page.getByTestId('api-key-kind-ai').isVisible(), '1440: chooser offers both kinds');
  expect((await page.getByTestId('api-key-kind-app').innerText()).includes('An app or website') && (await page.getByTestId('api-key-kind-ai').innerText()).includes('Claude or another AI assistant'), '1440: chooser labels');
  expect((await page.getByTestId('api-key-kind-ai').innerText()).includes('Front Desk, Newsletters, Leads, Campaigns, Storeels and Products'), '1440: AI assistant lists every area');
  await shot(page, '1440-chooser');
  await page.getByTestId('api-key-kind-close').click();
  expect((await page.getByText('What is this key for?').count()) === 0, '1440: chooser Close closes');

  // AI assistant path.
  await page.getByRole('button', { name: 'Create API Key' }).click();
  await page.getByTestId('api-key-kind-ai').click();
  const name = page.getByTestId('api-key-name');
  await name.waitFor({ state: 'visible' });
  const read = page.getByLabel('Read', { exact: true });
  expect(await read.isChecked() && await read.isDisabled(), '1440: Read is on and fixed');
  expect(!(await page.getByTestId('api-key-edit').isChecked()), '1440: Edit off by default');
  expect(!(await page.getByTestId('api-key-delete').isChecked()), '1440: Delete off by default');
  expect(!(await page.getByTestId('api-key-send').isChecked()), '1440: Send off by default');
  expect((await page.getByTestId('api-key-send-hint').innerText()).trim() === 'Send texts, emails, newsletters and Storeels. Asks for a code first.', '1440: Send hint');
  const expiry = page.getByTestId('api-key-expiry');
  expect((await expiry.innerText()).trim() === '90 days', `1440: 90 days by default (got ${await expiry.innerText()})`);
  expect((await page.getByLabel('Expires').count()) >= 1, '1440: Expires label points at the dropdown');
  await expiry.click();
  const opts = page.getByTestId('api-key-expiry-option');
  await opts.first().waitFor({ state: 'visible' });
  const options = (await opts.allInnerTexts()).map((t) => t.trim());
  expect(JSON.stringify(options) === JSON.stringify(['30 days', '90 days', '1 year']), `1440: expiry choices (got ${JSON.stringify(options)})`);
  await page.waitForTimeout(400); // let the open animation finish
  await shot(page, '1440-expiry-open', false);
  await opts.filter({ hasText: '1 year' }).click();
  expect((await expiry.innerText()).trim() === '1 year', '1440: picking 1 year shows it');
  await expiry.click();
  await opts.filter({ hasText: '90 days' }).click();
  await shot(page, '1440-ai-form');

  await page.getByTestId('api-key-submit').click();
  expect((await page.getByTestId('api-key-error').innerText()) === 'Add a name.', '1440: empty name refused at the bottom of the card');

  await name.fill('Claude');
  await page.getByTestId('api-key-edit').check();
  await page.getByTestId('api-key-submit').click();
  expect(await page.getByTestId('api-key-close').isDisabled() && await page.getByTestId('api-key-cancel').isDisabled(), '1440: Close and Cancel are off while the key is being created');
  await page.getByTestId('api-key-created').waitFor({ state: 'visible', timeout: 10000 });
  expect(JSON.stringify(state.posted) === JSON.stringify({ name: 'Claude', scopes: ['edit'], expires_in_days: 90 }), `1440: POST body (got ${JSON.stringify(state.posted)})`);
  expect((await page.getByTestId('api-key-created').innerText()).includes(KEY), '1440: the key is shown once');
  expect((await page.getByTestId('api-key-command').innerText()).includes('claude mcp add --transport http stasht'), '1440: Claude Code command');
  await page.getByTestId('api-key-copy').click();
  expect((await page.evaluate(() => navigator.clipboard.readText())) === KEY, '1440: Copy puts the key on the clipboard');
  expect((await page.getByTestId('api-key-copy-error').count()) === 0, '1440: no copy error after a good copy');
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')); });
  await page.getByTestId('api-key-copy').click();
  await page.getByTestId('api-key-copy-error').waitFor({ state: 'visible', timeout: 5000 });
  expect((await page.getByTestId('api-key-copy-error').innerText()) === "Couldn't copy. Select it and copy.", '1440: a failed copy says so instead of the check');
  expect((await page.getByTestId('api-key-copy').locator('svg.text-green-600').count()) === 0, '1440: no green check after a failed copy');
  expect((await page.getByTestId('api-key-copy').getAttribute('aria-label')) === 'Copy key', '1440: copy button has a label');
  expect((await page.getByRole('button', { name: 'Copy command' }).count()) === 1, '1440: copy command has a label');
  await shot(page, '1440-created');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await shot(page, '390-created');
  expect(await noSideScroll(page), '390: created modal has no sideways scroll');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('api-key-done').click();

  // One list, both kinds, newest first.
  const keyRow = page.getByTestId('assistant-key-row').first();
  await keyRow.waitFor({ state: 'visible', timeout: 10000 });
  const text = await keyRow.innerText();
  for (const part of ['Claude', 'AI assistant', '…Wx9Z', 'Read, Edit', 'Last used Never', 'Expires Mar 29, 2027']) expect(text.includes(part), `1440: AI row shows "${part}"`);
  expect(JSON.stringify(await tags(page)) === '["AI assistant","App"]', `1440: one list with both tags, newest first (got ${JSON.stringify(await tags(page))})`);
  expect(!(await page.content()).includes(KEY), '1440: the key is gone from the page after Done');
  expect((await stat(page, 'stat-total')) === '2' && (await stat(page, 'stat-active')) === '2', `1440: cards count both (total ${await stat(page, 'stat-total')}, active ${await stat(page, 'stat-active')})`);
  expect((await stat(page, 'stat-last')) === 'Dec 29, 2026', `1440: Last Created is the AI key (got ${await stat(page, 'stat-last')})`);
  await page.waitForFunction(() => /Apps\s*2\b/.test([...document.querySelectorAll('button')].map((b) => b.innerText).join('|')), null, { timeout: 10000 }).catch(() => {});
  expect(/^Apps 2$/.test(await appsBadge(page)), `1440: sidebar Apps badge counts both (got "${await appsBadge(page)}")`);
  await shot(page, '1440-list');
  expect(await noSideScroll(page), '1440: no sideways scroll');

  // App path: the old form, unchanged.
  await page.getByRole('button', { name: 'Create API Key' }).click();
  await page.getByTestId('api-key-kind-app').click();
  await page.getByText('Create New API Key', { exact: true }).waitFor({ state: 'visible' });
  expect(await page.locator('#keyName').isVisible() && await page.locator('#description').isVisible(), '1440: app form has Key Name + Description');
  await shot(page, '1440-app-form');
  await page.locator('#keyName').fill('Shop site');
  await page.getByRole('button', { name: 'Create Key', exact: true }).click();
  await page.getByText('Shop site', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  expect(JSON.stringify(await tags(page)) === '["App","AI assistant","App"]', `1440: new app key listed first (got ${JSON.stringify(await tags(page))})`);
  expect((await stat(page, 'stat-total')) === '3' && (await stat(page, 'stat-active')) === '3', '1440: cards follow the new app key');
  await page.waitForFunction(() => /Apps\s*3\b/.test([...document.querySelectorAll('button')].map((b) => b.innerText).join('|')), null, { timeout: 10000 }).catch(() => {});
  expect(/^Apps 3$/.test(await appsBadge(page)), `1440: sidebar badge follows (got "${await appsBadge(page)}")`);
  // Reopening starts on the chooser again.
  await page.getByRole('button', { name: 'Create API Key' }).click();
  expect(await page.getByText('What is this key for?', { exact: true }).isVisible(), '1440: reopening starts on the chooser');
  await page.getByTestId('api-key-kind-close').click();

  // Delete an app key keeps its confirm.
  await page.getByTestId('app-key-row').filter({ hasText: 'Shop site' }).getByTitle('Delete key').click();
  await page.getByText('Delete API Key', { exact: true }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByText('Shop site', { exact: true }).waitFor({ state: 'detached', timeout: 10000 });
  expect((await stat(page, 'stat-total')) === '2', '1440: app key deleted');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  expect(await keyRow.isVisible(), '390: AI row visible');
  expect(await noSideScroll(page), '390: no sideways scroll');
  expect((await createButtons(page)) === 1, '390: one create button');
  await shot(page, '390-list');
  await page.getByRole('button', { name: 'Create API Key' }).click();
  await page.getByText('What is this key for?', { exact: true }).waitFor({ state: 'visible' });
  expect(await noSideScroll(page), '390: chooser has no sideways scroll');
  await shot(page, '390-chooser');
  await page.getByTestId('api-key-kind-ai').click();
  await page.getByTestId('api-key-expiry').click();
  await page.getByTestId('api-key-expiry-option').first().waitFor({ state: 'visible' });
  await page.waitForTimeout(400);
  await shot(page, '390-expiry-open', false);
  console.log('  trigger border', await page.getByTestId('api-key-expiry').evaluate((el) => getComputedStyle(el).borderColor + ' / ' + getComputedStyle(el).borderTopWidth));
  await page.keyboard.press('Escape');
  await page.getByTestId('api-key-cancel').click();

  await page.getByTestId('assistant-key-revoke').first().click();
  await page.getByTestId('assistant-key-revoke-confirm').dblclick();
  await page.waitForTimeout(1500);
  expect(state.deletes === 1, `390: a double click revokes once (got ${state.deletes})`);
  expect(state.posts === 1, `1440: create posted once (got ${state.posts})`);
  expect(state.calls.includes('DELETE /api-keys/7'), '390: revoke calls DELETE');
  expect((await page.getByTestId('assistant-key-row').count()) === 0, '390: row gone after revoke');
  expect((await stat(page, 'stat-total')) === '1', '390: cards follow the revoke');
  await shot(page, '390-revoked');
  await context.close();

  // No keys at all: the empty state has no button of its own.
  {
    const { page: empty, context: emptyCtx } = await open(1440, 900, { apps: [] });
    await signIn(empty);
    await openApps(empty);
    await empty.getByText('No API Keys', { exact: true }).waitFor({ state: 'visible', timeout: 20000 });
    expect((await createButtons(empty)) === 1, `empty: only the header create button (got ${await createButtons(empty)})`);
    expect((await stat(empty, 'stat-last')) === 'N/A', 'empty: Last Created N/A');
    await shot(empty, '1440-empty');
    await emptyCtx.close();
  }

  // MCP off: no AI rows, and Create API Key opens the app form directly.
  {
    const { page: off, context: offCtx } = await open(1440, 900);
    // apiRequest adds ?_t= to GETs, so match on the path, not a glob.
    await offCtx.route((url) => url.pathname === '/api/react/api-keys', (route) => route.fulfill({ json: { success: true, data: { enabled: false, keys: [] } } }));
    await signIn(off);
    await openApps(off);
    await off.getByTestId('app-key-row').first().waitFor({ state: 'visible', timeout: 20000 });
    expect((await off.getByTestId('assistant-key-row').count()) === 0, 'off: no AI assistant rows');
    await off.getByRole('button', { name: 'Create API Key' }).click();
    await off.getByText('Create New API Key', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    expect((await off.getByText('What is this key for?').count()) === 0, 'off: no chooser, straight to the app form');
    await offCtx.close();
  }

  // AI list fails: the sidebar badge falls back to the old count and the page still lists app keys.
  {
    const { page: bad, context: badCtx } = await open(1440, 900, { apps: [APP(), APP({ id: 5, name: 'Old', status: 0 })] });
    await badCtx.route((url) => url.pathname === '/api/react/api-keys', (route) => route.fulfill({ status: 500, json: { success: false, message: 'Server error' } }));
    await signIn(bad);
    await bad.waitForFunction(() => /Apps\s*2\b/.test([...document.querySelectorAll('button')].map((b) => b.innerText).join('|')), null, { timeout: 15000 }).catch(() => {});
    expect(/^Apps 2$/.test(await appsBadge(bad)), `fail: sidebar badge = every app key, as before (got "${await appsBadge(bad)}")`);
    await openApps(bad);
    await bad.getByTestId('app-key-row').first().waitFor({ state: 'visible', timeout: 20000 });
    expect((await bad.getByTestId('app-key-row').count()) === 2, 'fail: app keys still listed');
    await badCtx.close();
  }
} finally {
  await browser.close();
}

if (pageErrors.length) { console.log('page errors:', pageErrors); failures.push('page errors'); }
if (consoleErrors.length) { console.log('console errors:', consoleErrors); failures.push('console errors'); }
console.log(failures.length ? `\nFAILED ${failures.length}: ${failures.join(' | ')}` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
