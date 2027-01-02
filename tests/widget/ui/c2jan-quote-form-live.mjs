// Quote form fields on the Text input step (Chris, 2 Jan 2027), real local end-to-end: the real local web API (QF_API_PORT,
// default 127.0.0.1:8106) through this checkout's Vite dev server (QF_STUDIO, default localhost:5186, /api proxy), the real
// widget on host pages (QF_HOST, default localhost:8163: `/` and `/quote.html`), the OpenAI stub
// (c2jan-quote-form-openai-stub.mjs, 8161) and the S3 stub (c2jan-s3-stub.mjs, 8162). Every non-local request is aborted.
// Seed: API .superpowers/sdd/2027-01-02-quote-form/seed.php (flow A: catch-all chat, form → AI; flow B: /quote.html 'after',
// form → Team handoff). Scenarios at 1440 and 390 (reseeded between):
//   B0 builder (real Studio): Add quote fields, labels, canvas card, hint, label error, Required, Save, 12-field cap;
//   B1 live chat: form card, required error blocks Send, Send (jpg + pdf) → "Label: value" bubble + attachments, contact fill,
//      the AI step gets the answers; B2 Leads → Answers row with fields and files; B3 typing while the form waits exits;
//   B4 start-page walk (pre-lead) with the form, files after the lead via /flow-files (first try answered 503, then the retry);
//   B7 Chris's Paneless Glass set-up: /paneless.html, 'after', Contact details right after the form (jpg + pdf), the flow
//      goes on to a message and a handoff, files via /flow-files, Leads shows fields, files and the details' contact;
//   B8 a /flow-files 500: "Your files couldn't be sent. Please attach them here." and the files back in the composer;
//   B6 the builder's Test panel and Preview show the form.  (B5, layout at 390, is checked inside each scenario.)
//   QF_E2E_DIR=<dir: seed.json, token.txt, openai-stub.log, s3-stub.log> QF_SHOTS=<dir> QF_API=<API worktree> \
//   node tests/widget/ui/c2jan-quote-form-live.mjs        (QF_ONLY=01234678, QF_WIDTHS=1440,390 narrow a re-run)
import { readFileSync, mkdirSync, existsSync, writeFileSync } from 'fs';
import { execSync } from 'child_process';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.QF_E2E_DIR;
const OUT = process.env.QF_SHOTS;
const API = process.env.QF_API;
if (!E || !OUT || !API) throw new Error('QF_E2E_DIR, QF_SHOTS and QF_API are required');
mkdirSync(OUT, { recursive: true });
const DB = process.env.QF_DB || 'stasht_e2e_p6';
const STUDIO = process.env.QF_STUDIO || 'http://localhost:5186';
const HOST = process.env.QF_HOST || 'http://localhost:8163';
const PHP = 'PATH=/opt/homebrew/opt/php/bin:/opt/homebrew/bin:$PATH';
const sql = (q) => execSync(`/opt/homebrew/bin/mysql -uroot -h127.0.0.1 ${DB} -N -e ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();
const reseed = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} E2E_DIR=${JSON.stringify(E)} php .superpowers/sdd/2027-01-02-quote-form/seed.php`, { encoding: 'utf8', shell: '/bin/zsh' });
// /flow/start and /submit are throttled per IP: the local file cache is cleared before each scenario.
const clearThrottle = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} php artisan cache:clear`, { encoding: 'utf8', shell: '/bin/zsh' });
const lines = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const stubEntries = () => lines(`${E}/openai-stub.log`);
const s3Entries = () => lines(`${E}/s3-stub.log`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);
const ONLY = process.env.QF_ONLY || '01234678';
const WIDTHS = (process.env.QF_WIDTHS || '1440,390').split(',');
const FORM_HINT = 'The visitor fills in these fields in one form. Their answers become conversation context.';
const PRESET = ['Project type', 'Measurements', 'Quantity', 'Needed by', 'Photos or drawings', 'Notes'];
const BRAND = 'rgb(91, 58, 41)'; // the seeded widget's theme.primary_color #5B3A29
let failures = 0;
let checks = 0;
const tally = {};
let current = '';
const expect = (cond, label) => {
  checks += 1;
  tally[current] = tally[current] || { ok: 0, fail: 0 };
  tally[current][cond ? 'ok' : 'fail'] += 1;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failures += 1;
};

// Fixtures: a real small JPEG (from the leads fixture PNG) and a one-page PDF.
const JPG = `${E}/kitchen.jpg`;
const PDF = `${E}/plan.pdf`;
if (!existsSync(JPG)) execSync(`sips -s format jpeg ${JSON.stringify(new URL('../../leads/ui/fixtures/cover-logo.png', import.meta.url).pathname)} --out ${JSON.stringify(JPG)} >/dev/null`);
if (!existsSync(PDF)) {
  writeFileSync(PDF, '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n'
    + '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
}

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });

// The widget shows only https attachment links (core.safeHttpsUrl): the S3 stub also listens on https (self-signed; the API
// runs with that certificate as its CA, AWS_ENDPOINT=https://127.0.0.1:8164) and the browser accepts the certificate.
async function ctx(viewport, label) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Toronto', ignoreHTTPSErrors: true });
  const calls = [];
  await context.route('**/*', async (route) => {
    const req = route.request();
    const u = req.url();
    if (!local(u)) return route.abort('blockedbyclient');
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(new URL(u).pathname)) return route.abort('blockedbyclient');
    return route.fallback();
  });
  context.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) calls.push({ m: r.method(), p: u.pathname, req: r });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => { if (!/Stripe/.test(e.message)) console.log(`[${label}] pageerror: ${e.message}${process.env.QF_DEBUG ? `\n${e.stack}` : ""}`); });
  return { context, page, calls };
}

async function studio(viewport, path) {
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const token = readFileSync(`${E}/token.txt`, 'utf8').trim();
  const s = await ctx(viewport, 'studio');
  await s.context.addInitScript(([ls]) => {
    try { // a sandboxed preview frame has no storage: nothing to seed there
      if (sessionStorage.getItem('e2e-seeded')) return;
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    } catch { /* sandboxed */ }
  }, [{ stasht_token: token, stasht_user: seed.owner, view_type: 'personal' }]);
  if (path) await s.page.goto(`${STUDIO}${path}`);
  return s;
}

const maxId = (table) => Number(sql(`select coalesce(max(id), 0) from ${table}`));
const flowCalls = (calls, re) => calls.filter((c) => re.test(c.p));
async function waitFor(fn, ms = 15000, step = 250) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await fn()) return true;
    await wait(step);
  }
  return false;
}
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
async function insideViewport(loc, width) {
  const box = await loc.boundingBox();
  return !!box && box.x >= -0.5 && box.x + box.width <= width + 0.5;
}

async function openWidget(viewport, path, label) {
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const w = await ctx(viewport, label);
  await w.page.goto(`${HOST}${path}`);
  const frameEl = w.page.locator(`#stasht-widget-${seed.widget}`);
  const frame = w.page.frameLocator(`#stasht-widget-${seed.widget}`);
  await frame.locator('#w-launcher').waitFor({ timeout: 30000 });
  await wait(800);
  return { ...w, frame, frameEl, seed };
}
async function openPanel(w) {
  if (await w.frame.locator('.panel').count() === 0) await w.frame.locator('#w-launcher').click();
  await w.frame.locator('.panel').waitFor();
  await wait(600);
}
async function contactForm(frame, phone, message = 'I need a quote') {
  await frame.locator('#f-name').fill('Pat Quote');
  await frame.locator('#f-mobile').pressSequentially(phone);
  if (message && await frame.locator('#f-message').count()) await frame.locator('#f-message').fill(message);
  await frame.locator('#f-send').click();
}
const bubbleWith = (frame, text) => frame.locator('.bubble').filter({ hasText: text });
const frameActiveId = (frame) => frame.locator('body').evaluate(() => document.activeElement?.id || '');
// Fills the seeded form (prefix t1 = flow A, p1 = flow B, g1 = flow C) inside `scope`. Project details only (no email or
// phone field types since 2 Jan 2027: contact details come from the Contact details step).
async function fillForm(scope, pre, { files }) {
  await scope.locator(`#ff-${pre}-${pre}-type`).selectOption(`${pre}-type-b`);
  await scope.locator(`#ff-${pre}-${pre}-size`).fill('3m x 2m');
  await scope.locator(`#ff-${pre}-${pre}-qty`).fill('4');
  await scope.locator(`#ff-${pre}-${pre}-date`).fill('2027-02-15');
  if (files?.length) await scope.locator(`#ff-${pre}-${pre}-pics-file`).setInputFiles(files);
  await wait(300);
}

// A page flow's walk: the pop-up (or the panel) shows its first step, the quote form.
async function walkForm(w) {
  await wait(1500);
  let form = w.frame.locator('form.fform');
  if (await form.count() === 0) {
    const hit = w.frame.locator('.callout-hit, .callout').first();
    if (await hit.count()) await hit.click().catch(() => {});
    await wait(800);
    if (await form.count() === 0) await openPanel(w);
  }
  form = w.frame.locator('form.fform');
  const shown = await form.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  return { form, shown };
}
const shownImages = (frame) => frame.locator('img').evaluateAll((els) => els.filter((e) => /8164/.test(e.src) && e.complete && e.naturalWidth > 0).length);

for (const [vp, tag] of [[{ width: 1440, height: 900 }, '1440'], [{ width: 390, height: 844 }, '390']].filter(([, t]) => WIDTHS.includes(t))) {
  console.log(`\n==== ${tag} ====`);
  current = tag;
  reseed();
  let seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${tag}.png` });
  // A number no lead has (a known phone would reuse that lead): from the clock, one per scenario.
  const stamp = String(Date.now()).slice(-3);
  const phoneFor = (n) => `(416) 55${n}-${(tag === '390' ? '9' : '1')}${stamp}`;

  // ---- B0. The builder: Add quote fields, labels, card, hint, a label error, Required, Save, the 12-field cap ----
  if (ONLY.includes('0')) {
    const s = await studio(vp, '/marketplace');
    const page = s.page;
    await page.getByText('Front Desk', { exact: false }).first().waitFor({ timeout: 90000 });
    await wait(1500);
    await page.locator('button', { hasText: /^\s*Manage\s*$/ }).first().click();
    const edit = page.locator('button', { hasText: /^\s*Edit\s*$/ }).first();
    await edit.waitFor({ timeout: 20000 });
    await edit.click();
    const section = page.locator('[data-context-flows]');
    await section.getByRole('button', { name: /^Add$/ }).waitFor({ timeout: 30000 });
    await section.getByRole('button', { name: /^Add$/ }).click();
    const root = page.locator('[data-cfb-root]');
    await root.waitFor();
    await wait(800);
    await root.locator('[data-cfb-canvas]').getByRole('button', { name: 'Add step' }).last().click();
    await page.getByRole('menuitem').filter({ hasText: /^Text input/ }).first().click();
    await wait(500);
    const panel = root.getByRole('tabpanel');
    const rows = panel.locator('[data-form-field]');
    const labelValues = () => panel.locator('[data-form-field] input[aria-label$=" label"]').evaluateAll((els) => els.map((e) => e.value));
    await panel.locator('[data-add-quote-fields]').click();
    await wait(400);
    const labels = await labelValues();
    console.log(`     preset labels: ${JSON.stringify(labels)}`);
    expect(JSON.stringify(labels) === JSON.stringify(PRESET), `${tag} B0: Add quote fields adds the six preset rows in order, every label filled`);
    expect(labels.every((l) => l.trim() !== ''), `${tag} B0: no preset label is empty (2nd = "${labels[1]}")`);
    const types = await panel.locator('[data-form-field] select[aria-label$=" type"]').evaluateAll((els) => els.map((e) => e.value));
    expect(JSON.stringify(types) === JSON.stringify(['dropdown', 'short_text', 'number', 'date', 'upload', 'long_text']), `${tag} B0: preset types ${types.join(',')}`);
    const opts = await panel.locator('[data-form-field]').first().locator('input[aria-label*=" option "]').evaluateAll((els) => els.map((e) => e.value));
    expect(JSON.stringify(opts) === JSON.stringify(['Supply only', 'Supply and install', 'Not sure']), `${tag} B0: Project type's three options filled`);
    await panel.locator('[data-add-quote-fields]').click();
    await wait(300);
    expect(await rows.count() === 6, `${tag} B0: tapping it again still shows six rows`);
    const card = root.locator('[data-step-card]').filter({ has: page.locator('[data-form-labels]') }).first();
    const cardText = await card.locator('[data-form-labels]').innerText();
    expect(PRESET.slice(0, 4).every((l) => cardText.includes(l)) && cardText.includes('+2 more') && !cardText.includes('Notes'), `${tag} B0: the canvas card lists 4 labels and "+2 more"`);
    expect((await panel.innerText()).includes(FORM_HINT), `${tag} B0: the hint text is the spec's`);
    if (tag === '390') expect(await noSideScroll(page), `${tag} B0: no horizontal scroll in the builder`);
    await card.scrollIntoViewIfNeeded().catch(() => {});
    await shot(page, 'B0-builder');

    // A cleared label: the per-field error, nothing saved.
    const saves = () => s.calls.filter((c) => /\/flows(\/\d+)?$/.test(c.p) && ['POST', 'PUT'].includes(c.m)).length;
    const second = panel.locator('[data-form-field] input[aria-label="Field 2 label"]');
    await second.fill('');
    await root.getByRole('button', { name: /^Save flow$/ }).click();
    const fieldErr = panel.getByText('Add a name for this field, or remove it.');
    expect(await fieldErr.first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false), `${tag} B0: a cleared label shows its error`);
    expect(await second.getAttribute('aria-invalid') === 'true', `${tag} B0: the cleared label is flagged`);
    expect(saves() === 0, `${tag} B0: nothing was saved`);
    await shot(page, 'B0-label-error');
    await second.fill('Measurements');
    await panel.getByRole('switch', { name: 'Field 1 required' }).click();
    const flowsBefore = maxId('widget_context_flows');
    const saved = page.waitForResponse((r) => /\/flows(\/\d+)?$/.test(new URL(r.url()).pathname) && ['POST', 'PUT'].includes(r.request().method()), { timeout: 20000 });
    await root.getByRole('button', { name: /^Save flow$/ }).click();
    const res = await saved.catch(() => null);
    expect(!!res && res.status() < 300, `${tag} B0: Save answered ${res?.status()}`);
    if (res && res.status() >= 300) console.log(`     save body: ${(await res.text()).slice(0, 400)}`);
    const newFlow = maxId('widget_context_flows');
    expect(newFlow > flowsBefore, `${tag} B0: a new flow row`);
    if (newFlow > flowsBefore) {
      const steps = JSON.parse(sql(`select steps from widget_context_flows where id = ${newFlow}`));
      const text = steps.find((x) => x.type === 'text');
      expect(text?.fields?.length === 6, `${tag} B0: stored text step has 6 fields`);
      expect(text?.fields?.[0]?.type === 'dropdown' && text.fields[0].options?.length === 3 && text.fields[0].required === true, `${tag} B0: stored dropdown has 3 options and is required`);
      expect(JSON.stringify(text?.fields?.map((f) => f.label)) === JSON.stringify(PRESET), `${tag} B0: stored labels ${text?.fields?.map((f) => f.label).join(', ')}`);
    }
    // + Add field: disabled at 12 (not saved). Save closes the builder: the saved flow is opened again.
    await wait(1000);
    if (!(await root.isVisible().catch(() => false))) {
      await page.locator('[data-flow-row]').filter({ hasText: 'New conversation flow' }).getByRole('button').first().click();
      await root.waitFor();
      await wait(500);
    }
    await root.locator('[data-step-card]').filter({ has: page.locator('[data-form-labels]') }).first().click();
    await wait(300);
    const addField = panel.locator('[data-add-field]');
    expect(await rows.count() === 6, `${tag} B0: the saved flow reopens with its six fields`);
    for (let i = 0; i < 6 && await addField.isEnabled(); i += 1) await addField.click();
    expect(await rows.count() === 12 && !(await addField.isEnabled()) && !(await panel.locator('[data-add-quote-fields]').isEnabled()), `${tag} B0: 12 fields, + Add field disabled`);
    if (tag === '390') expect(await noSideScroll(page), `${tag} B0: no horizontal scroll at 12 fields`);
    await addField.scrollIntoViewIfNeeded();
    await shot(page, 'B0-twelve');
    if (newFlow > flowsBefore) sql(`delete from widget_context_flows where id = ${newFlow}`); // it would compete with flow A
    await s.context.close();
  }

  // ---- B1. Live chat (flow A): the form, required error, Send with a jpg and a pdf ----
  let leadB1 = 0;
  clearThrottle();
  if (ONLY.includes('1')) {
    const w = await openWidget(vp, '/', `B1-${tag}`);
    await openPanel(w);
    const phone = phoneFor(1);
    await contactForm(w.frame, phone);
    const form = w.frame.locator('form.fform');
    expect(await form.waitFor({ timeout: 20000 }).then(() => true).catch(() => false), `${tag} B1: the form card shows in the live chat`);
    leadB1 = Number(sql('select lead_id from widget_flow_runs order by id desc limit 1'));
    expect(await bubbleWith(w.frame, 'Tell us about your project.').count() >= 1, `${tag} B1: the intro bubble`);
    const labelTexts = await form.locator('.flabel').allInnerTexts();
    expect(labelTexts.length === 6 && /Project type\s*\*/.test(labelTexts[0]) && !labelTexts.slice(1).some((t) => t.includes('*')), `${tag} B1: labelled inputs, * only on Project type (${labelTexts.join(' | ')})`);
    const send = form.locator('button.send');
    expect((await send.innerText()).trim() === 'Send', `${tag} B1: the Send button`);
    expect(await waitFor(async () => (await frameActiveId(w.frame)) === 'ff-t1-t1-type', 5000), `${tag} B1: focus on the first field (${await frameActiveId(w.frame)})`);
    const colours = await send.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, fg: cs.color, brand: getComputedStyle(el.ownerDocument.documentElement).getPropertyValue('--brand').trim() };
    });
    console.log(`     Send colours: ${JSON.stringify(colours)}`);
    expect(colours.bg === BRAND, `${tag} B1: Send is the widget's theme colour (${colours.bg} vs ${BRAND})`);
    if (tag === '390') {
      expect(await noSideScroll(w.page), `${tag} B5: no horizontal scroll on the host page`);
      expect(await w.frame.locator('body').evaluate((b) => b.ownerDocument.documentElement.scrollWidth <= b.ownerDocument.documentElement.clientWidth), `${tag} B5: no horizontal scroll in the widget frame`);
      let allIn = true;
      for (const sel of ['select', 'input[type="text"]', 'input[type="date"]', 'input[type="email"]', 'textarea', 'button.fadd', 'button.send']) {
        const n = await form.locator(sel).count();
        for (let i = 0; i < n; i += 1) if (!(await insideViewport(form.locator(sel).nth(i), 390))) { allIn = false; console.log(`     outside: ${sel} #${i}`); }
      }
      expect(allIn, `${tag} B5: every form control and Send inside the viewport`);
    }
    await shot(w.page, 'B1-form');

    const before = w.calls.length;
    await send.click();
    await wait(600);
    expect(await form.locator('.err').filter({ hasText: 'This field is required.' }).count() === 1, `${tag} B1: "This field is required." under Project type`);
    expect(w.calls.slice(before).filter((c) => /flow-answer$/.test(c.p)).length === 0, `${tag} B1: no POST /flow-answer for the empty Send`);
    await shot(w.page, 'B1-required');

    const s3Before = s3Entries().length;
    const stubBefore = stubEntries().length;
    await fillForm(form, 't1', { files: [JPG, PDF] });
    expect((await form.locator('.queue .chip .cname').allInnerTexts()).join(',') === 'kitchen.jpg,plan.pdf', `${tag} B1: both files listed in the form`);
    const answered = w.page.waitForResponse((r) => r.url().endsWith('/flow-answer') && r.request().method() === 'POST');
    const sentAt = w.calls.length;
    await send.click();
    const res = await answered;
    const ct = res.request().headers()['content-type'] || '';
    expect(res.status() === 201 && ct.startsWith('multipart/form-data'), `${tag} B1: one multipart POST /flow-answer → ${res.status()}`);
    expect(w.calls.slice(sentAt).filter((c) => /flow-answer$/.test(c.p)).length === 1, `${tag} B1: exactly one /flow-answer`);
    const mine = bubbleWith(w.frame, 'Project type: Supply and install');
    expect(await waitFor(async () => (await mine.count()) === 1), `${tag} B1: the visitor's bubble with "Project type: Supply and install"`);
    const btext = await mine.first().innerText().catch(() => '');
    expect(['Measurements: 3m x 2m', 'Quantity: 4', 'Needed by: 2027-02-15', 'Photos or drawings: 2 files'].every((l) => btext.includes(l)) && !/Email:|Phone:/.test(btext), `${tag} B1: "Label: value" lines (${btext.replace(/\n/g, ' / ')})`);
    expect(await w.frame.locator('form.fform').count() === 0, `${tag} B1: the form card is gone`);
    const imgs = await w.frame.locator('img').evaluateAll((els) => els.filter((e) => /lead-attachments/.test(e.src)).map((e) => ({ src: e.src, ok: e.complete && e.naturalWidth > 0 })));
    expect(await waitFor(async () => (await w.frame.locator('img').evaluateAll((els) => els.filter((e) => /8164/.test(e.src) && e.complete && e.naturalWidth > 0).length)) >= 1, 8000), `${tag} B1: the image attachment shows (${JSON.stringify(imgs).slice(0, 200)})`);
    expect(await w.frame.locator('a, .file, .chip').filter({ hasText: 'plan.pdf' }).count() >= 1, `${tag} B1: the PDF attachment shows`);
    expect(await waitFor(async () => (await bubbleWith(w.frame, /^Stub answer/).count()) >= 1, 20000), `${tag} B1: the AI step answers after the form`);
    const aiCall = stubEntries().slice(stubBefore).at(-1);
    console.log(`     AI FLOW_ANSWERS: ${JSON.stringify(aiCall?.flow_answers || '').slice(0, 400)}`);
    expect(!!aiCall && aiCall.flow_answers.includes('Project type: Supply and install') && aiCall.flow_answers.includes('Measurements: 3m x 2m') && aiCall.flow_answers.includes('Photos or drawings: 2 files'), `${tag} B1: the AI step received the form's answers (FLOW_ANSWERS)`);
    expect(!!aiCall && aiCall.marker, `${tag} B1: the AI step's instructions were in the prompt`);
    await shot(w.page, 'B1-sent');

    const run = sql(`select status, answers from widget_flow_runs where lead_id = ${leadB1} order by id desc limit 1`).split('\t');
    const answers = JSON.parse(run[1] || '[]');
    const entry = answers.find((a) => a.kind === 'form');
    console.log(`     run ${run[0]}; form entry ${JSON.stringify(entry).slice(0, 500)}`);
    expect(!!entry && entry.answer.startsWith('Project type: Supply and install'), `${tag} B1: answers has the form entry, kind form`);
    const up = entry?.fields?.find((f) => f.type === 'upload');
    expect(!!up && /kitchen.*\.jpg/.test(up.value) && /plan.*\.pdf/.test(up.value), `${tag} B1: the upload value lists the stored names (${up?.value})`);
    const msgId = Number(sql(`select id from lead_messages where lead_id = ${leadB1} and body like 'Project type:%' order by id desc limit 1`) || 0);
    const atts = sql(`select count(*) from lead_message_attachments where lead_message_id = ${msgId}`);
    expect(msgId > 0 && atts === '2', `${tag} B1: 2 lead_message_attachments rows on the answer message (${atts})`);
    const puts = s3Entries().slice(s3Before).filter((x) => x.method === 'PUT' && !x.acl && x.path.includes(`lead-attachments/${leadB1}/`));
    expect(puts.length === 2, `${tag} B1: the S3 stub stored 2 objects under lead-attachments/${leadB1}/ (${puts.length})`);
    await w.context.close();
  }

  // ---- B2. Leads → the Answers row shows the fields and the files ----
  if (ONLY.includes('2') && leadB1) {
    const s = await studio(vp, `/leads?lead=${leadB1}`);
    const section = s.page.locator('[data-flow-run]').filter({ visible: true }).first();
    const found = await section.waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
    if (!found) {
      await s.page.locator(`[data-lead-row="${leadB1}"]`).filter({ visible: true }).first().click().catch(() => {});
      await section.waitFor({ timeout: 30000 }).catch(() => {});
    }
    await section.locator('button[aria-expanded]').first().click().catch(() => {});
    const formRow = section.locator('[data-flow-form]');
    expect(await formRow.waitFor({ timeout: 10000 }).then(() => true).catch(() => false), `${tag} B2: the Answers row has the form entry`);
    const text = await formRow.innerText().catch(() => '');
    expect(text.includes('Tell us about your project.') && text.includes('Project type') && text.includes('Supply and install') && text.includes('Measurements') && text.includes('3m x 2m'), `${tag} B2: the prompt and each label → value`);
    const img = formRow.locator('[data-flow-form-files] img');
    expect(await waitFor(async () => (await img.count()) === 1 && await img.first().evaluate((e) => e.complete && e.naturalWidth > 0), 10000), `${tag} B2: the image thumbnail loads`);
    const src = await img.first().getAttribute('src').catch(() => '');
    const status = src ? Number(execSync(`curl -sk -o /dev/null -w "%{http_code}" ${JSON.stringify(src)}`, { encoding: 'utf8' })) : 0;
    expect(status === 200, `${tag} B2: the thumbnail's src answers 200 (${src})`);
    expect(await formRow.locator('[data-flow-form-files] a').filter({ hasText: 'plan' }).count() === 1, `${tag} B2: the PDF file link`);
    if (tag === '390') expect(await noSideScroll(s.page), `${tag} B2: no horizontal scroll`);
    await formRow.scrollIntoViewIfNeeded().catch(() => {});
    await shot(s.page, 'B2-leads');
    await s.context.close();
  }

  // ---- B3. Typing in the chat box while the form waits ends the run ----
  clearThrottle();
  if (ONLY.includes('3')) {
    const w = await openWidget(vp, '/', `B3-${tag}`);
    await openPanel(w);
    await contactForm(w.frame, phoneFor(3));
    const form = w.frame.locator('form.fform');
    await form.waitFor({ timeout: 20000 });
    const lead = Number(sql('select lead_id from widget_flow_runs order by id desc limit 1'));
    await w.frame.locator('#c-input').fill('Just call me');
    await w.frame.locator('#c-send').click();
    expect(await waitFor(async () => (await bubbleWith(w.frame, 'Just call me').count()) === 1), `${tag} B3: the typed message shows as a chat message`);
    expect(await waitFor(() => sql(`select status from widget_flow_runs where lead_id = ${lead} order by id desc limit 1`) === 'exited', 10000), `${tag} B3: the run is exited`);
    expect(await waitFor(async () => (await w.frame.locator('form.fform').count()) === 0, 8000), `${tag} B3: the form card disappears`);
    await shot(w.page, 'B3-exited');
    await w.context.close();
  }

  // ---- B4. The start-page walk (flow B, pre-lead): the form, files after the lead via /flow-files (503, then the retry) ----
  clearThrottle();
  if (ONLY.includes('4')) {
    const leadsBefore = maxId('leads');
    const w = await openWidget(vp, '/quote.html', `B4-${tag}`);
    // The page flow's pop-up: its card (or the panel) shows the form's intro; open the panel if the launcher is still closed.
    await wait(1500);
    await shot(w.page, 'B4-popup');
    let form = w.frame.locator('form.fform');
    if (await form.count() === 0) {
      const hit = w.frame.locator('.callout-hit, .callout').first();
      if (await hit.count()) await hit.click().catch(() => {});
      await wait(800);
      if (await form.count() === 0) await openPanel(w);
    }
    form = w.frame.locator('form.fform');
    expect(await form.waitFor({ timeout: 15000 }).then(() => true).catch(() => false), `${tag} B4: the form card shows before any lead`);
    expect(flowCalls(w.calls, /\/(submit|flow-answer|flow\/start)$/).length === 0 && maxId('leads') === leadsBefore, `${tag} B4: no /submit, /flow-answer or lead yet`);
    if (tag === '390') {
      expect(await noSideScroll(w.page), `${tag} B5: no horizontal scroll on /quote.html`);
      let allIn = true;
      for (const sel of ['select', 'input[type="text"]', 'input[type="date"]', 'textarea', 'button.fadd', 'button.send']) {
        const n = await form.locator(sel).count();
        for (let i = 0; i < n; i += 1) if (!(await insideViewport(form.locator(sel).nth(i), 390))) allIn = false;
      }
      expect(allIn, `${tag} B5: every walk form control inside the viewport`);
    }
    await shot(w.page, 'B4-form');
    const before = w.calls.length;
    await form.locator('button.send').click();
    await wait(500);
    expect(await form.locator('.err').filter({ hasText: 'This field is required.' }).count() === 1, `${tag} B4: the required error`);
    expect(w.calls.length === before || w.calls.slice(before).every((c) => !/submit|flow/.test(c.p)), `${tag} B4: no request for the empty Send`);
    await fillForm(form, 'p1', { files: [JPG] });
    await form.locator('button.send').click();
    const local = w.frame.locator('.bubble').filter({ hasText: 'Project type: Supply and install' });
    expect(await waitFor(async () => (await local.count()) >= 1, 5000), `${tag} B4: the local bubble shows the readable lines`);
    const ltext = await local.first().innerText().catch(() => '');
    expect(ltext.includes('Photos or drawings: 1 file') && ltext.includes('Measurements: 3m x 2m'), `${tag} B4: "Photos or drawings: 1 file" in the local bubble`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1, 8000), `${tag} B4: the contact form comes`);
    expect(await w.frame.getByText('Almost done').count() >= 1, `${tag} B4: "Almost done…"`);
    expect(flowCalls(w.calls, /\/(submit|flow-answer|flow-files)$/).length === 0, `${tag} B4: still nothing sent`);

    // The first /flow-files gets a 503 {retry: true} (a busy conversation); the widget tries again.
    let ffHits = 0;
    const ffStatuses = [];
    await w.context.route('**/flow-files', async (route) => {
      ffHits += 1;
      if (ffHits === 1 && !process.env.QF_NO503) { ffStatuses.push(503); return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false, retry: true, message: 'busy' }) }); }
      // Not route.fetch(): it drops a multipart body's file parts. The real request goes on; its status is read below.
      return route.fallback();
    });
    w.page.on('response', async (r) => {
      if (!r.url().endsWith('/flow-files') || r.status() === 503) return;
      ffStatuses.push(r.status());
      if (r.status() >= 300) console.log(`     /flow-files ${r.status()}: ${(await r.text().catch(() => '')).slice(0, 300)}`);
    });
    const s3Before = s3Entries().length;
    const submitted = w.page.waitForRequest((r) => r.url().endsWith('/submit') && r.method() === 'POST');
    await contactForm(w.frame, phoneFor(4), null);
    const sub = await submitted;
    const body = JSON.parse(sub.postData() || '{}');
    const fa = body.flow_answers?.[0];
    console.log(`     /submit flow_answers[0]: ${JSON.stringify(fa)}`);
    expect(fa?.step_id === 'p1' && JSON.stringify(fa?.fields?.['p1-pics']) === '["kitchen.jpg"]' && fa?.fields?.['p1-type'] === 'p1-type-b', `${tag} B4: /submit's flow_answers[0] has the fields and the upload's file names`);
    expect(await waitFor(() => ffStatuses.includes(201), 25000), `${tag} B4: /flow-files 503 then the retry 201 (${ffStatuses.join(',')})`);
    expect(ffHits === 2, `${tag} B4: exactly two /flow-files requests (${ffHits})`);
    const lead = maxId('leads');
    expect(lead > leadsBefore, `${tag} B4: the lead was created`);
    const replay = w.frame.locator('.bubble').filter({ hasText: 'Project type: Supply and install' });
    expect(await waitFor(async () => (await w.frame.locator('img').evaluateAll((els) => els.filter((e) => /8164/.test(e.src) && e.complete && e.naturalWidth > 0).length)) >= 1, 10000), `${tag} B4: the replayed answer shows the attachment`);
    expect(await replay.count() >= 1, `${tag} B4: the replayed answer bubble`);
    const msgId = Number(sql(`select id from lead_messages where lead_id = ${lead} and body like 'Project type:%' order by id desc limit 1`) || 0);
    expect(msgId > 0 && sql(`select count(*) from lead_message_attachments where lead_message_id = ${msgId}`) === '1', `${tag} B4: the answer message has 1 attachment`);
    const run = JSON.parse(sql(`select answers from widget_flow_runs where lead_id = ${lead} order by id desc limit 1`) || '[]');
    const upv = run.find((a) => a.kind === 'form')?.fields?.find((f) => f.type === 'upload')?.value || '';
    console.log(`     walk run upload value: ${upv}`);
    expect(/kitchen.*\.jpg/.test(upv), `${tag} B4: the run's upload value is the stored name (${upv})`);
    expect(s3Entries().slice(s3Before).filter((x) => x.method === 'PUT' && !x.acl && x.path.includes(`lead-attachments/${lead}/`)).length === 1, `${tag} B4: the S3 stub logged the PUT`);
    await shot(w.page, 'B4-after-lead');
    await w.context.close();

    const s = await studio(vp, `/leads?lead=${lead}`);
    const section = s.page.locator('[data-flow-run]').filter({ visible: true }).first();
    if (!(await section.waitFor({ timeout: 60000 }).then(() => true).catch(() => false))) {
      await s.page.locator(`[data-lead-row="${lead}"]`).filter({ visible: true }).first().click().catch(() => {});
      await section.waitFor({ timeout: 30000 }).catch(() => {});
    }
    await section.locator('button[aria-expanded]').first().click().catch(() => {});
    const formRow = section.locator('[data-flow-form]');
    await formRow.waitFor({ timeout: 10000 }).catch(() => {});
    const img = formRow.locator('[data-flow-form-files] img');
    expect(await waitFor(async () => (await img.count()) === 1 && await img.first().evaluate((e) => e.complete && e.naturalWidth > 0), 10000), `${tag} B4: Leads shows the Answers row with the thumbnail`);
    await formRow.scrollIntoViewIfNeeded().catch(() => {});
    await shot(s.page, 'B4-leads');
    await s.context.close();
  }

  // ---- B7. Chris's Paneless Glass set-up (flow C): 'after', the Contact details node right after the quote form ----
  clearThrottle();
  if (ONLY.includes('7')) {
    const leadsBefore = maxId('leads');
    const w = await openWidget(vp, '/paneless.html', `B7-${tag}`);
    const { form, shown } = await walkForm(w);
    expect(shown, `${tag} B7: the quote form shows first, before any lead`);
    expect(await form.locator('input[type="email"], input[type="tel"]').count() === 0, `${tag} B7: no email or phone field in the form`);
    await fillForm(form, 'g1', { files: [JPG, PDF] });
    expect((await form.locator('.queue .chip .cname').allInnerTexts()).join(',') === 'kitchen.jpg,plan.pdf', `${tag} B7: both files listed`);
    await form.locator('button.send').click();
    const local = w.frame.locator('.bubble').filter({ hasText: 'Project type: Supply and install' });
    expect(await waitFor(async () => (await local.count()) >= 1, 5000), `${tag} B7: the local bubble with the answers`);
    expect((await local.first().innerText().catch(() => '')).includes('Photos or drawings: 2 files'), `${tag} B7: "Photos or drawings: 2 files"`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1, 8000), `${tag} B7: the contact details form comes right after the quote form`);
    expect(flowCalls(w.calls, /\/(submit|flow-answer|flow-files|flow\/start)$/).length === 0 && maxId('leads') === leadsBefore, `${tag} B7: nothing sent, no lead before the details`);
    if (tag === '390') expect(await noSideScroll(w.page), `${tag} B7: no horizontal scroll`);
    await shot(w.page, 'B7-details');
    const ff = [];
    w.page.on('response', (r) => { if (r.url().endsWith('/flow-files')) ff.push(r.status()); });
    const submitted = w.page.waitForRequest((r) => r.url().endsWith('/submit') && r.method() === 'POST');
    const phone = phoneFor(7);
    await contactForm(w.frame, phone, null);
    const sub = await submitted;
    const fa = JSON.parse(sub.postData() || '{}').flow_answers?.[0];
    console.log(`     /submit flow_answers[0]: ${JSON.stringify(fa)}`);
    expect(fa?.step_id === 'g1' && JSON.stringify(fa?.fields?.['g1-pics']) === '["kitchen.jpg","plan.pdf"]', `${tag} B7: /submit carries the form with both file names`);
    expect(await waitFor(() => ff.includes(201), 20000), `${tag} B7: /flow-files 201 after the lead exists (${ff.join(',')})`);
    expect(await waitFor(async () => (await bubbleWith(w.frame, 'Thanks! We will look at your project.').count()) >= 1, 15000), `${tag} B7: the flow continues after the details (message step)`);
    expect(await waitFor(async () => (await bubbleWith(w.frame, 'Passing you to the team.').count()) >= 1, 15000), `${tag} B7: … to the Team handoff`);
    expect(await waitFor(async () => (await shownImages(w.frame)) >= 1, 10000), `${tag} B7: the answer shows the image`);
    expect(await w.frame.locator('a, .file, .chip').filter({ hasText: 'plan.pdf' }).count() >= 1, `${tag} B7: … and the PDF`);
    await shot(w.page, 'B7-after-lead');
    const lead = maxId('leads');
    expect(lead > leadsBefore, `${tag} B7: the lead was created`);
    const run = sql(`select status, answers from widget_flow_runs where lead_id = ${lead} order by id desc limit 1`).split('\t');
    const entry = JSON.parse(run[1] || '[]').find((a) => a.kind === 'form');
    const upv = entry?.fields?.find((f) => f.type === 'upload')?.value || '';
    console.log(`     paneless run ${run[0]}; upload value ${upv}`);
    expect(run[0] === 'handed_off', `${tag} B7: the run reached the handoff (${run[0]})`);
    expect(/kitchen.*\.jpg/.test(upv) && /plan.*\.pdf/.test(upv), `${tag} B7: the run's upload value is the stored names`);
    const msgId = Number(sql(`select id from lead_messages where lead_id = ${lead} and body like 'Project type:%' order by id desc limit 1`) || 0);
    expect(msgId > 0 && sql(`select count(*) from lead_message_attachments where lead_message_id = ${msgId}`) === '2', `${tag} B7: 2 attachments on the answer message`);
    const contact = sql(`select coalesce(viewer_name,'NULL'), coalesce(viewer_phone,'NULL'), coalesce(viewer_email,'NULL') from leads where id = ${lead}`).split('\t');
    const digits = phone.replace(/\D/g, '');
    expect(contact[0] === 'Pat Quote' && contact[1].replace(/\D/g, '').endsWith(digits), `${tag} B7: the lead has the details form's name and mobile (${contact.join(', ')})`);
    await w.context.close();

    const s = await studio(vp, `/leads?lead=${lead}`);
    const section = s.page.locator('[data-flow-run]').filter({ visible: true }).first();
    if (!(await section.waitFor({ timeout: 60000 }).then(() => true).catch(() => false))) {
      await s.page.locator(`[data-lead-row="${lead}"]`).filter({ visible: true }).first().click().catch(() => {});
      await section.waitFor({ timeout: 30000 }).catch(() => {});
    }
    await section.locator('button[aria-expanded]').first().click().catch(() => {});
    const formRow = section.locator('[data-flow-form]');
    await formRow.waitFor({ timeout: 10000 }).catch(() => {});
    const text = await formRow.innerText().catch(() => '');
    expect(text.includes('Supply and install') && text.includes('3m x 2m') && text.includes('Needed by'), `${tag} B7: Leads Answers row shows the fields`);
    const img = formRow.locator('[data-flow-form-files] img');
    expect(await waitFor(async () => (await img.count()) === 1 && await img.first().evaluate((e) => e.complete && e.naturalWidth > 0), 10000), `${tag} B7: Leads shows the thumbnail`);
    expect(await formRow.locator('[data-flow-form-files] a').filter({ hasText: 'plan' }).count() === 1, `${tag} B7: Leads shows the PDF`);
    const page = await s.page.locator('body').innerText();
    // At phone width the Contact Details panel is not on the thread screen: the name (header) only; the mobile at 1440.
    expect(page.includes('Pat Quote') && (tag === '390' || page.replace(/\D/g, '').includes(digits)), `${tag} B7: Leads shows the contact from the details form`);
    if (tag === '390') expect(await noSideScroll(s.page), `${tag} B7: Leads no horizontal scroll`);
    await formRow.scrollIntoViewIfNeeded().catch(() => {});
    await shot(s.page, 'B7-leads');
    await s.context.close();
  }

  // ---- B8. A /flow-files that fails (500): the chat's error and the files back in the typing box ----
  clearThrottle();
  if (ONLY.includes('8')) {
    const leadsBefore = maxId('leads');
    const w = await openWidget(vp, '/quote.html', `B8-${tag}`);
    let hits = 0;
    await w.context.route('**/flow-files', (route) => { hits += 1; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'Something went wrong.' }) }); });
    const { form, shown } = await walkForm(w);
    expect(shown, `${tag} B8: the walk form`);
    await fillForm(form, 'p1', { files: [JPG] });
    await form.locator('button.send').click();
    await w.frame.locator('#f-name').waitFor({ timeout: 8000 });
    await contactForm(w.frame, phoneFor(8), null);
    const err = w.frame.locator('.composer .err');
    expect(await waitFor(async () => (await err.count()) === 1, 15000), `${tag} B8: an error under the typing box`);
    expect((await err.innerText().catch(() => '')).trim() === "Your files couldn't be sent. Please attach them here.", `${tag} B8: worded "Your files couldn't be sent. Please attach them here."`);
    expect((await w.frame.locator('.composer .queue .chip .cname').allInnerTexts()).join(',') === 'kitchen.jpg', `${tag} B8: kitchen.jpg back in the composer`);
    expect(hits === 1, `${tag} B8: a 500 is not retried (${hits} request)`);
    const lead = maxId('leads');
    expect(lead > leadsBefore && sql(`select count(*) from lead_message_attachments a join lead_messages m on m.id = a.lead_message_id where m.lead_id = ${lead}`) === '0', `${tag} B8: the lead exists, nothing attached`);
    if (tag === '390') expect(await insideViewport(w.frame.locator('.composer .queue').first(), 390), `${tag} B8: the queued file inside the viewport`);
    await shot(w.page, 'B8-files-failed');
    await w.context.close();
  }

  // ---- B6. The builder's Test panel and Preview show the form (flow B) ----
  if (ONLY.includes('6')) {
    const s = await studio(vp, '/marketplace');
    const page = s.page;
    await page.getByText('Front Desk', { exact: false }).first().waitFor({ timeout: 90000 });
    await wait(1500);
    await page.locator('button', { hasText: /^\s*Manage\s*$/ }).first().click();
    const edit = page.locator('button', { hasText: /^\s*Edit\s*$/ }).first();
    await edit.waitFor({ timeout: 20000 });
    await edit.click();
    const row = page.locator('[data-flow-row]').filter({ hasText: 'E2E quote (page)' });
    await row.waitFor({ timeout: 30000 });
    await row.getByRole('button').first().click();
    const root = page.locator('[data-cfb-root]');
    await root.waitFor();
    await root.getByRole('tab', { name: 'Test flow' }).click();
    const tp = root.getByRole('tabpanel');
    const tform = tp.locator('[data-test-form]');
    expect(await tform.waitFor({ timeout: 10000 }).then(() => true).catch(() => false), `${tag} B6: the Test panel shows the form`);
    const tlabels = await tform.locator('label').allInnerTexts();
    expect(tlabels.length === 6 && tlabels[0].includes('Project type') && tlabels[1] === 'Measurements', `${tag} B6: Test panel labels (${tlabels.join(' | ')})`);
    await tform.getByRole('button', { name: /^Send/ }).click();
    expect(await tform.getByText('This field is required.').count() === 1, `${tag} B6: Test panel required error`);
    await tform.locator('#cfb-test-field-p1-type').selectOption('p1-type-a');
    await tform.locator('#cfb-test-field-p1-size').fill('2m');
    await tform.getByRole('button', { name: /^Send/ }).click();
    expect(await waitFor(async () => (await tp.getByText('Project type: Supply only').count()) >= 1, 5000), `${tag} B6: Test panel Send shows the readable answer`);
    if (tag === '390') expect(await noSideScroll(page), `${tag} B6: no horizontal scroll (Test panel)`);
    await shot(page, 'B6-test');
    // Preview: the homepage preview with this flow's page.
    const previewBtn = root.getByRole('button', { name: /^Preview$/ });
    if (await previewBtn.count()) {
      await previewBtn.click();
      const pform = page.locator('form.fform');
      const launcher = page.locator('button.launcher, button.tab-launcher, button.mark-launcher').first();
      await launcher.waitFor({ timeout: 20000 }).catch(() => {});
      await wait(1500);
      if (await pform.count() === 0 && await launcher.count()) { await launcher.click(); await wait(1200); }
      if (await pform.count() === 0) { const chip = page.locator('.callout, .pchips .fchip').first(); if (await chip.count()) { await chip.click().catch(() => {}); await wait(1000); } }
      const shown = await pform.first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
      expect(shown, `${tag} B6: Preview shows the form`);
      if (shown) {
        const plabels = await pform.first().locator('.flabel').allInnerTexts();
        expect(plabels.length === 6 && /Project type\s*\*/.test(plabels[0]) && plabels[1] === 'Measurements', `${tag} B6: Preview labels (${plabels.join(' | ')})`);
        await pform.first().locator('button.send').click();
        expect(await pform.first().locator('.err').filter({ hasText: 'This field is required.' }).count() === 1, `${tag} B6: Preview required error`);
        const pbg = await pform.first().locator('button.send').evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(pbg === BRAND, `${tag} B6: Preview Send is the theme colour (${pbg})`);
      }
      await shot(page, 'B6-preview');
    } else expect(false, `${tag} B6: a Preview button`);
    await s.context.close();
  }
}

await browser.close();
console.log(`\nchecks: ${checks}; per width: ${JSON.stringify(tally)}`);
console.log(failures ? `\n${failures} FAILED` : '\nALL OK');
process.exit(failures ? 1 : 0);
