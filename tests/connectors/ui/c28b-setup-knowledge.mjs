// Chris 28 Nov 2026 (c28b, point A): the Front Desk AI knowledge controls ("Files — Upload file, Up to 5 files, 10 MB
// each" and "Your website — URL + Import") "also need to go on setup as well. It only shows up after setup and you have to
// go back into edit." Mocked API, 1280 and 390, an account with no widgets yet (the manager opens the builder):
//  - the knowledge controls are there before anything is saved (no "Save the widget to add files" note), nothing sent yet;
//  - the website field fills from the first allowed domain;
//  - Import with no widget name saves nothing and takes the owner to the name field;
//  - picking a file creates the widget once (POST /widgets) and uploads to that id; the builder stays open, now on the
//    saved widget ("Save changes"); Import then reads the site into the same widget; no second widget, ever;
//  - desktop: Save changes updates (PATCH, no second POST), returns to the list with one row marked New + the created
//    toast; Edit shows the file and website loaded from the API (edit mode unchanged);
//  - phone: a file pick and Import fired together still create one widget; "All widgets" (Back) then lists it once,
//    marked New, with no unsaved-changes prompt.
// node tests/connectors/ui/c28b-setup-knowledge.mjs   (dev server: KN_BASE, default http://localhost:5628; KN_SHOTS = screenshot dir)
// Every API call is answered here; every non-local request is aborted.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.KN_BASE || 'http://localhost:5628';
const OUT = process.env.KN_SHOTS || '/private/tmp/c28b-setup-knowledge-shots';
mkdirSync(OUT, { recursive: true });

const USER = { id: 650, external_user_id: 950, name: 'TheBodyPolitik', email: 'owner@bodypolitik.test', role: '3', status: 1, is_activated: true };
const NEW_ID = 'w_newsetup01';

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(width, height) {
  const state = { creates: 0, patches: [], widget: null, sources: [], calls: [], dialogs: [] };
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  context.setDefaultTimeout(30000);
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('kn-seeded')) return;
    sessionStorage.setItem('kn-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'body-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_alvin_intro_seen_950', '1');
  }, [USER]);
  const usage = () => ({ used_chars: state.sources.reduce((n, s) => n + s.chars, 0), limit_chars: 60000 });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname)) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^.*\/api\/react/, '');
    const m = req.method();
    if (p.startsWith('/widgets')) state.calls.push(`${m} ${p}`);
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_id: 1, plan_name: 'Business', ai_connects: 250, used_token: 0, plan_storage_size_gb: 500, total_storage_used_mb: 12, is_unlimited: false } } } });
    if (p === '/properties' && m === 'GET') return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], owned_count: 0, shared_count: 0, total_count: 0 } } });
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [] } } });
    if (p === '/stripe/subscription') return route.fulfill({ json: { success: true, active_subscriptions: [] } });
    if (p === '/widgets' && m === 'GET') return route.fulfill({ json: { success: true, data: state.widget ? [state.widget] : [], team_options: [], business_plan_required: false } });
    if (p === '/widgets' && m === 'POST') {
      state.creates += 1;
      const body = req.postDataJSON();
      await new Promise((r) => setTimeout(r, 400)); // a real round trip: lets a second action race the first save
      state.widget = {
        id: state.creates === 1 ? NEW_ID : `${NEW_ID}_dup${state.creates}`, status: 'draft', agent_name: null, callout_text: null, welcome_subtext: null,
        created_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z', leads_count: 0, installs: [], ...body,
        theme: { primary_color: '#6C60FF', logo_url: null, bubble_position: 'bottom-right', ...(body.theme || {}) },
        lead_recipients: [],
      };
      return route.fulfill({ status: 201, json: { success: true, data: state.widget } });
    }
    let mm = p.match(/^\/widgets\/([^/]+)$/);
    if (mm && m === 'PATCH') {
      state.patches.push(mm[1]);
      state.widget = { ...state.widget, ...req.postDataJSON(), theme: { ...state.widget.theme, ...(req.postDataJSON().theme || {}) } };
      return route.fulfill({ json: { success: true, data: state.widget } });
    }
    if (mm && m === 'GET') return route.fulfill({ json: { success: true, data: state.widget } });
    mm = p.match(/^\/widgets\/([^/]+)\/knowledge(\/.*)?$/);
    if (mm) {
      const rest = mm[2] || '';
      if (rest === '' && m === 'GET') return route.fulfill({ json: { success: true, data: { sources: state.sources, ...usage() } } });
      if (rest === '/files' && m === 'POST') {
        const src = { id: 11, kind: 'file', name: 'opening-hours.txt', status: 'ready', error: null, chars: 1234, pages: null, imported_at: '2026-11-28T10:00:00Z' };
        state.sources.push(src);
        return route.fulfill({ json: { success: true, data: src, ...usage() } });
      }
      if (rest === '/website/start') {
        return route.fulfill({ json: { success: true, data: { status: 'importing', import_id: 'imp_1', pages: ['https://body.example/', 'https://body.example/about'], source: { id: 12, kind: 'website', name: 'https://body.example', status: 'importing', error: null, chars: 0, pages: null, imported_at: null } } } });
      }
      if (rest === '/website/page') return route.fulfill({ json: { success: true, data: { url: req.postDataJSON().url, chars: 2700, status: 'ok' } } });
      if (rest === '/website/finish') {
        const src = { id: 12, kind: 'website', name: 'https://body.example', status: 'ready', error: null, chars: 5400, pages: 2, imported_at: '2026-11-28T10:00:00Z' };
        state.sources = state.sources.filter((s) => s.kind !== 'website').concat(src);
        return route.fulfill({ json: { success: true, data: src, ...usage() } });
      }
    }
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0, active_collaborators: 0 } } } });
    if (p.startsWith('/dashboard')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    if (p === '/products/status') return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}: ${e.message}`));
  page.on('dialog', (d) => { state.dialogs.push(d.message()); void d.accept(); });
  await page.goto(`${BASE}/marketplace`);
  await page.locator('[data-name="Main Nav"]').first().waitFor({ state: 'visible', timeout: 120000 });
  return { context, page, state };
}

const FILE = { name: 'opening-hours.txt', mimeType: 'text/plain', buffer: Buffer.from('Open Monday to Friday, 9 to 5.') };
const knowledgeCalls = (state) => state.calls.filter((c) => c.includes('/knowledge'));

try {
  for (const [w, h, tag] of [[1280, 900, 'desktop'], [390, 844, 'phone']]) {
    console.log(`First setup (${tag})`);
    const { page, context, state } = await open(w, h);
    const shot = async (name) => { const path = `${OUT}/${tag}-${name}.png`; await page.screenshot({ path }); console.log('  shot', path); };

    const desk = page.getByRole('button', { name: /^(Connect|Manage) Front Desk$/ }).first();
    await desk.waitFor({ state: 'visible', timeout: 30000 });
    await desk.click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText('New widget', { exact: true }).waitFor({ timeout: 15000 });
    const section = dlg.locator('[data-section="after-hours"]');
    const upload = section.getByRole('button', { name: 'Upload file' });
    const urlInput = section.getByLabel('Your website');
    const importBtn = section.getByRole('button', { name: 'Import', exact: true });

    // 1. The controls are on the first-setup form, before anything is saved.
    await upload.scrollIntoViewIfNeeded();
    expect(await upload.isVisible(), `${tag}: "Upload file" on the first-setup form`);
    expect(await section.getByText('Up to 5 files, 10 MB each.').isVisible(), `${tag}: "Up to 5 files, 10 MB each."`);
    expect(await urlInput.isVisible() && await importBtn.isVisible(), `${tag}: "Your website" field + Import`);
    expect(await section.getByText('Save the widget to add files').count() === 0, `${tag}: no "Save the widget to add files" note`);
    expect(state.creates === 0 && knowledgeCalls(state).length === 0, `${tag}: nothing saved or loaded yet (${JSON.stringify(state.calls)})`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no sideways scroll`);
    await section.getByText('Files', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await shot('1-setup-knowledge');

    // 2. The website field fills from the first allowed domain once it's added.
    const domain = dlg.getByLabel('Allowed domains', { exact: true }).last();
    await domain.fill('body.example');
    await domain.press('Enter');
    await page.waitForTimeout(200);
    expect(await urlInput.inputValue() === 'https://body.example', `${tag}: website field filled from the domain (${await urlInput.inputValue()})`);

    // 3. A new widget starts named after the business (Chris 11 Dec 2026). Cleared, Import saves nothing and takes the
    //    owner to the name field.
    const startName = await dlg.getByLabel(/Widget name/).inputValue();
    expect(/^Front Desk( - .+)?$/.test(startName), `${tag}: a new widget starts with a name (${startName})`);
    await dlg.getByLabel(/Widget name/).fill('');
    await importBtn.scrollIntoViewIfNeeded();
    await importBtn.click();
    await page.waitForTimeout(500);
    const nameInput = dlg.getByLabel(/Widget name/);
    expect(state.creates === 0 && knowledgeCalls(state).length === 0, `${tag}: an unnamed widget isn't saved`);
    expect(await nameInput.evaluate((el) => el === document.activeElement), `${tag}: the name field gets focus`);
    expect(await dlg.getByText('Give the widget a name.').isVisible(), `${tag}: the name field says what's missing`);
    expect(await importBtn.isEnabled(), `${tag}: Import is usable again`);
    await nameInput.fill('Homepage');

    const fileInput = section.locator('input[type="file"]');
    if (tag === 'desktop') {
      // 4. A file: one create, the upload goes to that widget, the builder stays open on it.
      await fileInput.setInputFiles(FILE);
      await section.getByText('opening-hours.txt').waitFor({ timeout: 10000 });
      expect(state.creates === 1, `${tag}: one widget created (${state.creates})`);
      expect(state.calls.includes(`POST /widgets/${NEW_ID}/knowledge/files`), `${tag}: the file went to the new widget`);
      expect(!state.calls.includes(`GET /widgets/${NEW_ID}/knowledge`), `${tag}: no reload racing the upload`);
      expect(await section.getByText('Ready · 1,234 characters').isVisible(), `${tag}: the file shows Ready`);
      expect(await dlg.getByRole('button', { name: 'Save changes' }).isVisible(), `${tag}: the builder stays open on the saved widget`);
      expect(await dlg.getByText('Homepage', { exact: true }).first().isVisible(), `${tag}: header shows the widget's name`);

      // 5. Import into the same widget.
      await importBtn.click();
      await section.getByText(/Ready · 2 pages · 5,400 characters/).waitFor({ timeout: 10000 });
      expect(state.creates === 1, `${tag}: still one widget after Import`);
      expect(['start', 'page', 'finish'].every((s) => state.calls.some((c) => c.startsWith(`POST /widgets/${NEW_ID}/knowledge/website/${s}`))), `${tag}: the website import ran on the new widget`);
      expect(await section.getByRole('button', { name: 'Re-import' }).isVisible(), `${tag}: Import becomes Re-import`);
      expect(await section.getByText('Using 6,634 of 60,000 characters.').isVisible(), `${tag}: usage line`);
      await section.getByText('Files', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await shot('2-after-upload-and-import');

      // 6. Save changes: an update, back to the list with one New row and the created toast.
      await dlg.getByRole('button', { name: 'Save changes' }).click();
      await dlg.getByRole('button', { name: 'Edit Homepage' }).waitFor({ timeout: 10000 });
      expect(state.creates === 1 && state.patches.length === 1 && state.patches[0] === NEW_ID, `${tag}: Save changes updates the same widget (creates ${state.creates}, patches ${JSON.stringify(state.patches)})`);
      expect(await dlg.getByRole('button', { name: /^Edit / }).count() === 1, `${tag}: one widget on the list`);
      expect(await dlg.getByText('New', { exact: true }).isVisible(), `${tag}: marked New`);
      expect(await page.getByText(/Widget created/).first().isVisible().catch(() => false), `${tag}: "Widget created" toast`);
      await shot('3-list-after-save');

      // 7. Edit mode unchanged: the saved file and website load from the API.
      await dlg.getByRole('button', { name: 'Edit Homepage' }).click();
      await section.getByText('opening-hours.txt').waitFor({ timeout: 10000 });
      expect(state.calls.includes(`GET /widgets/${NEW_ID}/knowledge`), `${tag}: Edit loads the knowledge`);
      expect(await section.getByText(/Ready · 2 pages/).isVisible(), `${tag}: Edit shows the website`);
    } else {
      // 4. A file pick and Import at once: one widget, both land on it.
      await Promise.all([fileInput.setInputFiles(FILE), importBtn.click()]);
      await section.getByText(/Ready · 2 pages · 5,400 characters/).waitFor({ timeout: 10000 });
      await section.getByText('opening-hours.txt').waitFor({ timeout: 10000 });
      expect(state.creates === 1, `${tag}: one widget for a file + Import together (${state.creates})`);
      expect(state.calls.filter((c) => c.includes('/knowledge/')).every((c) => c.includes(`/widgets/${NEW_ID}/`)), `${tag}: both went to that widget`);
      await section.getByText('Files', { exact: true }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${tag}: no sideways scroll after adding`);
      await shot('2-after-upload-and-import');

      // 5. Back without Save changes: listed once, marked New, no unsaved-changes prompt.
      await dlg.getByRole('button', { name: 'All widgets' }).click();
      await dlg.getByRole('button', { name: 'Edit Homepage' }).waitFor({ timeout: 10000 });
      expect(state.dialogs.length === 0, `${tag}: no unsaved-changes prompt (${JSON.stringify(state.dialogs)})`);
      expect(await dlg.getByRole('button', { name: /^Edit / }).count() === 1, `${tag}: one widget on the list`);
      expect(await dlg.getByText('New', { exact: true }).isVisible(), `${tag}: marked New`);
      expect(state.creates === 1 && state.patches.length === 0, `${tag}: nothing else saved`);
      await shot('3-list-after-back');
    }
    await context.close();
  }
} catch (e) {
  failures.push(`crashed: ${e.message}`);
  console.error(e);
} finally {
  await browser.close();
}
if (pageErrors.length) console.log('page errors:', [...new Set(pageErrors)].slice(0, 5));
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
