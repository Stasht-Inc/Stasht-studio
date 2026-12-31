// Front Desk page flow details "Only for pricing" in the live widget (Chris, 28 Dec 2026; spec
// handoff-20261114/flow-pricing-details-spec-20261228.md). Royal Wood-like home-page flow: radio "Explore products / Ask
// a question" → AI step, ask_details 'pricing':
//   A. the answer opens the chat (no form); an AI answer with a product card; a pricing ask → the lead-in and the
//      Quotation form ("Pricing request."); /submit carries the flow's answers + ask_intent quote + ask_turns, no product.
//   B. a hand-over → askHandoverText + the rep form with the question; a 429 → the draft comes back with the busy line.
//   C. regression: the same flow asking 'after' still shows the form at the AI step.
//   D. the AI step first in the flow: nothing is asked until the visitor types.
// After a choice the chat opens with a fixed question, no AI call (Chris 29 Dec 2026: "Explore products" → "What
// products are you interested in?", "Ask a question" → "What would you like to know?"):
//   E. "Explore products" asks what products, nothing sent to /flow/reply until the visitor types.
//
//   node tests/widget/ui/c28dec-flow-pricing.mjs        (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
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
const OUT = process.env.C28DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c28dec-flow-pricing';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://royalwood.widget.test';
const WIDGET = 'w_rjsqmjyrar';
mkdirSync(OUT, { recursive: true });

const Q1 = 'Hi! What brings you in today?';
const QUESTION = { id: 'q', type: 'radio', prompt: Q1, next: 'next', options: [
  { id: 'explore', label: 'Explore products', next: 'next' }, { id: 'ask', label: 'Ask a question', next: 'next' }] };
const AI_STEP = { id: 'ai', type: 'ai', prompt: 'Private instruction', next: 'next', options: [] };
const flowWith = (ask, aiFirst = false) => ({ id: 14, pages: ['/'], ask_details: ask, steps: aiFirst ? [AI_STEP] : [QUESTION, AI_STEP] });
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
async function openSite({ width, height, label, ask = 'pricing', replies = [], aiFirst = false }) {
  const state = { replyBodies: [], submits: [], replies: [...replies] };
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
  // ---- A: answer, then a pricing ask and the Quotation form ----
  {
    const product = { title: 'White Oak Plywood 4x8', url: `${SITE}/p/white-oak`, image: null, sku: 'WO-48', price: '$148', spec: '3/4″' };
    const { context, page, frame, state } = await openSite({ ...vp, label: `A-${vp.tag}`, replies: [answerOk(`Yes, we stock it. ${product.url}`, [product]), quote] });
    await startAndAsk(frame, state, page);
    assert.equal(await frame.locator('#f-name').count(), 0, 'no form at the AI step');
    ok(`${vp.tag} A: the answer opens the chat, no form; the question "What would you like to know?" at once, no AI call`);
    await shot(page, `${vp.tag}-A1-chat-open`);

    await typeAndSend(frame, 'Do you have white oak plywood?');
    await frame.locator('.msg.bot .bubble', { hasText: 'Yes, we stock it.' }).waitFor();
    assert.equal(await frame.locator('.pc-name', { hasText: product.title }).count(), 1, 'the product card shows');
    assert.equal(await frame.locator('.sys', { hasText: "You're chatting with our AI assistant" }).count(), 1, 'the AI notice before the first AI reply');
    assert.deepEqual(state.replyBodies[0], {
      flow_id: 14, flow_answers: [{ step_id: 'q', option_ids: ['ask'] }],
      turns: [{ from: 'visitor', body: 'Ask a question' }, { from: 'ai', body: FIRST }, { from: 'visitor', body: 'Do you have white oak plywood?' }],
      page_path: '/', host_origin: SITE,
    });
    ok(`${vp.tag} A: /flow/reply body as the contract; AI answer with its product card`);
    await shot(page, `${vp.tag}-A2-answer`);

    await typeAndSend(frame, 'How much per sheet?');
    await frame.locator('.msg.bot .bubble', { hasText: 'Happy to get you pricing.' }).waitFor();
    await frame.locator('#f-name').waitFor();
    assert.equal(await frame.locator('#f-message').inputValue(), 'Pricing request.');
    assert.equal((await frame.locator('#f-send').textContent()).trim(), 'Send request');
    assert.equal(await frame.locator('#c-input').count(), 0, 'the typing box gives way to the form');
    assert.equal(state.replyBodies[1].turns.length, 5);
    ok(`${vp.tag} A: pricing ask → lead-in + Quotation form, "Pricing request.", Send request`);
    await shot(page, `${vp.tag}-A3-pricing-form`);

    await frame.locator('#f-name').fill('Chris Test');
    await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
    await frame.locator('#f-send').click();
    await frame.locator('.msg.bot .bubble', { hasText: 'come back with pricing shortly' }).waitFor();
    const sent = state.submits[0];
    assert.equal(sent.flow_id, 14);
    assert.deepEqual(sent.flow_answers, [{ step_id: 'q', option_ids: ['ask'] }]);
    assert.equal(sent.page_path, '/');
    assert.equal(sent.ask_intent, 'quote');
    assert.equal(sent.message, 'Pricing request.');
    assert.equal('product_id' in sent, false);
    assert.equal('ask_surface' in sent, false);
    // The seed ("Ask a question") is not a turn: the server replays it from flow_answers.
    assert.deepEqual(sent.ask_turns.map((t) => t.from), ['ai', 'visitor', 'ai', 'visitor', 'ai']);
    assert.equal(sent.ask_turns[0].body, FIRST);
    assert.equal(sent.ask_turns[4].body, 'Happy to get you pricing. Leave your email and phone and our team will send it to you.');
    // The flow's question and answer, then the chat so far, stay above the form's message and the confirmation (the
    // server's replies carry only the confirmation).
    const thread = await frame.locator('#c-log .bubble').evaluateAll((els) => els.map((e) => e.textContent.trim()));
    const at = (t) => thread.findIndex((x) => x.startsWith(t));
    assert.ok(at(Q1) === 0 && at('Ask a question') === 1 && at(FIRST) === 2 && at('Do you have white oak') === 3 && at('Pricing request.') > at('Happy to get you pricing')
      && at('Thanks Chris.') === thread.length - 1, `thread order: ${JSON.stringify(thread)}`);
    assert.equal(await frame.locator('#c-log .fchip:not([disabled])').count(), 0, 'the answered question stays answered');
    assert.equal(await frame.locator('#c-log .fchip[aria-pressed="true"]', { hasText: 'Ask a question' }).count(), 1);
    ok(`${vp.tag} A: /submit = flow_id + flow_answers + page_path + ask_intent quote + ask_turns, no product; then the live chat`);
    await shot(page, `${vp.tag}-A4-after-submit`);
    await context.close();
  }

  // ---- B: a 429, then a hand-over ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `B-${vp.tag}`, replies: [{ status: 429, body: { message: 'Too Many Attempts.' } }, handover] });
    await startAndAsk(frame, state, page);
    await typeAndSend(frame, 'Can you beat a competitor quote?');
    await frame.locator('.composer .err', { hasText: "You're sending messages quickly" }).waitFor();
    assert.equal(await frame.locator('#c-input').inputValue(), 'Can you beat a competitor quote?');
    ok(`${vp.tag} B: 429 → busy line, the message back in the box`);
    await frame.locator('#c-send').click();
    await frame.locator('.msg.bot .bubble', { hasText: 'better answered by someone on our team' }).waitFor();
    assert.match(await frame.locator('.msg.bot .bubble', { hasText: 'better answered' }).textContent(), /first thing if we are closed\.$/);
    assert.equal(await frame.locator('#f-message').inputValue(), 'Can you beat a competitor quote?');
    assert.equal((await frame.locator('#f-send').textContent()).trim(), 'Send to a rep');
    ok(`${vp.tag} B: hand-over → askHandoverText (closed) + rep form with the question`);
    await shot(page, `${vp.tag}-B1-handover-form`);
    await frame.locator('#f-name').fill('Chris Test');
    await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
    await frame.locator('#f-send').click();
    await frame.locator('.msg.bot .bubble', { hasText: 'A representative has your question' }).waitFor();
    const sent = state.submits[0];
    assert.equal(sent.ask_intent, 'handover');
    assert.deepEqual(sent.ask_turns.map((t) => t.from), ['ai', 'visitor', 'ai']);
    // The question shows once (as the form's message), the hand-over line after it.
    assert.equal(await frame.locator('.msg.me .bubble', { hasText: 'Can you beat a competitor quote?' }).count(), 1);
    ok(`${vp.tag} B: /submit ask_intent handover; the question shows once`);
    await shot(page, `${vp.tag}-B2-after-submit`);
    await context.close();
  }

  // ---- C: 'after' is unchanged ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `C-${vp.tag}`, ask: 'after' });
    await frame.locator('#w-launcher').click();
    await frame.locator('.fchip', { hasText: 'Ask a question' }).click();
    await frame.locator('#f-name').waitFor();
    assert.equal(await frame.locator('#c-input').count(), 0);
    assert.equal(await frame.locator('#f-message').count(), 0, 'Ask after answers: no message box');
    assert.equal(state.replyBodies.length, 0);
    ok(`${vp.tag} C: Ask after answers still shows the form at the AI step`);
    await shot(page, `${vp.tag}-C1-after-form`);
    await context.close();
  }

  // ---- E: "Explore products" asks what products (Chris 29 Dec 2026), no product list ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `E-${vp.tag}`, replies: [answerOk('We carry 4 panel and shaker doors.')] });
    await frame.locator('#w-launcher').click();
    await frame.locator('.fchip', { hasText: 'Explore products' }).click();
    await frame.locator('.msg.bot .bubble', { hasText: 'What products are you interested in?' }).waitFor();
    await page.waitForTimeout(800);
    assert.equal(state.replyBodies.length, 0, 'nothing sent before the visitor types');
    assert.equal(await frame.locator('.pc-name').count(), 0, 'no product cards');
    assert.equal(await frame.locator('#f-name').count(), 0, 'no form');
    await shot(page, `${vp.tag}-E1-explore-question`);
    await typeAndSend(frame, 'Interior doors');
    await frame.locator('.msg.bot .bubble', { hasText: '4 panel and shaker' }).waitFor();
    assert.deepEqual(state.replyBodies[0].turns, [
      { from: 'visitor', body: 'Explore products' }, { from: 'ai', body: 'What products are you interested in?' }, { from: 'visitor', body: 'Interior doors' },
    ]);
    ok(`${vp.tag} E: Explore products → "What products are you interested in?", then the AI answers what they type`);
    await shot(page, `${vp.tag}-E2-answer`);
    await context.close();
  }

  // ---- D: the AI step first: it waits for the visitor ----
  {
    const { context, page, frame, state } = await openSite({ ...vp, label: `D-${vp.tag}`, aiFirst: true, replies: [answerOk('We are open until 6 today.')] });
    await frame.locator('#w-launcher').click();
    await frame.locator('#c-input').waitFor();
    await page.waitForTimeout(800);
    assert.equal(state.replyBodies.length, 0, 'nothing asked before the visitor types');
    assert.equal(await frame.locator('.bubble.typing').count(), 0);
    await typeAndSend(frame, 'When do you close?');
    await frame.locator('.msg.bot .bubble', { hasText: 'open until 6' }).waitFor();
    assert.deepEqual(state.replyBodies[0].turns, [{ from: 'visitor', body: 'When do you close?' }]);
    assert.deepEqual(state.replyBodies[0].flow_answers, []);
    ok(`${vp.tag} D: AI step first → waits for the visitor, then answers`);
    await shot(page, `${vp.tag}-D1-ai-first`);
    await context.close();
  }
}

await browser.close();
if (pageErrors.length) {
  console.error('PAGE ERRORS', pageErrors);
  process.exit(1);
}
console.log('ALL PASS; shots in', OUT);
