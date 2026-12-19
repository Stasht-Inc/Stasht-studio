// Chris 17 Dec 2026: "Chip is offline at the moment…" and "make sure that the marker is red not green".
// The real loader, embed and core from this checkout on a fake customer page; every request answered here.
//   1. Config online: Chip's dot is green ("Dana, always on"), header "Online now".
//   2. Config offline (AI on, widget-wide cap / no credits): Chip still shown, red dot, "Dana is offline", not "Online now".
//   3. AI off: Chip hidden (unchanged).
//   4. Config online, a resumed chat whose messages say assistant_offline (this chat's daily limit): red, with the
//      notice; the next poll saying assistant_offline false turns him green again (a new day / a hand-back).
//   node tests/widget/ui/c17dec-chip-offline.mjs     (CHIP_SHOTS: screenshot folder)
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.CHIP_SHOTS || '/private/tmp/claude-501/c17dec-chip-offline';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://woodshop.widget.test';
const WIDGET = 'w_chipoff17x';
const GREEN = 'rgb(63, 154, 107)';
const RED = 'rgb(220, 38, 38)';
const NOTICE = 'Dana is offline at the moment. One of our sales reps will get back to you when we open at 9:00 AM EST tomorrow.';
mkdirSync(OUT, { recursive: true });

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };

const hostPage = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wood Shop</title><style>body{margin:0;font:16px system-ui;background:#f6f3ee;color:#111}header{padding:20px 24px;background:#fff;
border-bottom:1px solid #e5e7eb;font-weight:800;font-size:22px}main{padding:32px 24px;max-width:760px}h1{font-size:32px;margin:0 0 12px}
p{color:#4b5563;line-height:1.6}</style></head><body><header>THE WOOD SHOP</header><main><h1>Solid wood furniture</h1>
<p>Visit our showroom or ask us anything below.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const baseConfig = {
  id: WIDGET, agent_name: 'Dana', callout_text: 'What can we help you with today?', welcome_subtext: null,
  theme: { primary_color: '#6B4F3A', logo_url: null, greeting_pages: 'off' },
  form_fields: [{ key: 'name', label: 'Name', required: true }, { key: 'message', label: 'Message', required: true }],
  shown_paths: ['/*'], hide_paths: [], business_name: 'The Wood Shop', chat_timeout_minutes: 1440,
  team_online: [], team_back_at: null, page_flows: [],
};

const browser = await chromium.launch({ headless: true, channel: 'chrome' });

// presence: { assistant_online, assistant_offline? } for config + team; chat: null (no chat) or a getter for the
// messages GET's assistant_offline.
async function newContext(width, height, presence, chat = null) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: 'block', locale: 'en-US' });
  if (chat) {
    await context.addInitScript(({ STUDIO, WIDGET }) => {
      if (location.origin !== STUDIO) return;
      localStorage.setItem(`stasht-widget-chat:${WIDGET}`, JSON.stringify({ token: 'tok-1', updatedAt: Date.now() }));
    }, { STUDIO, WIDGET });
  }
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: hostPage });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: { ...baseConfig, ...presence } });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) return json({ success: true, data: { team_online: [], team_back_at: null, ...presence } });
    if (chat && p.endsWith(`/widgets/${WIDGET}/messages`) && req.method() === 'GET') {
      const after = Number(url.searchParams.get('after') || 0);
      const now = Date.now();
      const all = [
        { id: 1, from: 'visitor', body: 'Do you have oak tables?', sent_at: new Date(now - 120000).toISOString(), attachments: [] },
        { id: 2, from: 'team', body: NOTICE, sent_at: new Date(now - 110000).toISOString(), is_ai: true, auto_reply: true, attachments: [], sender: null },
      ];
      return json({ success: true, data: { messages: all.filter((m) => m.id > after), has_more: false, assistant_online: !chat(), assistant_offline: chat() } });
    }
    if (p.startsWith('/api/')) return json({ success: true, data: {} });
    try {
      const file = path.join(ROOT, 'public', p);
      return route.fulfill({ status: 200, contentType: file.endsWith('.js') ? 'text/javascript' : 'text/html', body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  return context;
}

async function openWidget(context, label) {
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  await page.goto(`${SITE}/`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(800);
  await frame.locator('#w-launcher').click();
  await frame.locator('.head').waitFor();
  await page.waitForTimeout(700);
  return { page, frame };
}

async function aiDot(frame) {
  const disc = frame.locator('.head .disc.ai');
  if (await disc.count() === 0) return null;
  return {
    label: await disc.getAttribute('aria-label'),
    off: await disc.locator('.dot.off').count() === 1,
    color: await disc.locator('.dot').evaluate((el) => getComputedStyle(el).backgroundColor),
    status: await frame.locator('.head .who p').innerText(),
  };
}

try {
  for (const [width, height, tag] of [[1280, 800, '1280'], [390, 844, '390']]) {
    console.log(`\n== ${tag} px`);

    // 1. Online
    let ctx = await newContext(width, height, { assistant_online: true });
    let { page, frame } = await openWidget(ctx, `${tag} online`);
    let dot = await aiDot(frame);
    expect(dot && !dot.off && dot.color === GREEN, `${tag}: online, Chip's dot is green (${JSON.stringify(dot)})`);
    expect(dot && dot.label === 'Dana, always on' && dot.status === 'Online now', `${tag}: online, "always on" + "Online now"`);
    await page.screenshot({ path: `${OUT}/${tag}-1-online-green.png` });
    await ctx.close();

    // 2. Widget-wide offline
    ctx = await newContext(width, height, { assistant_online: false, assistant_offline: true });
    ({ page, frame } = await openWidget(ctx, `${tag} offline`));
    dot = await aiDot(frame);
    expect(dot && dot.off && dot.color === RED, `${tag}: widget offline, Chip shown with a red dot (${JSON.stringify(dot)})`);
    expect(dot && dot.label === 'Dana is offline' && dot.status !== 'Online now', `${tag}: widget offline, "Dana is offline", not "Online now" (${dot?.status})`);
    await page.screenshot({ path: `${OUT}/${tag}-2-widget-offline-red.png` });
    await ctx.close();

    // 3. AI off
    ctx = await newContext(width, height, { assistant_online: false });
    ({ page, frame } = await openWidget(ctx, `${tag} ai off`));
    expect(await aiDot(frame) === null, `${tag}: AI off, Chip hidden as before`);
    await ctx.close();

    // 4. This chat's daily limit, then back
    let chatOffline = true;
    ctx = await newContext(width, height, { assistant_online: true }, () => chatOffline);
    ({ page, frame } = await openWidget(ctx, `${tag} chat limit`));
    await frame.locator('.msg', { hasText: 'is offline at the moment' }).first().waitFor({ timeout: 5000 }).catch(() => {});
    dot = await aiDot(frame);
    expect(dot && dot.off && dot.color === RED, `${tag}: chat limit, Chip red in this chat (${JSON.stringify(dot)})`);
    expect(await frame.getByText(NOTICE).count() === 1, `${tag}: chat limit, the offline notice shows in the thread`);
    await page.screenshot({ path: `${OUT}/${tag}-3-chat-limit-red.png` });
    chatOffline = false;
    await page.waitForTimeout(7000); // the open panel's next poll
    dot = await aiDot(frame);
    expect(dot && !dot.off && dot.color === GREEN, `${tag}: limit lifted, the next poll turns Chip green (${JSON.stringify(dot)})`);
    await page.screenshot({ path: `${OUT}/${tag}-4-chat-limit-lifted-green.png` });
    await ctx.close();
  }
} finally {
  await browser.close();
}

if (pageErrors.length) console.log('\nPage errors:\n ' + pageErrors.join('\n '));
console.log(`\n${failures.length ? 'FAILED: ' + failures.length : 'ALL PASSED'} (screenshots in ${OUT})`);
process.exit(failures.length || pageErrors.length ? 1 : 0);
