// Studio's preview of Ask us… as a conversation (Chris, 12 Dec 2026): the Products page's test chat runs the live widget's
// flow (intent pills, General question with the product's variants, test-chat/reply's ask mode, the hand-over and quote
// forms inside the thread) and still sends nothing: no /submit, no lead.
//
//   npx vite --port 5762 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c12dec-ask-preview.mjs              (ASK_PREVIEW_BASE, default http://127.0.0.1:5762)
// Every API call is answered here; nothing leaves this machine.
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.ASK_PREVIEW_BASE || 'http://127.0.0.1:5762';
const OUT = process.env.ASK_PREVIEW_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/ask-conv-shots/preview';
const WIDGET = 'w_floorco123';
mkdirSync(OUT, { recursive: true });

const PRODUCTS = {
  101: { id: 101, name: 'Rift White Oak 4″', url: 'https://floors.example.test/p/101', image: null, sku: 'HW-RWO-4', price: '$11.40', spec: '3/4 in · rift sawn', variants: [] },
  201: { id: 201, name: 'White Oak Plank 5″', url: 'https://floors.example.test/p/201', image: null, sku: 'HW-WOP-5', price: '$9.80', spec: '3/4 in · solid' },
  202: { id: 202, name: 'White Oak Engineered 7″', url: null, image: null, sku: 'HW-WOE-7', price: '$8.60', spec: '5/8 in · engineered' },
};
const bodyFor = (id) => {
  const p = PRODUCTS[id];
  const family = id === 101 ? [] : [PRODUCTS[id], PRODUCTS[id === 201 ? 202 : 201]];
  return { success: true, data: { ...p, variants: family } };
};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [];
const checks = [];
const ok = (what) => { checks.push(what); console.log('PASS', what); };

async function open({ width, height, tag }) {
  const api = { askReplies: [], replies: [], other: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      const prod = p.match(new RegExp(`^/widgets/${WIDGET}/ask/products/(\\d+)$`));
      if (prod) return json(bodyFor(Number(prod[1])));
      if (p === `/widgets/${WIDGET}/test-chat/reply`) {
        const body = JSON.parse(req.postData() || '{}');
        if (body.ask_product_id) {
          api.askReplies.push(body);
          const last = body.ask_turns.at(-1).body.toLowerCase();
          const name = PRODUCTS[body.ask_product_id].name;
          if (/stock/.test(last)) return json({ success: true, data: { handover: false, reply: `Yes — the ${name} is on the floor today.`, team_closed: true } });
          return json({ success: true, data: { handover: true, reply: null, team_closed: true } });
        }
        api.replies.push(body);
        return json({ success: true, data: { reply: 'We deliver across the city every weekday.', products: [], ai: true } });
      }
      api.other.push(`${req.method()} ${p}`);
      return json({ success: true, data: {} });
    }
    if (url.origin !== BASE) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push(`${tag} console: ${m.text()}`); });
  await page.goto(`${BASE}/tests/widget/ui/ask-preview.html`);
  await page.locator('#tap-201').waitFor();
  return { context, page, api };
}

const texts = (loc) => loc.evaluateAll((els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
const panel = (page) => page.locator('section[aria-label="Front Desk test chat"]');
const bubble = (page, text) => panel(page).locator('.thread .msg .bubble', { hasText: text }).last();
const lastBubble = async (page) => (await texts(panel(page).locator('.thread .msg .bubble'))).at(-1);
const isFocused = (loc) => loc.evaluate((el) => el === document.activeElement);
async function type(page, text) {
  const box = panel(page).locator('.composer textarea');
  await box.fill(text);
  await box.press('Enter');
}

for (const vp of [{ width: 1280, height: 860, tag: '1280' }, { width: 390, height: 844, tag: '390' }]) {
  const T = vp.tag;
  {
    const { context, page, api } = await open(vp);
    await page.click('#tap-201');
    await bubble(page, 'I want to know more about White Oak Plank 5″.').waitFor();
    assert.equal(await panel(page).locator('form.intake').count(), 0, 'no form first');
    await bubble(page, 'Happy to help. What are you inquiring about?').waitFor();
    const q = panel(page).locator('.msg.bot', { hasText: 'Happy to help' });
    assert.deepEqual((await q.evaluate((el) => [...el.children].map((c) => c.className))).slice(-3), ['bubble', 'ichoice', 'meta']);
    assert.equal(await q.locator('fieldset.ichoice legend.sr').textContent(), 'What are you inquiring about?');
    const pill = await q.locator('.ichoice span').first().evaluate((el) => ({ h: el.getBoundingClientRect().height, c: getComputedStyle(el).color }));
    assert.equal(Math.round(pill.h), 34);
    assert.equal(pill.c, 'rgb(31, 87, 66)');
    await page.screenshot({ path: `${OUT}/${T}-1-intent.png` });
    ok(`${T} preview: a tap opens the conversation with the opener and the intent pills inside the AI message`);

    await q.locator('label', { hasText: 'General question' }).click();
    assert.deepEqual(await q.locator('.ichoice input').evaluateAll((els) => els.map((e) => e.disabled)), [true, true]);
    assert.equal(await q.locator('.ichoice span').first().evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(31, 87, 66)');
    await bubble(page, 'We keep it in 2 forms — tap another if it suits better.').waitFor();
    const cardsMsg = panel(page).locator('.msg.bot', { hasText: 'We keep it in 2 forms' });
    assert.deepEqual(await texts(cardsMsg.locator('.pc.pick .pc-name')), ['White Oak Plank 5″', 'White Oak Engineered 7″']);
    assert.equal(await cardsMsg.locator('button.pc-choose').count(), 2);
    assert.equal(await cardsMsg.locator('a.pc-view').count(), 1);
    assert.equal(await panel(page).locator('.composer .clip').count(), 0, 'no paperclip before there is a conversation');
    assert.ok(await isFocused(panel(page).locator('.composer textarea')), 'composer focused');
    await page.screenshot({ path: `${OUT}/${T}-2-general.png` });
    ok(`${T} preview: General question shows the product's family (chosen first, View link) and focuses the composer`);

    await type(page, 'Is it in stock?');
    await bubble(page, 'Yes — the White Oak Plank 5″ is on the floor today.').waitFor();
    assert.equal(api.askReplies[0].ask_product_id, 201);
    assert.deepEqual(api.askReplies[0].ask_turns.at(-1), { from: 'visitor', body: 'Is it in stock?' });
    assert.ok(api.askReplies[0].ask_turns.length <= 16);
    ok(`${T} preview: a typed question goes to test-chat/reply's ask mode and gets an answer, no form`);

    await cardsMsg.locator('button.pc-choose', { hasText: 'White Oak Engineered 7″' }).click();
    await bubble(page, 'What would you like to know about the White Oak Engineered 7″ — stock, sizes, lead time or price?').waitFor();
    await type(page, 'I need 1,200 sq ft');
    await bubble(page, 'first thing if we are closed.').waitFor();
    assert.equal(api.askReplies.at(-1).ask_product_id, 202, 'the tapped product');
    const form = panel(page).locator('.askform form.intake');
    await form.waitFor();
    assert.equal(await form.locator('.prompt, .intro').count(), 0, 'no welcome bubble');
    assert.equal(await form.locator('textarea').inputValue(), 'I need 1,200 sq ft');
    assert.equal(await form.locator('textarea').getAttribute('placeholder'), 'Anything else that would help?');
    assert.equal((await form.locator('button[type="submit"]').textContent()).trim(), 'Send to a rep');
    assert.equal(await panel(page).locator('.composer').count(), 0, 'composer hidden');
    assert.ok(await isFocused(form.locator('input[name="name"]')), 'focus on Name');
    assert.ok((await panel(page).locator('.thread').evaluate((el) => el.getBoundingClientRect().height)) >= 140, 'thread visible above the form');
    await page.screenshot({ path: `${OUT}/${T}-3-handover-form.png` });
    ok(`${T} preview: a card tap switches the product; a quantity hands over to the rep form inside the thread`);

    await form.locator('input[name="name"]').fill('Sam Rivera');
    await form.locator('input[name="mobile"]').fill('4165550148');
    await form.locator('button[type="submit"]').click();
    await bubble(page, 'Thanks Sam. A representative has your question about the White Oak Engineered 7″ and will be in touch first thing. Anything else in the meantime?').waitFor();
    assert.equal(await panel(page).locator('.askform').count(), 0, 'the form folds away');
    assert.equal((await texts(panel(page).locator('.thread .msg .bubble'))).filter((b) => b === 'I need 1,200 sq ft').length, 1, 'the question shows once');
    await panel(page).locator('.composer textarea').waitFor();
    assert.deepEqual(api.other.filter((x) => /submit|pick-flow/.test(x)), [], 'nothing sent: no /submit, no pick-flow');
    await page.screenshot({ path: `${OUT}/${T}-4-sent.png` });
    ok(`${T} preview: sending the form sends nothing (no /submit), folds it away and confirms by first name and product`);

    await type(page, 'Do you deliver?');
    await bubble(page, 'We deliver across the city every weekday.').waitFor();
    assert.equal(api.replies.at(-1).transcript.at(-1).body, 'Do you deliver?');
    ok(`${T} preview: the test chat carries on after the form`);

    // A test chat running: a tap sends the opener into it with the product, as before.
    await page.click('#tap-101');
    await bubble(page, 'I want to know more about Rift White Oak 4″.').waitFor();
    await page.waitForTimeout(300);
    assert.equal(api.replies.at(-1).product_id, 101);
    assert.equal(await panel(page).locator('.ichoice:not(.done)').count(), 0, 'no new pills in a running chat');
    ok(`${T} preview: with a test chat running, a tap sends the opener into it with the product (unchanged)`);
    await context.close();
  }
  {
    const { context, page } = await open(vp);
    await page.click('#tap-101');
    const q = panel(page).locator('.msg.bot', { hasText: 'Happy to help' });
    await q.waitFor();
    await q.locator('label', { hasText: 'Quotation' }).click();
    await bubble(page, 'I can get a quote over to you. I just need a few details and the team will price it up.').waitFor();
    const form = panel(page).locator('.askform form.intake');
    await form.waitFor();
    assert.equal(await form.locator('textarea').inputValue(), 'Quote request — Rift White Oak 4″.');
    assert.equal(await form.locator('textarea').getAttribute('placeholder'), 'How many, and when do you need it?');
    assert.equal((await form.locator('button[type="submit"]').textContent()).trim(), 'Send request');
    assert.equal(await form.locator('.seg input[type="radio"]').count(), 2, 'the channel toggle comes along');
    await page.screenshot({ path: `${OUT}/${T}-5-quote-form.png` });
    ok(`${T} preview: Quotation opens the same form with quote wording and Send request`);
    await context.close();
  }
}

await browser.close();
assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
console.log(`\n${checks.length} checks passed. Screenshots: ${OUT}`);
