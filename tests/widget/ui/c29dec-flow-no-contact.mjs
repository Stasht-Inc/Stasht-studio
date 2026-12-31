// Front Desk page flow with its Contact details card removed (Chris, 29 Dec 2026): ask_details 'never', live widget.
// Radio "Ask a question" → AI step / "Talk to the team" → Team handoff / "Just looking" → a message, then the end:
//   A. the chip opens the anonymous chat (no form); a pricing question goes to /flow/reply and its AI answer shows, with
//      NO form; a hand-over then brings Ask us…'s rep form (the team needs name + mobile), /submit ask_intent handover.
//   B. "Talk to the team" (a Team handoff step): the contact form appears, no message box.
//   C. "Just looking" (the end of the flow): no form, nothing sent.
// Since 30 Dec 2026 a 'never' flow's first typed message starts the conversation (…/flow/start; that path is checked in
// c30dec-flow-start.mjs). Scenario A deliberately covers the ANONYMOUS FALLBACK: …/flow/start answers 503 here, so each
// typed message tries it (until it starts) and is answered by …/flow/reply, and a hand-over still ends in /submit.
//
//   node tests/widget/ui/c29dec-flow-no-contact.mjs     (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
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
const OUT = process.env.C29DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/no-contact-form/widget';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://royalwood.widget.test';
const WIDGET = 'w_rjsqmjyrar';
mkdirSync(OUT, { recursive: true });

const Q1 = 'Hi! What brings you in today?';
const QUESTION = { id: 'q', type: 'radio', prompt: Q1, next: 'next', options: [
  { id: 'ask', label: 'Ask a question', next: 'next' }, { id: 'team', label: 'Talk to the team', next: 'h' },
  { id: 'bye', label: 'Just looking', next: 'm' }] };
const AI_STEP = { id: 'ai', type: 'ai', prompt: 'Private instruction', next: 'end', options: [] };
const HANDOFF = { id: 'h', type: 'handoff', prompt: 'Passing you to the team.', next: 'end', options: [] };
const BYE = { id: 'm', type: 'message', prompt: 'Thanks for visiting Royal Wood.', next: 'end', options: [] };
const flowWith = (ask, aiFirst = false) => ({ id: 14, pages: ['/'], ask_details: ask, steps: aiFirst ? [AI_STEP] : [QUESTION, AI_STEP, HANDOFF, BYE] });
const baseConfig = (ask, aiFirst) => ({
  id: WIDGET, agent_name: 'Chip', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#5B3A29', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'Royal Wood', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null,
  page_flows: [flowWith(ask, aiFirst)],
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

// `replies`: what …/flow/reply answers, in order ({ status, body }).
async function openSite({ width, height, label, ask = 'never', replies = [], aiFirst = false }) {
  const state = { replyBodies: [], startBodies: [], submits: [], replies: [...replies] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Toronto', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: baseConfig(ask, aiFirst) });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
    if (p === `/api/react/widgets/${WIDGET}/flow/start` && req.method() === 'POST') {
      state.startBodies.push(JSON.parse(req.postData() || '{}'));
      return json({ success: false, message: 'Service unavailable' }, 503); // the anonymous fallback (see the header)
    }
    if (p === `/api/react/widgets/${WIDGET}/flow/reply` && req.method() === 'POST') {
      state.replyBodies.push(JSON.parse(req.postData() || '{}'));
      const next = state.replies.shift() || { status: 200, body: { success: true, data: { handover: true, intent: 'handover', reply: null, products: [], team_closed: false } } };
      if (next.delay) await new Promise((r) => { setTimeout(r, next.delay); });
      return json(next.body, next.status);
    }
    if (p === `/api/react/widgets/${WIDGET}/submit` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      state.submits.push(body);
      const confirmation = body.ask_intent === 'quote'
        ? 'Thanks Chris. The team at Royal Wood has your request and will come back with pricing shortly. Anything else in the meantime?'
        : body.ask_intent === 'handover' ? 'Thanks Chris. A representative has your question and will be in touch shortly. Anything else in the meantime?'
          : 'Passing you to the team.';
      return json({ success: true, data: {
        conversation_token: 'tok-rw', message: msg({ from: 'visitor', body: body.message || '' }),
        replies: [msg({ body: confirmation, is_ai: true })],
      } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages`) return json({ success: true, data: { messages: [], has_more: false } });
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

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const answerOk = (reply, products = []) => ({ status: 200, body: { success: true, data: { handover: false, intent: null, reply, products, team_closed: false } } });
const quote = { status: 200, body: { success: true, data: { handover: true, intent: 'quote', reply: null, products: [], team_closed: false } } };
const handover = { status: 200, body: { success: true, data: { handover: true, intent: 'handover', reply: null, products: [], team_closed: true } } };

async function typeAndSend(frame, text) {
  await frame.locator('#c-input').fill(text);
  await frame.locator('#c-send').click();
}

const FIRST = 'What would you like to know?';

// Picks "Ask a question": the chat opens with the fixed question at once, no AI call, no form.
async function startAndAsk(frame, state, page) {
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await frame.locator('.fchip', { hasText: 'Ask a question' }).click();
  await frame.locator('#c-input').waitFor();
  await frame.locator('.msg.bot .bubble', { hasText: FIRST }).waitFor();
  await page.waitForTimeout(600);
  assert.equal(state.replyBodies.length, 0, 'a choice: nothing sent to /flow/reply');
  assert.equal(await frame.locator('.bubble.typing').count(), 0);
}

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  // ---- A: a pricing ask is answered by the AI; a hand-over shows the form ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `A-${vp.tag}`, replies: [
      answerOk('Our 3/4 in white oak plywood is $148 a sheet.'), handover] });
    await startAndAsk(frame, state, page);
    assert.equal(await frame.locator('#f-name').count(), 0, 'no form at the AI step');
    ok(`${vp.tag} A: the chip opens the chat, no form`);
    await shot(page, `${vp.tag}-A1-chat-open`);

    await typeAndSend(frame, 'How much per sheet?');
    await frame.locator('.msg.bot .bubble', { hasText: '$148 a sheet' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(state.startBodies.length, 1, 'the first typed message tried /flow/start');
    assert.equal(state.replyBodies.length, 1, 'the pricing question went to /flow/reply (the fallback)');
    assert.equal(state.replyBodies[0].turns.at(-1).body, 'How much per sheet?');
    assert.equal(await frame.locator('#f-name').count(), 0, 'a pricing ask brings NO form');
    assert.equal(await frame.locator('.msg.bot .bubble', { hasText: 'Happy to get you pricing' }).count(), 0, 'no pricing lead-in');
    assert.equal(await frame.locator('#c-input').count(), 1, 'the typing box stays');
    ok(`${vp.tag} A: a pricing question gets the AI's answer and no form`);
    await shot(page, `${vp.tag}-A2-pricing-answered`);

    await typeAndSend(frame, 'Can you install it over radiant heat?');
    await frame.locator('.msg.bot .bubble', { hasText: 'better answered by someone on our team' }).waitFor();
    await frame.locator('#f-name').waitFor();
    assert.equal(await frame.locator('#f-message').inputValue(), 'Can you install it over radiant heat?');
    assert.equal(state.startBodies.length, 2, 'not started yet: the next typed message tried /flow/start again');
    ok(`${vp.tag} A: a hand-over shows the form (the question pre-filled)`);
    await shot(page, `${vp.tag}-A3-handover-form`);
    await frame.locator('#f-name').fill('Chris Test');
    await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
    await frame.locator('#f-send').click();
    await frame.locator('.msg.bot .bubble', { hasText: 'A representative has your question' }).waitFor();
    assert.equal(state.submits[0].ask_intent, 'handover');
    assert.equal(state.submits[0].flow_id, 14);
    assert.deepEqual(state.submits[0].flow_answers, [{ step_id: 'q', option_ids: ['ask'] }]);
    ok(`${vp.tag} A: /submit carries the flow + ask_intent handover`);
    await shot(page, `${vp.tag}-A4-after-submit`);
    await context.close();
  }

  // ---- B: a Team handoff step still asks for the details ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `B-${vp.tag}` });
    await frame.locator('#w-launcher').click();
    await frame.locator('.fchip', { hasText: 'Talk to the team' }).click();
    await frame.locator('#f-name').waitFor();
    assert.equal(await frame.locator('#f-message').count(), 0, 'no message box (the answers are the message)');
    assert.equal(await frame.locator('#c-input').count(), 0);
    assert.equal(state.replyBodies.length, 0);
    ok(`${vp.tag} B: a Team handoff brings the contact form`);
    await shot(page, `${vp.tag}-B1-handoff-form`);
    await frame.locator('#f-name').fill('Chris Test');
    await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
    await frame.locator('#f-send').click();
    await frame.locator('.msg.bot .bubble', { hasText: 'Passing you to the team.' }).waitFor();
    assert.equal('ask_intent' in state.submits[0], false);
    assert.deepEqual(state.submits[0].flow_answers, [{ step_id: 'q', option_ids: ['team'] }]);
    ok(`${vp.tag} B: /submit with the answers, no ask_intent`);
    await context.close();
  }

  // ---- C: the end of the flow shows no form ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `C-${vp.tag}` });
    await frame.locator('#w-launcher').click();
    await frame.locator('.fchip', { hasText: 'Just looking' }).click();
    await frame.locator('.msg.bot .bubble', { hasText: 'Thanks for visiting Royal Wood.' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await frame.locator('#f-name').count(), 0, 'no form at the end');
    assert.equal(state.replyBodies.length + state.submits.length, 0, 'nothing sent');
    ok(`${vp.tag} C: the end of the flow shows no form`);
    await shot(page, `${vp.tag}-C1-end`);
    await context.close();
  }
}

await browser.close();
if (pageErrors.length) {
  console.error('PAGE ERRORS', pageErrors);
  process.exit(1);
}
console.log('ALL PASS; shots in', OUT);
