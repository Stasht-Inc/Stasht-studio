// Chris 16 Dec 2026: "There is no way to move lead to closed? So they always sit here." The chosen leads close together
// from the bar (Close on the Open tab, Reopen on the Closed tab). A lead this person hasn't accepted is skipped (the
// single Close button's rule) and the toast says so. Mocked API, 1280 + 390.
// node tests/leads/ui/bulk-close-16dec.mjs   (dev server: BR_BASE, default http://localhost:5402; BR_SHOTS = screenshot dir)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.BR_BASE || 'http://localhost:5402';
const OUT = process.env.BR_SHOTS || '/private/tmp/claude-501/bulk-close-16dec/shots';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true };
const now = '2026-11-16T10:00:00Z';
const base = { source: 'memory', story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 1, sent_count: 1, received_count: 1, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now, last_activity_at: now, property_id: null, assignee: null, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: true, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false };
const lead = (id, name, phone, body, unread, over = {}) => ({ ...base, id, user: { id: null, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, phone_number: phone }, unread_count: unread, latest_message: { body, direction: 'inbound', channel: 'sms', sender_name: null, sent_at: now, attachment_name: null }, ...over });
const LEADS = [
  lead(21, 'Robert Contento', '+14165550101', 'STOP', 1),
  lead(22, 'Sheila Kaarlela', '+14165550102', 'Stop', 1),
  lead(23, 'Laura Johansen', '+14165550103', 'STOP', 1),
  lead(24, 'John Cardoso', '+14165550104', 'Thanks!', 0),
  lead(26, 'Unaccepted Una', '+14165550106', 'Hello', 0, { can_message: false, is_rollup: true, can_accept: true }),
];


const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { closedIds: new Set(), posts: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([seed]) => {
    if (sessionStorage.getItem('bc-seeded')) return;
    sessionStorage.setItem('bc-seeded', '1');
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
    if (p === '/leads' && req.method() === 'GET') {
      const wantClosed = url.searchParams.get('archived') === '1';
      const leads = LEADS.filter((l) => state.closedIds.has(l.id) === wantClosed);
      const closedN = LEADS.filter((l) => state.closedIds.has(l.id)).length;
      return route.fulfill({ json: { total: leads.length, status_counts: {}, messages_total: 0, tab_counts: { open: LEADS.length - closedN, closed: closedN }, leads, team_leads: null } });
    }
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    if (p === '/leads/bulk/close' && req.method() === 'POST') {
      const b = req.postDataJSON();
      state.posts.push(b);
      const ids = (b.lead_ids || []).filter((id) => LEADS.some((l) => l.id === id && l.can_message !== false));
      ids.forEach((id) => (b.closed ? state.closedIds.add(id) : state.closedIds.delete(id)));
      return route.fulfill({ json: { lead_ids: ids, count: ids.length, skipped: (b.lead_ids || []).length - ids.length, closed: b.closed } });
    }
    if (/^\/leads\/\d+\/messages$/.test(p)) return route.fulfill({ json: { messages: [], events: [], visitor_online: false, widget_ai: null } });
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
const vis = (loc) => loc.filter({ visible: true });
const choose = (page, name) => vis(page.getByRole('checkbox', { name: `Choose ${name}` })).click();

try {
  for (const [width, height, tag] of [[1280, 900, 'd'], [390, 844, 'm']]) {
    const { page, context, state } = await open({ width, height });
    await vis(page.getByText('Robert Contento')).first().waitFor({ state: 'visible', timeout: 40000 });
    await page.waitForTimeout(500);

    await choose(page, 'Robert Contento');
    await choose(page, 'Sheila Kaarlela');
    await choose(page, 'Unaccepted Una');
    const bar = vis(page.getByTestId('leads-bulk-bar'));
    const close = vis(page.getByTestId('leads-bulk-close'));
    expect((await close.innerText()).trim() === 'Close', `${tag}: the bar has Close on the Open tab (${(await close.innerText()).trim()})`);
    expect(/Mark read/.test(await bar.innerText()), `${tag}: Mark read is still there`);
    await shot(page, `bc16-${tag}1-three-chosen`);

    await close.click();
    await vis(page.getByText(/Closed 2 leads/)).first().waitFor({ state: 'visible', timeout: 10000 });
    const toast = await vis(page.getByText(/Closed 2 leads/)).first().innerText();
    expect(/1 not yours to close \(accept first\)/.test(toast), `${tag}: toast says one was skipped (${toast})`);
    expect(state.posts.length === 1 && state.posts[0].closed === true, `${tag}: one request, closed: true (${JSON.stringify(state.posts[0])})`);
    expect(JSON.stringify([...state.posts[0].lead_ids].sort()) === '[21,22,26]', `${tag}: posts the chosen ids`);
    await page.waitForTimeout(400);
    expect(await vis(page.getByText('Robert Contento')).count() === 0 && await vis(page.getByText('Sheila Kaarlela')).count() === 0, `${tag}: the closed leads leave the Open tab`);
    expect(await vis(page.getByText('Unaccepted Una')).count() > 0, `${tag}: the skipped lead stays`);
    expect(await vis(page.getByTestId('leads-bulk-bar')).count() === 0, `${tag}: the bar goes`);
    const tabs = await page.evaluate(() => document.body.innerText.match(/CLOSED\s*\((\d+)\)/i)?.[1]);
    expect(tabs === '2', `${tag}: Closed tab count is 2 (${tabs})`);
    await shot(page, `bc16-${tag}2-after-close`);

    // Closed tab: Reopen.
    await vis(page.getByText(/^Closed/i)).first().click();
    await vis(page.getByText('Robert Contento')).first().waitFor({ state: 'visible', timeout: 10000 });
    await choose(page, 'Robert Contento');
    expect((await close.innerText()).trim() === 'Reopen', `${tag}: Reopen on the Closed tab`);
    await close.click();
    await vis(page.getByText('Reopened 1 lead')).first().waitFor({ state: 'visible', timeout: 10000 });
    expect(state.posts[1]?.closed === false, `${tag}: posts closed: false`);
    await page.waitForTimeout(400);
    expect(await vis(page.getByText('Robert Contento')).count() === 0, `${tag}: it leaves the Closed tab`);
    await shot(page, `bc16-${tag}3-after-reopen`);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(!overflow, `${tag}: no horizontal page scroll`);
    await context.close();
  }
} catch (e) {
  failures.push(String((e && e.stack) || e));
  console.log(e);
}
await browser.close();
console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5));
console.log(failures.length ? `FAILURES ${failures.length}:\n` + failures.join('\n') : 'ALL PASS');
process.exit(failures.length ? 1 : 0);
