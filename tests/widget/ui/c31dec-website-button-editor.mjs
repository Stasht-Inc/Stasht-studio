// "From: Website button or link" in the flow editor and the builder's Preview (Chris, 31 Dec 2026, Paneless Glass): the
// third From choice hides the Page URL and asks for a short name; the two ways to hook a button show, ready to copy; Save
// sends starts_from 'link' + link_handle; a name another flow uses (or a bad one) is refused under the field; the Test
// flow says where it started; the builder's Preview opens the flow as if its button was clicked. 1440 and 390 wide.
//
//   npx vite --port 5794 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c31dec-website-button-editor.mjs     (FLOW_LINK_BASE, default http://127.0.0.1:5794)
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.FLOW_LINK_BASE || 'http://127.0.0.1:5794';
const OUT = process.env.C31DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c31dec-website-button-editor';
const WIDGET = 'w_abcdefghij';
mkdirSync(OUT, { recursive: true });

const step = (id, type, prompt, labels = []) => ({ id, type, title: prompt, prompt, next: 'next', options: labels.map((l, i) => ({ id: `${id}o${i}`, label: l, next: 'next' })) });
const FLOWS = [
  { id: 1, name: 'Shop pop-up', trigger_instruction: 'When a visitor opens this page', trigger_pages: ['/shop'], ask_details: 'after', starts_from: 'launcher', link_handle: null, is_enabled: true, steps: [step('s1', 'radio', 'Room?', ['Kitchen']), step('s2', 'ai', 'Help.')] },
  { id: 2, name: 'Measure', trigger_instruction: 'When a visitor taps a website button or link', trigger_pages: [], ask_details: 'after', starts_from: 'link', link_handle: 'measure', is_enabled: true, steps: [step('m1', 'text', 'Width and height?'), step('m2', 'ai', 'Help.')] },
];

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [];
const ok = (what) => console.log('PASS', what);

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  const saves = [];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      if (p === `/widgets/${WIDGET}/flows` && req.method() === 'GET') return json({ success: true, data: FLOWS });
      if (p.startsWith(`/widgets/${WIDGET}/flows`) && ['POST', 'PUT'].includes(req.method())) {
        const body = JSON.parse(req.postData() || '{}');
        saves.push(body);
        return json({ success: true, data: { ...body, id: Number(p.split('/').pop()) || 3, updated_at: new Date().toISOString() } }, req.method() === 'POST' ? 201 : 200);
      }
      if (p === `/widgets/${WIDGET}/flow-targets`) return json({ success: true, data: { teams: [] } });
      return json({ success: true, data: {} });
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${vp.tag}: ${e.message}`));
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=builder`);
  await page.locator('[data-flow-row]').first().waitFor();
  const rows = await page.locator('[data-flow-row]').allTextContents();
  assert.ok(rows[1].includes('Button ·'), `the website button flow's row says so: ${rows[1]}`);
  ok(`${vp.tag}: a website button flow's row says "Button ·"`);

  // A launcher flow switched to Website button or link (Ask us off: From still shows).
  await page.locator('[data-flow-row] button', { hasText: 'Shop pop-up' }).click();
  await page.getByRole('button', { name: /When a visitor opens this page/ }).first().click();
  const from = page.locator('select[data-flow-from]');
  assert.deepEqual(await from.locator('option').allTextContents(), ['Front-end launcher', 'Website button or link']);
  await from.selectOption('link');
  await page.locator('#cfb-link-handle').waitFor();
  assert.equal(await page.locator('#cfb-page-url').count(), 0, 'no Page URL for a website button flow');
  await page.locator('#cfb-link-handle').fill('Get a Quote');
  assert.equal(await page.locator('#cfb-link-handle').inputValue(), 'get-a-quote', 'typed as a short name');
  const hooks = page.locator('[data-flow-link-hooks]');
  assert.deepEqual(await hooks.locator('pre').allTextContents(), ['#stasht-get-a-quote', 'data-stasht-flow="get-a-quote"']);
  await page.locator('[data-trigger-page]', { hasText: '#stasht-get-a-quote' }).waitFor();
  // The page default gave way to the website button default (typed wording would stay).
  await page.locator('[data-trigger-text]', { hasText: 'When a visitor taps a website button or link' }).waitFor();
  ok(`${vp.tag}: From → Website button or link hides the Page URL; the short name shows both ways to hook a button`);

  // Copy: the same pattern as the install code (Copy → Copied, a toast), and the clipboard has the text.
  await hooks.getByRole('button', { name: 'Copy button attribute' }).click();
  await hooks.getByRole('button', { name: 'Copy button attribute' }).filter({ hasText: 'Copied' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'data-stasht-flow="get-a-quote"');
  await page.getByText('Button attribute copied').first().waitFor();
  await hooks.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/${vp.tag}-link-settings.png` });
  ok(`${vp.tag}: Copy puts the attribute on the clipboard and says Copied`);

  // Test flow: where it started (then back to the settings).
  await page.getByRole('tab', { name: 'Test flow' }).click();
  await page.locator('[data-flow-started]', { hasText: 'Flow started · Website button or link' }).waitFor();
  await page.getByRole('tab', { name: 'Step settings' }).click();
  await page.getByRole('button', { name: /When a visitor taps a website button or link/ }).first().click();
  ok(`${vp.tag}: the Test flow says it started from a website button or link`);

  // No horizontal scroll at this width while the link settings show.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(overflow, false, `${vp.tag}: no horizontal scroll`);

  // A name another flow uses, then a bad one: refused under the field; a good one saves starts_from + link_handle.
  await page.locator('#cfb-link-handle').fill('measure');
  await page.getByRole('button', { name: /^Save flow$/ }).click();
  await page.locator('#cfb-link-error', { hasText: 'Another flow already uses this name.' }).waitFor();
  await page.locator('#cfb-link-handle').fill('');
  await page.locator('#cfb-link-error', { hasText: 'Use lowercase letters, numbers and dashes (up to 40).' }).waitFor();
  assert.equal(saves.length, 0, 'nothing was saved');
  await page.locator('#cfb-link-handle').fill('quote');
  await page.getByRole('button', { name: /^Save flow$/ }).click();
  await page.waitForTimeout(400);
  const sent = saves.at(-1);
  assert.deepEqual([sent.starts_from, sent.link_handle, sent.trigger_pages], ['link', 'quote', []]);
  ok(`${vp.tag}: a taken or bad short name is refused; Save sends starts_from 'link' and link_handle`);
  await context.close();
}

// The builder's Preview of a website button flow: opened as if its button was clicked (desktop preview, as c29dec).
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'floor.example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body><h1>Paneless Glass</h1><a href="#stasht-quote">Get a Quote</a></body>' });
    if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { teams: [] } }) });
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`preview: ${e.message}`));
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&flow=link-after&saved=1&builder=1`);
  const panel = page.locator('section[aria-label="Front Desk test chat"]');
  await panel.getByText('What are you shopping for today?', { exact: false }).first().waitFor();
  await panel.locator('.fchip, button', { hasText: 'Hardwood flooring' }).first().waitFor();
  ok('preview 1440: the builder\'s Preview opens the website button flow on its first question');
  await page.screenshot({ path: `${OUT}/preview-1440-link.png` });
  await context.close();
}

await browser.close();
assert.deepEqual(errors, []);
console.log('ALL PASS');
