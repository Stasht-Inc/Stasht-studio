// The chat icon after the page flow's pop-up was dismissed (Chris, 31 Dec 2026, Royal Wood): × only hides the pop-up;
// the launcher still opens the page's flow (its question / opener), never the plain contact form, on that page view
// and after a reload (the dismissal lasts the visit). Before the fix the launcher opened the contact form.
//   A. Royal Wood's live shape: an 'Only for pricing' flow whose first step is the AI step → the opener + typing box.
//   B. A flow that starts with a question → its chips.
//   C. Not dismissed: the launcher opens the flow (unchanged).
//
//   node tests/widget/ui/c31dec-flow-launcher.mjs     (PLAYWRIGHT_CORE=/path/to/playwright-core/index.js to override)
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://royalwood.widget.test';
const WIDGET = 'w_rjsqmjyrar';

const Q1 = 'Hi! What brings you in today?';
const QUESTION = { id: 'q', type: 'radio', prompt: Q1, next: 'next', options: [
  { id: 'ask', label: 'Ask a question', next: 'next' }, { id: 'bye', label: 'Just looking', next: 'end' }] };
const AI_STEP = { id: 'ai', type: 'ai', prompt: 'Private instruction', next: 'end', options: [] };
const config = (steps, ask) => ({
  id: WIDGET, agent_name: 'Chip', callout_text: 'Can we help you find a product or service?', welcome_subtext: null,
  theme: { primary_color: '#5B3A29', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: false },
  ],
  shown_paths: [], hide_paths: [], business_name: 'Royal Wood', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: null,
  page_flows: [{ id: 14, pages: ['/'], ask_details: ask, steps }],
});
const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Royal Wood</title></head>
<body><main><h1>Royal Wood</h1></main><script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const ok = (what) => console.log('PASS', what);

async function openSite(cfg, label) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: cfg });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: null } });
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
  return { context, page, frame };
}

async function dismissPopUp(frame) {
  const card = frame.locator('.callout');
  await card.waitFor({ timeout: 9000 }); // the pop-up comes after 5 s
  await card.locator('.dismiss').click();
  await card.waitFor({ state: 'detached' });
}

async function openFromLauncher(frame, page) {
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  await page.waitForTimeout(300);
}

const noContactForm = async (frame, what) => {
  assert.equal(await frame.locator('#f-name').count(), 0, `${what}: no contact form`);
};

// ---- A: Royal Wood's shape (AI step first, Only for pricing) ----
{
  const { context, page, frame } = await openSite(config([AI_STEP], 'pricing'), 'A');
  await dismissPopUp(frame);
  await openFromLauncher(frame, page);
  await noContactForm(frame, 'A');
  await frame.locator('#c-input').waitFor();
  ok('A: after ×, the chat icon opens the flow\'s chat (typing box), not the contact form');

  await frame.locator('.panel .close').click();
  await page.reload();
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(6000);
  assert.equal(await frame.locator('.callout').count(), 0, 'the pop-up stays hidden after a reload');
  await openFromLauncher(frame, page);
  await noContactForm(frame, 'A reload');
  await frame.locator('#c-input').waitFor();
  ok('A: after a reload (pop-up still hidden), the chat icon still opens the flow');
  await context.close();
}

// ---- B: a flow that starts with a question ----
{
  const { context, page, frame } = await openSite(config([QUESTION, AI_STEP], 'never'), 'B');
  await dismissPopUp(frame);
  await openFromLauncher(frame, page);
  await noContactForm(frame, 'B');
  await frame.locator('.fchip', { hasText: 'Ask a question' }).waitFor();
  assert.equal(await frame.locator('.bubble', { hasText: Q1 }).count(), 1, 'the flow question shows once');
  ok('B: after ×, the chat icon shows the flow\'s first question with its choices');
  await context.close();
}

// ---- C: not dismissed (unchanged) ----
{
  const { context, page, frame } = await openSite(config([QUESTION, AI_STEP], 'never'), 'C');
  await openFromLauncher(frame, page);
  await noContactForm(frame, 'C');
  await frame.locator('.fchip', { hasText: 'Ask a question' }).waitFor();
  ok('C: without ×, the chat icon opens the flow as before');
  await context.close();
}

await browser.close();
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log('ALL PASS');
