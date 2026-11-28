// c27e (27 Nov 2026): a list's website signup form ("Settings" since 28 Nov 2026) is reachable from the list's ⋯ menu (it sits below the people, where
// nobody found it), and the form has "Email me when someone signs up" (up to 5 addresses, saved in the form's settings).
// Mocked API, 1280 and 390: open a list with 120 people; the signup form is not on the page (27 Nov 2026: "we moved it
// to the 3 dots"), ⋯ → Settings opens it in a window (headed "Settings", description kept); enter addresses, Save emails sends one PUT with notify_emails (lower case, no duplicates); a bad
// address is explained at the bottom of the card and nothing is sent; the API's 422 is shown the same way; a list
// whose signup form isn't offered (available: false) has no menu item.
// node tests/newsletter/ui/c27e-signup-notify.mjs   (dev server: C27_BASE, default http://localhost:5411; C27_SHOTS = screenshot dir)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.C27_BASE || 'http://localhost:5411';
const OUT = process.env.C27_SHOTS || '/private/tmp/claude-501/c27e-signup-notify/shots';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royal.test', role: '2', status: 1, is_activated: true };
const LISTS = [
  { id: 7, name: 'Royal Wood News', source: 'manual', member_count: 120, email_count: 120, sms_count: 0, consent_type: 'express', created_at: '2026-10-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z', unsubscribed_count: 0 },
  { id: 8, name: 'Old list', source: 'import', member_count: 3, email_count: 3, sms_count: 0, consent_type: 'implied', created_at: '2026-10-21T10:00:00Z', updated_at: '2026-10-29T10:00:00Z', unsubscribed_count: 0 },
];
const members = (listId, n) => Array.from({ length: Math.min(n, 50) }, (_, i) => ({
  id: listId * 1000 + i + 1, name: `Contact ${i + 1}`, email: `contact${i + 1}@example.com`, phone: null, email_status: 'subscribed', sms_status: null,
  consent_type: 'express', consent_source: 'manual', consent_at: '2026-11-01T10:00:00Z', added_at: '2026-11-01T10:00:00Z',
}));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const failures = [];
const blocked = new Set();
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(width, height) {
  const state = {
    puts: [],
    forms: {
      7: { available: true, list_id: 7, enabled: true, key: 'ls_' + 'a1'.repeat(20), double_opt_in: true, allowed_redirect_domains: ['royalwoodshop.com'], notify_emails: [], endpoint_url: 'https://restapi.example.test/api/react/public/lists/subscribe' },
      8: { available: false, list_id: 8, enabled: false, key: null, double_opt_in: true, allowed_redirect_domains: [], notify_emails: [], endpoint_url: '' },
    },
  };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  context.setDefaultTimeout(60000);
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('c27-seeded')) return;
    sessionStorage.setItem('c27-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'owner-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
  }, [OWNER]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      blocked.add(url.hostname);
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Business' } } } });
    if (p === '/contact-lists' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: LISTS } });
    let m = p.match(/^\/contact-lists\/(\d+)\/members$/);
    if (m) {
      const list = LISTS.find((l) => l.id === Number(m[1]));
      return route.fulfill({ json: { success: true, data: { data: members(list.id, list.member_count), meta: { page: 1, total_pages: Math.ceil(list.member_count / 50), total: list.member_count, counts: { all: list.member_count, subscribed: list.member_count, unsubscribed: 0 } } } } });
    }
    m = p.match(/^\/contact-lists\/(\d+)\/signup-form$/);
    if (m) {
      const form = state.forms[Number(m[1])];
      if (req.method() === 'GET') return route.fulfill({ json: { success: true, data: form } });
      if (req.method() === 'PUT') {
        const body = req.postDataJSON();
        state.puts.push(body);
        if (Array.isArray(body.notify_emails)) {
          const emails = [...new Set(body.notify_emails.map((e) => String(e).trim().toLowerCase()).filter(Boolean))];
          if (emails.some((e) => !EMAIL.test(e) || e.endsWith('.invalid'))) {
            const msg = 'Enter email addresses like name@example.com, one per line.';
            return route.fulfill({ status: 422, json: { message: msg, errors: { notify_emails: [msg] } } });
          }
          form.notify_emails = emails;
        }
        return route.fulfill({ json: { success: true, data: form } });
      }
    }
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
  return { context, page, state };
}

const inView = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.top >= -1 && r.top < window.innerHeight * 0.6 && r.bottom > 0;
});

try {
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);
    const { page, context, state } = await open(width, height);
    const shot = async (file) => { const path = `${OUT}/${tag}-${file}.png`; await page.screenshot({ path }); console.log('shot', path); };

    await page.goto(`${BASE}/leads`);
    const listsTab = page.getByRole('button', { name: /^Lists/ }).filter({ visible: true }).first();
    await listsTab.waitFor({ state: 'visible', timeout: 180000 });
    await listsTab.click();
    await page.waitForTimeout(800);
    await shot('0-lists');
    await page.locator('[data-list-row="7"]').filter({ visible: true }).first().click({ timeout: 15000 });
    await page.getByRole('heading', { name: 'Royal Wood News' }).waitFor({ state: 'visible', timeout: 15000 });
    const section = page.getByTestId('list-signup-form');
    await page.getByText('Contact 50', { exact: true }).filter({ visible: true }).first().waitFor({ state: 'visible' });
    await page.waitForTimeout(500);
    const heading = section.getByRole('heading', { name: 'Settings', exact: true });
    expect(await section.count() === 0, `${tag}: the signup form is not on the list page`);

    // ⋯ → Settings (was "Website signup form" until 28 Nov 2026), placed before Delete list.
    await page.getByRole('button', { name: 'More list actions' }).filter({ visible: true }).first().click();
    const items = await page.getByRole('menuitem').allInnerTexts();
    console.log(tag, 'menu', JSON.stringify(items));
    expect(JSON.stringify(items.map((t) => t.trim())) === JSON.stringify(['Rename', 'Duplicate', 'Settings', 'Delete list']), `${tag}: menu is Rename, Duplicate, Settings, Delete list`);
    await shot('1-menu');
    await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
    const dialog = page.getByTestId('list-signup-dialog');
    await dialog.waitFor({ state: 'visible', timeout: 15000 });
    await heading.waitFor({ state: 'visible', timeout: 15000 });
    expect(await inView(heading), `${tag}: the form opens in a window`);
    expect(await page.getByRole('dialog', { name: 'Settings', exact: true }).count() === 1, `${tag}: the window is titled "Settings"`);
    expect(await section.getByText('People who sign up for your newsletter on your website join “Royal Wood News”.').count() === 1, `${tag}: the description line is kept under the heading`);
    expect(!/Website signup form/.test(await dialog.innerText()), `${tag}: no "Website signup form" left in the window`);
    const sw = section.getByRole('switch', { name: 'Signup form on' });
    const closeBtn = dialog.getByRole('button', { name: 'Close' });
    const apart = await (async () => { const a = await sw.boundingBox(); const b = await closeBtn.boundingBox(); return a && b && (a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y); })();
    expect(apart, `${tag}: the on/off switch and the window's close button don't overlap`);
    expect(await sw.isVisible() && await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${tag}: nothing in the window is cut off on the right`);
    await shot('2-window');

    // Notify addresses: a bad one is explained at the bottom of the card, nothing sent.
    const box = section.getByLabel(/Email me when someone signs up/);
    await box.scrollIntoViewIfNeeded();
    await box.fill('bgerrits@royalwoodshop.com\nnot-an-email');
    await section.getByRole('button', { name: 'Save emails' }).click();
    await page.waitForTimeout(300);
    const err = section.getByTestId('signup-notify-error');
    expect(await err.isVisible() && /"not-an-email" isn't an email address/.test(await err.innerText()), `${tag}: a bad address is explained`);
    expect(await err.evaluate((el) => { const card = el.closest('section').getBoundingClientRect(); return card.bottom - el.getBoundingClientRect().bottom < 40; }), `${tag}: the message is at the bottom of the card`);
    expect(state.puts.length === 0, `${tag}: nothing sent for a bad address`);
    expect(await box.getAttribute('aria-invalid') === 'true', `${tag}: the field is marked invalid`);
    expect(await err.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }), `${tag}: the message is scrolled into view`);
    await shot('3-bad-address');

    // Typing clears the message; the API's own 422 shows the same way.
    await box.fill('sales@shop.invalid');
    expect(!(await err.isVisible().catch(() => false)), `${tag}: typing clears the message`);
    await section.getByRole('button', { name: 'Save emails' }).click();
    await page.waitForTimeout(500);
    expect(state.puts.length === 1 && JSON.stringify(state.puts[0]) === JSON.stringify({ notify_emails: ['sales@shop.invalid'] }), `${tag}: one PUT (${JSON.stringify(state.puts)})`);
    expect(/Enter email addresses like name@example.com/.test(await err.innerText().catch(() => '')), `${tag}: the API's 422 is shown at the bottom`);

    // Good addresses: one PUT with only notify_emails, lower case and deduplicated; the field shows what was saved.
    await box.fill(' BGerrits@RoyalWoodShop.com \nbgerrits@royalwoodshop.com\n\nchris@example.com');
    await section.getByRole('button', { name: 'Save emails' }).click();
    await page.waitForTimeout(600);
    const put = state.puts[1];
    expect(state.puts.length === 2 && JSON.stringify(put) === JSON.stringify({ notify_emails: ['bgerrits@royalwoodshop.com', 'chris@example.com'] }), `${tag}: PUT body is {notify_emails:[bgerrits@…, chris@…]} (${JSON.stringify(put)})`);
    expect(await box.inputValue() === 'bgerrits@royalwoodshop.com\nchris@example.com', `${tag}: the field shows the saved addresses`);
    expect(await section.getByRole('button', { name: 'Save emails' }).count() === 0, `${tag}: Save emails hides once saved`);
    expect(!(await err.isVisible().catch(() => false)), `${tag}: no error after saving`);
    expect(await page.getByText('Saved.').filter({ visible: true }).count() > 0, `${tag}: says Saved.`);
    await box.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot('4-saved');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(!overflow, `${tag}: no sideways scroll`);

    // Closing the window leaves the list page without the form.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    expect(await section.count() === 0, `${tag}: Escape closes the window`);

    // A list whose signup form isn't offered (older API): the window says so.
    await page.getByRole('button', { name: 'All lists' }).filter({ visible: true }).first().click();
    await page.locator('[data-list-row="8"]').filter({ visible: true }).first().click({ timeout: 15000 });
    await page.getByRole('heading', { name: 'Old list' }).waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(800);
    expect(await page.getByTestId('list-signup-form').count() === 0, `${tag}: no section on the page`);
    await page.getByRole('button', { name: 'More list actions' }).filter({ visible: true }).first().click();
    await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
    await page.waitForTimeout(800);
    expect(await page.getByTestId('list-signup-dialog').getByText('Not available yet.').count() === 1, `${tag}: the window says it isn't available`);
    await shot('5-not-offered-menu');
    await page.keyboard.press('Escape');
    await context.close();
  }
} catch (e) {
  failures.push(`crashed: ${e.message}`);
  console.error(e);
} finally {
  await browser.close();
}

console.log('blocked hosts:', [...blocked].join(', ') || 'none');
if (pageErrors.length) console.log('page errors:', pageErrors.join(' | '));
if (failures.length) {
  console.log(`\n${failures.length} FAILED:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nALL PASSED');
