// Chip and a request for a person (Chris, 2 Jan 2027), real local end-to-end: the real local web API (127.0.0.1:8102)
// through this checkout's Vite dev server (localhost:5182, /api proxy), the real widget on a host page (localhost:8122),
// real Studio signed in as the owner (its heartbeat and notifications poll) and the OpenAI stub (c2jan-openai-stub.mjs on
// 8121). Every non-local request is aborted. At 1440 and 390:
//   1. nobody online: honest reply + the details form for an anonymous visitor;
//   2. Studio open (heartbeating): "letting the team know", the "Visitor wants to talk to someone" bell, Studio rings once
//      (AudioContext spy: one 440 + 480 Hz ring, never the 880 Hz two-beep); the model's marker path too;
//   3. a closed date today: the closed wording with its name, the form, nobody on the header;
//   4. Closed dates in the builder: add / save / reload / remove / save.
//   CP_E2E_DIR=<dir with seed.json, token.txt, openai-stub.log> CP_SHOTS=<dir> CP_API=<API worktree> node tests/widget/ui/c2jan-chip-person-live.mjs
import { readFileSync, mkdirSync, existsSync } from 'fs';
import { execSync } from 'child_process';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.CP_E2E_DIR;
const OUT = process.env.CP_SHOTS;
const API = process.env.CP_API;
if (!E || !OUT || !API) throw new Error('CP_E2E_DIR, CP_SHOTS and CP_API are required');
mkdirSync(OUT, { recursive: true });
const STUDIO = 'http://localhost:5182';
const HOST = 'http://localhost:8122';
const PHP = 'PATH=/opt/homebrew/opt/php/bin:/opt/homebrew/bin:$PATH';
const sql = (q) => execSync(`/opt/homebrew/bin/mysql -uroot -h127.0.0.1 stasht_testing_p2 -N -e ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();
const seed = (mode) => execSync(`cd ${JSON.stringify(API)} && ${PHP} E2E_DIR=${JSON.stringify(E)} MODE=${mode} php .superpowers/sdd/2027-01-02-chip-person/seed.php`, { encoding: 'utf8', shell: '/bin/zsh' });
// /flow/start allows 3 a minute per IP: the local file cache is cleared (this also forgets presence) before each width.
const clearCache = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} php artisan cache:clear`, { encoding: 'utf8', shell: '/bin/zsh' });
const STUB_LOG = `${E}/openai-stub.log`;
const stubEntries = () => (existsSync(STUB_LOG) ? readFileSync(STUB_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);
const WIDTHS = (process.env.CP_WIDTHS || '1440,390').split(',');
const ONLY = process.env.CP_ONLY || '1234';
let failures = 0;
const expect = (cond, label) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failures += 1;
};
const JOINING = "I'm letting the team know now, someone will join you here.";
const TOLD = 'The team has been told, someone will join you here.';
const NOBODY_ANON = "No one from the team is available right now. Leave your name and number and they'll get back to you as soon as they can.";
const CLOSED_ANON = "We're closed today for E2E Holiday. No one from the team is available right now. Leave your name and number and they'll get back to you when they're back tomorrow.";

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });

async function ctx(viewport, label) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/Toronto' });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (!local(u)) return route.abort('blockedbyclient');
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(new URL(u).pathname)) return route.abort('blockedbyclient');
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${label}] pageerror: ${e.message}`));
  return { context, page };
}

async function studio(viewport, path = '/') {
  const s = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const token = readFileSync(`${E}/token.txt`, 'utf8').trim();
  const st = await ctx(viewport, 'studio');
  await st.context.addInitScript(([ls]) => {
    if (!sessionStorage.getItem('e2e-seeded')) {
      sessionStorage.setItem('e2e-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    // AudioContext spy: every oscillator and the frequencies it was given (the ring is 440 + 480 Hz; the two-beep 880/1175).
    window.__osc = [];
    const Real = window.AudioContext || window.webkitAudioContext;
    if (Real) {
      window.AudioContext = class extends Real {
        createOscillator() {
          const o = super.createOscillator();
          const rec = { hz: [], at: Date.now() };
          window.__osc.push(rec);
          const f = o.frequency;
          const orig = f.setValueAtTime.bind(f);
          f.setValueAtTime = (v, t) => { rec.hz.push(v); return orig(v, t); };
          return o;
        }
      };
    }
  }, [{ stasht_token: token, stasht_user: s.owner, view_type: 'personal' }]);
  await st.page.goto(`${STUDIO}${path}`);
  return st;
}

async function openWidget(viewport, label) {
  const s = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
  const w = await ctx(viewport, label);
  await w.page.goto(`${HOST}/`);
  const frame = w.page.frameLocator(`#stasht-widget-${s.widget}`);
  await frame.locator('#w-launcher').waitFor({ timeout: 30000 });
  await wait(800);
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await wait(600);
  await frame.locator('.fchip', { hasText: 'Ask a question' }).first().click();
  await wait(700);
  return { ...w, frame };
}

async function ask(frame, text) {
  await frame.locator('#c-input').fill(text);
  await frame.locator('#c-send').click();
}
async function waitFor(fn, ms = 15000, step = 250) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await fn()) return true;
    await wait(step);
  }
  return false;
}
const hasBubble = async (frame, text) => (await frame.locator('.bubble').filter({ hasText: text }).count()) > 0;
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const teamOnline = () => JSON.parse(execSync(`curl -s ${STUDIO}/api/react/widget-embed/w_clisaqbxfp/team`, { encoding: 'utf8' })).data.team_online.length;
const newestLeadAfter = (id) => Number(sql(`select coalesce(max(id),0) from leads where widget_id=29576 and id>${id}`));

for (const [vp, tag] of [[{ width: 1440, height: 900 }, '1440'], [{ width: 390, height: 844 }, '390']].filter(([, t]) => WIDTHS.includes(t))) {
  console.log(`\n==== ${tag} ====`);
  seed('base');
  clearCache();
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${tag}.png` });

  // ---- 1. nobody online ----
  if (ONLY.includes('1')) {
    expect(teamOnline() === 0, `${tag} 1: nobody online to start with`);
    const before = Number(sql('select coalesce(max(id),0) from leads'));
    const w = await openWidget(vp, `1-${tag}`);
    await ask(w.frame, 'Can I speak with someone?');
    expect(await waitFor(() => hasBubble(w.frame, 'No one from the team is available right now')), `${tag} 1: the honest reply`);
    const bubble = await w.frame.locator('.bubble').filter({ hasText: 'No one from the team' }).first().innerText();
    expect(bubble.includes(NOBODY_ANON), `${tag} 1: worded "${NOBODY_ANON}"`);
    expect(!(await hasBubble(w.frame, 'shortly')), `${tag} 1: never "shortly"`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} 1: the details form for the anonymous visitor`);
    const lead = newestLeadAfter(before);
    expect(lead > 0 && sql(`select count(*) from notifications where lead_id=${lead} and type='lead_person_request'`) === '0', `${tag} 1: no person alert (nobody to call in)`);
    if (tag === '390') expect(await noSideScroll(w.page), `${tag} 1: no horizontal scroll`);
    await shot(w.page, '1-nobody');
    await w.context.close();
  }

  // ---- 2. Studio open: the team is called in and Studio rings once ----
  let st = null;
  let tab2 = null;
  if (ONLY.includes('2') || ONLY.includes('3')) {
    st = await studio(vp, '/');
    // A second Studio tab in the same browser (shared localStorage): the alert must ring once in total.
    tab2 = await st.context.newPage();
    await tab2.goto(`${STUDIO}/leads`);
    expect(await waitFor(async () => teamOnline() > 0, 30000, 1000), `${tag} 2: Studio's heartbeat puts the owner online`);
    await wait(4000); // the first notifications poll seeds what is already there (silent)
  }
  if (ONLY.includes('2')) {
    const before = Number(sql('select coalesce(max(id),0) from leads'));
    const oscBefore = await st.page.evaluate(() => window.__osc.length);
    const osc2Before = await tab2.evaluate(() => window.__osc.length);
    const w = await openWidget(vp, `2-${tag}`);
    await ask(w.frame, 'Can I speak with someone?');
    expect(await waitFor(() => hasBubble(w.frame, JOINING)), `${tag} 2: "${JOINING}"`);
    await wait(1500);
    expect((await w.frame.locator('#f-name').count()) === 0, `${tag} 2: no details form (someone is coming)`);
    const lead = newestLeadAfter(before);
    const bell = sql(`select concat(type,'|',title) from notifications where lead_id=${lead} and type='lead_person_request' order by id limit 1`);
    expect(bell === 'lead_person_request|Visitor wants to talk to someone', `${tag} 2: bell "Visitor wants to talk to someone" (${bell})`);
    await shot(w.page, '2-joining');

    // Studio's next notifications poll (30 s while visible) rings once.
    const rang = await waitFor(async () => (await st.page.evaluate(() => window.__osc.length)) > oscBefore
      || (await tab2.evaluate(() => window.__osc.length)) > osc2Before, 75000, 1000);
    await wait(35000); // both tabs have polled at least once since the alert
    const osc = [...await st.page.evaluate((n) => window.__osc.slice(n), oscBefore), ...await tab2.evaluate((n) => window.__osc.slice(n), osc2Before)];
    expect(rang, `${tag} 2: Studio played a sound after the alert`);
    expect(osc.length === 2 && osc.map((o) => o.hz[0]).sort().join(',') === '440,480', `${tag} 2: one ring of 440 + 480 Hz across both tabs (${JSON.stringify(osc.map((o) => o.hz))})`);
    expect(!osc.some((o) => o.hz.includes(880)), `${tag} 2: not the two-beep`);
    await wait(35000); // the poll after: no second ring for the same alert
    expect((await st.page.evaluate(() => window.__osc.length)) + (await tab2.evaluate(() => window.__osc.length)) === oscBefore + osc2Before + 2, `${tag} 2: rings once only`);
    await shot(st.page, '2-studio');

    // Asked again in other words (the model's marker), before anyone replied: "already told", no second alert.
    const stubBefore = stubEntries().length;
    await ask(w.frame, "I'd rather sort this out with one of your folks");
    expect(await waitFor(() => hasBubble(w.frame, TOLD)), `${tag} 2b: asked again: "${TOLD}"`);
    const stub = stubEntries().slice(stubBefore);
    expect(stub.length === 1 && stub[0].content === 'WANTS_PERSON' && stub[0].person_rule, `${tag} 2b: the model was asked (with the person rule) and said WANTS_PERSON`);
    await wait(1500);
    expect(sql(`select count(*) from notifications where lead_id=${lead} and type='lead_person_request'`) === '1', `${tag} 2b: no second person alert`);
    // An ordinary question about availability is answered, never taken for a person request.
    await ask(w.frame, 'Is anyone available for a delivery in March?'); // ("install" would hit the anonymous needs-a-person rule, as before)
    expect(await waitFor(() => hasBubble(w.frame, 'Stub answer')), `${tag} 2c: an ordinary question gets an answer`);
    await w.context.close();
  }

  // ---- 3. a closed date today ----
  if (ONLY.includes('3')) {
    seed('closed');
    const w = await openWidget(vp, `3-${tag}`);
    await ask(w.frame, 'is anyone there?');
    expect(await waitFor(() => hasBubble(w.frame, "We're closed today for E2E Holiday")), `${tag} 3: the closed date's name`);
    const bubble = await w.frame.locator('.bubble').filter({ hasText: "We're closed today" }).first().innerText();
    expect(bubble.includes(CLOSED_ANON), `${tag} 3: worded "${CLOSED_ANON}"`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} 3: the details form`);
    expect(teamOnline() === 0, `${tag} 3: nobody shown online on a closed date (Studio still open)`);
    await shot(w.page, '3-closed');
    await w.context.close();
    seed('base');
  }
  if (st) await st.context.close();

  // ---- 4. Closed dates in the builder ----
  if (ONLY.includes('4')) {
    seed('builder');
    const b = await studio(vp, '/marketplace');
    const page = b.page;
    const openBuilder = async () => {
      await page.getByText('Front Desk', { exact: false }).first().waitFor({ timeout: 60000 });
      await wait(1500);
      await page.locator('button', { hasText: /^\s*Manage\s*$/ }).first().click();
      const edit = page.locator('button', { hasText: /^\s*Edit\s*$/ }).first();
      await edit.waitFor({ timeout: 20000 });
      await edit.click();
      await wait(1500);
      return true;
    };
    await shot(page, '4-marketplace');
    expect(await openBuilder().catch((e) => { console.log(String(e).slice(0, 300)); return false; }), `${tag} 4: opened the Homepage widget's builder`);
    await shot(page, '4-opened');
    const section = page.locator('[data-section="closed-dates"]');
    const found = await waitFor(async () => (await section.count()) > 0, 20000);
    expect(found, `${tag} 4: the Closed dates list is in Business hours`);
    if (found) {
      await section.scrollIntoViewIfNeeded();
      await section.getByRole('button', { name: 'Add date' }).click();
      await section.locator('input[type="date"]').first().fill('2027-12-25');
      await section.getByLabel('Name for closed date 1').fill('Christmas Day');
      await shot(page, '4-added');
      if (tag === '390') expect(await noSideScroll(page), `${tag} 4: no horizontal scroll`);
      await page.getByRole('button', { name: /^Save/ }).first().click();
      await wait(1500);
      await shot(page, '4-after-save');
      console.log('alerts:', JSON.stringify(await page.locator('[role="alert"]').allInnerTexts()));
      const saved = await waitFor(() => sql("select json_extract(theme,'$.closed_dates') from widgets where id=29576").includes('Christmas Day'), 15000, 500);
      expect(saved, `${tag} 4: saved into the widget (theme.closed_dates)`);
      // Reload: it is still there.
      await page.goto(`${STUDIO}/marketplace`); // a fresh load: the builder reads the widget from the API again
      await wait(2500);
      await openBuilder().catch((e) => console.log('reopen:', String(e).slice(0, 200)));
      await shot(page, '4-reopen');
      await section.waitFor({ timeout: 20000 });
      await section.scrollIntoViewIfNeeded();
      expect((await section.locator('input[type="date"]').first().inputValue()) === '2027-12-25'
        && (await section.getByLabel('Name for closed date 1').inputValue()) === 'Christmas Day', `${tag} 4: still there after a reload`);
      await shot(page, '4-reloaded');
      await section.getByRole('button', { name: 'Remove closed date 1' }).click();
      await page.getByRole('button', { name: /^Save/ }).first().click();
      const removed = await waitFor(() => { const v = sql("select coalesce(json_extract(theme,'$.closed_dates'),'none') from widgets where id=29576"); return v === 'none' || v === 'NULL'; }, 15000, 500);
      expect(removed, `${tag} 4: removed and saved`);
      await shot(page, '4-removed');
    }
    await b.context.close();
    seed('base');
  }
}

await browser.close();
console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
