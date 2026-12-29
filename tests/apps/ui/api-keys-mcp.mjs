// AI assistant keys on the Apps page (stasht-database spec 2026-12-29, Part 1): create (Read fixed, Edit, Delete off by
// default, expiry 30/90/365, key shown once with Copy), list (…last4, permissions, created, last used, expiry), revoke.
// node tests/apps/ui/api-keys-mcp.mjs   (PLAYWRIGHT_CORE = playwright-core index.js; dev server: APIKEYS_BASE, default http://127.0.0.1:5624; APIKEYS_SHOTS = dir)
// Every API call is answered here; every non-local request is aborted.
import { mkdirSync } from 'fs';
// PLAYWRIGHT_CORE overrides where playwright-core's index.js lives (the default path is the one the other UI checks use).
const { default: pw } = await import(process.env.PLAYWRIGHT_CORE || '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js');

const { chromium } = pw;
const BASE = process.env.APIKEYS_BASE || 'http://127.0.0.1:5624';
const OUT = process.env.APIKEYS_SHOTS || '/private/tmp/claude-501/api-keys-mcp/shots';
mkdirSync(OUT, { recursive: true });

const USER = { id: 1501, external_user_id: 1601, name: 'Royal Wood Shop', email: 'owner@royalwood.example', role: '2', status: 1, is_activated: true, profile_color: 'c026d3' };
const KEY = 'stasht_sk_' + 'A'.repeat(36) + 'Wx9Z';
const row = (over = {}) => ({ id: 7, name: 'Claude', type: 'key', last_four: 'Wx9Z', scopes: ['read', 'edit'], created_at: '2026-12-29T12:00:00+00:00', last_used_at: null, last_used_ip: null, expires_at: '2027-03-29T12:00:00+00:00', expired: false, created_by: null, ...over });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(width, height) {
  const state = { calls: [], keys: [], posted: null };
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
    if (p === '/user/api-keys') return route.fulfill({ json: { success: true, data: { apps: [] } } });
    if (p === '/api-keys' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { enabled: true, max_active: 10, keys: state.keys } } });
    if (p === '/api-keys' && req.method() === 'POST') {
      state.posted = JSON.parse(req.postData() || '{}');
      state.posts = (state.posts || 0) + 1;
      await new Promise((r) => setTimeout(r, 800)); // slow enough to check the in-flight state
      const created = row({ scopes: ['read', ...state.posted.scopes] });
      state.keys = [created];
      return route.fulfill({ status: 201, json: { success: true, data: { ...created, key: KEY } } });
    }
    if (p === '/api-keys/7' && req.method() === 'DELETE') { state.deletes = (state.deletes || 0) + 1; await new Promise((r) => setTimeout(r, 800)); state.keys = []; return route.fulfill({ json: { success: true } }); }
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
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

const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path, fullPage: true }); console.log('  shot', path); };
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

try {
  // Desktop opens Apps from the sidebar; the same page is then resized to a phone (the in-app router keeps the page).
  const { page, state, context } = await open(1440, 900);
  await signIn(page);
  await page.getByText('Apps', { exact: true }).filter({ visible: true }).first().click();
  const section = page.getByTestId('assistant-keys');
  await section.waitFor({ state: 'visible', timeout: 20000 });
  expect(await section.getByText('AI assistant keys', { exact: true }).isVisible(), '1440: section title');
  expect(state.calls.includes('GET /api-keys'), '1440: list loaded');
  await shot(page, '1440-empty');

  await page.getByTestId('assistant-key-create').click();
  const name = page.getByTestId('api-key-name');
  await name.waitFor({ state: 'visible' });
  const read = page.getByLabel('Read', { exact: true });
  expect(await read.isChecked() && await read.isDisabled(), '1440: Read is on and fixed');
  expect(!(await page.getByTestId('api-key-edit').isChecked()), '1440: Edit off by default');
  expect(!(await page.getByTestId('api-key-delete').isChecked()), '1440: Delete off by default');
  expect(await page.getByTestId('api-key-expiry').inputValue() === '90', '1440: 90 days by default');
  const options = await page.getByTestId('api-key-expiry').locator('option').allInnerTexts();
  expect(JSON.stringify(options) === JSON.stringify(['30 days', '90 days', '1 year']), `1440: expiry choices (got ${JSON.stringify(options)})`);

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
  await shot(page, '1440-created');
  expect((await page.getByTestId('api-key-copy').getAttribute('aria-label')) === 'Copy key', '1440: copy button has a label');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await shot(page, '390-created');
  expect(await noSideScroll(page), '390: created modal has no sideways scroll');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId('api-key-done').click();

  const keyRow = page.getByTestId('assistant-key-row').first();
  await keyRow.waitFor({ state: 'visible', timeout: 10000 });
  const text = await keyRow.innerText();
  for (const part of ['Claude', '…Wx9Z', 'Read, Edit', 'API key', 'Last used Never', 'Expires Mar 29, 2027']) expect(text.includes(part), `1440: row shows "${part}"`);
  expect(!(await page.content()).includes(KEY), '1440: the key is gone from the page after Done');
  await shot(page, '1440-list');
  expect(await noSideScroll(page), '1440: no sideways scroll');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  expect(await keyRow.isVisible(), '390: row visible');
  expect(await noSideScroll(page), '390: no sideways scroll');
  await shot(page, '390-list');

  await page.getByTestId('assistant-key-revoke').first().click();
  await page.getByTestId('assistant-key-revoke-confirm').dblclick();
  await page.waitForTimeout(1500);
  expect(state.deletes === 1, `390: a double click revokes once (got ${state.deletes})`);
  expect(state.posts === 1, `1440: create posted once (got ${state.posts})`);
  expect(state.calls.includes('DELETE /api-keys/7'), '390: revoke calls DELETE');
  expect((await page.getByTestId('assistant-key-row').count()) === 0, '390: row gone after revoke');
  await shot(page, '390-revoked');
  await context.close();

  // MCP off: the section isn't there at all.
  {
    const { page: off, context: offCtx } = await open(1440, 900);
    // apiRequest adds ?_t= to GETs, so match on the path, not a glob.
    await offCtx.route((url) => url.pathname === '/api/react/api-keys', (route) => route.fulfill({ json: { success: true, data: { enabled: false, keys: [] } } }));
    await signIn(off);
    await off.getByText('Apps', { exact: true }).filter({ visible: true }).first().click();
    await off.getByText('Your API Keys', { exact: true }).waitFor({ state: 'visible', timeout: 20000 });
    expect((await off.getByTestId('assistant-keys').count()) === 0, 'off: no AI assistant keys section');
    await offCtx.close();
  }
} finally {
  await browser.close();
}

if (pageErrors.length) { console.log('page errors:', pageErrors); failures.push('page errors'); }
console.log(failures.length ? `\nFAILED ${failures.length}: ${failures.join(' | ')}` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
