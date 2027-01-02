// "Every year" closed dates (Chris, 2 Jan 2027), real local end-to-end: the real local web API (127.0.0.1:8107) through
// this checkout's Vite dev server (localhost:5187, /api proxy), the real widget on a host page (localhost:8127), real Studio
// signed in as the owner and the OpenAI stub (c2jan-openai-stub.mjs on 8128). Every non-local request is aborted. At 1440
// and 390:
//   Y1. Closed dates in the builder: a new row is Every year; add a yearly and a one-off, save, reload (persisted, the
//       Every year row is a day + month picker with no year), untick (full date, next upcoming) / tick, save, remove.
//   Y2. A yearly date on today's month and day set in a past year (2026): Studio open, yet nobody is shown online and
//       Chip gives the closed wording with its name.
//   CY_E2E_DIR=<dir for seed.json, token.txt, openai-stub.log> CY_SHOTS=<dir> CY_API=<API worktree> node tests/widget/ui/c2jan-closed-yearly-live.mjs
import { readFileSync, mkdirSync } from 'fs';
import { execSync } from 'child_process';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.CY_E2E_DIR;
const OUT = process.env.CY_SHOTS;
const API = process.env.CY_API;
if (!E || !OUT || !API) throw new Error('CY_E2E_DIR, CY_SHOTS and CY_API are required');
mkdirSync(OUT, { recursive: true });
const STUDIO = 'http://localhost:5187';
const HOST = 'http://localhost:8127';
const PHP = 'PATH=/opt/homebrew/opt/php/bin:/opt/homebrew/bin:$PATH';
const sql = (q) => execSync(`/opt/homebrew/bin/mysql -uroot -h127.0.0.1 stasht_testing_p4 -N -e ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();
const seed = (mode) => execSync(`cd ${JSON.stringify(API)} && ${PHP} E2E_DIR=${JSON.stringify(E)} MODE=${mode} php .superpowers/sdd/2027-01-02-closed-yearly/seed.php`, { encoding: 'utf8', shell: '/bin/zsh' });
const clearCache = () => execSync(`cd ${JSON.stringify(API)} && ${PHP} php artisan cache:clear`, { encoding: 'utf8', shell: '/bin/zsh' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);
const WIDTHS = (process.env.CY_WIDTHS || '1440,390').split(',');
const ONLY = process.env.CY_ONLY || '12';
let failures = 0;
const expect = (cond, label) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failures += 1;
};
const CLOSED_ANON = "We're closed today for E2E Yearly. No one from the team is available right now. Leave your name and number and they'll get back to you when they're back tomorrow.";
const storedDates = () => {
  const v = sql("select coalesce(json_extract(theme,'$.closed_dates'),'none') from widgets where id=29576");
  return v === 'none' || v === 'NULL' ? [] : JSON.parse(v);
};

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });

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

for (const [vp, tag] of [[{ width: 1440, height: 900 }, '1440'], [{ width: 390, height: 844 }, '390']].filter(([, t]) => WIDTHS.includes(t))) {
  console.log(`\n==== ${tag} ====`);
  seed('base');
  clearCache();
  const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}-${tag}.png`, fullPage: false });

  // ---- Y1. the builder ----
  if (ONLY.includes('1')) {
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
    expect(await openBuilder().catch(async (e) => { console.log(String(e).slice(0, 300)); await shot(page, 'Y1-open-failed'); return false; }), `${tag} Y1: opened the builder`);
    const section = page.locator('[data-section="closed-dates"]');
    const rows = section.locator('li');
    const yearlyBox = (i) => section.getByLabel(`Closed every year on date ${i}`);
    const dayOf = (i) => section.getByLabel(`Day for closed date ${i}`);
    const monthOf = (i) => section.getByLabel(`Month for closed date ${i}`);
    const dateOf = (i) => section.getByLabel(`Closed date ${i}`, { exact: true });
    // An Every year row: the day + month picker, no full date picker and no year anywhere in the row.
    const showsNoYear = async (i) => (await rows.nth(i - 1).locator('input[type="date"]').count()) === 0
      && (await dayOf(i).count()) === 1 && (await monthOf(i).count()) === 1
      && !/20\d\d|·/.test(await rows.nth(i - 1).locator('label').innerText());
    expect(await waitFor(async () => (await section.count()) > 0, 20000), `${tag} Y1: Closed dates is in Business hours`);
    await section.scrollIntoViewIfNeeded();

    await section.getByRole('button', { name: 'Add date' }).click();
    expect(await yearlyBox(1).isChecked(), `${tag} Y1: a new row is Every year`);
    expect(await showsNoYear(1), `${tag} Y1: a new Every year row has a day + month picker, no year`);
    await monthOf(1).selectOption('12');
    await dayOf(1).selectOption('25');
    await section.getByLabel('Name for closed date 1').fill('Christmas Day');
    expect((await dayOf(1).inputValue()) === '25' && (await monthOf(1).inputValue()) === '12', `${tag} Y1: picked 25 Dec`);

    await section.getByRole('button', { name: 'Add date' }).click();
    expect(await yearlyBox(2).isChecked(), `${tag} Y1: the second new row is Every year too`);
    await yearlyBox(2).uncheck();
    expect((await dateOf(2).count()) === 1 && (await dayOf(2).count()) === 0, `${tag} Y1: unticked: the full date picker is back`);
    await dateOf(2).fill('2027-12-31');
    await section.getByLabel('Name for closed date 2').fill("New Year's Eve");
    if (tag === '390') expect(await noSideScroll(page), `${tag} Y1: no horizontal scroll`);
    await rows.nth(1).scrollIntoViewIfNeeded();
    await shot(page, 'Y1-added');

    await page.getByRole('button', { name: /^Save/ }).first().click();
    const saved = await waitFor(() => JSON.stringify(storedDates()) === JSON.stringify([
      { date: '2027-12-25', name: 'Christmas Day', yearly: true }, { date: '2027-12-31', name: "New Year's Eve", yearly: false },
    ]), 15000, 500);
    expect(saved, `${tag} Y1: saved (${JSON.stringify(storedDates())})`);

    await page.goto(`${STUDIO}/marketplace`);
    await wait(2500);
    await openBuilder().catch((e) => console.log('reopen:', String(e).slice(0, 200)));
    await section.waitFor({ timeout: 20000 });
    await section.scrollIntoViewIfNeeded();
    expect(await yearlyBox(1).isChecked() && await showsNoYear(1) && (await dayOf(1).inputValue()) === '25' && (await monthOf(1).inputValue()) === '12',
      `${tag} Y1: after a reload the yearly row is ticked and shows 25 Dec with no year`);
    expect((await dateOf(2).inputValue()) === '2027-12-31' && !(await yearlyBox(2).isChecked()), `${tag} Y1: after a reload the one-off keeps its full date`);
    if (tag === '390') expect(await noSideScroll(page), `${tag} Y1: no horizontal scroll after the reload`);
    await rows.nth(1).scrollIntoViewIfNeeded();
    await shot(page, 'Y1-reloaded');

    // Untick / tick: the yearly row off (full date, next upcoming 25 Dec) and on again (day + month); the one-off on.
    await yearlyBox(1).uncheck();
    expect((await dateOf(1).inputValue()) === '2027-12-25', `${tag} Y1: unticked: the full date picker shows the next 25 Dec`);
    await yearlyBox(1).check();
    expect(await showsNoYear(1) && (await dayOf(1).inputValue()) === '25' && (await monthOf(1).inputValue()) === '12', `${tag} Y1: ticked again: 25 Dec, no year`);
    await yearlyBox(2).check();
    expect(await showsNoYear(2) && (await dayOf(2).inputValue()) === '31' && (await monthOf(2).inputValue()) === '12', `${tag} Y1: ticking the one-off keeps its day: 31 Dec, no year`);
    if (tag === '390') expect(await noSideScroll(page), `${tag} Y1: no horizontal scroll with two yearly rows`);
    await shot(page, 'Y1-ticked');
    await page.getByRole('button', { name: /^Save/ }).first().click();
    const both = await waitFor(() => storedDates().length === 2 && storedDates().every((d) => d.yearly === true), 15000, 500);
    expect(both, `${tag} Y1: both saved as yearly (${JSON.stringify(storedDates())})`);

    // A save closes the builder: open it again to remove both.
    await page.goto(`${STUDIO}/marketplace`);
    await wait(2500);
    await openBuilder().catch((e) => console.log('reopen:', String(e).slice(0, 200)));
    await section.waitFor({ timeout: 20000 });
    expect(await yearlyBox(1).isChecked() && await yearlyBox(2).isChecked(), `${tag} Y1: both ticked after a reload`);
    await section.getByRole('button', { name: 'Remove closed date 2' }).click();
    await section.getByRole('button', { name: 'Remove closed date 1' }).click();
    await page.getByRole('button', { name: /^Save/ }).first().click();
    expect(await waitFor(() => storedDates().length === 0, 15000, 500), `${tag} Y1: removed and saved`);
    await b.context.close();
    seed('base');
  }

  // ---- Y2. a yearly date from a past year closes today ----
  if (ONLY.includes('2')) {
    const st = await studio(vp, '/');
    expect(await waitFor(async () => teamOnline() > 0, 30000, 1000), `${tag} Y2: with no closed date, Studio's heartbeat puts the owner online`);
    const out = seed('yearly');
    expect(out.includes('"yearly":true') && out.includes('2026-'), `${tag} Y2: seeded a yearly date set in 2026 for today's month and day`);
    expect(await waitFor(async () => teamOnline() === 0, 90000, 2000), `${tag} Y2: nobody shown online today (Studio still open)`);
    const w = await openWidget(vp, `Y2-${tag}`);
    await w.frame.locator('#c-input').fill('is anyone there?');
    await w.frame.locator('#c-send').click();
    expect(await waitFor(() => hasBubble(w.frame, "We're closed today for E2E Yearly")), `${tag} Y2: Chip names the yearly closed date`);
    const bubble = await w.frame.locator('.bubble').filter({ hasText: "We're closed today" }).first().innerText().catch(() => '');
    expect(bubble.includes(CLOSED_ANON), `${tag} Y2: worded "${CLOSED_ANON}"`);
    expect(await waitFor(async () => (await w.frame.locator('#f-name').count()) === 1), `${tag} Y2: the details form`);
    if (tag === '390') expect(await noSideScroll(w.page), `${tag} Y2: no horizontal scroll`);
    await shot(w.page, 'Y2-closed');
    await w.context.close();
    await st.context.close();
    seed('base');
  }
}

await browser.close();
console.log(`\n${failures === 0 ? 'ALL PASS' : `${failures} FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
