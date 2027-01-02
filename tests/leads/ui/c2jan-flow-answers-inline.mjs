// Flow runs inline (Chris, 2 Jan 2027: "what exactly does Flow answers mean? why is this at the top of the chat?"): a
// lead's flow run reads "Answers · <flow name>" with its status badge, inside the conversation at the point it ran,
// collapsed until tapped; a run with no answers is not shown; no "Flow answers" box above the thread. Mocked API
// (Playwright route interception), 1440 + 390.
// node tests/leads/ui/c2jan-flow-answers-inline.mjs   (dev server: FA_BASE, default http://127.0.0.1:5173; FA_SHOTS = screenshot dir;
//   PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
// Every API call is answered here and every non-local request is aborted: nothing leaves this machine.
import { mkdirSync } from 'fs';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.FA_BASE || 'http://127.0.0.1:5173';
const OUT = process.env.FA_SHOTS || '/tmp/flow-answers-inline-shots';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 708, external_user_id: 959, name: 'TheRoyalWoodShop', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true };
const now = '2027-01-02T10:30:00Z';
const base = { story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 3, sent_count: 1, received_count: 2, comment_unread_count: 0, last_engaged_at: now, first_seen_at: '2027-01-02T10:00:00Z', last_activity_at: now, property_id: null, assignee: { id: 959, name: 'TheRoyalWoodShop', profile_color: null, avatar_url: null }, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false, opted_out: false, opted_out_at: null, texts_stopped_at: null };
const FIRST = 'Hi, I am looking at your oak floors';
const REPLY = 'Great choice, our oak is in stock';
const LAST = 'Can I book a showroom visit?';
const LEADS = [
  { ...base, id: 41, source: 'widget', user: { id: null, name: 'Maya Singh', email: 'maya@example.com', phone_number: '+15550000101' }, display_name: 'Maya Singh', has_contact: true, unread_count: 0,
    latest_message: { body: LAST, direction: 'inbound', channel: 'widget', sender_name: null, sent_at: now, attachment_name: null } },
];
const MESSAGES = [
  { id: 1, lead_id: 41, direction: 'inbound', channel: 'widget', body: FIRST, status: 'received', is_read: true, sent_at: '2027-01-02T10:00:00Z', attachments: [] },
  { id: 2, lead_id: 41, direction: 'outbound', channel: 'widget', body: REPLY, status: 'sent', is_read: true, sent_at: '2027-01-02T10:10:00Z', sender_name: 'TheRoyalWoodShop', attachments: [] },
  { id: 3, lead_id: 41, direction: 'inbound', channel: 'widget', body: LAST, status: 'received', is_read: true, sent_at: now, attachments: [] },
];
// Newest first, as the API sends them: the empty run (no answers) must not show; the answered one sits between FIRST and REPLY.
const FLOW_RUNS = [
  { id: 502, flow_name: 'Quote request', status: 'completed', started_at: '2027-01-02T10:20:00+00:00', answers: [] },
  { id: 501, flow_name: 'RWS - Website (Main)', status: 'completed', started_at: '2027-01-02T10:05:00+00:00', answers: [
    { title: 'Topic', prompt: 'What can we help you with?', answer: 'Flooring' },
    { title: 'Team', prompt: 'Passing you on', answer: 'Handed to Royal Wood Oakville', kind: 'handoff' },
  ] },
];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { chat: [], sms: [], email: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([seed]) => {
    if (sessionStorage.getItem('fa-seeded')) return;
    sessionStorage.setItem('fa-seeded', '1');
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
      const id = Number(url.searchParams.get('lead_id'));
      const leads = id ? LEADS.filter((l) => l.id === id) : LEADS;
      return route.fulfill({ json: { total: leads.length, status_counts: {}, messages_total: 0, tab_counts: { open: leads.length, closed: 0 }, leads, team_leads: null } });
    }
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 1, total_unread_comments: 0, total_unread: 1 } });
    if (/^\/leads\/\d+\/messages$/.test(p)) {
      return route.fulfill({ json: {
        messages: MESSAGES, events: [], visitor_online: false, widget_ai: { ai_enabled: false, assistant_name: 'Chip', handled_by: null },
        flow_runs: FLOW_RUNS,
      } });
    }
    const send = p.match(/^\/leads\/(\d+)\/messages\/(chat|sms|email)$/);
    if (send && req.method() === 'POST') {
      const id = Number(send[1]);
      const body = JSON.parse(req.postData() || '{}').body;
      const msg = { id: 900 + state.chat.length, lead_id: id, direction: 'outbound', channel: send[2] === 'chat' ? 'widget' : send[2], body, status: 'sent', is_read: true, sent_at: now, sender_name: 'TheRoyalWoodShop', attachments: [] };
      state[send[2]].push(msg);
      return route.fulfill({ json: { success: true, data: msg } });
    }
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

try {
  for (const [width, height, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    const { page, context } = await open({ width, height });
    const row = vis(page.locator('[data-lead-row="41"]')).first();
    await row.waitFor({ state: 'visible', timeout: 40000 });
    await row.click();
    await vis(page.getByPlaceholder('Type a message to Maya...')).first().waitFor({ state: 'visible', timeout: 15000 });
    await vis(page.getByText(REPLY)).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(600);

    const bodyText = await page.locator('body').innerText();
    expect(!/Flow answers/.test(bodyText), `${tag}: no "Flow answers" box`);
    expect(!/No answers yet/.test(bodyText), `${tag}: no "No answers yet"`);
    const runs = vis(page.locator('[data-flow-run]'));
    expect(await runs.count() === 1, `${tag}: one run shown (${await runs.count()})`);
    expect(await page.locator('[data-flow-run="502"]').count() === 0, `${tag}: the run without answers is not shown`);
    const run = vis(page.locator('[data-flow-run="501"]')).first();
    const head = run.locator('button[aria-expanded]');
    const headText = (await head.innerText()).replace(/\s+/g, ' ');
    expect(/Answers · RWS - Website \(Main\)/.test(headText), `${tag}: headed "Answers · RWS - Website (Main)" (${headText})`);
    expect(/\bDone\b/.test(headText), `${tag}: status badge "Done"`);
    expect(await head.getAttribute('aria-expanded') === 'false', `${tag}: collapsed by default`);
    expect(await run.locator('[data-flow-answer]').count() === 0, `${tag}: no answers listed while collapsed`);

    // In the thread between the first message (10:00) and the reply (10:10): not pinned at the top.
    const order = await run.evaluate((el, [first, reply, last]) => {
      const t = el.parentElement.innerText;
      return [t.indexOf(first), t.indexOf(el.innerText.split('\n')[0]), t.indexOf(reply), t.indexOf(last)];
    }, [FIRST, REPLY, LAST]);
    expect(order.every((n) => n >= 0) && order[0] < order[1] && order[1] < order[2] && order[2] < order[3], `${tag}: placed after the 10:00 message and before the 10:10 reply (${order})`);
    await run.scrollIntoViewIfNeeded();
    await shot(page, `flow-answers-${tag}-collapsed`);

    await head.click();
    await page.waitForTimeout(200);
    expect(await head.getAttribute('aria-expanded') === 'true', `${tag}: expands on tap`);
    const open1 = await run.innerText();
    expect(open1.includes('What can we help you with?') && open1.includes('Flooring'), `${tag}: question → answer`);
    expect(open1.includes('Handed to') && open1.includes('Royal Wood Oakville') && !open1.includes('Handed to Royal'), `${tag}: handoff row "Handed to" / "Royal Wood Oakville"`);
    await run.scrollIntoViewIfNeeded();
    await shot(page, `flow-answers-${tag}-expanded`);
    await head.click();
    await page.waitForTimeout(200);
    expect(await run.locator('[data-flow-answer]').count() === 0, `${tag}: collapses again`);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(!overflow, `${tag}: no horizontal page scroll`);
    const box = await run.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= width + 1, `${tag}: the row fits the width`);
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
