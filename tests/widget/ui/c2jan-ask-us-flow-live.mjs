// Ask us as an editable flow (Deepak, 2 Jan 2027), real local end-to-end: the real local web API (AF_API_PORT, default
// 127.0.0.1:8110) through this checkout's Vite dev server (AF_STUDIO, default localhost:5190, /api proxy), the real widget on
// a host page with two product cards (AF_HOST, default 127.0.0.1:8172) and the OpenAI stub (c2jan-ask-us-flow-openai-stub.mjs,
// 8171). Every non-local request is aborted. Seed: API .superpowers/sdd/2027-01-02-ask-us-flow/seed.php (Ask us on, never
// seeded, two products of one family). At 1440 and 390 (reseeded between):
//   F0 fallback: before Studio lists the flows, a tap runs Ask us's built-in conversation (unchanged);
//   S1 Studio: the widget's flows list creates the "Ask us" flow once; it opens in the builder (Product card, tags), the
//      question's wording is edited and saved; the Test flow tab shows the sample product; the builder's Preview shows it;
//   W1 General question: tap → product card (+ variant) → the edited question → General question → a question answered
//      about the product (stub) → Send to a rep → handoff + details form → details → the lead is Rep, with the product;
//   W2 Quotation: tap (the other product) → Quotation → quote form → contact form → /submit → the lead is Quote, with the
//      answers; W3 Studio Leads shows the tag.
//   AF_E2E_DIR=<dir: seed.json, token.txt, openai-stub.log> AF_SHOTS=<dir> AF_API=<API worktree> node tests/widget/ui/c2jan-ask-us-flow-live.mjs
import { readFileSync, mkdirSync, existsSync } from 'fs';
import { execSync } from 'child_process';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.AF_E2E_DIR;
const OUT = process.env.AF_SHOTS;
const API = process.env.AF_API;
if (!E || !OUT || !API) throw new Error('AF_E2E_DIR, AF_SHOTS and AF_API are required');
mkdirSync(OUT, { recursive: true });
const DB = 'stasht_testing_p9';
const STUDIO = process.env.AF_STUDIO || 'http://localhost:5190';
const HOST = process.env.AF_HOST || 'http://127.0.0.1:8172';
const PHP = 'PATH=/opt/homebrew/opt/php/bin:/opt/homebrew/bin:$PATH';
const sql = (q) => execSync(`/opt/homebrew/bin/mysql -uroot -h127.0.0.1 ${DB} -N -e ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();
const reseed = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} E2E_DIR=${JSON.stringify(E)} php .superpowers/sdd/2027-01-02-ask-us-flow/seed.php`, { encoding: 'utf8', shell: '/bin/zsh' });
const clearThrottle = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} php artisan cache:clear`, { encoding: 'utf8', shell: '/bin/zsh' });
const lines = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const stubEntries = () => lines(`${E}/openai-stub.log`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);
const WIDTHS = (process.env.AF_WIDTHS || '1440,390').split(',');
const ONLY = process.env.AF_ONLY || 'F1W';
const EDITED = 'Happy to help! What can we do for you today?';
const OPENER = 'I want to know more about 4x8 White Oak.';
let failures = 0;
let checks = 0;
const expect = (cond, label) => {
  checks += 1;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failures += 1;
};
async function waitFor(fn, ms = 15000, step = 250) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await fn().catch(() => false)) return true;
    await wait(step);
  }
  return false;
}
const maxId = (table) => Number(sql(`select coalesce(max(id), 0) from ${table}`));

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });

async function ctx(viewport, label) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Toronto' });
  const calls = [];
  await context.route('**/*', async (route) => {
    const u = route.request().url();
    if (!local(u)) return route.abort('blockedbyclient');
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(new URL(u).pathname)) return route.abort('blockedbyclient');
    return route.fallback();
  });
  context.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) calls.push({ m: r.method(), p: u.pathname, body: r.postData() });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => { if (!/Stripe/.test(e.message)) console.log(`[${label}] pageerror: ${e.message}`); });
  return { context, page, calls };
}

async function studio(viewport, path) {
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const token = readFileSync(`${E}/token.txt`, 'utf8').trim();
  const s = await ctx(viewport, 'studio');
  await s.context.addInitScript(([ls]) => {
    try {
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    } catch { /* sandboxed */ }
  }, [{ stasht_token: token, stasht_user: seed.owner, view_type: 'personal' }]);
  if (path) await s.page.goto(`${STUDIO}${path}`);
  return s;
}

async function openHost(viewport, label) {
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const w = await ctx(viewport, label);
  await w.page.goto(`${HOST}/`);
  const frame = w.page.frameLocator(`#stasht-widget-${seed.widget}`);
  await frame.locator('#w-launcher').waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});
  await wait(1500);
  return { ...w, frame, seed };
}
async function tapAsk(w, name) {
  await w.page.locator('.card', { hasText: name }).getByRole('button', { name: /Ask us/ }).click();
  await w.frame.locator('.panel').waitFor({ timeout: 20000 });
  await wait(900);
}
const bubble = (frame, text) => frame.locator('.bubble').filter({ hasText: text });
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
async function detailsForm(frame, phone) {
  await frame.locator('#f-name').fill('Pat Asker');
  await frame.locator('#f-mobile').pressSequentially(phone);
  await frame.locator('#f-send').click();
}
// The lead's run of this flow: [status, current_step_id, answers JSON].
const runOf = (lead) => sql(`select status, current_step_id, answers from widget_flow_runs where lead_id = ${lead} order by id desc limit 1`).split('\t');

for (const [vp, tag] of [[{ width: 1440, height: 900 }, '1440'], [{ width: 390, height: 844 }, '390']].filter(([, t]) => WIDTHS.includes(t))) {
  console.log(`\n==== ${tag} ====`);
  reseed();
  clearThrottle();
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${tag}.png` });
  const stamp = String(Date.now()).slice(-3);
  const phoneFor = (n) => `(416) 55${n}-${tag === '390' ? '9' : '1'}${stamp}`;

  // ---- F0. No Ask us flow yet: Ask us's built-in conversation, exactly as before ----
  if (ONLY.includes('F')) {
    const w = await openHost(vp, 'fallback');
    await tapAsk(w, '4x8 White Oak');
    expect(await waitFor(async () => (await bubble(w.frame, 'Happy to help. What are you inquiring about?').count()) === 1), `${tag} F0: the built-in question shows (no Ask us flow yet)`);
    expect(await w.frame.getByText('General question').count() >= 1, `${tag} F0: with its pills`);
    expect(w.calls.filter((c) => /\/flows/.test(c.p)).length === 0 && Number(sql(`select count(*) from widget_context_flows where widget_id = ${seed.widget_db_id}`)) === 0, `${tag} F0: no flow exists`);
    await shot(w.page, 'F0-fallback');
    await w.context.close();
  }

  // ---- S1. Studio: the flows list creates the Ask us flow; the builder edits and saves it ----
  let flowId = null;
  if (ONLY.includes('1')) {
    const s = await studio(vp, '/marketplace');
    const page = s.page;
    await page.getByText('Front Desk', { exact: false }).first().waitFor({ timeout: 90000 });
    await wait(1500);
    await page.locator('button', { hasText: /^\s*Manage\s*$/ }).first().click();
    const edit = page.locator('button', { hasText: /^\s*Edit\s*$/ }).first();
    await edit.waitFor({ timeout: 20000 });
    await edit.click();
    const section = page.locator('[data-context-flows]');
    const row = section.locator('[data-flow-row]', { hasText: 'Ask us' });
    expect(await row.first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false), `${tag} S1: the flows list shows the "Ask us" flow`);
    const rows = sql(`select id, name, starts_from, ask_details, is_enabled, trigger_pages from widget_context_flows where widget_id = ${seed.widget_db_id}`).split('\n').filter(Boolean);
    expect(rows.length === 1 && /\tAsk us\task\tnever\t0\t\["\/\*"\]$/.test(rows[0]), `${tag} S1: one flow row, Ask us / ask / never / OFF / all pages (${rows[0]})`);
    flowId = Number(rows[0]?.split('\t')[0]);
    expect(/"ask_flow_seeded": true/.test(sql(`select theme from widgets where id = ${seed.widget_db_id}`)), `${tag} S1: the widget is marked as seeded`);
    await row.first().scrollIntoViewIfNeeded().catch(() => {});
    expect((await row.first().innerText()).includes('Hidden'), `${tag} S1: the list says it is hidden (switched off)`);
    await shot(page, 'S1-flows-list');
    // Still off: a tap on the website runs the built-in conversation (checked in F0); switched on here, as at release.
    const shown = page.waitForResponse((r) => /\/flows\/\d+$/.test(new URL(r.url()).pathname) && r.request().method() === 'PATCH', { timeout: 20000 });
    await row.first().getByRole('button', { name: 'Show Ask us' }).click();
    const sres = await shown.catch(() => null);
    expect(!!sres && sres.status() === 200 && sql(`select is_enabled from widget_context_flows where id = ${flowId}`) === '1', `${tag} S1: Show switches it on`);

    await row.first().getByRole('button').first().click();
    const root = page.locator('[data-cfb-root]');
    await root.waitFor();
    await wait(800);
    const cards = root.locator('[data-step-card]');
    expect(await root.locator('[data-product-card]').count() === 1, `${tag} S1: the canvas shows the Product card step`);
    expect((await root.locator('[data-palette]').innerText()).includes('Product card'), `${tag} S1: the palette offers Product card (an Ask us flow)`);
    const tags = await root.locator('[data-lead-tag]').allInnerTexts();
    expect(tags.some((t) => /Tag: Quote/.test(t)) && tags.some((t) => /Tag: Rep/.test(t)), `${tag} S1: the canvas shows Tag: Quote and Tag: Rep (${tags.join(' | ')})`);
    if (tag === '390') expect(await noSideScroll(page), `${tag} S1: no horizontal scroll in the builder`);
    await shot(page, 'S1-builder');

    // The product step's settings: the optional message and its hint.
    await cards.filter({ has: page.locator('[data-product-card]') }).first().click();
    const panel = root.getByRole('tabpanel');
    expect((await panel.innerText()).includes('Message above the card'), `${tag} S1: the Product card's message label`);
    // The Rep handoff's Tag the lead.
    await cards.filter({ hasText: 'Send to a rep' }).last().click();
    expect(await panel.locator('[data-lead-tag-select]').inputValue() === 'rep', `${tag} S1: the Rep handoff's Tag the lead is Rep`);
    await shot(page, 'S1-tag-setting');
    // The inquiry question's wording, edited and saved.
    await cards.filter({ hasText: 'What are you inquiring about?' }).first().click();
    await panel.locator('textarea').first().fill(EDITED);
    const saved = page.waitForResponse((r) => /\/flows\/\d+$/.test(new URL(r.url()).pathname) && r.request().method() === 'PUT', { timeout: 20000 });
    await root.getByRole('button', { name: /^Save flow$/ }).click();
    const res = await saved.catch(() => null);
    expect(!!res && res.status() === 200, `${tag} S1: Save answered ${res?.status()}`);
    if (res && res.status() !== 200) console.log(`     save body: ${(await res.text()).slice(0, 400)}`);
    const steps = JSON.parse(sql(`select steps from widget_context_flows where id = ${flowId}`) || '[]');
    expect(steps.find((x) => x.id === 'ask-inquiry')?.prompt === EDITED, `${tag} S1: the stored question is the edited wording`);
    expect(steps.find((x) => x.type === 'product') && steps.find((x) => x.id === 'ask-quote')?.lead_tag === 'quote', `${tag} S1: the product step and the quote tag are kept`);
    expect(Number(sql(`select count(*) from widget_context_flows where widget_id = ${seed.widget_db_id}`)) === 1, `${tag} S1: still one flow after reopening the list`);

    // Test flow: the sample product, then the edited question.
    await wait(1000);
    if (!(await root.isVisible().catch(() => false))) {
      await section.locator('[data-flow-row]', { hasText: 'Ask us' }).first().getByRole('button').first().click();
      await root.waitFor();
      await wait(500);
    }
    await root.getByRole('button', { name: /Test flow/ }).first().click();
    const tp = root.getByRole('tabpanel');
    expect(await tp.getByText(EDITED).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false), `${tag} S1: Test flow asks the edited question first`);
    await tp.getByRole('button', { name: /General question/ }).click();
    expect(await tp.locator('[data-test-product]').first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false), `${tag} S1: General question → the sample product card`);
    await tp.getByRole('button', { name: /^Continue/ }).first().click();
    expect(await tp.getByText('What would you like to know about the ‹product›?').first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false), `${tag} S1: then the question, {product} shown as ‹product›`);
    await shot(page, 'S1-test-flow');
    await root.getByRole('button', { name: /Restart/ }).first().click().catch(() => {});
    await tp.getByRole('button', { name: /Quotation/ }).click();
    expect(await tp.getByText('I can get a quote over to you.', { exact: false }).first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false), `${tag} S1: Quotation → the quote form`);

    // The builder's Preview: the homepage preview runs the flow (a tap with no product: the sample card).
    if (tag === '1440') {
      await root.getByRole('button', { name: /^Preview$/ }).click();
      const chat = page.locator('section[aria-label="Front Desk test chat"]');
      expect(await chat.locator('.bubble', { hasText: EDITED }).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false), `${tag} S1: the Preview asks the edited question`);
      await chat.getByText('General question').first().click();
      expect(await chat.locator('.pc-name', { hasText: 'Sample product' }).first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false), `${tag} S1: the Preview shows the Product card (sample product)`);
      await shot(page, 'S1-preview');
    }
    await s.context.close();
  }

  // ---- W1. General question → product card → a question answered with NO lead → a hand-over → the rep form → Rep ----
  if (ONLY.includes('W')) {
    clearThrottle();
    const w = await openHost(vp, 'general');
    const leadBefore = maxId('leads');
    const notesBefore = maxId('notifications');
    const stubBefore = stubEntries().length;
    await tapAsk(w, '4x8 White Oak');
    expect(await waitFor(async () => (await bubble(w.frame, OPENER).count()) === 1), `${tag} W1: the visitor's opener`);
    expect(await waitFor(async () => (await bubble(w.frame, EDITED).count()) === 1), `${tag} W1: the question first, in Studio's wording`);
    expect(await w.frame.locator('.pc.pick').count() === 0, `${tag} W1: no product card before General question (today's order)`);
    await w.frame.locator('.fchip', { hasText: 'General question' }).click();
    const productCards = w.frame.locator('.pc.pick .pc-name');
    expect(await waitFor(async () => (await productCards.count()) === 2), `${tag} W1: General question → the Product card with its variant`);
    const names = await productCards.allInnerTexts();
    expect(names[0] === '4x8 White Oak' && names[1] === '4x8 Walnut', `${tag} W1: the tapped product first (${names.join(', ')})`);
    expect(await waitFor(async () => (await bubble(w.frame, 'What would you like to know about the 4x8 White Oak?').count()) === 1), `${tag} W1: the Visitor question with {product} filled`);
    expect(await w.frame.locator('.send.fcontinue', { hasText: 'Send to a rep' }).count() === 1, `${tag} W1: with Send to a rep`);
    if (tag === '390') expect(await noSideScroll(w.page), `${tag} W1: no horizontal scroll on the host page`);
    await shot(w.page, 'W1-product-card');
    await w.frame.locator('#c-input').fill('Is it in stock?');
    await w.frame.locator('#c-send').click();
    expect(await waitFor(async () => (await bubble(w.frame, /Stub answer \d+ about the 4x8 White Oak/).count()) === 1, 20000), `${tag} W1: the AI answers about the tapped product`);
    const reply = w.calls.find((c) => /\/flow\/reply$/.test(c.p));
    expect(!!reply && JSON.parse(reply.body).product_id === seed.oak, `${tag} W1: …/flow/reply carried the product`);
    expect(w.calls.filter((c) => /\/(submit|flow\/start)$/.test(c.p)).length === 0, `${tag} W1: no /flow/start, no /submit`);
    expect(maxId('leads') === leadBefore && maxId('notifications') === notesBefore, `${tag} W1: browsing questions create no lead and no alert`);
    const e = stubEntries().slice(stubBefore).at(-1);
    expect(!!e && e.product === '4x8 White Oak' && e.marker, `${tag} W1: the AI prompt named the product (stub log)`);
    await shot(w.page, 'W1-ai-answer');
    await w.frame.locator('#c-input').fill('Can I get a discount on 40 sheets?');
    await w.frame.locator('#c-send').click();
    expect(await waitFor(async () => (await bubble(w.frame, 'That one is better answered by someone on our team').count()) === 1), `${tag} W1: a person needed: today's hand-over words`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} W1: the rep form`);
    expect(maxId('leads') === leadBefore, `${tag} W1: still no lead before the form`);
    await shot(w.page, 'W1-handover');
    const submitted = w.page.waitForResponse((r) => /\/submit$/.test(new URL(r.url()).pathname), { timeout: 20000 });
    await detailsForm(w.frame, phoneFor(1));
    await submitted.catch(() => null);
    const sub = w.calls.find((c) => /\/submit$/.test(c.p));
    const sb = sub ? JSON.parse(sub.body) : {};
    expect(sb.ask_intent === 'handover' && sb.product_id === seed.oak && sb.ask_turns?.some((t) => t.body === 'Is it in stock?'), `${tag} W1: /submit carried the intent, the product and the turns`);
    const lead = maxId('leads');
    expect(lead > leadBefore, `${tag} W1: the lead comes with the form`);
    const row = sql(`select ask_intent, ask_catalog_item_id, ask_surface from leads where id = ${lead}`);
    expect(row === `handover\t${seed.oak}\tsite`, `${tag} W1: the lead is Rep with the product (${row})`);
    expect(Number(sql(`select count(*) from lead_messages where lead_id = ${lead} and body = 'Is it in stock?'`)) === 1, `${tag} W1: the question turns are on the lead`);
    expect(Number(sql(`select count(*) from notifications where lead_id = ${lead}`)) >= 1, `${tag} W1: the team was alerted with the form`);
    expect(await waitFor(async () => (await bubble(w.frame, 'A representative has your question').count()) >= 1), `${tag} W1: the confirmation after the form`);
    await shot(w.page, 'W1-done');
    await w.context.close();

    // ---- W1b. Send to a rep after a question: the contact form, then the handoff's confirmation; turns attached ----
    clearThrottle();
    const r = await openHost(vp, 'send-to-rep');
    await tapAsk(r, '4x8 White Oak');
    await r.frame.locator('.fchip', { hasText: 'General question' }).click();
    await r.frame.locator('#c-input').waitFor({ timeout: 10000 });
    await r.frame.locator('#c-input').fill('What thickness is it?');
    await r.frame.locator('#c-send').click();
    await waitFor(async () => (await bubble(r.frame, /Stub answer/).count()) === 1, 20000);
    const before1b = maxId('leads');
    await r.frame.locator('.send.fcontinue', { hasText: 'Send to a rep' }).click();
    expect(await waitFor(async () => (await r.frame.locator('#f-name').count()) === 1), `${tag} W1b: Send to a rep → the contact form`);
    expect(await bubble(r.frame, 'A representative has your question').count() === 0, `${tag} W1b: no confirmation before the form`);
    expect(await bubble(r.frame, 'What thickness is it?').count() === 1, `${tag} W1b: the question stays in the thread`);
    await detailsForm(r.frame, phoneFor(3));
    expect(await waitFor(async () => (await bubble(r.frame, 'A representative has your question about the 4x8 White Oak').count()) === 1), `${tag} W1b: the confirmation after the form, {product} filled`);
    const l1b = maxId('leads');
    expect(l1b > before1b && sql(`select ask_intent from leads where id = ${l1b}`) === 'handover', `${tag} W1b: the lead is Rep`);
    expect(Number(sql(`select count(*) from lead_messages where lead_id = ${l1b} and body = 'What thickness is it?'`)) === 1, `${tag} W1b: the question turn is on the lead`);
    await shot(r.page, 'W1b-send-to-rep');
    await r.context.close();

    // ---- W2. Quotation: the quote form → contact details → Quote ----
    clearThrottle();
    const q = await openHost(vp, 'quote');
    await tapAsk(q, '4x8 Walnut');
    await q.frame.locator('.fchip', { hasText: 'Quotation' }).click();
    const form = q.frame.locator('form.fform');
    expect(await form.waitFor({ timeout: 10000 }).then(() => true).catch(() => false), `${tag} W2: the quote form`);
    const labels = await form.locator('.flabel').allInnerTexts();
    expect(labels.map((l) => l.replace(/\s*\*$/, '').trim()).join('|') === 'Quantity|Needed by|Notes', `${tag} W2: Quantity, Needed by, Notes (${labels.join('|')})`);
    await form.locator('button.send').click();
    expect(await waitFor(async () => (await form.locator('.err').count()) >= 1), `${tag} W2: Quantity is required`);
    await form.locator('#ff-ask-quote-ask-quote-qty').fill('40');
    await form.locator('#ff-ask-quote-ask-quote-date').fill('2027-02-15');
    await form.locator('#ff-ask-quote-ask-quote-notes').fill('Prefinished if you have it.');
    if (tag === '390') expect(await noSideScroll(q.page), `${tag} W2: no horizontal scroll with the form`);
    await shot(q.page, 'W2-quote-form');
    await form.locator('button.send').click();
    expect(await waitFor(async () => (await q.frame.locator('#f-name').count()) === 1), `${tag} W2: the contact details form comes next`);
    expect(q.calls.filter((c) => /\/(submit|flow\/start|flow-answer)$/.test(c.p)).length === 0, `${tag} W2: nothing sent yet`);
    const before = maxId('leads');
    const qsub = q.page.waitForResponse((r2) => /\/submit$/.test(new URL(r2.url()).pathname), { timeout: 20000 });
    await detailsForm(q.frame, phoneFor(2));
    const sres = await qsub.catch(() => null);
    expect(!!sres && sres.status() === 200, `${tag} W2: /submit ${sres?.status()}`);
    const qs0 = q.calls.find((c) => /\/submit$/.test(c.p));
    const qb = qs0 ? JSON.parse(qs0.body) : {};
    expect(qb.product_id === seed.walnut && qb.flow_answers?.some((a) => a.step_id === 'ask-quote' && a.fields?.['ask-quote-qty'] === '40'), `${tag} W2: /submit carried the product and the quote`);
    expect(await waitFor(async () => (await bubble(q.frame, 'The team has your request for the 4x8 Walnut').count()) === 1), `${tag} W2: the confirmation after the form, {product} filled`);
    const qlead = maxId('leads');
    expect(qlead > before, `${tag} W2: the lead`);
    const qrow = sql(`select ask_intent, ask_catalog_item_id from leads where id = ${qlead}`);
    expect(qrow === `quote\t${seed.walnut}`, `${tag} W2: the lead is tagged Quote with the Walnut (${qrow})`);
    const [qst, qat, qans] = runOf(qlead);
    expect(qst === 'handed_off' && qat === 'ask-quote-sent' && qans.includes('Quantity: 40') && qans.includes('Notes: Prefinished'), `${tag} W2: run handed off with the quote's answers`);
    await shot(q.page, 'W2-done');
    await q.context.close();

    // ---- W3. Studio Leads: the tags ----
    if (tag === '1440') {
      const s = await studio(vp, `/leads?lead=${qlead}`);
      const tagEl = s.page.locator('[data-ask-intent]').filter({ visible: true }).first();
      const shown = await tagEl.waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
      expect(shown && (await tagEl.innerText()).trim() === 'Quote', `${tag} W3: Leads shows the Quote tag`);
      await shot(s.page, 'W3-leads-quote');
      await s.context.close();
    }
  }
}

await browser.close();
console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
