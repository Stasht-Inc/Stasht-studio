// Desktop alerts offered until turned on (no-form conversations, 30 Dec 2026): the Leads page shows an amber bar while
// desktop alerts are off — "Turn on" / "Not now"; "Not now" hides it and a reload within 7 days keeps it hidden; an old
// "asked" flag from the one-time toast no longer hides it; an expired snooze shows it again; blocked → how to allow them
// with "Dismiss"; a failed enable says so and keeps the offer; on / not available → no bar. Mocked API, 1440 + 390.
//
// How web push is faked: OneSignal only runs on studio.stasht.com, so the dev server must run with a dummy dev app id
//   VITE_ONESIGNAL_DEV_APP_ID=c30-test-dev-app npm run dev
// and this script answers the OneSignal SDK URL (cdn.onesignal.com/.../OneSignalSDK.page.js) with a tiny stand-in that
// drains window.OneSignalDeferred exactly the way the real SDK does — the same path utils/webPush.ts reads. The stand-in's
// state comes from window.__c30push ({ optedIn, failOptIn }); "blocked" overrides Notification.permission to 'denied';
// "unavailable" aborts the SDK request (initWebPush resolves null). No app test hook is added.
//
// node tests/leads/ui/c30dec-desktop-alerts.mjs   (dev server: C30_BASE, default http://127.0.0.1:5173; C30_SHOTS = screenshot dir;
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

const FAKE_SDK = `(() => {
  const cfg = window.__c30push || {};
  const sub = { optedIn: !!cfg.optedIn, async optIn() { if (cfg.failOptIn) throw new Error('fake optIn failure'); sub.optedIn = true; }, async optOut() { sub.optedIn = false; } };
  const OneSignal = { async init() {}, async login() {}, async logout() {}, User: { PushSubscription: sub },
    Notifications: { async requestPermission() {}, addEventListener() {} } };
  const queued = Array.isArray(window.OneSignalDeferred) ? window.OneSignalDeferred : [];
  window.OneSignalDeferred = { push: (fn) => { fn(OneSignal); } };
  queued.forEach((fn) => fn(OneSignal));
})();`;

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

// push: 'off' | 'on' | 'blocked' | 'unavailable'; seed: extra localStorage entries; failOptIn: the SDK throws on optIn.
async function open({ width, height, push = 'off', seed = {}, failOptIn = false }) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([store, cfg]) => {
    window.__c30push = cfg;
    if (cfg.blocked) {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'denied', configurable: true }); } catch { /* ignore */ }
    }
    if (sessionStorage.getItem('c30-seeded')) return;
    sessionStorage.setItem('c30-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(store)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [{ stasht_token: 'owner-token', stasht_user: OWNER, view_type: 'personal', ...seed }, { optedIn: push === 'on', blocked: push === 'blocked', failOptIn }]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    const remoteApi = !local && url.pathname.startsWith('/api/react/');
    if (url.hostname === 'cdn.onesignal.com') {
      if (push === 'unavailable') return route.abort('blockedbyclient');
      return route.fulfill({ contentType: 'text/javascript', body: FAKE_SDK });
    }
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
      return route.fulfill({ json: { total: LEADS.length, status_counts: {}, messages_total: 0, tab_counts: { open: LEADS.length, closed: 0 }, leads: LEADS, team_leads: null } });
    }
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/leads`);
  await vis(page.getByText('John Cardoso')).first().waitFor({ state: 'visible', timeout: 40000 });
  await page.waitForTimeout(1200);
  return { context, page };
}

const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path }); console.log('shot', path); };
const vis = (loc) => loc.filter({ visible: true });
const bar = (page) => vis(page.locator('[data-desktop-alerts-bar]'));
const OFFER = 'Get new chats and leads on your desktop.';
const BLOCKED = "Desktop alerts are blocked for this site. Allow notifications in your browser's site settings.";

try {
  for (const [width, height, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    // Off: the offer, then Not now → gone, and still gone after a reload.
    {
      const { page, context } = await open({ width, height });
      expect(await bar(page).count() === 1, `${tag}: off → the bar shows`);
      const text = await bar(page).first().innerText();
      expect(text.includes(OFFER) && /Turn on/.test(text) && /Not now/.test(text), `${tag}: offer text with Turn on / Not now`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(!overflow, `${tag}: no horizontal page scroll`);
      await shot(page, `task8-${tag}-bar-off`);
      await vis(page.getByRole('button', { name: 'Not now' })).first().click();
      await page.waitForTimeout(300);
      expect(await bar(page).count() === 0, `${tag}: Not now hides the bar`);
      const stored = await page.evaluate((k) => localStorage.getItem(k), SNOOZE_KEY);
      const until = stored ? JSON.parse(stored).until : 0;
      const ahead = until - Date.now();
      expect(ahead > 7 * DAY - 60000 && ahead <= 7 * DAY, `${tag}: snoozed 7 days ahead (${stored})`);
      await page.reload();
      await vis(page.getByText('John Cardoso')).first().waitFor({ state: 'visible', timeout: 40000 });
      await page.waitForTimeout(1200);
      expect(await bar(page).count() === 0, `${tag}: reload within 7 days → still hidden`);
      await shot(page, `task8-${tag}-after-not-now`);
      await context.close();
    }
    // Blocked: how to allow them, Dismiss only.
    {
      const { page, context } = await open({ width, height, push: 'blocked' });
      const text = (await bar(page).count()) ? await bar(page).first().innerText() : '';
      expect(text.includes(BLOCKED) && /Dismiss/.test(text) && !/Turn on/.test(text), `${tag}: blocked → allow-in-settings text + Dismiss (${text.replace(/\n/g, ' ')})`);
      await shot(page, `task8-${tag}-bar-blocked`);
      await vis(page.getByRole('button', { name: 'Dismiss' })).first().click();
      await page.waitForTimeout(300);
      expect(await bar(page).count() === 0, `${tag}: Dismiss hides it`);
      await context.close();
    }
  }

  // 1440 only: the remaining states.
  const W = { width: 1440, height: 900 };
  {
    const { page, context } = await open({ ...W, seed: { stasht_desktop_alerts_asked_959: '1' } });
    expect(await bar(page).count() === 1, 'old one-time "asked" flag no longer hides the offer');
    await context.close();
  }
  {
    const { page, context } = await open({ ...W, seed: { [SNOOZE_KEY]: { until: Date.now() - 1000 } } });
    expect(await bar(page).count() === 1, 'expired snooze → the offer is back');
    await context.close();
  }
  {
    const { page, context } = await open({ ...W, seed: { [SNOOZE_KEY]: '{not json' } });
    expect(await bar(page).count() === 1, 'rubbish in storage → the offer shows, no crash');
    await context.close();
  }
  {
    const { page, context } = await open({ ...W, push: 'on' });
    expect(await bar(page).count() === 0, 'already on → no bar');
    await context.close();
  }
  {
    const { page, context } = await open({ ...W, push: 'unavailable' });
    expect(await bar(page).count() === 0, 'not available here → no bar');
    await context.close();
  }
  {
    const { page, context } = await open({ ...W });
    await vis(page.getByRole('button', { name: 'Turn on' })).first().click();
    await page.waitForTimeout(800);
    expect(await vis(page.getByText('Desktop alerts on. You’ll get new leads and replies here.')).count() >= 1, 'Turn on → success toast');
    expect(await bar(page).count() === 0, 'Turn on → bar gone');
    await shot(page, 'task8-1440-turned-on');
    await context.close();
  }
  {
    const { page, context } = await open({ ...W, failOptIn: true });
    await vis(page.getByRole('button', { name: 'Turn on' })).first().click();
    await page.waitForTimeout(800);
    expect(await vis(page.getByText("Couldn't turn on desktop alerts. Try again.")).count() >= 1, 'failed enable → "Couldn\'t turn on desktop alerts. Try again."');
    expect(await bar(page).count() === 1, 'failed enable → the offer stays to try again');
    await shot(page, 'task8-1440-enable-failed');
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
