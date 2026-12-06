// Alvin live "Thinking" steps (handoff-20261114/alvin-thinking-contract.md) in the real app, every API mocked.
// The streamed answers come from a small local SSE server (route.continue → it), so events really arrive with delays:
//  - the "Thinking…" block replaces the typing dots: shimmer lines, then steps in order, the same id updates in place,
//    the seconds count up; the answer collapses it to "Thought for N sec ›" (toggle, aria-expanded)
//  - confirming a card shows "Working…" + steps in the card, then "Done in N sec ›" (not on the done bubble)
//  - a saved answer with meta.steps shows the line; an old one shows nothing
//  - a JSON answer to the streaming request (older API / validation) works as before
//  - a stream that ends without `result` → the generic error + the chat is read again (review #2 fix round):
//    the error, "Check again" and the person's draft / files stay until the re-read has an ANSWER after the question;
//    re-reads at ~3/9/21/30 s; the answer showing on a later re-read replaces the error (with "Thought for N sec");
//    the question is never sent again
//  - a malformed `result` (body null / not an object, status not an int) is an error, never a success
//  - a confirm whose stream drops: no endless "Working…"; the card's saved state (running → done) + the error
//  - 1280 and 390 screenshots; reduced motion stops the shimmer
// node tests/campaign-detail/ui/alvin-thinking.mjs  (CD_BASE = the dev server, CD_SHOTS = screenshots folder)
import { mkdirSync } from 'fs';
import http from 'http';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.CD_BASE || 'http://127.0.0.1:5198';
const OUT = process.env.CD_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/alvin-thinking-studio-shots';
mkdirSync(OUT, { recursive: true });

const MAIN = { id: 70, external_user_id: 707, name: 'Main Dealer', email: 'main@dealer.test', role: '2', status: 1, is_activated: true, profile_color: '#1D4ED8' };
const now = '2026-11-28T10:00:00Z';
const msg = (id, role, body, meta = {}) => ({ id, role, body, meta, created_at: now });
const cardB = { id: 'b1', type: 'create_campaign', title: 'Create a campaign', confirm_label: 'Create campaign',
  fields: [{ key: 'name', label: 'Name', type: 'text', value: 'Red Sofas', required: true }], credits: 2, credits_left: 28, status: 'proposed' };
const ASK_STEPS = [
  { label: 'Reading your question' },
  { label: 'Searching your products for “red sofas”', detail: ['2 found'] },
  { label: 'Preparing your card' },
];
const CONFIRM_STEPS = [{ label: 'Checking the details' }, { label: 'Creating the campaign' }, { label: 'Adding 2 products', detail: ['2 products'] }];

// ---------- the SSE server: scripted events with delays ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (name, data, crlf = false) => {
  const nl = crlf ? '\r\n' : '\n';
  return `event: ${name}${nl}data: ${JSON.stringify(data)}${nl}${nl}`;
};
let nextId = 300;
const scripts = {
  // A question that becomes a card: s2 comes back with its detail filled in (same id).
  async ask(res, body) {
    const q = msg(nextId++, 'user', body?.message ?? '');
    const a = msg(nextId++, 'assistant', 'I found 2 red sofas. Shall I make a campaign?', { action: { ...cardB, id: String(nextId) }, steps: ASK_STEPS, thought_ms: 5200 });
    res.write(`:${' '.repeat(2048)}\n\n`);
    await sleep(1600);
    // Split an event across chunks, with CRLF line ends.
    const s1 = ev('step', { id: 's1', label: 'Reading your question' }, true);
    res.write(s1.slice(0, 9)); await sleep(60); res.write(s1.slice(9, s1.length - 1)); await sleep(60); res.write(s1.slice(s1.length - 1));
    await sleep(1300);
    res.write(ev('step', { id: 's2', label: 'Searching your products for “red sofas”' }));
    await sleep(1300);
    res.write(': ping\n\n');
    res.write(ev('step', { id: 's2', label: 'Searching your products for “red sofas”', detail: ['2 found'] }));
    await sleep(1100);
    res.write(ev('step', { id: 's3', label: 'Preparing your card' }));
    await sleep(2500);
    res.write(ev('result', { status: 200, body: { success: true, data: { question: q, answer: a, questions_left_today: 29 } } }));
    res.end();
  },
  async confirm(res, body, id) {
    res.write(`:${' '.repeat(2048)}\n\n`);
    await sleep(900);
    res.write(ev('step', { id: 'c1', label: 'Checking the details' }));
    await sleep(1100);
    res.write(ev('step', { id: 'c2', label: 'Creating the campaign' }));
    await sleep(1000);
    res.write(ev('step', { id: 'c3', label: 'Adding 2 products', detail: ['2 products'] }));
    await sleep(1000);
    const card = msg(Number(id), 'assistant', 'I found 2 red sofas. Shall I make a campaign?', { action: { ...cardB, id: 'b1', status: 'done', result: { kind: 'campaign', id: 901, label: 'Open campaign' }, steps: CONFIRM_STEPS, thought_ms: 4100 }, steps: ASK_STEPS, thought_ms: 5200 });
    const done = msg(nextId++, 'assistant', 'Created Red Sofas with 2 products.', { steps: CONFIRM_STEPS, thought_ms: 4100 });
    res.write(ev('result', { status: 200, body: { success: true, data: { card, done } } }));
    res.end();
  },
  // The connection drops after one step (no result).
  async drop(res) {
    res.write(`:${' '.repeat(2048)}\n\n`);
    await sleep(700);
    res.write(ev('step', { id: 's1', label: 'Reading your question' }));
    await sleep(900);
    res.end();
  },
  // A `result` that isn't { status: int, body: object }: must not count as a success.
  async malformed(res) {
    res.write(ev('step', { id: 's1', label: 'Reading your question' }));
    await sleep(500);
    res.write(ev('result', { status: 200, body: null }));
    res.end();
  },
  async malformed2(res) {
    res.write(ev('step', { id: 's1', label: 'Reading your question' }));
    await sleep(500);
    res.write(ev('result', { status: 'ok', body: { success: true, data: {} } }));
    res.end();
  },
  // A confirm whose connection drops after two steps (no result).
  async confirmDrop(res) {
    res.write(`:${' '.repeat(2048)}\n\n`);
    await sleep(600);
    res.write(ev('step', { id: 'c1', label: 'Checking the details' }));
    await sleep(700);
    res.write(ev('step', { id: 'c2', label: 'Creating the campaign' }));
    await sleep(500);
    res.end();
  },
  // A daily-limit answer as a streamed result (status 429).
  async limit(res) {
    res.write(ev('step', { id: 's1', label: 'Reading your question' }));
    await sleep(500);
    res.write(ev('result', { status: 429, body: { success: false, code: 'daily_limit', message: "You've asked Alvin 30 questions today. Come back tomorrow." } }));
    res.end();
  },
};
const seen = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', async () => {
    const scenario = url.searchParams.get('scenario');
    let body = null;
    try { body = JSON.parse(raw); } catch { body = null; }
    seen.push({ scenario, accept: req.headers.accept, body });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    await scripts[scenario](res, body, url.searchParams.get('id'));
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const SSE = `http://127.0.0.1:${server.address().port}`;

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height, conversation = () => [], plan = [], confirmPlan = [], reducedMotion = 'no-preference' }) {
  // plan: what each POST /alvin/messages does, in order: 'ask' | 'drop' | 'limit' (SSE) | 'json' (plain JSON answer)
  const state = { sends: [], accepts: [], confirms: 0, conversationGets: 0 };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024, reducedMotion });
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('cd-seeded')) return;
    sessionStorage.setItem('cd-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'main-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_campaigns_view', 'storeels');
    localStorage.setItem(`stasht_alvin_intro_seen_${user.external_user_id}`, '1');
  }, [MAIN]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === SSE) return route.continue();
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
    if (p === '/memories' && m === 'GET') {
      return route.fulfill({ json: { status: 'success', data: { all_memories: { data: [], total: 0 }, latest_memories: [], sidebar: { categories: { items: [] }, labels: { items: [] } } } } });
    }
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [], create_actions: true } } });
    if (p === '/alvin/conversation') {
      state.conversationGets++;
      return route.fulfill({ json: { success: true, data: { messages: conversation(state.conversationGets), suggestions: ['How do I create a new campaign?'], questions_left_today: 30 } } });
    }
    if (p === '/alvin/messages' && m === 'POST') {
      state.sends.push(body);
      state.accepts.push(req.headers()['accept']);
      const what = plan[state.sends.length - 1] ?? 'ask';
      if (what === 'json') {
        const q = msg(nextId++, 'user', body.message);
        const a = msg(nextId++, 'assistant', 'Go to Campaigns and click Create a Campaign.');
        return route.fulfill({ json: { success: true, data: { question: q, answer: a, questions_left_today: 29 } } });
      }
      return route.continue({ url: `${SSE}/sse?scenario=${what}` });
    }
    const cm = /^\/alvin\/actions\/(\d+)\/confirm$/.exec(p);
    if (cm && m === 'POST') {
      state.confirms++;
      state.accepts.push(req.headers()['accept']);
      return route.continue({ url: `${SSE}/sse?scenario=${confirmPlan[state.confirms - 1] ?? 'confirm'}&id=${cm[1]}` });
    }
    if (p === '/products/status') return route.fulfill({ json: { success: true, data: { pilot: true, available: true, reason: null, can_create: true, counts: { total: 0, manual: 0, website: 0 }, default_currency: 'CAD' } } });
    if (p === '/products' && m === 'GET') return route.fulfill({ json: { success: true, data: { items: [], pagination: { current_page: 1, last_page: 1, total: 0, per_page: 24 } } } });
    if (p === '/product-categories') return route.fulfill({ json: { success: true, data: { categories: [], total: 0 } } });
    if (p === '/ai-credits/check') return route.fulfill({ json: { success: true, data: { has_sufficient_credits: true, total_available: 50 } } });
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}/memories`);
  await page.waitForTimeout(3000);
  await page.locator('[data-name="AlvinAIButton"]').filter({ visible: true }).first().click();
  await panel(page).waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(700);
  return { context, page, state };
}

const panel = (page) => page.locator('[data-name="AlvinAIPanel"]');
const thinking = (page) => panel(page).locator('[data-name="AlvinThinking"]');
const stepLabels = async (loc) => loc.locator('[data-name="AlvinThinkingSteps"] > li').evaluateAll((lis) => lis.map((li) => ({ text: li.innerText.replace(/\s+/g, ' ').trim(), state: li.dataset.stepState })));
const secs = async (page) => Number(((await thinking(page).locator('[data-name="AlvinThinkingSeconds"]').first().innerText().catch(() => '')) || '').replace(/\D/g, '') || 0);
const ask = async (page, text) => {
  await page.locator('#alvin-message').fill(text);
  await page.keyboard.press('Enter');
};

try {
  // ---------- 1280: ask → thinking → card → confirm → done ----------
  for (const [width, height] of [[1280, 900], [390, 844]]) {
    const tag = String(width);
    const { page, context, state } = await open({ width, height, plan: ['ask'] });
    await ask(page, 'Make a campaign with my red sofas');
    await thinking(page).first().waitFor({ state: 'visible', timeout: 5000 });
    expect(/Thinking…/.test(await thinking(page).innerText()), `${tag}: "Thinking…" block replaces the typing dots`);
    expect(await panel(page).locator('[aria-label="Alvin is typing"]').count() === 0, `${tag}: no typing dots`);
    expect(await thinking(page).locator('[data-name="AlvinThinkingShimmer"]').count() === 1, `${tag}: 2 shimmer lines before the first step`);
    expect(await thinking(page).locator('[data-name="AlvinThinkingSpinner"]').count() === 1, `${tag}: Alvin spinner`);
    const t1 = await secs(page);
    await page.screenshot({ path: `${OUT}/${tag}-1-thinking-shimmer.png` });
    await page.waitForTimeout(2300);
    const t2 = await secs(page);
    expect(t2 > t1 && t1 >= 1, `${tag}: the seconds count up (${t1} → ${t2})`);
    let steps = await stepLabels(thinking(page));
    expect(steps.length === 1 && steps[0].text === 'Reading your question' && steps[0].state === 'current', `${tag}: first step (split across chunks, CRLF) shows as current ${JSON.stringify(steps)}`);
    expect((await panel(page).locator('[role="status"]').allInnerTexts()).some((t) => t.includes('Reading your question')), `${tag}: the current step is in a role="status" region`);
    await page.waitForTimeout(1400);
    steps = await stepLabels(thinking(page));
    expect(steps.length === 2 && steps[0].state === 'done' && steps[1].state === 'current' && /red sofas/.test(steps[1].text), `${tag}: a new id adds a step, the earlier one is done ${JSON.stringify(steps)}`);
    await page.waitForTimeout(1300);
    steps = await stepLabels(thinking(page));
    expect(steps.length === 2 && /2 found/.test(steps[1].text), `${tag}: the same id updates the step in place (detail chip "2 found") ${JSON.stringify(steps)}`);
    await page.screenshot({ path: `${OUT}/${tag}-2-thinking-steps.png` });
    await page.waitForTimeout(1300);
    if (width === 1280) await thinking(page).screenshot({ path: `${OUT}/1280-thinking-block-closeup.png` });
    steps = await stepLabels(thinking(page));
    expect(steps.length === 3 && steps.map((s) => s.state).join() === 'done,done,current', `${tag}: three steps in order ${JSON.stringify(steps.map((s) => s.text))}`);

    // The answer: block collapses into "Thought for 5 sec ›" above the answer.
    await panel(page).locator('[data-name="AlvinActionCard"]').first().waitFor({ state: 'visible', timeout: 8000 });
    expect(await thinking(page).count() === 0, `${tag}: the Thinking block goes away when the answer arrives`);
    expect(state.accepts[0] === 'text/event-stream' && state.sends[0]?.cards === 2, `${tag}: POST /alvin/messages asks for text/event-stream, cards:2 (${state.accepts[0]})`);
    const line = panel(page).locator('[data-name="AlvinThoughtLine"] button').first();
    expect((await line.innerText()).trim() === 'Thought for 5 sec', `${tag}: "Thought for 5 sec" line (${await line.innerText()})`);
    expect(await line.getAttribute('aria-expanded') === 'false', `${tag}: collapsed by default (aria-expanded=false)`);
    await page.screenshot({ path: `${OUT}/${tag}-3-thought-for-collapsed.png` });
    await line.click();
    const opened = panel(page).locator('[data-name="AlvinThoughtLine"]').first();
    steps = await stepLabels(opened);
    expect(await line.getAttribute('aria-expanded') === 'true' && steps.length === 3 && steps.every((s) => s.state === 'done'), `${tag}: tap opens the steps (all done) ${JSON.stringify(steps.map((s) => s.text))}`);
    await page.screenshot({ path: `${OUT}/${tag}-4-thought-for-open.png` });
    await line.click();
    expect(await line.getAttribute('aria-expanded') === 'false' && (await stepLabels(opened)).length === 0, `${tag}: tap again closes them`);

    // Confirm: "Working…" in the card, then "Done in 4 sec ›".
    const card = panel(page).locator('[data-name="AlvinActionCard"]').first();
    await card.getByRole('button', { name: 'Create campaign' }).click();
    const working = card.locator('[data-name="AlvinCardWorking"]');
    await working.waitFor({ state: 'visible', timeout: 4000 });
    expect(/Working…/.test(await working.innerText()) && await card.getByRole('button', { name: 'Create campaign' }).count() === 0, `${tag}: confirming shows "Working…" in the card (buttons hidden)`);
    await page.waitForTimeout(2400);
    steps = await stepLabels(working);
    expect(steps.length >= 2 && steps[0].text === 'Checking the details', `${tag}: card steps stream in ${JSON.stringify(steps.map((s) => s.text))}`);
    await card.screenshot({ path: `${OUT}/${tag}-5-card-working.png` });
    await card.locator('[data-name="AlvinResultButton"]').waitFor({ state: 'visible', timeout: 8000 });
    expect(state.accepts.at(-1) === 'text/event-stream', `${tag}: confirm asks for text/event-stream`);
    const doneLine = card.locator('[data-name="AlvinThoughtLine"] button');
    expect((await doneLine.innerText().catch(() => '')).trim() === 'Done in 4 sec', `${tag}: done card shows "Done in 4 sec" (${await doneLine.innerText().catch(() => 'none')})`);
    await doneLine.click();
    expect((await stepLabels(card.locator('[data-name="AlvinThoughtLine"]'))).length === 3, `${tag}: "Done in" opens the confirm steps`);
    const lines = await panel(page).locator('[data-name="AlvinThoughtLine"]').count();
    expect(lines === 2, `${tag}: the done message has no second "Thought for" line (2 lines in all: answer + card) (${lines})`);
    await card.screenshot({ path: `${OUT}/${tag}-6-card-done-in.png` });
    await page.screenshot({ path: `${OUT}/${tag}-7-after-confirm.png` });
    if (width === 390) {
      const box = await panel(page).boundingBox();
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      const cardBox = await card.boundingBox();
      expect(box && box.width <= 390 && sw <= 390 && cardBox && cardBox.x + cardBox.width <= 390, `390: panel and card fit the screen (panel ${box?.width}, page ${sw}, card right ${cardBox && cardBox.x + cardBox.width})`);
    }
    await context.close();
  }

  // ---------- History: meta.steps shows the line, an old answer nothing ----------
  {
    const conv = () => [
      msg(1, 'user', 'How do I invite a team member?'),
      msg(2, 'assistant', 'Old answer without steps.'),
      msg(3, 'user', 'What is in Summer Sale?'),
      msg(4, 'assistant', 'Summer Sale has 12 photos.', { steps: [{ label: 'Opening Summer Sale', detail: ['12 photos'] }, { label: 'Working out the answer' }], thought_ms: 9400 }),
      msg(5, 'user', 'Make a campaign with my red sofas'),
      msg(6, 'assistant', 'I found 2 red sofas.', { steps: ASK_STEPS, thought_ms: 5200, action: { ...cardB, id: 'h1', status: 'done', result: { kind: 'campaign', id: 901, label: 'Open campaign' }, steps: CONFIRM_STEPS, thought_ms: 4100 } }),
      msg(7, 'assistant', 'Created Red Sofas with 2 products.', { steps: CONFIRM_STEPS, thought_ms: 4100 }),
    ];
    const { page, context } = await open({ width: 1280, height: 900, conversation: conv });
    const lines = panel(page).locator('[data-name="AlvinThoughtLine"]');
    const texts = (await lines.allInnerTexts()).map((t) => t.trim());
    expect(JSON.stringify(texts) === JSON.stringify(['Thought for 9 sec', 'Thought for 5 sec', 'Done in 4 sec']),
      `history: lines = answer 9 sec, card's ask 5 sec, card "Done in 4 sec" (from meta.action); none on the old answer or the done message ${JSON.stringify(texts)}`);
    await lines.first().locator('button').click();
    expect(/12 photos/.test(await lines.first().innerText()), 'history: opening it shows the saved steps + chips');
    await page.screenshot({ path: `${OUT}/1280-8-history-thought-line.png` });
    await context.close();
  }

  // ---------- JSON fallback, dropped stream, streamed 429 ----------
  {
    const { page, context, state } = await open({ width: 1280, height: 900, plan: ['json', 'drop', 'limit'] });
    await ask(page, 'How do I create a campaign?');
    await panel(page).getByText('Go to Campaigns and click Create a Campaign.').waitFor({ state: 'visible', timeout: 6000 });
    expect(state.accepts[0] === 'text/event-stream', 'json: the request asked for the stream');
    expect(await thinking(page).count() === 0 && await panel(page).locator('[data-name="AlvinThoughtLine"]').count() === 0, 'json: a plain JSON answer shows as today (no Thinking left, no line)');

    const before = state.conversationGets;
    await ask(page, 'And then?');
    await thinking(page).first().waitFor({ state: 'visible', timeout: 4000 });
    await panel(page).getByText("Sorry, I couldn't reach Alvin. Check your connection and try again.").waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(600);
    expect(await thinking(page).count() === 0, 'dropped: the Thinking block goes away');
    expect(state.conversationGets > before, `dropped: the chat is read again (GET /alvin/conversation ${before} → ${state.conversationGets})`);
    await page.screenshot({ path: `${OUT}/1280-9-dropped-stream-error.png` });

    await ask(page, 'One more?');
    await panel(page).getByText(/30 questions today/).waitFor({ state: 'visible', timeout: 6000 });
    expect(true, 'limit: a streamed 429 result shows the daily-limit message (same handling as a 429 response)');
    await context.close();
  }

  const ERR = "Sorry, I couldn't reach Alvin. Check your connection and try again.";
  const checkAgain = (page) => panel(page).locator('[data-name="AlvinCheckAgain"]');
  const bubbles = (page) => panel(page).locator('.bg-\\[\\#f4f3ff\\]').allInnerTexts();

  // ---------- Dropped stream: the answer shows up on the 2nd timed re-check ----------
  {
    const Q = 'Which campaign got the most views?';
    const savedQ = msg(501, 'user', Q);
    const savedA = msg(502, 'assistant', 'Summer Sale had the most views (1,204).', { steps: [{ label: 'Reading your question' }, { label: 'Looking at your campaign views', detail: ['14 campaigns'] }], thought_ms: 7400 });
    // GET 1 = first load; 2 = straight after the drop; 3 = +3 s; 4 = +6 s (the answer is saved by then)
    const conv = (n) => (n <= 1 ? [] : n <= 3 ? [savedQ] : [savedQ, savedA]);
    const { page, context, state } = await open({ width: 1280, height: 900, plan: ['drop'], conversation: conv });
    await ask(page, Q);
    await panel(page).getByText(ERR).waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(800);
    expect(state.conversationGets === 2, `recover: the chat is read again at once (${state.conversationGets} GETs)`);
    expect(await panel(page).getByText(ERR).count() === 1, 'recover: the question is saved but not answered yet → the error note stays');
    expect(await checkAgain(page).count() === 1, 'recover: the error note has "Check again"');
    expect(await page.locator('#alvin-message').inputValue() === Q, 'recover: the question is back in the box');
    await page.screenshot({ path: `${OUT}/1280-10-dropped-check-again.png` });
    await page.waitForTimeout(3200);
    expect(state.conversationGets === 3 && await panel(page).getByText(ERR).count() === 1, `recover: re-checked after ~3 s, still no answer → error stays (${state.conversationGets})`);
    await panel(page).getByText('Summer Sale had the most views (1,204).').waitFor({ state: 'visible', timeout: 9000 });
    await page.waitForTimeout(400);
    expect(state.conversationGets === 4, `recover: the answer came on the 2nd timed re-check (GET ${state.conversationGets})`);
    expect(await panel(page).getByText(ERR).count() === 0 && await checkAgain(page).count() === 0, 'recover: the answer replaces the error note and "Check again"');
    const line = panel(page).locator('[data-name="AlvinThoughtLine"] button');
    expect((await line.innerText().catch(() => '')).trim() === 'Thought for 7 sec', `recover: the answer has its "Thought for 7 sec" line (${await line.innerText().catch(() => 'none')})`);
    expect(await page.locator('#alvin-message').inputValue() === '', 'recover: the box is emptied again (the question was answered)');
    expect(await panel(page).getByText(Q).count() === 1, 'recover: the question shows once');
    await page.waitForTimeout(3500);
    expect(state.sends.length === 1 && state.conversationGets === 4, `recover: never sent again, re-checks stop (${state.sends.length} sends, ${state.conversationGets} GETs)`);
    await page.screenshot({ path: `${OUT}/1280-11-dropped-recovered.png` });
    await context.close();
  }

  // ---------- Dropped stream: the answer never shows up ----------
  {
    const Q = 'Draft a newsletter about the sale';
    const savedQ = msg(511, 'user', Q);
    const conv = (n) => (n <= 1 ? [] : [savedQ]);
    const { page, context, state } = await open({ width: 1280, height: 900, plan: ['drop'], conversation: conv });
    await page.locator('#alvin-files').setInputFiles({ name: 'sale.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await panel(page).locator('[aria-label="Files to send"] > *').first().waitFor({ state: 'visible', timeout: 4000 });
    await ask(page, Q);
    await panel(page).getByText(ERR).waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(31500);
    expect(state.conversationGets === 6, `never: re-read at once + 4 timed re-checks, then it stops (${state.conversationGets} GETs, expected 6)`);
    expect(await panel(page).getByText(ERR).count() === 1 && await checkAgain(page).count() === 1, 'never: the error note and "Check again" stay');
    expect(await page.locator('#alvin-message').inputValue() === Q, 'never: the draft is kept');
    expect(await panel(page).locator('[aria-label="Files to send"] > *').count() === 1, 'never: the attached file is kept');
    await checkAgain(page).click();
    await page.waitForTimeout(800);
    expect(state.conversationGets === 7 && await panel(page).getByText(ERR).count() === 1 && await checkAgain(page).count() === 1, `never: "Check again" reads once more; still nothing → note stays (${state.conversationGets})`);
    expect(state.sends.length === 1, `never: the question is never sent again (${state.sends.length})`);
    await page.screenshot({ path: `${OUT}/1280-12-dropped-never-answered.png` });
    await context.close();
  }

  // ---------- Malformed result: an error, not a success ----------
  {
    const { page, context, state } = await open({ width: 1280, height: 900, plan: ['malformed', 'malformed2'] });
    await ask(page, 'Null body?');
    await panel(page).getByText(ERR).waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(500);
    let texts = await bubbles(page);
    expect(!texts.some((t) => t.trim() === ''), `malformed: {status:200, body:null} → the error note, no blank answer bubble ${JSON.stringify(texts)}`);
    const userTexts = await panel(page).locator('.bg-\\[\\#6c60ff\\].rounded-tr-\\[4\\.75px\\]').allInnerTexts();
    expect(userTexts.some((t) => t.trim() === 'Null body?'), `malformed: the question stays on screen ${JSON.stringify(userTexts)}`);
    await ask(page, 'String status?');
    await page.waitForTimeout(1800);
    texts = await bubbles(page);
    expect(texts.filter((t) => t.includes(ERR)).length === 2 && !texts.some((t) => t.trim() === ''), `malformed: {status:"ok"} → an error too ${JSON.stringify(texts)}`);
    expect(state.sends.length === 2, 'malformed: nothing re-sent');
    await context.close();
  }

  // ---------- Confirm stream drops: no endless "Working…"; the card's saved state + the error ----------
  {
    const proposed = msg(521, 'assistant', 'I found 2 red sofas. Shall I make a campaign?', { action: { ...cardB, id: 'r1' } });
    const running = { ...proposed, meta: { action: { ...cardB, id: 'r1', status: 'running' } } };
    const done = { ...proposed, meta: { action: { ...cardB, id: 'r1', status: 'done', result: { kind: 'campaign', id: 902, label: 'Open campaign' }, steps: CONFIRM_STEPS, thought_ms: 6100 } } };
    const doneMsg = msg(522, 'assistant', 'Created Red Sofas with 2 products.', { steps: CONFIRM_STEPS, thought_ms: 6100 });
    let dropped = 0;
    const conv = (n) => (dropped === 0 ? [proposed] : n - dropped < 2 ? [running] : [done, doneMsg]);
    const { page, context, state } = await open({ width: 1280, height: 900, conversation: conv, confirmPlan: ['confirmDrop'] });
    const card = panel(page).locator('[data-name="AlvinActionCard"]').first();
    await card.getByRole('button', { name: 'Create campaign' }).click();
    await card.locator('[data-name="AlvinCardWorking"]').waitFor({ state: 'visible', timeout: 4000 });
    dropped = state.conversationGets;
    await card.getByText(ERR).waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(500);
    expect(await card.locator('[data-name="AlvinCardWorking"]').count() === 0, 'card drop: the "Working…" steps stop');
    expect(/Working…/.test(await card.locator('span.rounded-full').first().innerText()) && await card.getByText('Alvin is still working on this.').count() === 1, 'card drop: the saved state (running) shows, with its "Check again"');
    expect(await card.getByText(ERR).count() === 1, 'card drop: today\'s error shows under it');
    await card.screenshot({ path: `${OUT}/1280-13-card-dropped-running.png` });
    await card.locator('[data-name="AlvinResultButton"]').waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(300);
    expect(await card.getByText(ERR).count() === 0, 'card drop: once the re-read shows it done, the error goes');
    expect((await card.locator('[data-name="AlvinThoughtLine"] button').innerText().catch(() => '')).trim() === 'Done in 6 sec', 'card drop: "Done in 6 sec" from the saved card');
    const gets = state.conversationGets;
    await page.waitForTimeout(3500);
    expect(state.confirms === 1 && state.conversationGets === gets, `card drop: never confirmed again, re-checks stop (${state.confirms} confirms, GETs ${gets} → ${state.conversationGets})`);
    await card.screenshot({ path: `${OUT}/1280-14-card-dropped-done.png` });
    await context.close();
  }

  // ---------- Reduced motion: no shimmer, no spin ----------
  {
    const { page, context } = await open({ width: 1280, height: 900, plan: ['ask'], reducedMotion: 'reduce' });
    await ask(page, 'Make a campaign with my red sofas');
    await thinking(page).first().waitFor({ state: 'visible', timeout: 5000 });
    const anim = await thinking(page).evaluate((el) => ({
      bar: getComputedStyle(el.querySelector('.alvin-shimmer-bar')).animationName,
      spin: getComputedStyle(el.querySelector('[data-name="AlvinThinkingSpinner"]')).animationName,
    }));
    expect(anim.bar === 'none' && anim.spin === 'none', `reduced motion: shimmer and spinner don't move (${JSON.stringify(anim)})`);
    await panel(page).locator('[data-name="AlvinActionCard"]').first().waitFor({ state: 'visible', timeout: 10000 });
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

const relevant = pageErrors.filter((e) => !/ResizeObserver/.test(e));
if (relevant.length) console.log('page errors:', relevant.slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nall Alvin thinking checks passed');
process.exit(failures.length ? 1 : 0);
