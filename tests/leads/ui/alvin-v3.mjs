// Alvin v3 (Phase 1 reads your account + Phase 2 leads helper), Studio side, in the real app. Every API call is mocked
// here and every non-local request is aborted: nothing leaves this machine.
//  - 1440: "Who's waiting for a reply?" → results list (rows, badge, time); See all → Leads; Open → that lead's
//    conversation opens, Alvin stays open beside it.
//  - follow_up_leads card: "Send to N leads" follows the ticks; confirm sends the ticked ids; done kind leads → Open Leads.
//    mark_leads_read card: credits 0 → "Free".
//  - In Sam's conversation: Ask Alvin opens Alvin on the lead (Working on strip + lead suggestions) without closing the
//    conversation; Escape closes Alvin only. "Draft a reply" → Use this reply fills the open box (channel kept).
//  - Conversation closed: Use this reply for John opens John's conversation with the reply in the box (+ subject for
//    email, used by the drawer's own Send). No Alvin step ever calls a send endpoint.
//  - 390: no sideways scroll (list, results, conversation header with Ask Alvin); Use this reply closes the Alvin sheet.
// node tests/leads/ui/alvin-v3.mjs   (A3_BASE = the dev server, default http://127.0.0.1:5198; A3_SHOTS = screenshots)
// Run vite with an empty API base so nothing can reach a real API:  VITE_API_BASE_URL= npx vite --host 127.0.0.1 --port 5198
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.A3_BASE || 'http://127.0.0.1:5198';
const OUT = process.env.A3_SHOTS || '/private/tmp/claude-501/alvin-v3/shots';
mkdirSync(OUT, { recursive: true });

const OWNER = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const now = new Date().toISOString();
const dayAgo = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000 - 60000).toISOString();
const base = { source: 'memory', story: null, campaign_deleted: false, source_list: null, status: null, engagement: 1, comments: [], messages_count: 1, sent_count: 0, received_count: 1, comment_unread_count: 0, last_engaged_at: now, first_seen_at: now, last_activity_at: now, property_id: null, assignee: { id: 707, name: 'Main Dealer', profile_color: null, avatar_url: null }, notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null, claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false, opted_out: false, opted_out_at: null, texts_stopped_at: null };
const lead = (id, name, email, phone, body, at) => ({ ...base, id, user: { id: null, name, email, phone_number: phone }, unread_count: 1, latest_message: { body, direction: 'inbound', channel: 'sms', sender_name: null, sent_at: at, attachment_name: null } });
const LEADS = [
  lead(31, 'Sam Patel', 'sam@example.test', '+15550000131', 'Is the oak table still available?', dayAgo),
  lead(32, 'John Cardoso', 'john@example.test', '+15550000132', 'Do you deliver?', twoHoursAgo),
  lead(33, 'Ann Lee', null, '+15550000133', 'Thanks!', dayAgo),
];
const msg = (id, role, body, meta = {}) => ({ id, role, body, meta, created_at: now });

const RESULTS = {
  title: 'Waiting for a reply', total: 2,
  rows: [
    { id: 'lead-31', label: 'Sam Patel', sub: 'Is the oak table still available?', time: dayAgo, badge: 'Paula', open: { kind: 'lead', id: 31 } },
    { id: 'lead-32', label: 'John Cardoso', sub: 'Do you deliver?', time: twoHoursAgo, open: { kind: 'lead', id: 32 } },
  ],
  more: { page: 'leads', label: 'See all in Leads' },
};
const SAM_DRAFT = { lead_id: 31, lead_name: 'Sam Patel', channel: 'sms', subject: null, body: 'Hi Sam, yes it is still available. Want to come see it this week?' };
const JOHN_DRAFT = { lead_id: 32, lead_name: 'John Cardoso', channel: 'email', subject: 'Checking in', body: 'Hi John, yes we deliver across the city. Shall I book a time?' };
const leadsChecklist = { key: 'leads', label: 'Leads', type: 'checklist', required: true, value: ['31', '32', '33'], options: [
  { value: '31', label: 'Sam Patel', sublabel: 'Texts · last message 1d ago' },
  { value: '32', label: 'John Cardoso', sublabel: 'Texts · last message 2h ago' },
  { value: '33', label: 'Ann Lee', sublabel: 'Texts · last message 1d ago' },
] };
const FOLLOW_UP = { type: 'follow_up_leads', title: 'Follow up with 3 leads', confirm_label: 'Send to 3 leads',
  confirm_count: { field: 'leads', one: 'Send to 1 lead', many: 'Send to {n} leads' },
  fields: [leadsChecklist, { key: 'message', label: 'Message', type: 'textarea', value: 'Hi {first name}, just checking in. Any questions?', required: true },
    { key: 'subject', label: 'Subject', type: 'text', value: 'Just checking in', required: false }],
  notes: ['Skipped Bea Cole: opted out'], credits: 2, credits_left: 20, status: 'proposed', needs_cards: 2 };
const MARK_READ = { type: 'mark_leads_read', title: 'Mark leads read', confirm_label: 'Mark 2 read',
  confirm_count: { field: 'leads', one: 'Mark 1 read', many: 'Mark {n} read' },
  fields: [{ ...leadsChecklist, value: ['31', '32'], options: leadsChecklist.options.slice(0, 2) }], notes: [], credits: 0, credits_left: 20, status: 'proposed', needs_cards: 2 };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height, start = '/memories', colorScheme = 'light', v3 = true }) {
  const state = { sends: [], confirms: [], leadSends: [], contextGets: [], nextId: 100, cards: {} };
  const context = await browser.newContext({ viewport: { width, height }, colorScheme, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('a3-seeded')) return;
    sessionStorage.setItem('a3-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem(`stasht_alvin_intro_seen_${user.external_user_id}`, '1');
  }, [OWNER]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    const m = req.method();
    let body = null;
    try { body = req.postData() ? JSON.parse(req.postData()) : null; } catch { body = null; }

    if (/^\/leads\/\d+\/messages\/(sms|email|chat)$/.test(p) && m === 'POST') {
      state.leadSends.push({ path: p, body });
      return route.fulfill({ json: { id: 999, lead_id: Number(p.split('/')[2]), direction: 'outbound', channel: p.split('/').pop(), body: body?.body, subject: body?.subject, status: 'sent', sent_at: now, attachments: [] } });
    }
    if (p === '/leads' && m === 'GET') {
      const id = Number(url.searchParams.get('lead_id'));
      const leads = id ? LEADS.filter((l) => l.id === id) : LEADS;
      return route.fulfill({ json: { total: leads.length, status_counts: {}, messages_total: 0, tab_counts: { open: leads.length, closed: 0 }, leads, team_leads: null } });
    }
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    if (/^\/leads\/\d+\/messages$/.test(p)) {
      const id = Number(p.split('/')[2]);
      const l = LEADS.find((x) => x.id === id);
      return route.fulfill({ json: { messages: [{ id: id * 10, lead_id: id, direction: 'inbound', channel: 'sms', body: l?.latest_message.body, status: 'received', is_read: true, sent_at: l?.latest_message.sent_at, attachments: [] }], events: [], visitor_online: false, widget_ai: null } });
    }
    if (/^\/leads\/\d+\/messages\/mark-read$/.test(p)) return route.fulfill({ json: { marked_read: 0 } });
    if (p === '/memories' && m === 'GET') {
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: [], total: 0 }, latest_memories: [], sidebar: { categories: { items: [] }, labels: { items: [] } } } } });
    }
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [], create_actions: true, v3 } } });
    if (p === '/alvin/conversation') return route.fulfill({ json: { success: true, data: { messages: [], suggestions: ["Who's waiting for a reply?"], questions_left_today: 30 } } });
    if (p === '/alvin/context') {
      state.contextGets.push(url.search);
      const id = Number(url.searchParams.get('id'));
      const l = LEADS.find((x) => x.id === id);
      if (url.searchParams.get('type') !== 'lead' || !l) return route.fulfill({ status: 404, json: { success: false } });
      return route.fulfill({ json: { success: true, data: { type: 'lead', id, name: l.user.name, suggestions: ['Sum up this lead'] } } });
    }
    if (p === '/alvin/messages' && m === 'POST') {
      state.sends.push(body);
      const text = body?.message || '';
      const q = msg(state.nextId++, 'user', text);
      const aid = state.nextId++;
      let a;
      if (/waiting/i.test(text)) a = msg(aid, 'assistant', '2 people are waiting. The oldest is Sam (since yesterday).', { results: RESULTS });
      else if (/Draft a reply/i.test(text)) a = msg(aid, 'assistant', "Here's a reply for Sam. Check it, then press Send.", { draft: SAM_DRAFT });
      else if (/John/i.test(text)) a = msg(aid, 'assistant', "Here's a reply for John. Check it, then press Send.", { draft: JOHN_DRAFT });
      else if (/quiet/i.test(text)) { state.cards[aid] = FOLLOW_UP; a = msg(aid, 'assistant', 'These 3 went quiet. Check the message, then send.', { action: { ...FOLLOW_UP, id: `c${aid}` } }); }
      else if (/read/i.test(text)) { state.cards[aid] = MARK_READ; a = msg(aid, 'assistant', 'Mark these 2 as read?', { action: { ...MARK_READ, id: `c${aid}` } }); }
      else a = msg(aid, 'assistant', 'OK.');
      return route.fulfill({ json: { success: true, data: { question: q, answer: a, questions_left_today: 29 } } });
    }
    const cm = /^\/alvin\/actions\/(\d+)\/confirm$/.exec(p);
    if (cm && m === 'POST') {
      state.confirms.push({ id: Number(cm[1]), body });
      const baseCard = state.cards[cm[1]] ?? FOLLOW_UP;
      const result = baseCard.type === 'follow_up_leads' ? { kind: 'leads', label: '' } : { kind: 'lead', id: 31, label: 'Open lead' };
      const card = msg(Number(cm[1]), 'assistant', 'done', { action: { ...baseCard, status: 'done', result } });
      const done = msg(state.nextId++, 'assistant', baseCard.type === 'follow_up_leads' ? 'Sent to 2.' : 'Marked 2 read.');
      return route.fulfill({ json: { success: true, data: { card, done } } });
    }
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/ai-credits/check') return route.fulfill({ json: { success: true, data: { has_sufficient_credits: true, total_available: 50 } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}${start}`);
  return { context, page, state };
}

const vis = (loc) => loc.filter({ visible: true });
const panel = (page) => page.locator('[data-name="AlvinAIPanel"]');
const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path }); console.log('  shot', path); };
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function openAlvinFromHeader(page) {
  const btn = vis(page.locator('[data-name="AlvinAIButton"]')).first();
  await btn.waitFor({ state: 'visible', timeout: 40000 });
  await page.waitForTimeout(500);
  await btn.click();
  await panel(page).waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForTimeout(400);
}
async function ask(page, text) {
  await page.locator('#alvin-message').fill(text);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
}

try {
  // ---------- 1440: results, See all, cards, Open ----------
  {
    const { page, context, state } = await open({ width: 1440, height: 900 });
    await openAlvinFromHeader(page);
    await ask(page, "Who's waiting for a reply?");
    const results = panel(page).locator('[data-name="AlvinResults"]');
    await results.waitFor({ state: 'visible', timeout: 8000 });
    const rows = results.locator('[data-name="AlvinResultRow"]');
    expect(await rows.count() === 2, `1440: results list shows 2 rows (${await rows.count()})`);
    const txt = await results.innerText();
    expect(/Waiting for a reply/.test(txt) && /Sam Patel/.test(txt) && /Is the oak table still available\?/.test(txt), '1440: title, label and sub show');
    expect(/Paula/.test(txt) && /1d ago/.test(txt) && /2h ago/.test(txt), `1440: badge + relative times (${txt.replace(/\n/g, ' | ')})`);
    expect(await results.getByRole('button', { name: 'Open Sam Patel' }).count() === 1 && await results.getByRole('button', { name: /See all/ }).count() === 1, '1440: Open per row + See all');
    await results.screenshot({ path: `${OUT}/1440-results.png` });

    // Cards first (on Campaigns): follow-up with a live confirm label, then a free mark-read card.
    await ask(page, 'Follow up with leads who went quiet');
    const card = panel(page).locator('[data-name="AlvinActionCard"]').first();
    await card.waitFor({ state: 'visible', timeout: 8000 });
    expect(await card.getByRole('button', { name: 'Send to 3 leads' }).count() === 1, '1440 card: "Send to 3 leads"');
    expect(/Uses 2 AI credits · you have 20/.test(await card.innerText()), '1440 card: credits line for a paid card');
    expect(/Texts · last message 1d ago/.test(await card.innerText()) && /Skipped Bea Cole: opted out/.test(await card.innerText()), '1440 card: lead sublabels + skipped note');
    await card.getByRole('checkbox', { name: 'John Cardoso' }).uncheck();
    expect(await card.getByRole('button', { name: 'Send to 2 leads' }).count() === 1, '1440 card: untick one → "Send to 2 leads"');
    await card.getByRole('checkbox', { name: 'Ann Lee' }).uncheck();
    expect(await card.getByRole('button', { name: 'Send to 1 lead' }).count() === 1, '1440 card: untick another → "Send to 1 lead"');
    await card.getByRole('checkbox', { name: 'Ann Lee' }).check();
    await card.screenshot({ path: `${OUT}/1440-follow-up-card.png` });
    await card.getByRole('button', { name: 'Send to 2 leads' }).click();
    const resultBtn = card.locator('[data-name="AlvinResultButton"]');
    await resultBtn.waitFor({ state: 'visible', timeout: 8000 });
    const sent = state.confirms[0]?.body?.fields ?? {};
    expect(JSON.stringify(sent.leads) === JSON.stringify(['31', '33']) && /\{first name\}/.test(sent.message ?? ''), `1440 card: confirm sends the ticked ids + message (${JSON.stringify(sent)})`);
    expect((await resultBtn.innerText()).trim() === 'Open Leads', `1440 card: done kind leads → "Open Leads" (${(await resultBtn.innerText()).trim()})`);
    expect(state.leadSends.length === 0, '1440 card: Studio itself sends nothing to the leads (the server does)');
    await card.screenshot({ path: `${OUT}/1440-follow-up-done.png` });

    await ask(page, 'Mark those read');
    const free = panel(page).locator('[data-name="AlvinActionCard"]').last();
    await free.waitFor({ state: 'visible', timeout: 8000 });
    const freeText = (await free.locator('[data-name="AlvinCardCredits"]').innerText()).trim();
    expect(freeText === 'Free' && !/Uses/.test(await free.innerText()), `1440 free card: credits 0 → "Free" (${freeText})`);
    expect(await free.getByRole('button', { name: 'Mark 2 read' }).count() === 1, '1440 free card: "Mark 2 read"');
    await free.screenshot({ path: `${OUT}/1440-free-card.png` });

    // Open Leads → the Leads page.
    await resultBtn.click();
    await page.waitForURL(/\/leads/, { timeout: 8000 }).catch(() => {});
    expect(/\/leads/.test(page.url()), `1440: Open Leads goes to Leads (${page.url()})`);
    await page.goto(`${BASE}/memories`);
    await openAlvinFromHeader(page);
    await ask(page, "Who's waiting for a reply?");
    const results2 = panel(page).locator('[data-name="AlvinResults"]').last();
    await results2.waitFor({ state: 'visible', timeout: 8000 });

    // See all → Leads (Alvin stays open on desktop).
    await results2.getByRole('button', { name: /See all/ }).click();
    await vis(page.getByText('Follow up with the people engaging with your campaigns')).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    expect(/\/leads/.test(page.url()), `1440: See all navigates to Leads (${page.url()})`);
    expect(await panel(page).isVisible(), '1440: Alvin stays open after See all');

    // Open → Sam's conversation opens beside Alvin.
    await results2.getByRole('button', { name: 'Open Sam Patel' }).click();
    const samBox = vis(page.getByPlaceholder('Type a message to Sam...')).first();
    await samBox.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    expect(await samBox.isVisible().catch(() => false), '1440: Open opens Sam\'s conversation (drawer)');
    expect(await panel(page).isVisible(), '1440: Alvin stays open beside the conversation');
    await shot(page, '1440-open-lead-beside-alvin');

    // Ask Alvin in the conversation: lead context + suggestions, conversation stays.
    await page.getByRole('button', { name: 'Close Alvin' }).click();
    await page.waitForTimeout(300);
    const askBtn = vis(page.locator('[data-name="AskAlvinButton"]')).first();
    expect(await vis(page.locator('[data-name="AskAlvinButton"]')).count() === 1, '1440: one Ask Alvin button');
    const ab = await askBtn.boundingBox();
    expect(await askBtn.isVisible().catch(() => false) && ab && ab.y < 100, `1440: conversation header shows Ask Alvin beside AI Suggest (${JSON.stringify(ab)})`);
    await askBtn.click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(600);
    const strip = await panel(page).locator('[data-name="AlvinContextStrip"]').innerText().catch(() => '');
    expect(/Working on:\s*Sam Patel/.test(strip), `1440: "Working on: Sam Patel" (${strip})`);
    const chips = (await panel(page).locator('[data-name="AlvinViewSuggestions"] button').allInnerTexts()).map((t) => t.trim());
    expect(JSON.stringify(chips) === JSON.stringify(['Sum up this lead', 'Draft a reply', 'Draft a follow-up', 'Assign this lead to…']), `1440: lead suggestions (${chips.join(' | ')})`);
    expect(await samBox.isVisible(), '1440: the conversation stays open under Alvin');
    expect(state.contextGets.some((q) => /type=lead/.test(q) && /id=31/.test(q)), '1440: Alvin reads the lead context (GET /alvin/context?type=lead&id=31)');
    await shot(page, '1440-ask-alvin-over-conversation');

    // Escape: Alvin closes, the conversation stays.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    expect(!(await panel(page).isVisible().catch(() => false)) && await samBox.isVisible(), '1440: Escape closes Alvin only, not the conversation');
    await askBtn.click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(400);

    // "Draft a reply" → Use this reply fills the open box; channel stays the drawer's (Email); nothing sent.
    await panel(page).locator('[data-name="AlvinViewSuggestions"] button', { hasText: 'Draft a reply' }).click();
    const draft = panel(page).locator('[data-name="AlvinDraft"]').last();
    await draft.waitFor({ state: 'visible', timeout: 8000 });
    const s = state.sends.at(-1);
    expect(s?.context?.type === 'lead' && s?.context?.id === 31 && s?.context?.name === 'Sam Patel' && s?.cards === 3, `1440: the chip sends the lead context + cards:3 (${JSON.stringify(s)})`);
    expect(/Text/.test(await draft.innerText()) && /yes it is still available/.test(await draft.innerText()), '1440: draft shows channel (Text) + body');
    await draft.screenshot({ path: `${OUT}/1440-draft.png` });
    await draft.getByRole('button', { name: 'Use this reply' }).click();
    await page.waitForTimeout(400);
    expect(await samBox.inputValue() === SAM_DRAFT.body, `1440: Use this reply fills Sam's box (${await samBox.inputValue()})`);
    expect(await panel(page).isVisible(), '1440: Alvin stays open on desktop after Use this reply');
    expect(await vis(page.getByText('via Email')).count() >= 1, '1440: the drawer keeps its own channel (Email) when it was already open');
    expect(state.leadSends.length === 0, `1440: Use this reply sends nothing (${state.leadSends.length})`);
    await shot(page, '1440-use-this-reply-filled');

    // Review 3 Dec: Sam's conversation is open but Alvin's page item was replaced by another page's item: Use this reply
    // must still fill the open box (not silently do nothing).
    await samBox.fill('');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('alvin-page-item', { detail: { type: 'campaign', id: 901, name: 'Fall Promo' } })));
    await page.waitForTimeout(200);
    await draft.getByRole('button', { name: 'Use this reply' }).click();
    await page.waitForTimeout(800);
    expect(await samBox.isVisible() && await samBox.inputValue() === SAM_DRAFT.body, `1440: page item replaced → Use this reply still fills Sam's open box (${await samBox.inputValue().catch(() => '')})`);
    expect(state.leadSends.length === 0, '1440: still nothing sent');

    // Review 3 Dec: Alvin open, focus back in the conversation → Escape closes the conversation (Alvin stays).
    await samBox.click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    expect(!(await samBox.isVisible().catch(() => false)), '1440: Escape with focus in the conversation closes it while Alvin is open');
    expect(await panel(page).isVisible(), '1440: Alvin stays open (Escape was the conversation\'s)');

    // Closed conversation: Use this reply for John opens John's conversation with the reply in the box.
    expect(await panel(page).locator('[data-name="AlvinContextStrip"]').count() === 0, '1440: closing the conversation stops Alvin working on Sam');
    await ask(page, 'Draft a follow-up for John');
    const draftJ = panel(page).locator('[data-name="AlvinDraft"]').last();
    await draftJ.waitFor({ state: 'visible', timeout: 8000 });
    expect(!state.sends.at(-1)?.context, `1440: the next question goes without Sam's context (${JSON.stringify(state.sends.at(-1))})`);
    expect(/Email/.test(await draftJ.innerText()) && /Checking in/.test(await draftJ.innerText()), '1440: email draft shows Email + subject');
    await draftJ.getByRole('button', { name: 'Use this reply' }).click();
    const johnBox = vis(page.getByPlaceholder('Type a message to John...')).first();
    await johnBox.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500); // the list refresh hands the drawer a fresh copy of John: the reply must survive it
    expect(await johnBox.inputValue().catch(() => '') === JOHN_DRAFT.body, `1440: John's conversation opens with the reply in the box (${await johnBox.inputValue().catch(() => '')})`);
    expect(state.leadSends.length === 0, '1440: still nothing sent');
    await shot(page, '1440-closed-drawer-fill');
    // The person presses the drawer's own Send: the email goes with Alvin's subject.
    await johnBox.press('Enter');
    await page.waitForTimeout(800);
    const es = state.leadSends.at(-1);
    expect(state.leadSends.length === 1 && /\/leads\/32\/messages\/email$/.test(es?.path ?? '') && es?.body?.subject === 'Checking in' && es?.body?.body === JOHN_DRAFT.body,
      `1440: only the drawer's Send sends (email to John with the subject) ${JSON.stringify(es)}`);
    await context.close();
  }

  // ---------- 390: no sideways scroll, Use this reply closes the sheet ----------
  {
    const { page, context, state } = await open({ width: 390, height: 844, start: '/leads' });
    await vis(page.getByText('Sam Patel')).first().waitFor({ state: 'visible', timeout: 40000 });
    await page.waitForTimeout(500);
    expect(await noSideways(page), '390: Leads list has no sideways scroll');
    await openAlvinFromHeader(page);
    await ask(page, "Who's waiting for a reply?");
    await panel(page).locator('[data-name="AlvinResults"]').waitFor({ state: 'visible', timeout: 8000 });
    expect(await noSideways(page), '390: Alvin results have no sideways scroll');
    const res = await panel(page).locator('[data-name="AlvinResults"]').boundingBox();
    expect(res && res.x >= 0 && res.x + res.width <= 390, `390: results fit the width (${JSON.stringify(res)})`);
    await shot(page, '390-results');
    // Open on a phone: the sheet closes so the conversation shows.
    await panel(page).getByRole('button', { name: 'Open Sam Patel' }).click();
    const samBox = vis(page.getByPlaceholder('Type a message to Sam...')).first();
    await samBox.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    expect(await samBox.isVisible().catch(() => false) && !(await panel(page).isVisible().catch(() => false)), '390: Open shows Sam\'s conversation (sheet closed)');
    expect(await noSideways(page), '390: conversation (with Ask Alvin) has no sideways scroll');
    const askBtns = vis(page.locator('[data-name="AskAlvinButton"]'));
    expect(await askBtns.count() === 1, `390: one Ask Alvin button (${await askBtns.count()})`);
    const askBtn = askBtns.first();
    const hb = await askBtn.boundingBox();
    const boxTop = (await samBox.boundingBox())?.y ?? 0;
    expect(hb && hb.x >= 0 && hb.x + hb.width <= 390 && hb.y > boxTop, `390: Ask Alvin sits with the message box tools, not in the full header (${JSON.stringify(hb)})`);
    // The header bar's buttons don't cover the name / tags any more than before (no Ask Alvin there on phones).
    const headerAsk = await page.locator('#lead-drawer-title').locator('xpath=../..').locator('[data-name="AskAlvinButton"]').filter({ visible: true }).count();
    expect(headerAsk === 0, `390: no Ask Alvin in the phone header bar (${headerAsk})`);
    await shot(page, '390-conversation-ask-alvin');
    await askBtn.click();
    await panel(page).waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(500);
    await shot(page, '390-ask-alvin-sheet');
    await panel(page).locator('[data-name="AlvinViewSuggestions"] button', { hasText: 'Draft a reply' }).click();
    const draft = panel(page).locator('[data-name="AlvinDraft"]').last();
    await draft.waitFor({ state: 'visible', timeout: 8000 });
    expect(await noSideways(page), '390: draft has no sideways scroll');
    await shot(page, '390-draft');
    await draft.getByRole('button', { name: 'Use this reply' }).click();
    await page.waitForTimeout(500);
    expect(!(await panel(page).isVisible().catch(() => false)), '390: Use this reply closes the Alvin sheet');
    expect(await samBox.isVisible() && await samBox.inputValue() === SAM_DRAFT.body, '390: the filled box shows');
    expect(state.leadSends.length === 0, '390: nothing sent');
    await shot(page, '390-filled-box');
    await context.close();
  }

  // ---------- v3 off (/alvin/status v3:false): no Ask Alvin in the conversation ----------
  for (const [width, height, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    const { page, context } = await open({ width, height, start: '/leads', v3: false });
    await vis(page.getByText('Sam Patel')).first().waitFor({ state: 'visible', timeout: 40000 });
    await page.waitForTimeout(500);
    await vis(page.getByText('Sam Patel')).first().click();
    const box = vis(page.getByPlaceholder('Type a message to Sam...')).first();
    await box.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    expect(await box.isVisible().catch(() => false), `v3 off ${tag}: Sam's conversation opens`);
    expect(await vis(page.locator('[data-name="AskAlvinButton"]')).count() === 0, `v3 off ${tag}: no Ask Alvin button in the conversation`);
    await context.close();
  }

  // ---------- Dark preference: Studio has no dark theme; Alvin's results/draft stay readable (light) ----------
  {
    const { page, context } = await open({ width: 1440, height: 900, colorScheme: 'dark' });
    await openAlvinFromHeader(page);
    await ask(page, "Who's waiting for a reply?");
    await panel(page).locator('[data-name="AlvinResults"]').waitFor({ state: 'visible', timeout: 8000 });
    await ask(page, 'Draft a follow-up for John');
    await panel(page).locator('[data-name="AlvinDraft"]').waitFor({ state: 'visible', timeout: 8000 });
    const bg = await panel(page).locator('[data-name="AlvinDraft"]').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg === 'rgb(255, 255, 255)', `dark: draft card keeps the panel's light card (${bg})`);
    await shot(page, '1440-dark-scheme');
    await context.close();
  }
} finally {
  await browser.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant);
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
