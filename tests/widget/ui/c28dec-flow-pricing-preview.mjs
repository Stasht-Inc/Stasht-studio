// Studio's homepage preview of a page flow asking for details "Only for pricing" (Chris, 28 Dec 2026): the flow's question,
// then the chat at its AI step through test-chat/flow-reply: the chip's answer gets a fixed question (no AI call), an answer with a
// card, a pricing ask → the form inside the thread with "Pricing request."; the form sent shows the confirmation. Nothing
// reaches /submit.
//
//   npx vite --port 5791 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c28dec-flow-pricing-preview.mjs     (PRICING_PREVIEW_BASE, default http://127.0.0.1:5791)
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.PRICING_PREVIEW_BASE || 'http://127.0.0.1:5791';
const OUT = process.env.C28DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c28dec-flow-pricing/preview';
const WIDGET = 'w_abcdefghij';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [];
const ok = (what) => console.log('PASS', what);

// Desktop and tablet: the homepage preview is a desktop preview (at phone width its frame is too short for any panel).
for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 1024, height: 768, tag: '1024' }]) {
  const api = { flowReplies: [], other: [] };
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.hostname === 'floor.example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;font:16px system-ui;background:#fafafa"><h1 style="padding:24px">Floor Company</h1></body>' });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      if (p === `/widgets/${WIDGET}/test-chat/flow-reply`) {
        const body = JSON.parse(req.postData() || '{}');
        api.flowReplies.push(body);
        if (body.turns.length === 1) {
          await new Promise((r) => { setTimeout(r, 1500); }); // slow enough to see "typing…"
          return json({ success: true, data: { handover: false, intent: null, reply: 'Happy to help with sheet goods. What do you need?', products: [], team_closed: false } });
        }
        if (/price|how much/i.test(body.turns.at(-1).body)) return json({ success: true, data: { handover: true, intent: 'quote', reply: null, products: [], team_closed: false } });
        return json({ success: true, data: { handover: false, intent: null, reply: 'We carry Baltic birch in 4x8 sheets.', team_closed: false,
          products: [{ title: 'Baltic Birch 4x8', url: 'https://floor.example.test/p/bb', image: null, sku: 'BB-48', price: '$96', spec: '3/4 in' }] } });
      }
      if (p === `/widgets/${WIDGET}/flow-targets`) return json({ success: true, data: { teams: [] } });
      api.other.push(`${req.method()} ${p}`);
      return json({ success: true, data: {} });
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${vp.tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|ERR_BLOCKED/.test(m.text())) errors.push(`${vp.tag} console: ${m.text()}`); });
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&flow=pricing&saved=1`);
  const panel = page.locator('section[aria-label="Front Desk test chat"]');
  // The pop-up after 5 s: its chip answers the first question.
  const chip = page.locator('.pchips .fchip', { hasText: 'Sheet goods' });
  await chip.waitFor({ timeout: 60000 });
  await chip.click();
  await panel.waitFor();
  const box = panel.locator('.composer textarea');
  await box.waitFor();
  assert.equal(await panel.locator('form.intake').count(), 0, 'no form at the AI step');
  // A choice: the fixed question at once, no AI call (Chris 29 Dec 2026).
  await panel.locator('.bubble', { hasText: 'What would you like to know?' }).waitFor();
  await page.waitForTimeout(600);
  assert.equal(api.flowReplies.length, 0, 'a choice: nothing sent to test-chat/flow-reply');
  ok(`${vp.tag}: the chip opens the chat at the AI step, no form; "What would you like to know?" at once, no AI call`);
  await page.screenshot({ path: `${OUT}/${vp.tag}-1-chat.png` });

  await box.fill('Do you have birch plywood?');
  await box.press('Enter');
  await panel.locator('.bubble', { hasText: 'Baltic birch in 4x8 sheets' }).waitFor();
  assert.equal(await panel.locator('.pc-name, .cards', { hasText: 'Baltic Birch 4x8' }).count() > 0, true, 'the card shows');
  assert.deepEqual(api.flowReplies[0], { flow_id: 7, flow_answers: [{ step_id: 's1', option_ids: ['s1o1'] }], page_path: '/', turns: api.flowReplies[0].turns });
  assert.deepEqual(api.flowReplies[0].turns, [
    { from: 'visitor', body: 'Sheet goods' }, { from: 'ai', body: 'What would you like to know?' }, { from: 'visitor', body: 'Do you have birch plywood?' },
  ]);
  ok(`${vp.tag}: test-chat/flow-reply body as /flow/reply's; the answer with its card`);

  await box.fill('How much is a sheet?');
  await box.press('Enter');
  await panel.locator('.bubble', { hasText: 'Happy to get you pricing.' }).waitFor();
  const message = panel.locator('form.intake textarea');
  await message.waitFor();
  assert.equal(await message.inputValue(), 'Pricing request.');
  assert.equal((await panel.locator('form.intake button[type="submit"]').textContent()).trim(), 'Send request');
  assert.equal(await panel.locator('.composer textarea').count(), 0);
  ok(`${vp.tag}: a pricing ask → the lead-in and the form inside the thread`);
  await page.screenshot({ path: `${OUT}/${vp.tag}-2-form.png` });

  await panel.locator('form.intake input[name="name"]').fill('Jordan Lee');
  await panel.locator('form.intake input[name="mobile"]').fill('4165550123');
  await panel.locator('form.intake button[type="submit"]').click();
  await panel.locator('.bubble', { hasText: 'Thanks Jordan. The team at The Floor Company has your request and will come back with pricing shortly.' }).waitFor();
  assert.equal(await panel.locator('form.intake').count(), 0);
  assert.equal(api.other.some((x) => /submit/.test(x)), false, 'nothing sent to /submit');
  ok(`${vp.tag}: the form sent → the confirmation, nothing submitted`);
  await page.screenshot({ path: `${OUT}/${vp.tag}-3-confirmed.png` });
  await context.close();
}

await browser.close();
if (errors.length) {
  console.error('ERRORS', errors);
  process.exit(1);
}
console.log('ALL PASS; shots in', OUT);
