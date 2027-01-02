// The Visitor question step (Chris, 31 Dec 2026), real local end-to-end: the real local web API (127.0.0.1:8010) through
// this checkout's Vite dev server (localhost:5173, /api proxy), the real widget, host pages on localhost:8020 and the
// OpenAI stub (c31dec-openai-stub.mjs on 8031, the API's OPENAI_BASE_URI). Nothing else is mocked; every non-local request
// is aborted. Scenarios A-E at 1440 and at 390 (the seed is re-run between the two).
//   VQ_E2E_DIR=<dir with seed.json, token.txt, openai-stub.log, baseline.json> VQ_SHOTS=<dir> VQ_API=<API worktree> \
//   node tests/widget/ui/c31dec-visitor-question-live.mjs
import { readFileSync, mkdirSync, existsSync } from 'fs';
import { execSync } from 'child_process';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.VQ_E2E_DIR;
const OUT = process.env.VQ_SHOTS;
const API = process.env.VQ_API;
if (!E || !OUT || !API) throw new Error('VQ_E2E_DIR, VQ_SHOTS and VQ_API are required');
mkdirSync(OUT, { recursive: true });
const STUB_LOG = `${E}/openai-stub.log`;
const PHP = 'PATH=/opt/homebrew/opt/php/bin:/opt/homebrew/bin:$PATH';
const sql = (q) => execSync(`/opt/homebrew/bin/mysql -uroot -h127.0.0.1 stasht_testing_products -N -e ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();
const reseed = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} E2E_DIR=${JSON.stringify(E)} php .superpowers/sdd/2026-12-31-visitor-question/seed.php`, { encoding: 'utf8', shell: '/bin/zsh' });
// /flow/start allows 3 a minute per visitor IP: the local file cache (throttles only) is cleared between scenarios.
const clearThrottle = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} php artisan cache:clear`, { encoding: 'utf8', shell: '/bin/zsh' });
const stubEntries = () => (existsSync(STUB_LOG) ? readFileSync(STUB_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);

// VQ_ONLY=ABCDE (default all) and VQ_WIDTHS=1440,390 (default both) narrow a re-run.
const ONLY = process.env.VQ_ONLY || 'ABCDE';
const WIDTHS = (process.env.VQ_WIDTHS || '1440,390').split(',');
let failures = 0;
const expect = (cond, label) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failures += 1;
};

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });

async function ctx(viewport, label) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Toronto' });
  const calls = [];
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (!local(u)) return route.abort('blockedbyclient');
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(new URL(u).pathname)) return route.abort('blockedbyclient');
    return route.continue();
  });
  context.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/api/')) calls.push({ m: r.method(), p: u.pathname, req: r });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${label}] pageerror: ${e.message}`));
  return { context, page, calls };
}

async function studio(viewport) {
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const token = readFileSync(`${E}/token.txt`, 'utf8').trim();
  const s = await ctx(viewport, 'studio');
  await s.context.addInitScript(([ls]) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [{ stasht_token: token, stasht_user: seed.owner, view_type: 'personal' }]);
  return s;
}

const maxId = (table) => Number(sql(`select coalesce(max(id), 0) from ${table}`));
const flowCalls = (calls, re) => calls.filter((c) => re.test(c.p));

async function openWidget(viewport, path, label) {
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const w = await ctx(viewport, label);
  await w.page.goto(`http://localhost:8020${path}`);
  const frame = w.page.frameLocator(`#stasht-widget-${seed.widget}`);
  await frame.locator('#w-launcher').waitFor({ timeout: 30000 });
  await wait(800);
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await wait(600);
  return { ...w, frame, seed };
}

async function tapAsk(frame) {
  await frame.locator('.fchip', { hasText: 'Ask a question' }).first().click();
  await wait(700);
}

async function ask(frame, text) {
  await frame.locator('#c-input').fill(text);
  await frame.locator('#c-send').click();
}

const bubbleCount = (frame, re) => frame.locator('.bubble').filter({ hasText: re }).count();
async function waitFor(fn, ms = 15000, step = 250) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await fn()) return true;
    await wait(step);
  }
  return false;
}

async function inViewport(page, frame, selector, width) {
  const box = await frame.locator(selector).first().boundingBox();
  return !!box && box.x >= 0 && box.x + box.width <= width + 0.5;
}

for (const [vp, tag] of [[{ width: 1440, height: 900 }, '1440'], [{ width: 390, height: 844 }, '390']].filter(([, t]) => WIDTHS.includes(t))) {
  console.log(`\n==== ${tag} ====`);
  reseed();
  const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${tag}.png` });

  // ---- A. 'never' flow: two questions, Continue to the handoff ----
  clearThrottle();
  if (ONLY.includes('A')) {
    const w = await openWidget(vp, '/', `A-${tag}`);
    await tapAsk(w.frame);
    await w.frame.locator('.bubble', { hasText: "Anything else you'd like to know?" }).waitFor();
    expect(await w.frame.locator('#c-input').count() === 1, `${tag} A1: the typing box shows`);
    expect(await w.frame.locator('.send.fcontinue', { hasText: 'Next' }).count() === 1, `${tag} A1: the Next button shows`);
    expect(flowCalls(w.calls, /flow\/(start|reply)/).length === 0, `${tag} A1: no /flow/start or /flow/reply yet`);
    if (tag === '390') {
      expect(await w.page.evaluate(() => document.documentElement.scrollWidth <= 390), `${tag} A1: no horizontal scroll on the host page`);
      expect(await inViewport(w.page, w.frame, '.send.fcontinue', 390), `${tag} A1: the Next button is inside the viewport`);
    }
    await shot(w.page, 'A1');

    const leadBefore = maxId('leads');
    const stubBefore = stubEntries().length;
    await ask(w.frame, 'Do you have oak?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /^Stub answer/)) >= 1), `${tag} A2: the AI answer shows`);
    expect(flowCalls(w.calls, /flow\/start$/).length === 1 && flowCalls(w.calls, /flow\/reply$/).length === 0, `${tag} A2: exactly one /flow/start, no /flow/reply`);
    const lead = maxId('leads');
    expect(lead > leadBefore, `${tag} A2: a new lead`);
    expect(sql(`select coalesce(viewer_phone, 'NULL') from leads where id = ${lead}`) === 'NULL', `${tag} A2: the lead has no phone`);
    const e1 = stubEntries().slice(stubBefore).at(-1);
    expect(!!e1 && e1.owner_instructions && e1.has_e2e_marker, `${tag} A2: the AI prompt carried the step's instructions`);

    await ask(w.frame, 'Do you deliver?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /^Stub answer/)) >= 2), `${tag} A3: a second AI answer`);
    expect(flowCalls(w.calls, /\/messages$/).some((c) => c.m === 'POST'), `${tag} A3: the second question went to POST /messages`);

    const run = sql(`select status, current_step_id, answers from widget_flow_runs where lead_id = ${lead} order by id desc limit 1`);
    expect(/^running\tq1\t/.test(run) && run.includes('2 questions asked'), `${tag} A4: run running on q1, "2 questions asked"`);
    const alerts = Number(sql(`select count(*) from notifications where lead_id = ${lead}`));
    expect(alerts >= 1, `${tag} A4: the team alert is recorded (notifications: ${alerts})`);
    const errs = execSync(`grep -c "local.ERROR" ${JSON.stringify(`${API}/storage/logs/laravel.log`)} || true`, { encoding: 'utf8' }).trim();
    console.log(`     laravel.log ERROR lines so far: ${errs}`);

    const before = w.calls.length;
    const answered = w.page.waitForResponse((r) => r.url().endsWith('/flow-answer'));
    await w.frame.locator('.send.fcontinue', { hasText: 'Next' }).click();
    const res = await (await answered).json();
    expect(res?.data?.message === null, `${tag} A5: /flow-answer's message is null`);
    expect(w.calls.slice(before).filter((c) => /flow-answer$/.test(c.p)).length === 1, `${tag} A5: one POST /flow-answer`);
    expect(await waitFor(async () => (await bubbleCount(w.frame, /Passing you to the team/)) === 1), `${tag} A5: the handoff bubble shows`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} A5: the in-chat details form replaces the typing box`);
    await shot(w.page, 'A2');

    // Studio as the owner: the run's Answers (inline in the thread, collapsed; 2 Jan 2027) and the thread.
    const s = await studio(vp);
    await s.page.goto(`http://localhost:5173/leads?lead=${lead}`);
    const section = s.page.locator('[data-flow-run]').filter({ visible: true }).first();
    const found = await section.waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
    if (!found) {
      await s.page.locator(`[data-lead-row="${lead}"]`).filter({ visible: true }).first().click().catch(() => {});
      await section.waitFor({ timeout: 30000 }).catch(() => {});
    }
    await section.locator('button[aria-expanded]').first().click().catch(() => {});
    const text = await section.innerText().catch(() => '');
    expect(text.includes('Questions') && text.includes('2 questions asked'), `${tag} A6: Answers row "Questions" / "2 questions asked"`);
    const page = await s.page.content();
    expect(page.includes('Do you have oak?') && page.includes('Do you deliver?') && (page.match(/Stub answer \d+/g) || []).length >= 2, `${tag} A6: the thread shows both questions and both answers`);
    await shot(s.page, 'A3');
    await s.context.close();
    await w.context.close();
  }

  // ---- B. 'after' flow: the form first; a rep's reply stops the AI and the Next button ----
  clearThrottle();
  if (ONLY.includes('B')) {
    const w = await openWidget(vp, '/after.html', `B-${tag}`);
    await tapAsk(w.frame);
    expect(await w.frame.locator('#f-name').count() === 1, `${tag} B1: the contact form comes first`);
    expect(await bubbleCount(w.frame, /Anything else you'd like to know/) === 0, `${tag} B1: no question bubble before the form`);
    await w.frame.locator('#f-name').fill('Pat Visitor');
    // A number no other lead has (a known phone would reuse that lead): one per width.
    await w.frame.locator('#f-mobile').pressSequentially(tag === '1440' ? '(416) 555-0171' : '(416) 555-0172');
    await w.frame.locator('#f-send').click();
    expect(await waitFor(async () => (await w.frame.locator('.send.fcontinue', { hasText: 'Next' }).count()) === 1, 20000), `${tag} B1: the live chat shows the question with Next`);
    const lead = Number(sql('select lead_id from widget_flow_runs order by id desc limit 1'));
    await ask(w.frame, 'Is oak in stock?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /^Stub answer/)) >= 1), `${tag} B2: the AI answers`);

    const s = await studio(vp);
    await s.page.goto(`http://localhost:5173/leads?lead=${lead}`);
    const box = s.page.getByPlaceholder(/Type a message to/).filter({ visible: true }).first();
    const opened = await box.waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
    if (!opened) {
      await s.page.locator(`[data-lead-row="${lead}"]`).filter({ visible: true }).first().click().catch(() => {});
      await box.waitFor({ timeout: 30000 }).catch(() => {});
    }
    await wait(2000); // the drawer settles (the channel is picked once the visitor's presence is known)
    const via = s.page.getByRole('button', { name: /^via / }).filter({ visible: true }).first();
    if (!/Website chat/.test(await via.innerText().catch(() => ''))) {
      await via.click();
      await s.page.getByRole('button', { name: /^Website chat/ }).filter({ visible: true }).first().click();
    }
    console.log(`     studio composer: ${await via.innerText().catch(() => '?')}`);
    await box.fill('Hi, Royal here');
    const send = s.page.getByRole('button', { name: /^Send$/ }).filter({ visible: true }).first();
    if (!(await waitFor(() => send.isEnabled(), 10000))) {
      console.log(`     DEBUG box value: ${JSON.stringify(await box.inputValue().catch(() => '?'))}; textareas: ${await s.page.locator('textarea').filter({ visible: true }).count()}`);
      await shot(s.page, 'B-debug');
    }
    await send.click();
    expect(await waitFor(async () => (await w.frame.locator('.bubble', { hasText: 'Hi, Royal here' }).count()) === 1, 20000), `${tag} B3: the widget shows the rep's reply`);
    expect(await w.frame.locator('.sys.joined').count() >= 1, `${tag} B3: the joined line shows`);
    expect(await w.frame.locator('.send.fcontinue').count() === 0, `${tag} B3: the Next button is gone`);
    expect(sql(`select status from widget_flow_runs where lead_id = ${lead} order by id desc limit 1`) === 'stopped', `${tag} B3: the run is stopped`);
    await shot(w.page, 'B1');
    const stubBefore = stubEntries().length;
    const answersBefore = await bubbleCount(w.frame, /^Stub answer/);
    await ask(w.frame, 'Still there?');
    await wait(5000);
    expect(stubEntries().length === stubBefore && (await bubbleCount(w.frame, /^Stub answer/)) === answersBefore, `${tag} B4: no AI answer after the rep joined`);
    await s.context.close();
    await w.context.close();
  }

  // ---- C. The AI off: "Thanks, the team will reply here." once, Next stays ----
  clearThrottle();
  sql(`update widgets set ai_enabled = 0 where id = ${seed.widget_db_id}`);
  if (ONLY.includes('C')) {
    const w = await openWidget(vp, '/', `C-${tag}`);
    await tapAsk(w.frame);
    await ask(w.frame, 'Do you have oak?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /Thanks, the team will reply here/)) === 1), `${tag} C1: the can't-answer line`);
    // An anonymous visitor the AI can't answer is asked for their details (review, 1 Jan 2027), as no-form chats are.
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} C1: the details form comes (anonymous visitor)`);
    await wait(1500);
    expect(await bubbleCount(w.frame, /Thanks, the team will reply here/) === 1, `${tag} C1: the line only once`);
    await shot(w.page, 'C1');
    await w.context.close();
  }
  sql(`update widgets set ai_enabled = 1 where id = ${seed.widget_db_id}`);

  // ---- D. The last step: no Next, the chat stays open ----
  clearThrottle();
  if (ONLY.includes('D')) {
    const w = await openWidget(vp, '/last.html', `D-${tag}`);
    await tapAsk(w.frame);
    await w.frame.locator('.bubble', { hasText: "Anything else you'd like to know?" }).waitFor();
    expect(await w.frame.locator('.send.fcontinue').count() === 0, `${tag} D1: no Next on the last step`);
    await ask(w.frame, 'First question?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /^Stub answer/)) >= 1), `${tag} D1: first answer`);
    await ask(w.frame, 'Second question?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /^Stub answer/)) >= 2), `${tag} D1: second answer`);
    expect(await w.frame.locator('#c-input').count() === 1, `${tag} D1: the typing box stays`);
    await shot(w.page, 'D1');
    await w.context.close();
  }

  // ---- E. Next before any question; a pricing ask on a pricing flow ----
  clearThrottle();
  if (ONLY.includes('E')) {
    const leads = maxId('leads');
    const w = await openWidget(vp, '/', `E1-${tag}`);
    await tapAsk(w.frame);
    const before = w.calls.length;
    await w.frame.locator('.send.fcontinue', { hasText: 'Next' }).click();
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} E1: the handoff's contact form shows locally`);
    const later = w.calls.slice(before).filter((c) => !/\/(config|team|flow-targets)/.test(c.p));
    expect(later.length === 0, `${tag} E1: no API call for the Next (${later.map((c) => c.p).join(', ')})`);
    expect(maxId('leads') === leads, `${tag} E1: no lead yet`);
    await shot(w.page, 'E1');
    await w.context.close();
  }
  if (ONLY.includes('E')) {
    const w = await openWidget(vp, '/pricing.html', `E2-${tag}`);
    await tapAsk(w.frame);
    const stubBefore = stubEntries().length;
    await ask(w.frame, 'How much is the oak?');
    expect(await waitFor(async () => (await bubbleCount(w.frame, /Happy to get you pricing/)) === 1, 20000), `${tag} E2: the pricing lead-in line`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} E2: the in-chat details form`);
    expect(flowCalls(w.calls, /flow\/start$/).length === 1, `${tag} E2: one /flow/start`);
    expect(stubEntries().slice(stubBefore).filter((e) => !e.json).length === 0, `${tag} E2: no AI answer for the pricing ask`);
    await shot(w.page, 'E2');
    await w.context.close();
  }
}

await browser.close();
console.log(failures ? `\n${failures} FAILED` : '\nALL OK');
process.exit(failures ? 1 : 0);
