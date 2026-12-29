// Studio's homepage preview of a page flow with no contact form (Chris, 29 Dec 2026: ask_details 'never'): the chip opens
// the chat at the AI step (no form); a pricing question goes to test-chat/flow-reply and its AI answer shows, with NO form;
// a hand-over then brings the form inside the thread. Nothing reaches /submit.
//
//   npx vite --port 5793 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c29dec-flow-no-contact-preview.mjs  (NO_CONTACT_PREVIEW_BASE, default http://127.0.0.1:5793)
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.NO_CONTACT_PREVIEW_BASE || 'http://127.0.0.1:5793';
const OUT = process.env.C29DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/no-contact-form/preview';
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
        if (/price|how much/i.test(body.turns.at(-1).body)) return json({ success: true, data: { handover: false, intent: null, reply: 'Baltic birch is $96 a sheet.', products: [], team_closed: false } });
        return json({ success: true, data: { handover: true, intent: 'handover', reply: null, products: [], team_closed: false } });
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
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?view=home&flow=never&saved=1`);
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

  await box.fill('How much is a sheet of birch?');
  await box.press('Enter');
  await panel.locator('.bubble', { hasText: 'Baltic birch is $96 a sheet.' }).waitFor();
  await page.waitForTimeout(400);
  assert.equal(api.flowReplies.length, 1, 'the pricing question went to test-chat/flow-reply');
  assert.equal(await panel.locator('form.intake').count(), 0, 'a pricing ask brings NO form');
  assert.equal(await panel.locator('.bubble', { hasText: 'Happy to get you pricing' }).count(), 0);
  assert.equal(await panel.locator('.composer textarea').count(), 1, 'the typing box stays');
  ok(`${vp.tag}: a pricing question gets the AI's answer, no form`);
  await page.screenshot({ path: `${OUT}/${vp.tag}-2-pricing-answered.png` });

  await box.fill('Can you cut it to size?');
  await box.press('Enter');
  const message = panel.locator('form.intake textarea');
  await message.waitFor();
  assert.equal(await message.inputValue(), 'Can you cut it to size?');
  assert.equal(await panel.locator('.composer textarea').count(), 0);
  ok(`${vp.tag}: a hand-over → the form inside the thread`);
  await page.screenshot({ path: `${OUT}/${vp.tag}-3-handover-form.png` });
  assert.equal(api.other.some((x) => /submit/.test(x)), false, 'nothing sent to /submit');
  await context.close();
}

await browser.close();
if (errors.length) {
  console.error('ERRORS', errors);
  process.exit(1);
}
console.log('ALL PASS; shots in', OUT);
