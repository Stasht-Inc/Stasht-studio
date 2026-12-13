// Ask us… as a conversation (Chris, 12 Dec 2026, "Front Desk — conversation flow update"): every acceptance criterion in
// his doc, plus "the launcher path is unchanged", "a running chat is unchanged", Genie, and "an unfinished conversation is
// not kept over a reload", at 1440 and 390.
//
//   node tests/widget/ui/c12dec-ask-conversation.mjs
//
// The loader, embed and core come from this checkout's public/; every API call (config, team, ask/products with
// variants, ask/reply answer + hand-over, /submit, /messages) is answered here. Nothing leaves this machine.
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C12DEC_ASK_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/ask-conv-shots';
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
  const api = { submits: [], replies: [], posts: [], events: [], products: [] };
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

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  const T = vp.tag;

  // --- A. Quotation, a product with no variants ----------------------------------------------------------------------
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-quote` });
    await page.click('#ask-101');
    await frame.locator('.panel #c-log').waitFor();
    assert.equal(await frame.locator('.panel .intake').count(), 0, 'no form when the conversation opens');
    assert.deepEqual(await bubbles(frame), ['I want to know more about Rift White Oak 4″.']);
    assert.equal(await frame.locator('#c-log .msg.me .bubble').count(), 1);
    ok(`${T} AC1: Ask us… opens the conversation, not the form, the product title as the visitor's first message`);

    await waitBubble(frame, 'Happy to help. What are you inquiring about?');
    const aiMsg = frame.locator('#c-log .msg.bot', { hasText: 'Happy to help' });
    const order = await aiMsg.evaluate((el) => [...el.children].map((c) => c.className || c.tagName));
    assert.deepEqual(order.slice(-3), ['bubble', 'ichoice', 'meta'], `pills inside the AI message, above its tag: ${order}`);
    assert.equal((await aiMsg.locator('.meta .ai-tag').textContent()).trim(), 'AI');
    assert.equal(await aiMsg.locator('fieldset.ichoice > legend.sr').textContent(), 'What are you inquiring about?');
    const radios = aiMsg.locator('.ichoice input[type="radio"]');
    assert.equal(await radios.count(), 2);
    assert.deepEqual(await texts(aiMsg.locator('.ichoice span')), ['General question', 'Quotation']);
    const look = await aiMsg.evaluate((el) => {
      const pill = getComputedStyle(el.querySelector('.ichoice span'));
      const bubble = getComputedStyle(el.querySelector('.bubble'));
      const r = el.querySelector('.ichoice span').getBoundingClientRect();
      return { h: r.height, radius: parseFloat(pill.borderTopLeftRadius), color: pill.color, bg: pill.backgroundColor, border: pill.borderTopColor, bubbleBorder: bubble.borderTopColor, bw: pill.borderTopWidth };
    });
    assert.equal(Math.round(look.h), 34, `34px tall (${look.h})`);
    assert.ok(look.radius >= 17, 'fully rounded');
    assert.equal(look.color, 'rgb(31, 87, 66)', 'brand-coloured text');
    assert.equal(look.bg, 'rgb(255, 255, 255)', 'on white');
    assert.equal(look.border, look.bubbleBorder, 'border in the AI-bubble border tone');
    assert.equal(look.bw, '1px');
    ok(`${T} AC2: the assistant asks what they are inquiring about, General question / Quotation as radio pills (34px, rounded, brand on white, AI-bubble border) inside that message above the AI tag, with a hidden legend`);
    await shot(page, `${T}-01-intent`);

    await aiMsg.locator('label', { hasText: 'Quotation' }).click();
    assert.deepEqual(await radios.evaluateAll((els) => els.map((e) => e.disabled)), [true, true], 'both locked');
    const after = await aiMsg.evaluate((el) => [...el.querySelectorAll('.ichoice span')].map((s) => ({ bg: getComputedStyle(s).backgroundColor, op: getComputedStyle(s).opacity })));
    assert.equal(after[1].bg, 'rgb(31, 87, 66)', 'the chosen pill fills with the brand colour');
    assert.equal(after[0].op, '0.45', 'the other dims to 45%');
    assert.equal(await lastBubble(frame), 'Quotation', 'echoed as the visitor');
    assert.equal(await frame.locator('#c-log .msg.me').last().locator('.bubble').textContent(), 'Quotation');
    ok(`${T} AC3: choosing locks both pills, dims the other, echoes the choice as a visitor message`);
    await shot(page, `${T}-02-chosen`);

    await waitBubble(frame, 'I can get a quote over to you. I just need a few details and the team will price it up.');
    await frame.locator('.askform .intake').waitFor();
    assert.equal(await frame.locator('#c-input').count(), 0, 'composer hidden while the form is open');
    const geo = await frame.locator('.panel').evaluate((panel) => {
      const log = panel.querySelector('#c-log').getBoundingClientRect();
      const form = panel.querySelector('.askform').getBoundingClientRect();
      const lead = [...panel.querySelectorAll('#c-log .msg')].at(-1).getBoundingClientRect();
      return { logH: log.height, logBottom: log.bottom, formTop: form.top, leadVisible: lead.bottom <= log.bottom + 1 && lead.top >= log.top - 1, order: [...panel.children].map((c) => c.className || c.id) };
    });
    assert.ok(geo.logH >= 140, `the thread stays visible above it (${geo.logH}px)`);
    assert.ok(geo.logBottom <= geo.formTop + 1, 'thread above the form');
    assert.ok(geo.leadVisible, 'the lead-in is in view');
    assert.equal(await frame.locator('#f-message').inputValue(), 'Quote request — Rift White Oak 4″.');
    assert.equal(await frame.locator('#f-message').getAttribute('placeholder'), 'How many, and when do you need it?');
    assert.equal((await frame.locator('#f-send').textContent()).trim(), 'Send request');
    assert.ok(await isFocused(frame.locator('#f-name')), 'focus on Name');
    assert.equal(await frame.locator('.askform .seg input[type="radio"]').count(), 2, 'the channel toggle comes along');
    assert.equal(await frame.locator('.askform #f-mobile-cc').count(), 1, 'and the country code');
    assert.equal(await frame.locator('.askform #f-attach').count(), 1, 'and the paperclip');
    assert.equal(await frame.locator('.askform .intro, .askform .prompt').count(), 0, 'no welcome bubble inside the thread: the lead-in says it');
    assert.equal(await frame.locator('.askform .intake > *').first().evaluate((el) => el.id || el.className), 'sr', 'the form starts with Name');
    const formLook = await frame.locator('.askform').evaluate((el) => ({ bt: getComputedStyle(el).borderTopWidth, bg: getComputedStyle(el).backgroundColor }));
    assert.deepEqual(formLook, { bt: '1px', bg: 'rgb(248, 250, 249)' }, 'hairline top border, the thread background');
    ok(`${T} AC9: Quotation opens the same form with quote wording (prefill, placeholder) and Send request; focus on Name`);
    ok(`${T} AC10 (quote): the thread stays visible above the form and the composer is hidden`);
    await shot(page, `${T}-03-quote-form`);

    await frame.locator('#f-send').click();
    assert.equal((await frame.locator('#f-name-err').textContent()).trim(), 'Enter your name');
    assert.equal((await frame.locator('#f-mobile-err').textContent()).trim(), 'Enter a mobile number we can reply to');
    assert.ok(await isFocused(frame.locator('#f-name')), 'focus to the first error');
    assert.equal(api.submits.length, 0);
    await shot(page, `${T}-04-quote-errors`);
    await fillContact(frame, { name: 'Jordan Lee', mobile: '4165550148' });
    await frame.locator('#f-message').fill('Quote request — Rift White Oak 4″. 40 boxes by Friday.');
    await frame.locator('#f-send').click();
    await waitBubble(frame, 'Thanks Jordan.');
    const sub = api.submits[0];
    assert.equal(sub.ask_intent, 'quote');
    assert.equal(sub.product_id, 101);
    assert.equal(sub.ask_surface, 'site');
    assert.equal(sub.name, 'Jordan Lee');
    assert.equal(sub.message, 'Quote request — Rift White Oak 4″. 40 boxes by Friday.');
    assert.deepEqual(sub.ask_turns, [
      { from: 'visitor', body: 'I want to know more about Rift White Oak 4″.' },
      { from: 'ai', body: 'Happy to help. What are you inquiring about?' },
      { from: 'visitor', body: 'Quotation' },
      { from: 'ai', body: 'I can get a quote over to you. I just need a few details and the team will price it up.' },
    ]);
    assert.equal(await frame.locator('.askform').count(), 0, 'the form folds away');
    await frame.locator('#c-input').waitFor();
    const thread = await bubbles(frame);
    assert.equal(thread[0], 'I want to know more about Rift White Oak 4″.', 'the conversation so far stays');
    assert.equal(thread.at(-1), 'Thanks Jordan. The team at The Floor Company has your request for the Rift White Oak 4″ and will come back with a price first thing. Anything else in the meantime?');
    assert.ok(await frame.locator('#c-log .ichoice.done').count() === 1, 'the choice stays as a record');
    ok(`${T} AC11 (quote): validates as before, folds the form away, restores the composer, confirms by first name and product; /submit carried ask_intent=quote + ask_turns`);
    await shot(page, `${T}-05-quote-sent`);

    await send(frame, 'Do you deliver?');
    await waitBubble(frame, 'We deliver across the city every weekday.');
    assert.equal(api.posts.at(-1).body, 'Do you deliver?');
    ok(`${T} AC12: the conversation continues after a submission (normal chat)`);
    await shot(page, `${T}-06-after`);
    await context.close();
  }

  // --- B. General question with variants, answers, a card tap, a hand-over ----------------------------------------------
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-general` });
    await page.click('#ask-201');
    await frame.locator('#c-log .ichoice').waitFor();
    await frame.locator('#c-log .ichoice label', { hasText: 'General question' }).click();
    await waitBubble(frame, 'What would you like to know about the White Oak Plank 5″? We keep it in 2 forms — tap another if it suits better.');
    const cardsMsg = frame.locator('#c-log .msg.bot', { hasText: 'We keep it in 2 forms' });
    assert.deepEqual(await texts(cardsMsg.locator('.pc.pick .pc-name')), ['White Oak Plank 5″', 'White Oak Engineered 7″'], 'chosen first');
    assert.equal(await cardsMsg.locator('.pc.pick > button.pc-choose').count(), 2, 'each card is a button');
    assert.equal(await cardsMsg.locator('.pc.pick a.pc-view').count(), 1, 'View only where there is a page');
    assert.equal(await cardsMsg.locator('a.pc-view').getAttribute('href'), `${SITE}/hardwood/white-oak-plank-5`);
    assert.equal((await cardsMsg.locator('a.pc-view').textContent()).trim(), 'View');
    await frame.locator('#c-input').waitFor();
    assert.ok(await isFocused(frame.locator('#c-input')), 'focus in the composer');
    ok(`${T} AC4: General question shows the chosen product's card and asks the open question; the composer is available (focused)`);
    ok(`${T} AC5 (variants): the family, chosen one first, and the reply says how many forms; cards are buttons with a separate View link`);
    await shot(page, `${T}-07-general-variants`);

    await send(frame, 'Is it in stock?');
    await waitBubble(frame, 'Yes — the White Oak Plank 5″ is on the floor today, ready next morning.');
    assert.equal(api.replies.length, 1);
    assert.equal(api.replies[0].product_id, 201);
    assert.deepEqual(api.replies[0].turns.at(-1), { from: 'visitor', body: 'Is it in stock?' });
    assert.equal(api.replies[0].host_origin, SITE);
    assert.equal(await frame.locator('.askform').count(), 0, 'no form for an answer');
    ok(`${T} AC7: a general question gets a real answer about the chosen product, with no form`);

    await cardsMsg.locator('.pc.pick button.pc-choose', { hasText: 'White Oak Engineered 7″' }).click();
    assert.equal(await lastBubble(frame), 'Tell me about the White Oak Engineered 7″.');
    await waitBubble(frame, 'What would you like to know about the White Oak Engineered 7″ — stock, sizes, lead time or price?');
    await send(frame, 'Is it in stock?');
    await waitBubble(frame, 'Yes — the White Oak Engineered 7″ is on the floor today');
    assert.equal(api.replies.at(-1).product_id, 202, 'later answers are about the tapped product');
    ok(`${T} AC6: tapping a card chooses that product, and later answers are about it`);
    await shot(page, `${T}-08-card-chosen`);

    await send(frame, 'I need 1,200 sq ft for a basement');
    await waitBubble(frame, 'That one is better answered by someone on our team. Leave your details and a representative will come back to you — first thing if we are closed.');
    await frame.locator('.askform .intake').waitFor();
    assert.equal(await frame.locator('#f-message').inputValue(), 'I need 1,200 sq ft for a basement', 'their question, verbatim');
    assert.equal(await frame.locator('#f-message').getAttribute('placeholder'), 'Anything else that would help?');
    assert.equal((await frame.locator('#f-send').textContent()).trim(), 'Send to a rep');
    assert.equal(await frame.locator('.askform .prompt').count(), 0, 'no welcome bubble in the hand-over form');
    assert.equal(await frame.locator('#c-input').count(), 0, 'composer hidden');
    assert.ok(await isFocused(frame.locator('#f-name')), 'focus on Name');
    const logH = await frame.locator('#c-log').evaluate((el) => el.getBoundingClientRect().height);
    assert.ok(logH >= 140, `thread visible above the form (${logH})`);
    ok(`${T} AC8 (quantity): a question with a quantity opens the hand-over form instead of guessing`);
    ok(`${T} AC10 (hand-over): the thread stays visible above the form and the composer is hidden`);
    await shot(page, `${T}-09-handover-form`);

    await fillContact(frame, { name: 'Sam Rivera', email: 'sam@example.com' });
    await frame.locator('#f-send').click();
    await waitBubble(frame, 'Thanks Sam.');
    const sub = api.submits[0];
    assert.equal(sub.ask_intent, 'handover');
    assert.equal(sub.product_id, 202, 'the product chosen by the card');
    assert.equal(sub.email, 'sam@example.com');
    assert.equal(sub.mobile, undefined, 'only the chosen channel');
    assert.equal(sub.message, 'I need 1,200 sq ft for a basement');
    assert.ok(sub.ask_turns.some((t) => t.from === 'visitor' && t.body === 'General question'), 'the choice echo is a turn');
    assert.ok(sub.ask_turns.some((t) => t.from === 'ai' && t.body.startsWith('Yes — the White Oak Plank 5″')), 'the answers are turns');
    assert.deepEqual(sub.ask_turns.at(-1), { from: 'ai', body: 'That one is better answered by someone on our team. Leave your details and a representative will come back to you — first thing if we are closed.' });
    assert.ok(sub.ask_turns.length <= 20 && sub.ask_turns.every((t) => t.body.length <= 1000));
    await frame.locator('#c-input').waitFor();
    assert.equal(await lastBubble(frame), 'Thanks Sam. A representative has your question about the White Oak Engineered 7″ and will be in touch first thing. Anything else in the meantime?');
    assert.equal((await bubbles(frame)).filter((b) => b === 'I need 1,200 sq ft for a basement').length, 1, 'the question shows once, as the form message (as the server saves it)');
    {
      const all = await bubbles(frame);
      const q = all.indexOf('I need 1,200 sq ft for a basement');
      const h = all.findIndex((b) => b.startsWith('That one is better answered by someone on our team.'));
      assert.ok(q >= 0 && h > q && all.filter((b) => b.startsWith('That one is better answered')).length === 1, `the question stays before the hand-over, once each: ${JSON.stringify(all.slice(-4))}`);
    }
    ok(`${T} AC11 (hand-over): the Email channel, validation, fold away, composer back, confirmation by first name and product; /submit carried ask_intent=handover`);
    await shot(page, `${T}-10-handover-sent`);

    // In the chat it became, a card still works: the opener goes into the chat with that product (a running chat's Ask us).
    await frame.locator('#c-log .pc.pick button.pc-choose', { hasText: 'White Oak Plank 5″' }).click();
    await waitBubble(frame, 'I want to know more about White Oak Plank 5″.');
    assert.equal(api.posts.at(-1).product_id, '201');
    ok(`${T}: after the form went out a card sends its opener into the chat with its product`);
    await context.close();
  }

  // --- C. No variants: one card; keyboard choice; a question it cannot place -------------------------------------------
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-single` });
    await page.click('#ask-101');
    await frame.locator('#c-log .ichoice').waitFor();
    await frame.locator('#c-log .ichoice input').first().focus();
    await frame.locator('#c-log .ichoice input').first().press('Space');
    assert.equal(await lastBubble(frame), 'General question', 'the radios work from the keyboard');
    await waitBubble(frame, 'What would you like to know about the Rift White Oak 4″?');
    const msgCards = frame.locator('#c-log .msg.bot', { hasText: 'What would you like to know about the Rift White Oak 4″?' }).locator('.pc.pick');
    assert.equal(await msgCards.count(), 1, 'exactly one card');
    assert.ok(!(await lastBubble(frame)).includes('forms'), 'no forms note');
    ok(`${T} AC5 (no variants): exactly one card, no forms note; radios keyboard-operable`);
    await send(frame, 'Can you match my existing floor?');
    await waitBubble(frame, 'That one is better answered by someone on our team. Leave your details and a representative will come back to you.');
    assert.ok(!(await lastBubble(frame)).includes('first thing'), 'open: no "first thing" clause');
    await frame.locator('.askform .intake').waitFor();
    ok(`${T} AC8 (cannot place): a question it cannot place hands over (no "if we are closed" when the team is open)`);
    await shot(page, `${T}-11-single-handover`);

    // Not kept over a reload: the launcher then opens the intake form as before.
    await page.reload();
    await frame.locator('#w-launcher').waitFor();
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel .scroll .intake').waitFor();
    assert.equal(await frame.locator('#c-log').count(), 0);
    ok(`${T}: an unfinished Ask us… conversation is not kept over a reload (fresh intake form)`);
    assert.equal(api.submits.length, 0);
    await context.close();
  }

  // --- D. Callout per page: unset = home only; the launcher always shows -----------------------------------------------
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-callout` });
    await page.waitForTimeout(6200);
    assert.equal(await frame.locator('.callout').count(), 0, 'no callout on an interior page');
    assert.ok(await frame.locator('#w-launcher').isVisible(), 'launcher shows');
    await shot(page, `${T}-12-interior-no-callout`);
    await page.goto(`${SITE}/`);
    await frame.locator('#w-launcher').waitFor();
    await frame.locator('.callout').waitFor({ timeout: 8000 });
    ok(`${T} AC13: a page with the callout suppressed (unset = home only) shows the launcher only, no callout on a timer; the home page keeps it`);
    await shot(page, `${T}-13-home-callout`);
    await context.close();
  }

  // --- E + F. The launcher path unchanged, then a running chat unchanged -----------------------------------------------
  {
    const { context, page, frame, api } = await openSite({ ...vp, tag: `${T}-launcher` });
    await frame.locator('#w-launcher').click();
    await frame.locator('.panel .scroll .intake').waitFor();
    assert.equal(await frame.locator('#c-log').count(), 0, 'the intake form first');
    assert.equal((await frame.locator('.panel .intake .intro .prompt p').textContent()).trim(),
      'Enter your question below and a representative will get right back to you.', 'the welcome bubble stays on the launcher path');
    assert.equal((await frame.locator('#f-send').textContent()).trim(), 'Send message');
    assert.notEqual(await frame.locator('#f-message').getAttribute('placeholder'), 'How many, and when do you need it?');
    await fillContact(frame, { name: 'Ali Khan', mobile: '4165550199' });
    await frame.locator('#f-message').fill('What would you recommend for an office?');
    await frame.locator('#f-send').click();
    await waitBubble(frame, 'Here is what I would pull for that.');
    const sub = api.submits[0];
    for (const k of ['ask_intent', 'ask_turns', 'product_id']) assert.equal(sub[k], undefined, `launcher /submit has no ${k}`);
    assert.equal(await frame.locator('#c-log a.pc').count(), 3, 'multi-card matches, as links');
    assert.equal(await frame.locator('#c-log .pc.pick').count(), 0);
    ok(`${T} AC14: none of this fires on the launcher path — intake form first, multi-card matches`);
    await shot(page, `${T}-14-launcher-path`);

    // The panel covers the page's cards on a phone: close it (Keep chatting), then tap Ask us… on the page.
    await frame.locator('.panel .close').click();
    await frame.locator('#end-no').click();
    await frame.locator('#w-launcher').waitFor();
    await page.click('#ask-101');
    await waitBubble(frame, 'I want to know more about Rift White Oak 4″.');
    await page.waitForTimeout(900);
    assert.equal(api.posts.at(-1).body, 'I want to know more about Rift White Oak 4″.');
    assert.equal(api.posts.at(-1).product_id, '101');
    assert.equal(await frame.locator('.ichoice').count(), 0, 'no intent pills in a running chat');
    assert.equal(await frame.locator('.askform').count(), 0);
    ok(`${T}: with a conversation running, Ask us… sends the opener into it with the product, as today`);
    await shot(page, `${T}-15-running-chat`);
    await context.close();
  }

  // --- G. Genie: closed = hidden; Ask us… opens the conversation --------------------------------------------------------
  {
    const { context, page, frame } = await openSite({ ...vp, tag: `${T}-genie`, config: baseConfig({ theme: { launcher_style: 'genie' } }) });
    const iframe = page.locator(`#stasht-widget-${WIDGET}`);
    assert.ok(!(await iframe.isVisible()), 'closed: nothing shows');
    await page.click('#ask-201');
    await frame.locator('#c-log .ichoice').waitFor();
    assert.ok(await iframe.isVisible(), 'Ask us… opens it');
    ok(`${T}: Genie still works (soft-hidden when closed, Ask us… opens the conversation)`);
    await context.close();
  }
}

await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
