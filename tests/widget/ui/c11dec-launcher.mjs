// Chris 11 Dec 2026 (c11dec): Front Desk's "Front-end launcher" (Floating circle / Tab / Side bookmark) and "Launcher
// icon" (support / chat / message), with Position flipping every launcher to the left or right.
//   1. The live widget on a customer's page (the real loader, embed and core from this checkout's public/): all 3 styles
//      x both positions x 3 icons render where Chris drew them (circle 28 px from the corner with its callout, the Tab
//      on the bottom edge 16 px in, the bookmark on the side edge halfway down), with the chosen icon; a click on the
//      launcher opens the same panel, and the page around the launcher stays clickable. Phone width too.
//   2. The builder (the real app at /marketplace, API mocked): the chooser under Brand color / Position, the mini
//      previews flipping with Position, the Live preview's closed launcher for all 18 combinations, the save payload,
//      and the saved choice loading back on Edit.
//   3. The homepage preview (tests/widget/ui/fd-previews.html): the Tab and the bookmark on the page's edges open the
//      test chat.
//
//   npx vite --port 5741 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c11dec-launcher.mjs                 (LAUNCHER_BASE, default http://127.0.0.1:5741)
// Every API call is answered here; nothing leaves this machine. Screenshots: LAUNCHER_SHOTS (default
// /private/tmp/claude-501/c11dec-launcher).
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';
import { LAUNCHER_ICON_PATHS, WIDGET_INSET, NARROW_LAUNCHER_INSET } from '../../../public/widget-core.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const BASE = process.env.LAUNCHER_BASE || 'http://127.0.0.1:5741';
const OUT = process.env.LAUNCHER_SHOTS || '/private/tmp/claude-501/c11dec-launcher';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://floors.widget.test';
const WIDGET = 'w_launcher11';
mkdirSync(OUT, { recursive: true });

const STYLES = ['circle', 'tab', 'bookmark'];
const SIDES = ['bottom-right', 'bottom-left'];
const ICONS = ['support', 'chat', 'message'];
const side = (pos) => (pos === 'bottom-left' ? 'left' : 'right');

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

// --- 1. The live widget on a customer's page -------------------------------------------------------------------------

const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Floor Company</title><style>body{margin:0;font:16px system-ui;background:#f4f5f7;color:#111}header{padding:20px 24px;background:#fff;
border-bottom:1px solid #e5e7eb;font-weight:800;font-size:22px}main{padding:32px 24px;max-width:760px}h1{font-size:32px;margin:0 0 12px}
p{color:#4b5563;line-height:1.6}</style></head><body><header>THE FLOOR COMPANY</header><main><h1>Hardwood, laminate and tile</h1>
<p>Visit our showroom or ask us anything below.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const config = (theme) => ({
  id: WIDGET, agent_name: 'Dana', callout_text: 'Hi there! Have a question?', welcome_subtext: null,
  theme: { primary_color: '#1F5742', logo_url: null, ...theme },
  form_fields: [{ key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: true }],
  shown_paths: [], hide_paths: [], business_name: 'The Floor Company', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true,
});

async function openSite({ width, height, theme, label }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: config(theme) });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true } });
    if (p.startsWith('/api/')) return json({ success: true, data: {} });
    const file = path.join(ROOT, 'public', p);
    try {
      return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  await page.goto(`${SITE}/`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(350); // the loader places the frame on the embed's first resize
  return { context, page, frame };
}

// What the host page gets at (x, y): the widget's frame where it is visible, the page itself around it (the clip).
const hostHit = (page, x, y) => page.evaluate(([px, py]) => {
  const el = document.elementFromPoint(px, py);
  return el ? el.tagName : '';
}, [x, y]);

async function checkEmbed({ style, pos, icon, width, height, tag }) {
  const label = `${tag} ${style} ${side(pos)} ${icon}`;
  const { context, page, frame } = await openSite({ width, height, label, theme: { bubble_position: pos, launcher_style: style, launcher_icon: icon } });
  const btn = frame.locator('#w-launcher');
  const cls = await btn.getAttribute('class');
  expect(cls === { circle: 'launcher', tab: 'tab-launcher', bookmark: 'mark-launcher' }[style], `${label}: launcher is the ${style} (${cls})`);
  const d = await btn.locator('svg path').first().getAttribute('d');
  expect(d === LAUNCHER_ICON_PATHS[icon][0], `${label}: the ${icon} icon`);
  if (style !== 'circle') expect((await btn.textContent()).trim() === 'Front Desk', `${label}: reads "Front Desk"`);

  const box = await btn.boundingBox(); // in the host page's coordinates
  const gap = side(pos) === 'right' ? width - (box.x + box.width) : box.x;
  if (style === 'circle') {
    const inset = width < 620 ? NARROW_LAUNCHER_INSET : WIDGET_INSET; // the circle's corner gap (31 / 18 px since Chris's 10% bigger)
    expect(near(gap, inset) && near(height - (box.y + box.height), inset), `${label}: ${inset} px from the corner (${gap.toFixed(1)}, ${(height - box.y - box.height).toFixed(1)})`);
  } else if (style === 'tab') {
    expect(near(box.y + box.height, height), `${label}: on the bottom edge (bottom ${(box.y + box.height).toFixed(1)} of ${height})`);
    expect(near(gap, 16), `${label}: 16 px in from the corner (${gap.toFixed(1)})`);
    const r = await btn.evaluate((el) => getComputedStyle(el).borderRadius);
    expect(r === '16px 16px 0px 0px', `${label}: top corners rounded, bottom square (${r})`);
  } else {
    expect(near(gap, 0), `${label}: on the ${side(pos)} edge (${gap.toFixed(1)})`);
    expect(near(box.y + box.height / 2, height / 2, 2), `${label}: halfway down (centre ${(box.y + box.height / 2).toFixed(1)} of ${height})`);
    const r = await btn.evaluate((el) => getComputedStyle(el).borderRadius);
    const want = side(pos) === 'left' ? '0px 16px 16px 0px' : '16px 0px 0px 16px';
    expect(r === want, `${label}: square on the page side, rounded inside (${r})`);
  }
  // The launcher takes the click; the page a little above it is the page's (the frame is clipped to the launcher).
  expect(await hostHit(page, box.x + box.width / 2, box.y + box.height / 2) === 'IFRAME', `${label}: the launcher is clickable`);
  if (style !== 'circle') expect(await hostHit(page, box.x + box.width / 2, box.y - 24) !== 'IFRAME', `${label}: the page above it stays clickable`);
  await page.screenshot({ path: `${OUT}/embed-${tag}-${style}-${side(pos)}-${icon}.png` });
  return { context, page, frame, box, label };
}

try {
  console.log('1. Live widget, desktop 1280 x 800');
  for (const style of STYLES) {
    for (const pos of SIDES) {
      for (const icon of ICONS) {
        const { context, page, frame, box, label } = await checkEmbed({ style, pos, icon, width: 1280, height: 800, tag: 'desktop' });
        if (icon === 'support') {
          // Opening: the same panel as today, at the bottom corner; × brings the launcher back where it was.
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await frame.locator('.panel').waitFor({ timeout: 5000 });
          await page.waitForTimeout(300);
          const panel = await frame.locator('.panel').boundingBox();
          const pgap = side(pos) === 'right' ? 1280 - (panel.x + panel.width) : panel.x;
          expect(near(pgap, WIDGET_INSET) && near(800 - (panel.y + panel.height), WIDGET_INSET), `${label}: opens the panel at the corner (${pgap.toFixed(1)}, ${(800 - panel.y - panel.height).toFixed(1)})`);
          await page.screenshot({ path: `${OUT}/embed-desktop-${style}-${side(pos)}-open.png` });
          await frame.locator('.panel .close').click();
          await frame.locator('#w-launcher').waitFor();
          await page.waitForTimeout(300);
          const again = await frame.locator('#w-launcher').boundingBox();
          expect(near(again.x, box.x) && near(again.y, box.y), `${label}: closing puts the launcher back`);
          if (side(pos) === 'right') {
            // The greeting card (5 s) is the Floating circle's only.
            await page.waitForTimeout(5400);
            const callouts = await frame.locator('.callout').count();
            expect(style === 'circle' ? callouts === 1 : callouts === 0, `${label}: greeting card ${style === 'circle' ? 'shows' : 'stays away'} (${callouts})`);
            if (style === 'circle') await page.screenshot({ path: `${OUT}/embed-desktop-circle-right-callout.png` });
          }
        }
        await context.close();
      }
    }
  }

  console.log('1b. Live widget, phone 390 x 844');
  for (const style of STYLES) {
    for (const pos of SIDES) {
      const { context, page, frame, box, label } = await checkEmbed({ style, pos, icon: 'chat', width: 390, height: 844, tag: 'phone' });
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await frame.locator('.panel').waitFor({ timeout: 5000 });
      await page.waitForTimeout(300);
      const panel = await frame.locator('.panel').boundingBox();
      expect(panel.x >= 0 && panel.x + panel.width <= 390 && near(panel.x, 12), `${label}: the panel fits the phone (x ${panel.x.toFixed(1)}, w ${panel.width.toFixed(1)})`);
      await page.screenshot({ path: `${OUT}/embed-phone-${style}-${side(pos)}-open.png` });
      await context.close();
    }
  }

  // --- 2. The builder ------------------------------------------------------------------------------------------------
  console.log('2. Builder');
  const USER = { id: 650, external_user_id: 950, name: 'The Floor Company', email: 'owner@floors.test', role: '3', status: 1, is_activated: true };
  const state = { widget: null, posts: [] };
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', locale: 'en-US' });
  context.setDefaultTimeout(30000);
  await context.addInitScript(([user]) => {
    if (sessionStorage.getItem('c11-seeded')) return;
    sessionStorage.setItem('c11-seeded', '1');
    localStorage.clear();
    localStorage.setItem('stasht_token', 'floor-token');
    localStorage.setItem('stasht_user', JSON.stringify(user));
    localStorage.setItem('view_type', 'personal');
    localStorage.setItem('stasht_alvin_intro_seen_950', '1');
  }, [USER]);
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
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_id: 1, plan_name: 'Business', ai_connects: 250, used_token: 0, plan_storage_size_gb: 500, total_storage_used_mb: 12, is_unlimited: false } } } });
    if (p === '/properties' && m === 'GET') return route.fulfill({ json: { success: true, data: { properties: [], owned_properties: [], shared_properties: [], owned_count: 0, shared_count: 0, total_count: 0 } } });
    if (p === '/alvin/status') return route.fulfill({ json: { success: true, data: { enabled: true, has_used: true, setup: [] } } });
    if (p === '/stripe/subscription') return route.fulfill({ json: { success: true, active_subscriptions: [] } });
    if (p === '/widgets' && m === 'GET') return route.fulfill({ json: { success: true, data: state.widget ? [state.widget] : [], team_options: [], business_plan_required: false } });
    if (p === '/widgets' && m === 'POST') {
      const body = req.postDataJSON();
      state.posts.push(body);
      state.widget = {
        id: WIDGET, status: 'draft', agent_name: null, callout_text: null, welcome_subtext: null, created_at: '2026-12-11T10:00:00Z',
        updated_at: '2026-12-11T10:00:00Z', leads_count: 0, installs: [], ...body,
        theme: { primary_color: '#6C60FF', logo_url: null, bubble_position: 'bottom-right', hours_only: false, ...(body.theme || {}) },
        lead_recipients: [],
      };
      return route.fulfill({ status: 201, json: { success: true, data: state.widget } });
    }
    const mm = p.match(/^\/widgets\/([^/]+)$/);
    if (mm && m === 'GET') return route.fulfill({ json: { success: true, data: state.widget } });
    if (mm && m === 'PATCH') {
      const body = req.postDataJSON();
      state.widget = { ...state.widget, ...body, theme: { ...state.widget.theme, ...(body.theme || {}) } };
      return route.fulfill({ json: { success: true, data: state.widget } });
    }
    if (p.match(/^\/widgets\/[^/]+\/knowledge/)) return route.fulfill({ json: { success: true, data: { sources: [], used_chars: 0, limit_chars: 60000 } } });
    if (p === '/user/memory-counts') return route.fulfill({ json: { success: true, data: { memory_counts: { total_memories: 0, total_memory_images: 0, published_memories: 0, active_collaborators: 0 } } } });
    if (p.startsWith('/dashboard') || p === '/products/status') return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`builder: ${e.message}`));
  await page.goto(`${BASE}/marketplace`);
  await page.locator('[data-name="Main Nav"]').first().waitFor({ state: 'visible', timeout: 120000 });
  const connect = page.getByRole('button', { name: /^(Connect|Manage) Front Desk$/ }).first();
  await connect.waitFor({ state: 'visible', timeout: 120000 });
  await connect.click();
  const dlg = page.getByRole('dialog');
  await dlg.getByText('New widget', { exact: true }).waitFor({ timeout: 15000 });

  const chooser = dlg.locator('fieldset', { has: page.getByText('Front-end launcher', { exact: true }) });
  await chooser.scrollIntoViewIfNeeded();
  // Right under the Brand color / Position row.
  const posBox = await dlg.getByText('Position', { exact: true }).boundingBox();
  const chooserBox = await chooser.boundingBox();
  expect(chooserBox.y > posBox.y && chooserBox.y - posBox.y < 140, `builder: the chooser sits right under Brand color / Position (${(chooserBox.y - posBox.y).toFixed(0)} px)`);
  for (const [title, help] of [['Floating circle', 'Callout with a round button'], ['Tab', 'Compact chat button'], ['Side bookmark', 'Attached to the page edge']]) {
    expect(await chooser.getByText(title, { exact: true }).isVisible() && await chooser.getByText(help, { exact: true }).isVisible(), `builder: card "${title}" — "${help}"`);
  }
  expect(await dlg.getByText('Choose how Front Desk appears before a visitor opens it.').isVisible(), 'builder: chooser helper text');
  expect(await dlg.getByText('Used on every closed launcher style.').isVisible(), 'builder: icon helper text');
  expect(await chooser.locator('input[value="circle"]').isChecked(), 'builder: Floating circle is the default');
  for (const icon of ICONS) expect(await dlg.getByRole('button', { name: `Use ${icon} icon for Front Desk` }).isVisible(), `builder: "Use ${icon} icon for Front Desk" pill`);
  expect(await dlg.getByRole('button', { name: 'Use support icon for Front Desk' }).getAttribute('aria-pressed') === 'true', 'builder: support icon is the default');
  // The radios are visually hidden (sr-only, as in Chris's prototype): pick a card by clicking it.
  const pickStyle = (value) => chooser.locator('label', { has: page.locator(`input[value="${value}"]`) }).click();
  const minis = chooser.locator('[data-launcher-mini]');
  expect((await minis.evaluateAll((els) => els.map((e) => e.dataset.side))).every((s) => s === 'right'), 'builder: mini previews on the right (Bottom right)');
  await chooser.screenshot({ path: `${OUT}/builder-chooser-right.png` });
  await dlg.getByLabel('Bottom left').check();
  expect((await minis.evaluateAll((els) => els.map((e) => e.dataset.side))).every((s) => s === 'left'), 'builder: Bottom left flips every mini preview left');
  await chooser.screenshot({ path: `${OUT}/builder-chooser-left.png` });

  // The Live preview, closed, for every combination.
  await dlg.getByRole('button', { name: 'Closed launcher' }).click();
  const preview = dlg.getByTestId('widget-live-preview');
  for (const pos of SIDES) {
    await dlg.getByLabel(pos === 'bottom-left' ? 'Bottom left' : 'Bottom right').check();
    for (const style of STYLES) {
      await pickStyle(style);
      for (const icon of ICONS) {
        await dlg.getByRole('button', { name: `Use ${icon} icon for Front Desk` }).click();
        await page.waitForTimeout(80);
        const label = `builder preview ${style} ${side(pos)} ${icon}`;
        const pv = await preview.boundingBox();
        const btn = style === 'circle' ? preview.locator('.launcher') : preview.locator(style === 'tab' ? '.tab-launcher' : '.mark-launcher');
        expect(await btn.count() === 1, `${label}: shows the ${style}`);
        const d = await btn.locator('svg path').first().getAttribute('d');
        expect(d === LAUNCHER_ICON_PATHS[icon][0], `${label}: the ${icon} icon`);
        const b = await btn.boundingBox();
        const gap = side(pos) === 'right' ? pv.x + pv.width - (b.x + b.width) : b.x - pv.x;
        if (style === 'circle') {
          expect(await preview.locator('.callout').count() === 1, `${label}: with its callout`);
          expect(side(pos) === 'right' ? gap < 40 : gap < 40, `${label}: on the ${side(pos)} (${gap.toFixed(1)})`);
        } else if (style === 'tab') {
          expect(near(b.y + b.height, pv.y + pv.height - 1) && near(gap, 17), `${label}: on the bottom edge 16 px in (bottom gap ${(pv.y + pv.height - b.y - b.height).toFixed(1)}, side ${gap.toFixed(1)})`);
          expect(await preview.locator('.callout').count() === 0, `${label}: no callout`);
        } else {
          expect(near(gap, 1) && near(b.y + b.height / 2, pv.y + pv.height / 2, 2), `${label}: on the ${side(pos)} edge halfway down (side ${gap.toFixed(1)})`);
        }
        await preview.screenshot({ path: `${OUT}/builder-preview-${style}-${side(pos)}-${icon}.png` });
      }
    }
  }
  // Mini previews follow the icon and the side; the selected card is marked.
  await chooser.screenshot({ path: `${OUT}/builder-chooser-left-bookmark-message.png` });

  // Save: the theme carries both; Edit loads them back.
  await dlg.getByLabel(/Widget name/).fill('Homepage');
  await pickStyle('tab');
  await dlg.getByRole('button', { name: 'Use chat icon for Front Desk' }).click();
  await dlg.getByRole('button', { name: /^(Save widget|Create widget|Save)$/ }).first().click();
  await page.waitForTimeout(800);
  const sent = state.posts[0]?.theme || {};
  expect(sent.launcher_style === 'tab' && sent.launcher_icon === 'chat' && sent.bubble_position === 'bottom-left', `builder: save sends the theme (${JSON.stringify(sent)})`);
  const edit = dlg.getByRole('button', { name: 'Edit Homepage' });
  if (await edit.count()) {
    await edit.click();
    await chooser.waitFor();
  }
  await chooser.scrollIntoViewIfNeeded();
  expect(await chooser.locator('input[value="tab"]').isChecked(), 'builder: Edit loads the Tab');
  expect(await dlg.getByRole('button', { name: 'Use chat icon for Front Desk' }).getAttribute('aria-pressed') === 'true', 'builder: Edit loads the chat icon');
  expect(await dlg.getByLabel('Bottom left').isChecked(), 'builder: Edit loads Bottom left');
  await chooser.screenshot({ path: `${OUT}/builder-edit-loaded.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'builder: no sideways scroll');

  // Phone width: the three cards stack.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await chooser.scrollIntoViewIfNeeded();
  const cards = await chooser.locator('label').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(cards[0] < cards[1] && cards[1] < cards[2], 'builder phone: the three cards stack');
  await chooser.screenshot({ path: `${OUT}/builder-chooser-phone.png` });
  await context.close();

  // --- 3. The homepage preview ---------------------------------------------------------------------------------------
  console.log('3. Homepage preview');
  for (const [style, pos] of [['tab', 'bottom-right'], ['bookmark', 'bottom-left'], ['bookmark', 'bottom-right'], ['tab', 'bottom-left']]) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await ctx.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
      if (url.hostname === 'floor.example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;font:16px system-ui;background:#fafafa"><h1 style="padding:24px">Floor Company</h1></body>' });
      return route.abort('blockedbyclient');
    });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => pageErrors.push(`home: ${e.message}`));
    await pg.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&pos=${pos}&launcher=${style}&icon=message`);
    const btn = pg.locator(style === 'tab' ? '.tab-launcher' : '.mark-launcher');
    await btn.waitFor({ timeout: 60000 });
    const layer = await pg.locator('[data-edge-layer]').boundingBox();
    const b = await btn.boundingBox();
    const label = `homepage preview ${style} ${side(pos)}`;
    const gap = side(pos) === 'right' ? layer.x + layer.width - (b.x + b.width) : b.x - layer.x;
    if (style === 'tab') expect(near(b.y + b.height, layer.y + layer.height) && near(gap, 16), `${label}: on the page's bottom edge 16 px in`);
    else expect(near(gap, 0) && near(b.y + b.height / 2, layer.y + layer.height / 2, 2), `${label}: on the page's ${side(pos)} edge halfway down`);
    expect(await pg.locator('.callout').count() === 0, `${label}: no greeting card`);
    await pg.screenshot({ path: `${OUT}/homepage-${style}-${side(pos)}-closed.png` });
    await btn.click();
    await pg.locator('.panel').waitFor({ timeout: 5000 });
    expect(await pg.locator('.panel').isVisible(), `${label}: opens the test chat panel`);
    await pg.screenshot({ path: `${OUT}/homepage-${style}-${side(pos)}-open.png` });
    await pg.locator('.panel .close').click();
    await btn.waitFor({ timeout: 5000 });
    expect(await btn.isVisible(), `${label}: × brings it back`);
    await ctx.close();
  }
} finally {
  await browser.close();
}

if (pageErrors.length) {
  console.log('\nPage errors:');
  for (const e of pageErrors) console.log(' ', e);
}
console.log(`\n${failures.length ? `FAILED ${failures.length}` : 'ALL PASSED'} — screenshots in ${OUT}`);
if (failures.length || pageErrors.length) process.exit(1);
