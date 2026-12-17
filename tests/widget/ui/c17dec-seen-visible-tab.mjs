// Chris 17 Dec 2026: a reply counts as seen (X-Widget-Chat-Open: 1) only while the open chat is in a tab in front.
// Real loader/embed/core from this checkout on a fake customer page; document.visibilityState is driven by the test.
//   node tests/widget/ui/c17dec-seen-visible-tab.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://woodshop.widget.test';
const WIDGET = 'w_seenvis17x';
const failures = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const hostPage = `<!doctype html><html><head><meta charset="utf-8"><title>Wood Shop</title></head><body><h1>Wood</h1>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;
const config = {
  id: WIDGET, agent_name: 'Dana', callout_text: 'Hi', welcome_subtext: null,
  theme: { primary_color: '#6B4F3A', logo_url: null, greeting_pages: 'off' },
  form_fields: [{ key: 'name', label: 'Name', required: true }, { key: 'message', label: 'Message', required: true }],
  shown_paths: ['/*'], hide_paths: [], business_name: 'The Wood Shop', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, page_flows: [],
};
const sent = []; // X-Widget-Chat-Open of each messages GET

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
await context.addInitScript(({ STUDIO, WIDGET }) => {
  if (location.origin !== STUDIO) return;
  window.__vis = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => window.__vis });
  localStorage.setItem(`stasht-widget-chat:${WIDGET}`, JSON.stringify({ token: 'tok-1', updatedAt: Date.now() }));
}, { STUDIO, WIDGET });
await context.route('**/*', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: hostPage });
  if (url.origin !== STUDIO) return route.abort();
  const p = url.pathname;
  if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: config });
  if (p.endsWith(`/widgets/${WIDGET}/messages`) && req.method() === 'GET') {
    sent.push(req.headers()['x-widget-chat-open']);
    return json({ success: true, data: { messages: [{ id: 5, from: 'team', body: 'what do you think of this door style', sent_at: new Date().toISOString(), sender: { name: 'Lindsay' } }], has_more: false } });
  }
  if (p.startsWith('/api/')) return json({ success: true, data: {} });
  try {
    const file = path.join(ROOT, 'public', p);
    return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) });
  } catch { return route.fulfill({ status: 404, body: '' }); }
});

const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${SITE}/`);
await page.frameLocator(`#stasht-widget-${WIDGET}`).locator('#w-launcher').waitFor();
const frame = page.frames().find((f) => f.url().startsWith(STUDIO));
await page.waitForTimeout(1500);
await frame.click('#w-launcher');
await page.waitForTimeout(6000);
const whileVisible = sent.slice();
expect(whileVisible.includes('1'), `open panel in a tab in front polls with Open: 1 (got ${JSON.stringify(whileVisible)})`);

const mark = sent.length;
await frame.evaluate(() => { window.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); });
await page.waitForTimeout(12000);
const whileHidden = sent.slice(mark);
expect(whileHidden.length > 0, `polls continue while hidden (${whileHidden.length})`);
expect(whileHidden.every((v) => v === '0'), `open panel in a background tab polls with Open: 0 (got ${JSON.stringify(whileHidden)})`);

const mark2 = sent.length;
await frame.evaluate(() => { window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); });
await page.waitForTimeout(1500);
const back = sent.slice(mark2);
expect(back[0] === '1', `back in front: an immediate poll with Open: 1 (got ${JSON.stringify(back)})`);
expect(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

await browser.close();
console.log(failures.length ? `FAILED ${failures.length}` : 'ALL PASSED');
process.exit(failures.length ? 1 : 0);
