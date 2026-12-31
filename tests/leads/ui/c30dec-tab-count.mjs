// Tab count + sound for a new chat or lead (no-form conversations, 30 Dec 2026): while Studio is open — even in a
// background tab — a new unread lead alert (lead_unassigned / lead_message / lead_reply / lead_assigned) plays a short
// sound once and the tab title shows the unread lead-alert count, e.g. "(1) Stasht Studio". The first poll after load
// only seeds what's already there (no sound); the count is replaced, never stacked; a page's own title keeps the
// prefix; hidden tabs poll every 60 s (30 s visible); the count clears when they are all read. Mocked API, 1440 + 390.
//
// Time is driven with Playwright's page.clock (fastForward fires the app's 30 s interval); the tab being hidden is faked
// by overriding document.visibilityState; AudioContext is replaced with a stub that counts beeps (oscillator.start).
// No app test hook is added.
//
// node tests/leads/ui/c30dec-tab-count.mjs   (dev server: C30_BASE, default http://127.0.0.1:5173; C30_SHOTS = screenshot dir;
//   PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.C30_BASE || 'http://127.0.0.1:5173';
const OUT = process.env.C30_SHOTS
  || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/Codes/stasht-database/.worktrees/conversation-alerts/.superpowers/sdd/2026-12-30-no-form-conversations';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true };
const SNOOZE_KEY = 'stasht_desktop_alerts_snooze_959';
const DAY = 24 * 60 * 60 * 1000;
const now = '2026-12-30T10:00:00Z';
const base = { story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 1, sent_count: 0, received_count: 1, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now, last_activity_at: now, property_id: null, assignee: { id: 959, name: 'TheRoyalWoodShop', profile_color: null, avatar_url: null }, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false, opted_out: false, opted_out_at: null, texts_stopped_at: null };
const LEADS = [
  { ...base, id: 42, source: 'memory', user: { id: null, name: 'John Cardoso', email: 'john@example.com', phone_number: '+15550000102' }, display_name: 'John Cardoso', has_contact: true, unread_count: 0,
    latest_message: { body: 'Thanks!', direction: 'inbound', channel: 'sms', sender_name: null, sent_at: now, attachment_name: null } },
];

const note = (id, type, is_read = false) => ({ id, type, is_read, title: type, message: 'Test ' + type, created_at: now });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const vis = (loc) => loc.filter({ visible: true });

async function open({ width, height }) {
  const state = { notifications: [], fetches: 0 };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript((store) => {
    // Sound stub: count beeps.
    window.__beeps = 0;
    class FakeParam { setValueAtTime() {} exponentialRampToValueAtTime() {} linearRampToValueAtTime() {} }
    class FakeCtx {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
      createOscillator() { return { type: 'sine', frequency: new FakeParam(), connect() {}, start() { window.__beeps += 1; }, stop() {} }; }
      createGain() { return { gain: new FakeParam(), connect() {} }; }
      resume() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
    }
    window.AudioContext = FakeCtx;
    window.webkitAudioContext = FakeCtx;
    // Hidden-tab fake.
    window.__hidden = false;
    Object.defineProperty(document, 'visibilityState', { get: () => (window.__hidden ? 'hidden' : 'visible'), configurable: true });
    Object.defineProperty(document, 'hidden', { get: () => window.__hidden, configurable: true });
    if (sessionStorage.getItem('c30-seeded')) return;
    sessionStorage.setItem('c30-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, { stasht_token: 'owner-token', stasht_user: OWNER, view_type: 'personal', stasht_desktop_alerts_snooze_959: { until: Date.now() + 7 * 24 * 3600 * 1000 } });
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
    if (p === '/user/notifications' && req.method() === 'GET') {
      state.fetches += 1;
      return route.fulfill({ json: { success: true, data: state.notifications } });
    }
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/leads' && req.method() === 'GET') {
      return route.fulfill({ json: { total: LEADS.length, status_counts: {}, messages_total: 0, tab_counts: { open: LEADS.length, closed: 0 }, leads: LEADS, team_leads: null } });
    }
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.clock.install();
  return { context, page, state };
}

const title = (page) => page.evaluate(() => document.title);
const beeps = (page) => page.evaluate(() => window.__beeps);
const tick = async (page, ms) => { await page.clock.fastForward(ms); await page.waitForTimeout(700); };
// Screenshots don't include the browser tab, so paint the current tab title onto the page for the record.
async function shot(page, file) {
  await page.evaluate(() => {
    let el = document.getElementById('__c30-title');
    if (!el) {
      el = document.createElement('div');
      el.id = '__c30-title';
      el.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#111;color:#fff;font:600 14px system-ui;padding:6px 12px;border-radius:8px;max-width:90vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none';
      document.body.appendChild(el);
    }
    el.textContent = 'Tab title: ' + document.title;
  });
  const path = `${OUT}/${file}.png`;
  await page.screenshot({ path });
  console.log('shot', path);
  await page.evaluate(() => document.getElementById('__c30-title')?.remove());
}

try {
  for (const [width, height, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    const { page, context, state } = await open({ width, height });
    // Already there at load: one unread lead alert, one unread non-lead, one read lead → seeded, no sound, "(1)".
    state.notifications = [note(100, 'lead_unassigned'), note(200, 'comment'), note(300, 'lead_reply', true)];
    await page.goto(`${BASE}/leads`);
    await vis(page.getByText('John Cardoso')).first().waitFor({ state: 'visible', timeout: 40000 });
    await page.waitForTimeout(1500);
    let t = await title(page);
    expect(/^\(1\) /.test(t), `${tag}: load with 1 unread lead alert → "(1) …" (${t})`);
    expect(await beeps(page) === 0, `${tag}: first poll after load → no sound`);

    // Nothing new → no sound on the next poll.
    await tick(page, 30500);
    expect(await beeps(page) === 0, `${tag}: next poll with nothing new → still no sound`);

    // A new chat arrives → sound once, "(2) …".
    state.notifications = [note(101, 'lead_unassigned'), ...state.notifications];
    let before = state.fetches;
    await tick(page, 30500);
    t = await title(page);
    expect(state.fetches > before, `${tag}: visible tab polls after 30 s`);
    expect(t.startsWith('(2) ') && !/^\(\d+\) \(\d+\) /.test(t), `${tag}: new lead → "(2) …", not stacked (${t})`);
    expect(await beeps(page) === 1, `${tag}: new lead → sound once (${await beeps(page)})`);
    await shot(page, `task9-${tag}-new-lead`);

    // Same list again → no second sound.
    await tick(page, 30500);
    expect(await beeps(page) === 1, `${tag}: same alerts again → no repeat sound`);

    // A page sets its own title → the count comes back in front of it.
    await page.evaluate(() => { document.title = 'Leads - Stasht Studio'; });
    await page.waitForTimeout(200);
    t = await title(page);
    expect(t === '(2) Leads - Stasht Studio', `${tag}: page's own title keeps the count (${t})`);

    // Background tab: no poll after 30 s, one after 60 s; a new message there → sound + "(3)".
    await page.evaluate(() => { window.__hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
    state.notifications = [note(102, 'lead_message'), ...state.notifications];
    await page.waitForTimeout(300);
    before = state.fetches;
    await tick(page, 30500);
    expect(state.fetches === before, `${tag}: hidden tab → no poll at 30 s (${state.fetches - before})`);
    await tick(page, 30500);
    t = await title(page);
    expect(state.fetches === before + 1, `${tag}: hidden tab → polls at 60 s (${state.fetches - before})`);
    expect(t === '(3) Leads - Stasht Studio', `${tag}: background tab new message → "(3) …" (${t})`);
    expect(await beeps(page) === 2, `${tag}: background tab new message → sound once more (${await beeps(page)})`);
    await shot(page, `task9-${tag}-background`);

    // Back to the tab and everything read → count clears, no sound.
    // (Studio serves a GET repeated within 15 s from its short cache — in real use marking read is a write, which clears
    // it — so let that window pass, still hidden, before coming back.)
    state.notifications = state.notifications.map((n) => ({ ...n, is_read: true }));
    await tick(page, 16000);
    await page.evaluate(() => { window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(800);
    t = await title(page);
    expect(t === 'Leads - Stasht Studio', `${tag}: all read → title back to base (${t})`);
    expect(await beeps(page) === 2, `${tag}: clearing → no sound`);
    await shot(page, `task9-${tag}-cleared`);

    // Another alert type after reading (reply) → sound + "(1)" again; then a read via the refresh event clears it.
    state.notifications = [note(103, 'lead_reply'), ...state.notifications];
    await tick(page, 16000);
    await page.evaluate(() => window.dispatchEvent(new Event('notifications-count-refresh')));
    await page.waitForTimeout(800);
    t = await title(page);
    expect(t === '(1) Leads - Stasht Studio' && await beeps(page) === 3, `${tag}: new reply via refresh event → "(1) …" + sound (${t})`);
    state.notifications = state.notifications.map((n) => ({ ...n, is_read: true }));
    await tick(page, 16000);
    await page.evaluate(() => window.dispatchEvent(new Event('notifications-count-refresh')));
    await page.waitForTimeout(800);
    t = await title(page);
    expect(t === 'Leads - Stasht Studio', `${tag}: read via refresh event → cleared (${t})`);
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
