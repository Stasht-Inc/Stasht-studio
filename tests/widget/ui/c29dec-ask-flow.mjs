// Ask us flows (Chris, 29 Dec 2026, "From: Ask us button"): an Ask us… tap on a page with an Ask us flow runs that flow
// with the tapped product (Ask after answers, Only for pricing, Ask first, Never); with none for the page, Ask us…'s
// fixed conversation runs as before, and the launcher never starts an Ask us flow. At 1440 and 390.
//
//   node tests/widget/ui/c29dec-ask-flow.mjs        (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
//
// The loader, embed and core come from this checkout's public/; every API call is answered here. Nothing leaves this machine.
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C29DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c29dec-ask-flow';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://floors.widget.test';
const WIDGET = 'w_floorco123';
const BRAND = '#1F5742';
mkdirSync(OUT, { recursive: true });

const IMG = `${STUDIO}/apple-touch-icon.png`;
const PRODUCTS = {
  101: { id: 101, name: 'Rift White Oak 4″', url: `${SITE}/hardwood/rift-white-oak-4`, image: IMG, sku: 'HW-RWO-4', price: '$11.40', spec: '3/4 in · rift sawn', family: null },
  201: { id: 201, name: 'White Oak Plank 5″', url: `${SITE}/hardwood/white-oak-plank-5`, image: IMG, sku: 'HW-WOP-5', price: '$9.80', spec: '3/4 in · solid', family: 'white-oak-floor' },
  202: { id: 202, name: 'White Oak Engineered 7″', url: null, image: null, sku: 'HW-WOE-7', price: '$8.60', spec: '5/8 in · engineered', family: 'white-oak-floor' },
};
const cardOf = (p) => ({ id: p.id, name: p.name, url: p.url, image: p.image, sku: p.sku, price: p.price, spec: p.spec });
const productBody = (id) => {
  const p = PRODUCTS[id];
  const family = p.family ? Object.values(PRODUCTS).filter((x) => x.family === p.family) : [];
  const variants = family.length > 1 ? [p, ...family.filter((x) => x.id !== p.id)].map(cardOf) : [];
  return { success: true, data: { ...cardOf(p), variants } };
};

const baseConfig = (over = {}) => ({
  id: WIDGET, agent_name: 'Front Desk', callout_text: null, welcome_subtext: null,
  theme: { primary_color: BRAND, logo_url: null, bubble_position: 'bottom-right', ...(over.theme || {}) },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'email', label: 'Email', required: false }, { key: 'company', label: 'Business', required: false },
    { key: 'message', label: 'Message', required: true },
  ],
  shown_paths: ['/hardwood'], hide_paths: [], business_name: 'The Floor Company', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null,
  ask: { label: 'Ask us…', variant: 'button' },
  ...Object.fromEntries(Object.entries(over).filter(([k]) => k !== 'theme')),
});

const HOST_PAGE = (title) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><style>body{margin:0;font:16px system-ui;background:#fff;color:#14110E}header{padding:20px 24px;border-bottom:1px solid #E4DED6;font-weight:800;font-size:22px}
main{padding:28px 24px;max-width:900px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:18px}
.card{border:1px solid #E4DED6;border-radius:12px;padding:16px}.card h3{margin:0 0 6px}.card button{margin-top:10px;height:40px;padding:0 14px;border:1px solid #D6CFC5;border-radius:9px;background:#fff;font-weight:600}</style></head>
<body><header>The Floor Company</header><main><h1>${title}</h1><div class="grid">
${Object.values(PRODUCTS).map((p) => `<div class="card"><h3>${p.name}</h3><div>${p.price}</div><button type="button" class="ask" id="ask-${p.id}" data-id="${p.id}">Ask us…</button></div>`).join('')}
</div></main><script>document.addEventListener('click', function (e) {
  var b = e.target.closest('button.ask');
  if (b) window.StashtFrontDesk.ask({ id: Number(b.dataset.id), name: b.parentNode.querySelector('h3').textContent });
});</script><script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const now = () => new Date().toISOString();
let nextId = 900;
const msg = (over) => ({
  id: nextId++, from: 'team', body: '', sent_at: now(), attachments: [], sender: null, is_ai: false, auto_reply: false,
  campaign: null, products: [], event: null, ...over,
});

// The API's answer about a product (B): a quantity, an install or warranty question, or anything unknown → hand-over.
function replyFor(body) {
  const last = body.turns[body.turns.length - 1].body.toLowerCase();
  const name = PRODUCTS[body.product_id]?.name || '';
  if (/\d[\d,]*\s*(sq ft|sheets|boxes)/.test(last)) return { handover: true, reply: null, team_closed: true };
  if (/stock/.test(last)) return { handover: false, reply: `Yes — the ${name} is on the floor today, ready next morning.`, team_closed: true };
  return { handover: true, reply: null, team_closed: false };
}

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const checks = [];
const ok = (what) => { checks.push(what); console.log('PASS', what); };

// WidgetAskReply::splitAtRepeatedQuestion: the turns after the visitor's last turn when the form message repeats it.
const handoverAfter = (body) => {
  const same = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const turns = Array.isArray(body.ask_turns) ? body.ask_turns : [];
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].from === 'visitor') return same(turns[i].body) === same(body.message) ? turns.slice(i + 1).filter((t) => t.from === 'ai') : [];
  }
  return [];
};

async function openSite({ width, height, tag, config = baseConfig(), pagePath = '/hardwood', storage = null }) {
  const api = { submits: [], replies: [], flowReplies: [], posts: [], events: [], products: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', timezoneId: 'America/Toronto', locale: 'en-US', storageState: storage || undefined });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE(url.pathname === '/' ? 'Home' : 'Hardwood') });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: config });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
    const prod = p.match(new RegExp(`^/api/react/widgets/${WIDGET}/ask/products/(\\d+)$`));
    if (prod) {
      api.products.push(Number(prod[1]));
      return PRODUCTS[prod[1]] ? json(productBody(prod[1])) : json({ success: false }, 404);
    }
    if (p === `/api/react/widgets/${WIDGET}/ask/reply` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      api.replies.push(body);
      return json({ success: true, data: replyFor(body) });
    }
    if (p === `/api/react/widgets/${WIDGET}/flow/reply` && req.method() === 'POST') {
      api.flowReplies.push(JSON.parse(req.postData() || '{}'));
      return json({ success: true, data: { handover: false, intent: null, reply: 'The Rift White Oak suits a kitchen.', products: [], team_closed: false } });
    }
    if (p === `/api/react/widgets/${WIDGET}/ask-events`) { api.events.push(JSON.parse(req.postData() || '{}')); return route.fulfill({ status: 204, body: '' }); }
    if (p === `/api/react/widgets/${WIDGET}/submit` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      api.submits.push(body);
      const own = msg({ from: 'visitor', body: body.message || '' }); // saved first: the confirmation comes after it
      const first = String(body.name || '').split(' ')[0];
      const prodName = PRODUCTS[body.product_id]?.name;
      const replies = body.ask_intent === 'quote'
        ? [msg({ is_ai: true, body: `Thanks ${first}. The team at The Floor Company has your request for the ${prodName} and will come back with a price first thing. Anything else in the meantime?` })]
        : body.ask_intent === 'handover'
          // As the web API: the form message takes the repeated question's place, the AI's turns after it come back too.
          ? [...handoverAfter(body).map((t) => msg({ is_ai: true, body: t.body })), msg({ is_ai: true, body: `Thanks ${first}. A representative has your question about the ${prodName} and will be in touch first thing. Anything else in the meantime?` })]
          // The launcher path: the AI's keyword match with three cards, as today.
          : [msg({ is_ai: true, body: 'Here is what I would pull for that.', products: Object.values(PRODUCTS).map((x) => ({ title: x.name, url: `${SITE}/p/${x.id}`, image: null, sku: x.sku, spec: x.spec, price: x.price })) })];
      return json({ success: true, data: { conversation_token: `tok-${tag}`, message: own, replies } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages`) {
      if (req.method() === 'POST') {
        const fields = {};
        for (const m of (req.postData() || '').matchAll(/name="([^"]+)"\r\n\r\n([^\r]*)/g)) fields[m[1]] = m[2];
        api.posts.push(fields);
        const mine = msg({ from: 'visitor', body: fields.body || '' });
        return json({ success: true, data: { message: mine, replies: [msg({ is_ai: true, body: 'We deliver across the city every weekday.' })] } });
      }
      return json({ success: true, data: { messages: [], has_more: false } });
    }
    if (p === `/api/react/widgets/${WIDGET}/end`) return json({ success: true });
    const file = path.join(ROOT, 'public', p);
    const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.png') ? 'image/png' : 'text/html';
    try {
      return route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pageErrors.push(`${tag} console: ${m.text()}`); });
  await page.goto(`${SITE}${pagePath}`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  if ((config.theme?.launcher_style || 'circle') !== 'genie') await frame.locator('#w-launcher').waitFor();
  else await page.waitForTimeout(1200);
  return { context, page, frame, api };
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const texts = (loc) => loc.evaluateAll((els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
const isFocused = (loc) => loc.evaluate((el) => el === el.ownerDocument.activeElement);
const bubbles = (frame) => texts(frame.locator('#c-log .msg .bubble'));
const lastBubble = async (frame) => (await bubbles(frame)).at(-1);
const waitBubble = (frame, text) => frame.locator('#c-log .msg .bubble', { hasText: text }).last().waitFor();

async function send(frame, text) {
  await frame.locator('#c-input').fill(text);
  await frame.locator('#c-input').press('Enter');
}

async function fillContact(frame, { name, mobile = null, email = null }) {
  await frame.locator('#f-name').fill(name);
  if (email) {
    await frame.locator('label:has(#f-via-email)').click();
    await frame.locator('#f-email').fill(email);
  } else await frame.locator('#f-mobile').fill(mobile);
}

const ROOM = { id: 'q1', type: 'radio', prompt: 'What room is it for?', next: 'next', options: [
  { id: 'k', label: 'Kitchen', next: 'next' }, { id: 'b', label: 'Bath', next: 'next' }] };
const AI = { id: 'a1', type: 'ai', prompt: '', next: 'end', options: [] };
const askFlow = (ask, pages = ['/*']) => ({ id: 31, pages, ask_details: ask, steps: [ROOM, AI] });
const OPENER = 'I want to know more about Rift White Oak 4″.';

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  const T = vp.tag;

  // A. Ask after answers: the opener, the flow's question, then the form; /submit carries the flow and the product.
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-after`, config: baseConfig({ ask_flows: [askFlow('after')] }) });
    await page.click('#ask-101');
    await frame.locator('.panel .thread .bubble', { hasText: 'What room is it for?' }).waitFor();
    assert.deepEqual((await texts(frame.locator('.panel .thread .bubble'))).slice(0, 2), [OPENER, 'What room is it for?']);
    assert.equal(await frame.locator('.panel', { hasText: 'What are you inquiring about?' }).count(), 0, "not Ask us…'s fixed question");
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Kitchen' }).click();
    await frame.locator('#f-name').waitFor();
    await fillContact(frame, { name: 'Sam Lee', mobile: '4165550122' });
    await frame.locator('.panel button[type="submit"]').click();
    await page.waitForTimeout(500);
    const sent = api.submits.at(-1);
    assert.deepEqual([sent.flow_id, sent.product_id, sent.ask_surface, sent.page_path], [31, 101, 'site', '/hardwood']);
    assert.deepEqual(sent.flow_answers, [{ step_id: 'q1', option_ids: ['k'] }]);
    assert.equal(sent.ask_intent, undefined, 'never the fixed Ask us intent');
    ok(`${T} A: an Ask us tap runs the page's Ask us flow (after) and /submit carries flow + product`);
    await shot(page, `${T}-A-after`);
    await context.close();
  }

  // B. Only for pricing: the opener, the question, then the chat at the AI step; /flow/reply carries the product.
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-pricing`, config: baseConfig({ ask_flows: [askFlow('pricing')] }) });
    await page.click('#ask-101');
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Kitchen' }).click();
    await frame.locator('#c-input').fill('Is it good for a kitchen?');
    await frame.locator('#c-input').press('Enter');
    await frame.locator('#c-log .bubble', { hasText: 'suits a kitchen' }).waitFor();
    assert.equal(api.flowReplies.at(-1).product_id, 101);
    assert.equal(api.flowReplies.at(-1).flow_id, 31);
    ok(`${T} B: an Only for pricing Ask us flow chats at its AI step and /flow/reply carries the product`);
    await context.close();
  }

  // C. Ask first: the form opens with the opener in the message box.
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-first`, config: baseConfig({ ask_flows: [askFlow('first')] }) });
    await page.click('#ask-101');
    await frame.locator('#f-message').waitFor();
    assert.equal(await frame.locator('#f-message').inputValue(), OPENER);
    await fillContact(frame, { name: 'Sam Lee', mobile: '4165550122' });
    await frame.locator('.panel button[type="submit"]').click();
    await page.waitForTimeout(500);
    assert.deepEqual([api.submits.at(-1).flow_id, api.submits.at(-1).product_id, api.submits.at(-1).message], [31, 101, OPENER]);
    ok(`${T} C: Ask first opens the form with the opener; /submit carries flow + product`);
    await context.close();
  }

  // C3. Ask first keeps a message the visitor already typed in the launcher's form (S5); only an empty box gets the opener.
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-first-typed`, config: baseConfig({ ask_flows: [askFlow('first')] }) });
    await frame.locator('#w-launcher').click();
    await frame.locator('#f-message').fill('Do you deliver to Brampton?');
    await frame.locator('.panel button.close').first().click();
    await frame.locator('#f-message').waitFor({ state: 'hidden' });
    await page.waitForTimeout(400);
    await page.click('#ask-101');
    await frame.locator('#f-message').waitFor();
    assert.equal(await frame.locator('#f-message').inputValue(), 'Do you deliver to Brampton?', 'the typed message is kept');
    await fillContact(frame, { name: 'Sam Lee', mobile: '4165550122' });
    await frame.locator('.panel button[type="submit"]').click();
    await page.waitForTimeout(500);
    assert.deepEqual([api.submits.at(-1).flow_id, api.submits.at(-1).product_id, api.submits.at(-1).message], [31, 101, 'Do you deliver to Brampton?']);
    ok(`${T} C3: Ask first keeps a typed message; /submit still carries flow + product`);
    await context.close();
  }

  // C2. Never (fix/flow-no-contact-form): the opener, the question, no form at the AI step.
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-never`, config: baseConfig({ ask_flows: [askFlow('never')] }) });
    await page.click('#ask-101');
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Kitchen' }).click();
    await page.waitForTimeout(400);
    assert.equal(await frame.locator('#f-name').count(), 0, 'never: no contact form');
    ok(`${T} C2: a Never Ask us flow walks its questions with no contact form`);
    await context.close();
  }

  // E. A repeat tap on the SAME product (S1): the panel just opens again with the answers and typed text kept; a tap on
  // another product restarts the flow for it. genie (no launcher): the Ask us button is the normal way back in.
  {
    const SIZE = { id: 'q2', type: 'radio', prompt: 'How big is the room?', next: 'next', options: [
      { id: 's', label: 'Small', next: 'next' }, { id: 'l', label: 'Large', next: 'next' }] };
    const twoQ = { id: 31, pages: ['/*'], ask_details: 'after', steps: [ROOM, SIZE, AI] };
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-repeat`, config: baseConfig({ ask_flows: [twoQ], theme: { launcher_style: 'genie' } }) });
    await page.click('#ask-101');
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Kitchen' }).click();
    await frame.locator('.panel [data-flow-step] button', { hasText: 'Large' }).click();
    await frame.locator('#f-name').waitFor();
    await frame.locator('#f-name').fill('Sam Lee');
    await frame.locator('.panel button.close').first().click();
    await frame.locator('#f-name').waitFor({ state: 'hidden' });
    await page.waitForTimeout(3200); // the same product within 3 s is dropped as a repeat (askThrottle)
    await page.click('#ask-101');
    await frame.locator('#f-name').waitFor();
    assert.equal(await frame.locator('#f-name').inputValue(), 'Sam Lee', 'the typed name is kept');
    const kept = await frame.locator('.panel').innerText();
    assert.match(kept, /Front Desk\nKitchen\n[\s\S]*Front Desk\nLarge\n/, 'both answers are kept');
    assert.equal(kept.split(OPENER).length - 1, 1, 'the opener is not repeated');
    await shot(page, `${T}-E-repeat-same`);
    // Another product: the flow starts again for it.
    await frame.locator('.panel button.close').first().click();
    await frame.locator('#f-name').waitFor({ state: 'hidden' });
    await page.waitForTimeout(600);
    await page.click('#ask-201');
    await frame.locator('.panel .thread .bubble', { hasText: 'White Oak Plank' }).waitFor();
    const fresh = await frame.locator('.panel').innerText();
    assert.ok(!/Front Desk\nKitchen/.test(fresh), 'a different product restarts the flow');
    assert.equal(await frame.locator('#f-name').count(), 0, 'its first question waits, no form yet');
    ok(`${T} E: a repeat Ask us tap on the same product keeps the session; another product restarts it`);
    await context.close();
  }

  // D. No Ask us flow for this page: Ask us…'s fixed conversation, unchanged; and the launcher never runs an Ask us flow.
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-none`, config: baseConfig({ ask_flows: [askFlow('after', ['/other'])] }) });
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel').waitFor();
    assert.equal(await frame.locator('.panel', { hasText: 'What room is it for?' }).count(), 0, 'the launcher never starts an Ask us flow');
    await frame.locator('.panel .close, #w-close').first().click().catch(() => {});
    await page.click('#ask-101');
    await frame.locator('#c-log .bubble', { hasText: 'What are you inquiring about?' }).waitFor();
    ok(`${T} D: no Ask us flow on the page → the fixed Ask us conversation; the launcher ignores Ask us flows`);
    await context.close();
  }
}

await browser.close();
assert.deepEqual(pageErrors, []);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
