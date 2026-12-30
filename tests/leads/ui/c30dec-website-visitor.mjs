// No-form website chats (30 Dec 2026): a widget conversation that started before the visitor gave a name, phone or
// email (user null, display_name "Website visitor", has_contact false) reads "Website visitor" with "No contact details
// yet" on the Leads list, in the conversation and in Contact Details — never blank / null / undefined / Guest. Its
// composer offers only Website chat (no Text / Email that would fail) and a chat reply goes out; a lead with details
// keeps Email + SMS. Mocked API, 1440 + 390.
// node tests/leads/ui/c30dec-website-visitor.mjs   (dev server: C30_BASE, default http://127.0.0.1:5173; C30_SHOTS = screenshot dir;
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
const now = '2026-12-30T10:00:00Z';
const base = { story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 1, sent_count: 0, received_count: 1, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now, last_activity_at: now, property_id: null, assignee: { id: 959, name: 'TheRoyalWoodShop', profile_color: null, avatar_url: null }, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false, opted_out: false, opted_out_at: null, texts_stopped_at: null };
const QUESTION = 'Do you deliver to Toronto?';
const LEADS = [
  { ...base, id: 41, source: 'widget', user: null, display_name: 'Website visitor', has_contact: false, unread_count: 1,
    latest_message: { body: QUESTION, direction: 'inbound', channel: 'widget', sender_name: null, sent_at: now, attachment_name: null } },
  { ...base, id: 42, source: 'memory', user: { id: null, name: 'John Cardoso', email: 'john@example.com', phone_number: '+15550000102' }, display_name: 'John Cardoso', has_contact: true, unread_count: 0,
    latest_message: { body: 'Thanks!', direction: 'inbound', channel: 'sms', sender_name: null, sent_at: now, attachment_name: null } },
];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height }) {
  const state = { chat: [], sms: [], email: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([seed]) => {
    if (sessionStorage.getItem('c30-seeded')) return;
    sessionStorage.setItem('c30-seeded', '1');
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
      const id = Number(p.split('/')[2]);
      const l = LEADS.find((x) => x.id === id);
      const widget = l?.source === 'widget';
      return route.fulfill({ json: {
        messages: [{ id: id * 10, lead_id: id, direction: 'inbound', channel: widget ? 'widget' : 'sms', body: l?.latest_message.body, status: 'received', is_read: true, sent_at: now, attachments: [] },
          ...state.chat.filter((m) => m.lead_id === id)],
        events: [], visitor_online: widget, widget_ai: widget ? { ai_enabled: false, assistant_name: 'Chip', handled_by: null } : null,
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
const noJunk = (text, label) => expect(!/\b(null|undefined|Unknown|Guest lead)\b/.test(text), `${label}: no null / undefined / Unknown`);

try {
  for (const [width, height, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    const { page, context, state } = await open({ width, height });
    await vis(page.getByText('John Cardoso')).first().waitFor({ state: 'visible', timeout: 40000 });
    await page.waitForTimeout(600);

    // The list: "Website visitor" + "No contact details yet" on the anonymous row only.
    expect(await vis(page.getByText('Website visitor', { exact: true })).count() >= 1, `${tag}: list shows "Website visitor"`);
    expect(await vis(page.getByText('No contact details yet', { exact: true })).count() >= 1, `${tag}: list shows "No contact details yet"`);
    const row = vis(page.locator('[data-lead-row="41"]')).first();
    const rowText = await row.innerText();
    expect(/Website visitor/.test(rowText) && /No contact details yet/.test(rowText) && rowText.includes(QUESTION), `${tag}: on the anonymous row, with its message`);
    noJunk(rowText, `${tag}: anonymous row`);
    const johnText = await vis(page.locator('[data-lead-row="42"]')).first().innerText();
    expect(!/No contact details yet|Website visitor/.test(johnText), `${tag}: John's row keeps his own details`);
    await shot(page, `task7-${tag}-list`);

    // Message Group's picker (desktop button): the anonymous lead reads "No contact details yet", not "—".
    if (width >= 768) {
      await vis(page.getByRole('button', { name: 'Message Group' })).first().click();
      const panel = page.locator('#message-group-title').locator('xpath=ancestor::div[contains(@class,"z-50")][1]');
      await panel.getByText('John Cardoso').first().waitFor({ state: 'visible', timeout: 15000 });
      const panelText = await panel.innerText();
      expect(/Website visitor\s+(Guest\s+)?No contact details yet/.test(panelText), `${tag}: Message Group picker: "No contact details yet" for the anonymous lead`);
      expect(panelText.includes('john@example.com') && !/^\s*—\s*$/m.test(panelText), `${tag}: Message Group picker: John keeps his email, no "—"`);
      await panel.getByRole('button', { name: 'Cancel' }).click();
      await page.waitForTimeout(300);
    }

    // The anonymous conversation.
    await row.click();
    const box = vis(page.getByPlaceholder('Type a message to Website visitor...')).first();
    await box.waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(600);
    expect(await vis(page.locator('#lead-drawer-title')).first().innerText().then((t) => /Website visitor/.test(t)), `${tag}: header reads "Website visitor"`);
    expect(await vis(page.getByText('No contact info on file for this lead.')).count() === 0, `${tag}: composer is not replaced by "No contact info"`);
    const viaBtn = vis(page.getByRole('button', { name: /^via / })).first();
    expect((await viaBtn.innerText()).trim() === 'via Website chat', `${tag}: composer is on Website chat (${(await viaBtn.innerText()).trim()})`);
    await viaBtn.click();
    await page.waitForTimeout(200);
    const options = await vis(page.locator('button').filter({ hasText: /^(Email|SMS|Website chat)$/ })).allInnerTexts();
    expect(options.length === 1 && options[0].trim() === 'Website chat', `${tag}: only Website chat is offered (${options.join(', ')})`);
    await shot(page, `task7-${tag}-conversation-channels`);
    await viaBtn.click();
    await box.fill('Yes, we deliver across the GTA.');
    await box.press('Enter');
    await page.waitForTimeout(1200);
    expect(state.chat.length === 1 && state.sms.length === 0 && state.email.length === 0, `${tag}: the reply went to the website chat (chat ${state.chat.length}, sms ${state.sms.length}, email ${state.email.length})`);
    const convText = await page.locator('body').innerText();
    noJunk(convText.replace(/Guest/g, ''), `${tag}: conversation`);
    expect(!/\bWebsite via\b/.test(convText), `${tag}: the visitor's messages say "Website visitor", not "Website"`);
    await shot(page, `task7-${tag}-conversation`);

    // Contact Details (phones: tap the name).
    if (width < 768) {
      await vis(page.getByTestId('lead-name-details-trigger')).first().click();
      await page.waitForTimeout(600);
    }
    const details = vis(page.getByText('No contact details yet', { exact: true }));
    expect(await details.count() >= 1, `${tag}: Contact Details says "No contact details yet" (${await details.count()})`);
    await shot(page, `task7-${tag}-details`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(!overflow, `${tag}: no horizontal page scroll`);
    await context.close();

    // A lead with details keeps Email + SMS.
    const second = await open({ width, height });
    await vis(second.page.getByText('John Cardoso')).first().waitFor({ state: 'visible', timeout: 40000 });
    await vis(second.page.locator('[data-lead-row="42"]')).first().click();
    await vis(second.page.getByPlaceholder('Type a message to John...')).first().waitFor({ state: 'visible', timeout: 15000 });
    await second.page.waitForTimeout(300);
    await vis(second.page.getByRole('button', { name: /^via / })).first().click();
    await second.page.waitForTimeout(200);
    const johnOptions = (await vis(second.page.locator('button').filter({ hasText: /^(Email|SMS|Website chat)$/ })).allInnerTexts()).map((t) => t.trim());
    expect(johnOptions.includes('Email') && johnOptions.includes('SMS'), `${tag}: John still gets Email + SMS (${johnOptions.join(', ')})`);
    await second.context.close();
  }
} catch (e) {
  failures.push(String((e && e.stack) || e));
  console.log(e);
}
await browser.close();
console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5));
console.log(failures.length ? `FAILURES ${failures.length}:\n` + failures.join('\n') : 'ALL PASS');
process.exit(failures.length ? 1 : 0);
