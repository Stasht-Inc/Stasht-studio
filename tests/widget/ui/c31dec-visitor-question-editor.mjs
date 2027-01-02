// The Visitor question step in the flow editor, its Test flow and the builder's Preview (Chris, 31 Dec 2026). The builder
// at 1440 and 390; the homepage preview at 1440 and 1024 (a desktop preview: at phone width its frame is too short, as
// c29dec). Every non-local request is aborted; test-chat/reply is answered here.
//   npx vite --port 5795 --strictPort --host 127.0.0.1      (in this checkout), then
//   node tests/widget/ui/c31dec-visitor-question-editor.mjs  (VQ_BASE, default http://127.0.0.1:5795)
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.VQ_BASE || 'http://127.0.0.1:5795';
const OUT = process.env.C31DEC_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c31dec-visitor-question-editor';
const WIDGET = 'w_abcdefghij';
const REPLY = 'Oak ships in 3 days.';
mkdirSync(OUT, { recursive: true });

const step = (id, type, prompt, labels = [], extra = {}) => ({ id, type, title: prompt, prompt, next: 'next', options: labels.map((l, i) => ({ id: `${id}o${i}`, label: l, next: 'next' })), ...extra });
const flows = () => [
  { id: 1, name: 'Questions', trigger_instruction: 'When a visitor opens this page', trigger_pages: ['/shop'], ask_details: 'after', starts_from: 'launcher', link_handle: null, is_enabled: true,
    steps: [step('s1', 'radio', 'Room?', ['Kitchen']), step('q2', 'visitor_question', 'Anything else?', [], { ai_instructions: 'Only oak.', continue_label: 'Next' }), step('h3', 'handoff', 'Passing you on.', [], { next: 'end', property_id: null })] },
];

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const errors = [];
const ok = (what) => console.log('PASS', what);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const noSideScroll = async (page, tag, where) => {
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(over, false, `${tag}: no horizontal scroll (${where})`);
};

async function open(vp, path, api) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block', locale: 'en-US' });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.hostname === 'floor.example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;font:16px system-ui;background:#fafafa"><h1 style="padding:24px">Floor Company</h1></body>' });
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\/react/, '');
      if (p === `/widgets/${WIDGET}/flows` && req.method() === 'GET') return json({ success: true, data: flows() });
      if (p.startsWith(`/widgets/${WIDGET}/flows`) && ['POST', 'PUT'].includes(req.method())) {
        const body = JSON.parse(req.postData() || '{}');
        api.saves.push(body);
        return json({ success: true, data: { ...body, id: Number(p.split('/').pop()) || 3, updated_at: new Date().toISOString() } });
      }
      if (p === `/widgets/${WIDGET}/test-chat/reply`) {
        api.replies.push(JSON.parse(req.postData() || '{}'));
        if (api.failNext) { api.failNext = false; return route.abort('failed'); }
        return json({ success: true, data: { reply: REPLY, products: [], ai: true } });
      }
      if (p === `/widgets/${WIDGET}/flow-targets`) return json({ success: true, data: { teams: [] } });
      api.other.push(`${req.method()} ${p}`);
      return json({ success: true, data: {} });
    }
    if (['localhost', '127.0.0.1'].includes(url.hostname)) return route.continue();
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${vp.tag} ${path}: ${e.message}`));
  await page.goto(`${BASE}/tests/widget/ui/fd-previews.html?${path}`);
  return { context, page };
}

// ---- the builder: card, settings, palette, Save, Test flow ----
for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  const api = { saves: [], replies: [], other: [] };
  const { context, page } = await open(vp, 'view=builder', api);
  await page.locator('[data-flow-row]').first().waitFor({ timeout: 60000 });
  await page.locator('[data-flow-row]').filter({ hasText: 'Questions' }).getByRole('button').first().click();
  const root = page.locator('[data-cfb-root]');
  await root.waitFor();
  await wait(300);

  // 1. The canvas: Contact details above the question (the form never sits below it); the card says "Visitor question".
  const main = await root.locator('[data-main-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-main-item')));
  assert.ok(main.indexOf('contact-details') >= 0 && main.indexOf('contact-details') < main.indexOf('q2'), `contact details above the question: ${main}`);
  const card = root.locator('[data-step-card][data-step-id="q2"]');
  assert.equal((await card.locator('[data-question-mark]').textContent()).trim(), 'Visitor question');
  ok(`${vp.tag}: the card says Visitor question; Contact details sits above it`);

  // 2. Its settings: AI instructions and Continue button label, the type header.
  await card.click();
  const panel = root.getByRole('tabpanel');
  const instructions = panel.getByRole('textbox', { name: 'AI instructions' });
  const label = panel.getByRole('textbox', { name: 'Continue button label' });
  await instructions.waitFor();
  assert.equal(await instructions.inputValue(), 'Only oak.');
  assert.equal(await label.inputValue(), 'Next');
  assert.ok((await panel.textContent()).includes('Visitor question'), 'the type header');
  await noSideScroll(page, vp.tag, 'settings');
  await page.screenshot({ path: `${OUT}/vq-${vp.tag}-settings.png` });
  ok(`${vp.tag}: settings show AI instructions "Only oak." and Continue button label "Next"`);

  // 3. End flow hides the Continue label; Next step brings it back.
  const after = panel.getByLabel('After this step');
  await after.selectOption('end');
  await wait(150);
  assert.equal(await label.count(), 0, 'no Continue label on the last step');
  await after.selectOption('next');
  await label.waitFor();
  ok(`${vp.tag}: End flow hides the Continue button label; Next step brings it back`);

  // 4. The Add step menu: Visitor question between AI response and Team handoff.
  await root.locator('[data-cfb-canvas]').getByRole('button', { name: 'Add step' }).last().click();
  const items = (await page.getByRole('menuitem').allTextContents()).map((t) => t.trim());
  const at = items.findIndex((t) => t.startsWith('Visitor question'));
  assert.ok(at > 0, `menu: ${items}`);
  assert.equal(items[at], 'Visitor questionVisitor asks, AI answers');
  assert.ok(items[at - 1].startsWith('AI response') && items[at + 1].startsWith('Team handoff'), `order: ${items}`);
  await page.keyboard.press('Escape');
  ok(`${vp.tag}: Add step lists "Visitor question · Visitor asks, AI answers" after AI response, before Team handoff`);

  // 5. An empty message is refused under its field; filled, the PUT carries the fields.
  const message = panel.locator('textarea').first();
  const prompt = await message.inputValue();
  await message.fill('');
  await root.getByRole('button', { name: /^Save flow$/ }).click();
  await panel.getByText('Add a message.').waitFor();
  assert.equal(api.saves.length, 0, 'nothing saved');
  await message.fill(prompt);
  await root.getByRole('button', { name: /^Save flow$/ }).click();
  for (let i = 0; i < 20 && !api.saves.length; i += 1) await wait(150);
  const saved = api.saves.at(-1).steps.find((s) => s.id === 'q2');
  assert.deepEqual([saved.type, saved.ai_instructions, saved.continue_label], ['visitor_question', 'Only oak.', 'Next']);
  ok(`${vp.tag}: an empty message says "Add a message."; Save sends type, ai_instructions and continue_label`);

  // 6. Test flow: the contact step, then a live question and the Next button.
  await page.locator('[data-flow-row]').filter({ hasText: 'Questions' }).getByRole('button').first().click();
  await root.waitFor();
  await root.getByRole('tab', { name: 'Test flow' }).click();
  const tp = root.getByRole('tabpanel');
  await tp.locator('label', { hasText: 'Kitchen' }).click();
  await tp.getByRole('button', { name: /^Continue/ }).click();
  await tp.getByRole('button', { name: /Send details/ }).click();
  const box = tp.getByRole('textbox', { name: 'Test question' });
  await box.fill('Do you have oak?');
  await tp.getByRole('button', { name: /^Send/ }).click();
  await tp.getByText(REPLY).waitFor();
  assert.equal(api.replies.length, 1);
  assert.equal(api.replies[0].flow.instructions, 'Only oak.');
  assert.deepEqual(api.replies[0].transcript.at(-1), { from: 'visitor', body: 'Do you have oak?' });
  assert.equal(api.replies[0].transcript[0].body, 'Anything else?', 'the prompt opens the transcript');
  // A request that fails: a gray line, and the question box works again (review, 1 Jan 2027).
  api.failNext = true;
  await box.fill('And maple?');
  await tp.getByRole('button', { name: /^Send/ }).click();
  await wait(1500);
  assert.equal(await tp.getByText('Typing…').count(), 0, 'no stuck "Typing…"');
  await box.fill('And walnut?');
  assert.equal(await tp.getByRole('button', { name: /^Send/ }).isEnabled(), true, 'Send works again after a failed request');
  await box.fill('');
  ok(`${vp.tag}: a failed test-chat request leaves the Test panel usable`);
  const next = tp.getByRole('button', { name: /^Next/ });
  await next.waitFor();
  await noSideScroll(page, vp.tag, 'test');
  await page.screenshot({ path: `${OUT}/vq-${vp.tag}-test.png` });
  await next.click();
  await tp.getByText('Passing you on.').waitFor();
  await tp.locator('[data-flow-answer]', { hasText: '2 questions asked' }).waitFor();
  ok(`${vp.tag}: Test flow asks test-chat/reply with the step's instructions; Next moves on; "2 questions asked"`);
  await context.close();
}

// ---- the builder's Preview (homepage preview): a 'never' flow's question before any form ----
for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 1024, height: 768, tag: '1024' }]) {
  const api = { saves: [], replies: [], other: [] };
  const { context, page } = await open(vp, 'view=home&flow=never&question=1&saved=1', api);
  const chip = page.locator('.pchips .fchip', { hasText: 'Hardwood flooring' });
  await chip.waitFor({ timeout: 60000 });
  await chip.click();
  const panel = page.locator('section[aria-label="Front Desk test chat"]');
  await panel.locator('.bubble', { hasText: "Anything else you'd like to know?" }).waitFor();
  const cont = panel.locator('.send.fcontinue', { hasText: 'Next' });
  await cont.waitFor();
  assert.equal(await panel.locator('form.intake').count(), 0, 'no contact form before the question');
  const box = panel.locator('.composer textarea');
  await box.fill('Do you have oak?');
  await box.press('Enter');
  await panel.locator('.bubble', { hasText: REPLY }).waitFor();
  assert.equal(api.replies.length, 1);
  assert.equal(api.replies[0].flow.instructions, 'Only oak.');
  await noSideScroll(page, vp.tag, 'preview');
  await page.screenshot({ path: `${OUT}/vq-${vp.tag}-preview.png` });
  await cont.click();
  await panel.locator('.bubble', { hasText: 'Passing you to the team.' }).waitFor();
  assert.equal(await panel.locator('.send.fcontinue', { hasText: 'Next' }).count(), 0, 'Continue goes');
  ok(`${vp.tag} preview: the question with Next, no form; a typed question gets the AI answer; Next reaches the handoff`);
  assert.equal(api.other.some((x) => /submit|flow\/start/.test(x)), false, 'nothing sent to /submit or /flow/start');
  await context.close();
}

await browser.close();
assert.deepEqual(errors, []);
console.log('ALL PASS; shots in', OUT);
