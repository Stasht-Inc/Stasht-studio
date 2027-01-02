// Chris 2 Jan 2027: "In closed, we should have the option to delete". Real local end-to-end: the real local web API
// (BD_API_URL, default 127.0.0.1:8109, test DB stasht_testing_p8) through this checkout's Vite dev server (BD_BASE,
// default localhost:5189, /api proxy). Nothing is mocked; every non-local request is aborted. At 1440 and 390: the Open
// tab has no Delete; on the Closed tab choose 2 of 3 closed leads → Delete → confirm → gone from the list and from the DB
// (messages, attachments, flow runs, per-person state, bell notifications); the third closed lead and the open one stay.
//   BD_E2E_DIR=<dir> BD_SHOTS=<dir> BD_API=<API worktree> node tests/leads/ui/c2jan-bulk-delete-live.mjs
import { readFileSync, mkdirSync } from 'fs';
import { execSync } from 'child_process';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.BD_E2E_DIR;
const OUT = process.env.BD_SHOTS || E;
const API = process.env.BD_API;
const BASE = process.env.BD_BASE || 'http://localhost:5189';
if (!E || !API) throw new Error('BD_E2E_DIR and BD_API are required');
mkdirSync(OUT, { recursive: true });
const sql = (q) => execSync(`/opt/homebrew/bin/mysql -uroot -h127.0.0.1 stasht_testing_p8 -N -e ${JSON.stringify(q)}`, { encoding: 'utf8' }).trim();
const seed = (tag) => {
  execSync(`cd ${JSON.stringify(API)} && E2E_DIR=${JSON.stringify(E)} TAG=${tag} /opt/homebrew/opt/php/bin/php ${JSON.stringify(E + '/seed.php')}`, { encoding: 'utf8', shell: '/bin/zsh' });
  return JSON.parse(readFileSync(`${E}/seed-${tag}.json`, 'utf8'));
};
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);
let failures = 0;
const expect = (cond, label) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) failures += 1; };
const vis = (loc) => loc.filter({ visible: true });
const count = (table, col, id) => Number(sql(`select count(*) from ${table} where ${col} = ${Number(id)}`));

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];

for (const [width, height] of [[1440, 900], [390, 844]]) {
  const tag = `w${width}`;
  const s = seed(tag);
  const token = readFileSync(`${E}/token.txt`, 'utf8').trim();
  const { A, B, C, D } = s.leads;
  const isPhone = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: isPhone, isMobile: isPhone });
  const posts = [];
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (!local(u) || /^\/(sso-api|s3-proxy)(\/|$)/.test(new URL(u).pathname)) return route.abort('blockedbyclient');
    return route.continue();
  });
  context.on('request', (r) => { if (new URL(r.url()).pathname.endsWith('/leads/bulk/delete')) posts.push(r.postDataJSON()); });
  await context.addInitScript(([ls]) => {
    if (sessionStorage.getItem('bd-seeded')) return;
    sessionStorage.setItem('bd-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [{ stasht_token: token, stasht_user: s.owner, view_type: 'personal' }]);
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${tag}: ${e.message}`));
  const shot = async (n) => { const path = `${OUT}/${n}-${width}.png`; await page.screenshot({ path }); console.log('shot', path); };
  const choose = (name) => vis(page.getByRole('checkbox', { name: `Choose ${name}` })).first().click();

  try {
    await page.goto(`${BASE}/leads`);
    // Open tab: the open lead, choose it: the bar has no Delete.
    await vis(page.getByText(D.name)).first().waitFor({ state: 'visible', timeout: 60000 });
    await choose(D.name);
    await vis(page.getByTestId('leads-bulk-bar')).first().waitFor({ state: 'visible', timeout: 10000 });
    expect(await vis(page.getByTestId('leads-bulk-delete')).count() === 0, `${tag}: Open tab bar has no Delete`);
    expect(await vis(page.getByTestId('leads-bulk-close')).count() === 1, `${tag}: Open tab bar still has Close`);
    await shot('1-open-tab-no-delete');
    await vis(page.getByRole('button', { name: 'Clear the choice' })).first().click();

    // Closed tab.
    await vis(page.getByText(/^Closed/i)).first().click();
    await vis(page.getByText(A.name)).first().waitFor({ state: 'visible', timeout: 20000 });
    await choose(A.name);
    await choose(B.name);
    const del = vis(page.getByTestId('leads-bulk-delete'));
    expect(await del.count() === 1, `${tag}: Closed tab bar has Delete`);
    const barText = await vis(page.getByTestId('leads-bulk-bar')).first().innerText();
    expect(/Mark read/.test(barText) && /Reopen/.test(barText), `${tag}: Mark read and Reopen still there (${barText.replace(/\s+/g, ' ')})`);
    const overflowBar = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(!overflowBar, `${tag}: no horizontal page scroll with the bar`);
    const delBox = await del.first().boundingBox();
    expect(delBox && delBox.x >= 0 && delBox.x + delBox.width <= width, `${tag}: Delete fully inside the viewport`);
    const clearBox = await vis(page.getByRole('button', { name: 'Clear the choice' })).first().boundingBox();
    const barBox = await vis(page.getByTestId('leads-bulk-bar')).first().boundingBox();
    expect(clearBox && barBox && clearBox.x + clearBox.width <= barBox.x + barBox.width + 0.5 && clearBox.x + clearBox.width <= width, `${tag}: the clear button is fully inside the bar`);
    await shot('2-closed-two-chosen');

    await del.first().click();
    const dialog = page.getByRole('alertdialog');
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(400); // the dialog's fade-in
    const dText = (await dialog.innerText()).replace(/\s+/g, ' ');
    expect(/Delete 2 conversations\?/.test(dText), `${tag}: dialog title (${dText.slice(0, 60)})`);
    expect(/This permanently removes them and everything in their conversations\. This can’t be undone\./.test(dText), `${tag}: dialog body`);
    await shot('3-confirm');
    expect(posts.length === 0, `${tag}: nothing sent before confirming`);

    await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
    await vis(page.getByText('2 deleted')).first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(500);
    expect(posts.length === 1 && JSON.stringify([...posts[0].lead_ids].sort()) === JSON.stringify([A.id, B.id].sort()), `${tag}: one POST with the 2 ids (${JSON.stringify(posts[0])})`);
    expect(await vis(page.getByText(A.name)).count() === 0 && await vis(page.getByText(B.name)).count() === 0, `${tag}: both leave the list`);
    expect(await vis(page.getByText(C.name)).count() > 0, `${tag}: the unchosen closed lead stays`);
    expect(await vis(page.getByTestId('leads-bulk-bar')).count() === 0, `${tag}: the choice clears`);
    await shot('4-after-delete');

    for (const [k, l] of [['A', A], ['B', B]]) {
      const left = count('leads', 'id', l.id) + count('lead_messages', 'id', l.msg) + count('lead_message_attachments', 'id', l.att)
        + count('widget_flow_runs', 'id', l.run) + count('lead_user_states', 'lead_id', l.id);
      expect(left === 0, `${tag}: DB: lead ${k} (${l.id}) and its messages, attachments, flow runs, states are gone (${left} rows left)`);
      const bells = count('notifications', 'lead_id', l.id);
      expect(bells === 0, `${tag}: DB: lead ${k}'s bell notifications are gone (${bells} left)`);
    }
    for (const [k, l] of [['C', C], ['D', D]]) {
      const kept = count('leads', 'id', l.id) + count('lead_messages', 'id', l.msg) + count('widget_flow_runs', 'id', l.run);
      expect(kept === 3, `${tag}: DB: lead ${k} untouched (${kept}/3)`);
      expect(l.note ? count('notifications', 'id', l.note) === 1 : true, `${tag}: DB: lead ${k}'s bell notification stays`);
    }
  } catch (e) {
    failures += 1;
    console.log('FAIL', e && e.stack || e);
    await shot('error').catch(() => {});
  }
  await context.close();
}
await browser.close();
console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5));
console.log(failures ? `FAILURES ${failures}` : 'ALL PASS');
process.exit(failures ? 1 : 0);
