// No-form conversations (Chris, 30 Dec 2026): on a page flow without a contact form (ask_details 'never'), the visitor's
// FIRST TYPED message starts a real conversation (…/flow/start) and the widget becomes its normal live chat.
//   A. "Ask a question" → the opener (no call) → a typed message → one /flow/start, no /flow/reply; the log keeps the
//      flow's rows + the opener (data.earlier), the visitor's message and the reply, once each; the next message goes to
//      the chat (POST …/messages with the token). A poll saying details_needed → the in-chat details form (no message
//      box); a 422 shows the field error; a 200 posts /chat/details with the token, closes the form, shows its message.
//   B. A 'pricing' flow's chat never calls /flow/start (…/flow/reply as before).
//   C. /flow/start failing (500) → …/flow/reply answers instead (nothing lost).
//   D. A 500 on the first send (anonymous answer), then the second send retries /flow/start (200) → the live chat, every
//      turn once.
//
//   node tests/widget/ui/c30dec-flow-start.mjs     (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
//
// The loader, embed and core come from this checkout's public/; every API call is answered here.
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C30DEC_SHOTS
  || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/Codes/stasht-database/.worktrees/conversation-alerts/.superpowers/sdd/2026-12-30-no-form-conversations';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://royalwood.widget.test';
const WIDGET = 'w_rjsqmjyrar';
mkdirSync(OUT, { recursive: true });

const Q1 = 'Hi! What brings you in today?';
const FIRST = 'What would you like to know?';
const TYPED = 'I am looking at oak tables';
const QUESTION = { id: 'q', type: 'radio', prompt: Q1, next: 'next', options: [
  { id: 'ask', label: 'Ask a question', next: 'next' }, { id: 'bye', label: 'Just looking', next: 'm' }] };
const AI_STEP = { id: 'ai', type: 'ai', prompt: 'Private instruction', next: 'end', options: [] };
const BYE = { id: 'm', type: 'message', prompt: 'Thanks for visiting Royal Wood.', next: 'end', options: [] };
const baseConfig = (ask) => ({
  id: WIDGET, agent_name: 'Chip', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#5B3A29', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'Royal Wood', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null,
  page_flows: [{ id: 14, pages: ['/'], ask_details: ask, steps: [QUESTION, AI_STEP, BYE] }],
});

const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Royal Wood</title><style>body{margin:0;font:16px system-ui;background:#efe7dc;color:#111}main{padding:40px 24px}</style></head>
<body><main><h1>Royal Wood</h1><p>Hardwood and plywood.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const now = () => new Date().toISOString();
let nextId = 900;
const msg = (over) => ({
  id: nextId++, from: 'team', body: '', sent_at: now(), attachments: [], sender: null, is_ai: false, auto_reply: false,
  campaign: null, products: [], event: null, ...over,
});

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const ok = (what) => console.log('PASS', what);

// `starts`: what …/flow/start answers, in order ({ status, body }; then the default); `replies`: …/flow/reply's answers.
async function openSite({ width, height, label, ask = 'never', starts = [], replies = [] }) {
  const state = { replyBodies: [], startBodies: [], chatPosts: [], detailPosts: [], detailAnswers: [], replies: [...replies], starts: [...starts], detailsNeeded: false };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Toronto', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: baseConfig(ask) });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
    if (p === `/api/react/widgets/${WIDGET}/flow/reply` && req.method() === 'POST') {
      state.replyBodies.push(JSON.parse(req.postData() || '{}'));
      const next = state.replies.shift() || { status: 200, body: { success: true, data: { handover: false, intent: null, reply: 'Anything else?', products: [], team_closed: false } } };
      return json(next.body, next.status);
    }
    if (p === `/api/react/widgets/${WIDGET}/flow/start` && req.method() === 'POST') {
      state.startBodies.push(JSON.parse(req.postData() || '{}'));
      const answer = state.starts.shift() || { status: 200, body: { success: true, data: {
        conversation_token: 'tok',
        // As the server presents them: the flow's replayed rows and the opener, oldest first.
        earlier: [msg({ id: 1, body: Q1 }), msg({ id: 2, from: 'visitor', body: 'Ask a question' }), msg({ id: 3, body: FIRST, is_ai: true })],
        message: msg({ id: 4, from: 'visitor', body: TYPED }),
        replies: [msg({ id: 5, body: 'Great choice', is_ai: true })],
        details_needed: false, assistant_online: true, assistant_offline: false,
      } } };
      return json(answer.body, answer.status);
    }
    if (p === `/api/react/widgets/${WIDGET}/messages` && req.method() === 'POST') {
      const body = req.postData() || '';
      state.chatPosts.push({ token: req.headers()['x-widget-chat-token'], body });
      return json({ success: true, data: {
        message: msg({ from: 'visitor', body: /walnut/.test(body) ? 'Do you have walnut?' : 'x' }),
        replies: [msg({ body: 'Let me get someone from the team for you.', is_ai: true })], details_needed: false,
      } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages`) {
      return json({ success: true, data: { messages: [], has_more: false, details_needed: state.detailsNeeded } });
    }
    if (p === `/api/react/widgets/${WIDGET}/chat/details` && req.method() === 'POST') {
      state.detailPosts.push(JSON.parse(req.postData() || '{}'));
      // As the API answers: the visitor's "Left their details" line, then the hand-over form's confirmation.
      const next = state.detailAnswers.shift() || { status: 200, body: { success: true, data: {
        details_needed: false, message: msg({ from: 'visitor', body: 'Left their details' }),
        replies: [msg({ body: 'Thanks Chris. A representative has your question and will be in touch shortly. Anything else in the meantime?', is_ai: true })] } } };
      if (next.status === 200) state.detailsNeeded = false;
      return json(next.body, next.status);
    }
    if (p === `/api/react/widgets/${WIDGET}/end`) return json({ success: true });
    const file = path.join(ROOT, 'public', p);
    const type = file.endsWith('.js') ? 'text/javascript' : 'text/html';
    try {
      return route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pageErrors.push(`${label} console: ${m.text()}`); });
  await page.goto(`${SITE}/`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(400);
  return { context, page, frame, state };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/task6-${name}.png` });

async function typeAndSend(frame, text) {
  await frame.locator('#c-input').fill(text);
  await frame.locator('#c-send').click();
}

async function startAndAsk(frame, page, state) {
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await frame.locator('.fchip', { hasText: 'Ask a question' }).click();
  await frame.locator('#c-input').waitFor();
  await frame.locator('.msg.bot .bubble', { hasText: FIRST }).waitFor();
  await page.waitForTimeout(400);
  assert.equal(state.replyBodies.length + state.startBodies.length, 0, 'the opener: nothing sent');
}

const bubbles = (frame, text) => frame.locator('.bubble', { hasText: text }).count();

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  // ---- A: the first typed message starts the live chat; details form on a hand-over ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `A-${vp.tag}` });
    await startAndAsk(frame, page, state);
    await shot(page, `${vp.tag}-A1-opener`);

    await typeAndSend(frame, TYPED);
    await frame.locator('.bubble', { hasText: 'Great choice' }).waitFor();
    await page.waitForTimeout(600);
    assert.equal(state.startBodies.length, 1, 'exactly one /flow/start');
    assert.equal(state.replyBodies.length, 0, 'no /flow/reply');
    assert.equal(state.startBodies[0].flow_id, 14);
    assert.equal(state.startBodies[0].turns.at(-1).body, TYPED);
    // Exactly the chat's turns: the opener and the typed message. Never the flow's answer ("Ask a question") as a visitor
    // turn: the server replays it from flow_answers, so sending it too saved and showed it twice (30 Dec E2E).
    assert.deepEqual(state.startBodies[0].turns, [{ from: 'ai', body: FIRST }, { from: 'visitor', body: TYPED }], 'the turns posted to /flow/start');
    assert.equal(state.startBodies[0].turns.some((t) => t.body === 'Ask a question'), false, 'no flow answer as a visitor turn');
    assert.equal(await bubbles(frame, FIRST), 1, 'the opener shows once');
    assert.equal(await bubbles(frame, TYPED), 1, 'the visitor message shows once');
    assert.equal(await bubbles(frame, 'Great choice'), 1);
    assert.equal(await bubbles(frame, Q1), 1, 'the flow question shows once');
    // In the opener → visitor → reply order.
    const texts = await frame.locator('#c-log .bubble').allInnerTexts();
    const at = (t) => texts.findIndex((x) => x.includes(t));
    assert.ok(at(FIRST) < at(TYPED) && at(TYPED) < at('Great choice'), `order: ${JSON.stringify(texts)}`);
    assert.equal(await frame.locator('#c-attach').count(), 1, 'the live chat composer (with its paperclip)');
    ok(`${vp.tag} A: the first typed message starts the conversation (one /flow/start, no /flow/reply)`);
    await shot(page, `${vp.tag}-A2-live-chat`);

    // Sent with Enter (a keyboard user): the details form below then takes the focus.
    await frame.locator('#c-input').fill('Do you have walnut?');
    await frame.locator('#c-input').press('Enter');
    await frame.locator('.bubble', { hasText: 'Let me get someone' }).waitFor();
    assert.equal(state.chatPosts.length, 1, 'one chat POST');
    assert.equal(state.chatPosts[0].token, 'tok', 'with the conversation token');
    assert.equal(state.startBodies.length, 1, 'no second /flow/start');
    assert.equal(state.replyBodies.length, 0);
    ok(`${vp.tag} A: the next message goes to the live chat`);

    state.detailsNeeded = true; // the next poll says so
    await frame.locator('#f-name').waitFor({ timeout: 8000 });
    assert.equal(await frame.locator('#f-message').count(), 0, 'no message box on the details form');
    assert.equal(await frame.locator('#f-attach').count(), 0, 'no paperclip on the details form');
    assert.equal(await frame.locator('#c-input').count(), 0, 'the form takes the typing box\'s place');
    await page.waitForTimeout(100);
    assert.equal(await frame.locator('#f-name').evaluate((el) => el === document.activeElement), true, 'a keyboard user: the focus is on Name');
    ok(`${vp.tag} A: details_needed brings the in-chat details form`);
    await shot(page, `${vp.tag}-A3-details-form`);

    state.detailAnswers.push({ status: 422, body: { message: 'Invalid', errors: { mobile: ['Please enter a valid mobile number.'] } } });
    await frame.locator('#f-name').fill('Chris Test');
    await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
    await frame.locator('#f-send').click();
    await frame.locator('#f-mobile-err', { hasText: 'valid mobile number' }).waitFor();
    ok(`${vp.tag} A: a 422 shows the field error`);
    await shot(page, `${vp.tag}-A4-details-error`);

    await frame.locator('#f-send').click();
    await frame.locator('.bubble', { hasText: 'A representative has your question' }).waitFor();
    assert.equal(await bubbles(frame, 'Left their details'), 1, 'the details line shows once');
    assert.equal(await bubbles(frame, 'A representative has your question'), 1, 'then the confirmation, once');
    assert.equal(state.detailPosts.length, 2);
    assert.equal(state.detailPosts[1].conversation_token, 'tok');
    assert.equal(state.detailPosts[1].name, 'Chris Test');
    assert.equal(state.detailPosts[1].mobile, '+14165550123');
    assert.equal('message' in state.detailPosts[1], false);
    assert.equal(await frame.locator('#f-name').count(), 0, 'the form closes');
    await frame.locator('#c-input').waitFor();
    await page.waitForTimeout(3500); // a poll later: still closed
    assert.equal(await frame.locator('#f-name').count(), 0);
    ok(`${vp.tag} A: the details go to /chat/details with the token and the form closes`);
    await shot(page, `${vp.tag}-A5-details-sent`);
    await context.close();
  }

  // ---- B: a pricing flow's chat never calls /flow/start ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `B-${vp.tag}`, ask: 'pricing', replies: [
      { status: 200, body: { success: true, data: { handover: false, intent: null, reply: 'Oak tables start at $900.', products: [], team_closed: false } } }] });
    await startAndAsk(frame, page, state);
    await typeAndSend(frame, TYPED);
    await frame.locator('.bubble', { hasText: 'start at $900' }).waitFor();
    await page.waitForTimeout(400);
    assert.equal(state.startBodies.length, 0, 'no /flow/start');
    assert.equal(state.replyBodies.length, 1);
    ok(`${vp.tag} B: a pricing flow's chat stays on /flow/reply`);
    await context.close();
  }

  // ---- C: /flow/start failing falls back to /flow/reply ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `C-${vp.tag}`, starts: [{ status: 500, body: { success: false } }], replies: [
      { status: 200, body: { success: true, data: { handover: false, intent: null, reply: 'We have oak in three finishes.', products: [], team_closed: false } } }] });
    await startAndAsk(frame, page, state);
    await typeAndSend(frame, TYPED);
    await frame.locator('.bubble', { hasText: 'three finishes' }).waitFor();
    assert.equal(state.startBodies.length, 1);
    assert.equal(state.replyBodies.length, 1, 'fell back to /flow/reply');
    assert.equal(state.startBodies[0].turns[0].body, FIRST, '/flow/start: no seed');
    assert.equal(state.replyBodies[0].turns[0].body, 'Ask a question', '/flow/reply keeps the seed first');
    assert.equal(await bubbles(frame, TYPED), 1, 'the visitor message shows once');
    ok(`${vp.tag} C: a failed /flow/start falls back to /flow/reply`);
    await shot(page, `${vp.tag}-C1-fallback`);
    await context.close();
  }

  // ---- D: after a failed /flow/start, the next typed message starts the conversation ----
  {
    const NEXT = 'Do you deliver?';
    const retried = { status: 200, body: { success: true, data: {
      conversation_token: 'tok',
      earlier: [msg({ id: 1, body: Q1 }), msg({ id: 2, from: 'visitor', body: 'Ask a question' }), msg({ id: 3, body: FIRST, is_ai: true }),
        msg({ id: 4, from: 'visitor', body: TYPED }), msg({ id: 5, body: 'We have oak in three finishes.', is_ai: true })],
      message: msg({ id: 6, from: 'visitor', body: NEXT }),
      replies: [msg({ id: 7, body: 'Yes, we deliver across the GTA.', is_ai: true })],
      details_needed: false, assistant_online: true, assistant_offline: false,
    } } };
    const { context, page, frame, state } = await openSite({ ...vp, label: `D-${vp.tag}`, starts: [{ status: 500, body: { success: false } }, retried], replies: [
      { status: 200, body: { success: true, data: { handover: false, intent: null, reply: 'We have oak in three finishes.', products: [], team_closed: false } } }] });
    await startAndAsk(frame, page, state);
    await typeAndSend(frame, TYPED);
    await frame.locator('.bubble', { hasText: 'three finishes' }).waitFor();
    assert.equal(await frame.locator('#c-attach').count(), 0, 'still the anonymous chat');
    await typeAndSend(frame, NEXT);
    await frame.locator('.bubble', { hasText: 'we deliver across' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(state.startBodies.length, 2, 'the second message retried /flow/start');
    assert.equal(state.replyBodies.length, 1, 'only the first message went to /flow/reply');
    assert.deepEqual(state.startBodies[1].turns.map((t) => t.body).slice(-3), [TYPED, 'We have oak in three finishes.', NEXT], 'all the turns so far');
    for (const t of [Q1, FIRST, TYPED, 'three finishes', NEXT, 'we deliver across']) assert.equal(await bubbles(frame, t), 1, `"${t}" shows once`);
    assert.equal(await frame.locator('#c-attach').count(), 1, 'the live chat composer');
    ok(`${vp.tag} D: the next message after a failed /flow/start starts the conversation, every turn once`);
    await shot(page, `${vp.tag}-D1-retry-started`);
    await context.close();
  }
}

await browser.close();
if (pageErrors.length) {
  console.error('PAGE ERRORS', pageErrors);
  process.exit(1);
}
console.log('ALL PASS; shots in', OUT);
