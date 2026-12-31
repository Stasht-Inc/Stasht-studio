// Front Desk "From" in the flow editor (Chris, 29 Dec 2026): with Ask us on, the trigger card's From dropdown offers the
// Ask us button; with it off, From still shows (31 Dec 2026: Website button or link) without it. An Ask us flow may share a launcher flow's page, not
// another Ask us flow's; the save carries starts_from. 1440 and 390 wide.
//
//   npx vite --port 5792 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c29dec-flow-from.mjs                (FLOW_FROM_BASE, default http://127.0.0.1:5792)
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.FLOW_FROM_BASE || 'http://127.0.0.1:5792';
const OUT = process.env.C29DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c29dec-flow-from';
const WIDGET = 'w_abcdefghij';
mkdirSync(OUT, { recursive: true });

const step = (id, type, prompt, labels = []) => ({ id, type, title: prompt, prompt, next: 'next', options: labels.map((l, i) => ({ id: `${id}o${i}`, label: l, next: 'next' })) });
const FLOWS = [
  { id: 1, name: 'Shop pop-up', trigger_instruction: 'When a visitor opens this page', trigger_pages: ['/shop'], ask_details: 'after', starts_from: 'launcher', is_enabled: true, steps: [step('s1', 'radio', 'Room?', ['Kitchen']), step('s2', 'ai', 'Help.')] },
  { id: 2, name: 'Deals Ask us', trigger_instruction: 'When a visitor taps Ask us', trigger_pages: ['/deals'], ask_details: 'after', starts_from: 'ask', is_enabled: true, steps: [step('t1', 'radio', 'Size?', ['4x8']), step('t2', 'ai', 'Help.')] },
];

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [];
const ok = (what) => console.log('PASS', what);

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  for (const askOn of [false, true]) {
    const saves = [];
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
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
    await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=builder${askOn ? '&ask=1' : ''}`);
    await page.locator('[data-flow-row]').first().waitFor();
    const rows = await page.locator('[data-flow-row]').allTextContents();
    assert.ok(rows[1].includes('Ask us ·'), `the Ask us flow's row says so: ${rows[1]}`);

    // The launcher flow: From always shows since "Website button or link" (31 Dec 2026); Ask us button only with Ask us on.
    await page.locator('[data-flow-row] button', { hasText: 'Shop pop-up' }).click();
    await page.getByRole('button', { name: /When a visitor opens this page/ }).first().click();
    const from = page.locator('select[data-flow-from]');
    assert.equal(await from.count(), 1, `From always shows (askOn=${askOn})`);
    assert.deepEqual(await from.locator('option').allTextContents(),
      askOn ? ['Front-end launcher', 'Ask us button', 'Website button or link'] : ['Front-end launcher', 'Website button or link']);
    if (askOn) {
      assert.equal(await from.inputValue(), 'launcher');
      await from.scrollIntoViewIfNeeded(); // at 390 the settings panel sits below the canvas
      await page.screenshot({ path: `${OUT}/${vp.tag}-launcher-from.png` });
      // Ask us button on /shop: allowed (the launcher flow's page); the help says /* is all pages.
      await from.selectOption('ask');
      await page.locator('#cfb-page-help', { hasText: 'Use /* for all pages.' }).waitFor();
      await page.getByRole('button', { name: /^Save flow$/ }).click();
      await page.waitForTimeout(400);
      assert.equal(saves.at(-1).starts_from, 'ask');
      assert.deepEqual(saves.at(-1).trigger_pages, ['/shop']);
      ok(`${vp.tag}: From shows with Ask us on; a launcher page is free for an Ask us flow; Save sends starts_from`);
    } else {
      ok(`${vp.tag}: Ask us off: From offers the launcher and Website button or link, no Ask us button`);
    }
    await page.screenshot({ path: `${OUT}/${vp.tag}-ask${askOn ? 'on' : 'off'}.png` });

    if (!askOn) {
      // Final review S3: Ask us off and a SAVED Ask us flow: From shows, and switching it to the launcher mid-edit keeps it
      // (the saved value decides), so it can be switched back.
      await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=builder`);
      await page.locator('[data-flow-row] button', { hasText: 'Deals Ask us' }).click();
      await page.getByRole('button', { name: /When a visitor taps Ask us/ }).first().click();
      const askFrom = page.locator('select[data-flow-from]');
      assert.equal(await askFrom.inputValue(), 'ask');
      await askFrom.selectOption('launcher');
      await page.waitForTimeout(200);
      assert.equal(await askFrom.count(), 1, 'From is still there after switching to the launcher');
      await askFrom.selectOption('ask');
      assert.equal(await askFrom.inputValue(), 'ask', 'and it switches back');
      ok(`${vp.tag}: Ask us off: a saved Ask us flow keeps From while it is switched mid-edit`);
    }
    if (askOn) {
      // Another Ask us flow's page is taken.
      await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=builder&ask=1`);
      await page.locator('[data-flow-row] button', { hasText: 'Shop pop-up' }).click();
      await page.getByRole('button', { name: /When a visitor opens this page/ }).first().click();
      await page.locator('select[data-flow-from]').selectOption('ask');
      await page.locator('#cfb-page-url').fill('https://floor.example.test/deals');
      await page.getByRole('button', { name: /^Save flow$/ }).click();
      await page.locator('#cfb-page-error', { hasText: 'Another flow already uses this page.' }).waitFor();
      ok(`${vp.tag}: another Ask us flow's page is refused`);
    }
    // Phone width: nothing wider than the screen.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `${vp.tag}: no horizontal scroll`);
    await context.close();
  }
}

// The homepage preview: an Ask us tap runs the Ask us flow (pricing) and test-chat/flow-reply carries the product.
// The homepage preview is a desktop preview (c28dec checks it at 1440 and 1024): 1440 only here.
for (const vp of [{ width: 1440, height: 900, tag: '1440' }]) {
  const replies = [];
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.hostname === 'floor.example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body><h1>Floor Company</h1></body>' });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      if (p === `/widgets/${WIDGET}/test-chat/flow-reply`) { replies.push(JSON.parse(req.postData() || '{}')); return json({ success: true, data: { handover: false, intent: null, reply: 'Birch suits a kitchen.', products: [], team_closed: false } }); }
      return json({ success: true, data: { teams: [] } });
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`preview ${vp.tag}: ${e.message}`));
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&flow=ask-pricing&saved=1&tap=1`);
  await page.locator('[data-test-ask]').click();
  const panel = page.locator('section[aria-label="Front Desk test chat"]');
  await panel.locator('.bubble', { hasText: 'I want to know more about Baltic Birch 4x8.' }).waitFor();
  await panel.locator('.fchip, button', { hasText: 'Hardwood flooring' }).first().click();
  await panel.locator('.composer textarea').fill('Good for a kitchen?');
  await panel.locator('.composer textarea').press('Enter');
  await panel.locator('.bubble', { hasText: 'Birch suits a kitchen.' }).waitFor();
  assert.equal(replies.at(-1).product_id, 55);
  assert.equal(await panel.locator('.bubble', { hasText: 'What are you inquiring about?' }).count(), 0, "not Ask us…'s fixed question");
  ok(`preview ${vp.tag}: an Ask us tap runs the Ask us flow; flow-reply carries the product`);
  await page.screenshot({ path: `${OUT}/preview-${vp.tag}-ask-flow.png` });

  // Ask first: the form opens with the opener in its message box (live startAskSession), not Ask us…'s conversation.
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&flow=ask-first&saved=1&tap=1`);
  await page.locator('[data-test-ask]').click();
  await panel.locator('textarea[name="message"]').waitFor();
  assert.equal(await panel.locator('textarea[name="message"]').inputValue(), 'I want to know more about Baltic Birch 4x8.');
  assert.equal(await panel.locator('.bubble', { hasText: 'What are you inquiring about?' }).count(), 0, "not Ask us…'s fixed question");
  ok(`preview ${vp.tag}: an Ask first Ask us flow opens the form with the opener`);
  await page.screenshot({ path: `${OUT}/preview-${vp.tag}-ask-first.png` });

  // Final review S2: the builder's Preview of an Ask us flow taps Ask us on the page it opens only. Switching to a launcher
  // flow's page is a new visit: its pop-up shows there, no Ask us flow or plain form is forced open.
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&flow=ask-after&saved=1&builder=1&launcherpage=/shop`);
  await panel.getByText('What are you shopping for today?', { exact: false }).first().waitFor();
  ok(`preview ${vp.tag}: the builder's Ask us Preview opens on the Ask us flow`);
  await page.getByRole('combobox', { name: 'Page' }).selectOption('/shop');
  await page.locator('[data-page-flow-popup]', { hasText: 'Which room are you working on?' }).first().waitFor({ timeout: 9000 });
  assert.equal(await panel.count(), 0, 'the panel is not forced open on the next page');
  ok(`preview ${vp.tag}: after a page change the launcher flow's pop-up shows (the Ask us tap is not repeated)`);
  await page.screenshot({ path: `${OUT}/preview-${vp.tag}-builder-ask-then-shop.png` });
  await context.close();
}

await browser.close();
assert.deepEqual(errors, []);
console.log('done');
