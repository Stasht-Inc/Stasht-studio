// Front Desk widget end to end (c28c, Chris 28 Nov 2026):
//   1. Nobody online, outside business hours, AI on: the AI assistant shows as online, answers the form's
//      message in the /submit response and every chat message after it.
//   2. Mobile Number has Studio's country-code picker, starting on the visitor's country (from the browser's
//      timezone), and /submit gets E.164.
//
//   node tests/widget/ui/c28c-front-desk.mjs
//
// A customer page (https://neolegend.widget.test) pastes the real loader snippet; the loader, embed and core
// come from this checkout's public/, and every API call is answered here: nothing leaves this machine.
// Screenshots go to C28C_SHOTS (default: the session scratchpad's c28c folder).
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.C28C_SHOTS
  || '/private/tmp/claude-501/-Users-deepaksharma-Pictures-Personal-Works-Stasht-Project/3d798ed1-0152-4501-8ac0-b276b74618d7/scratchpad/c28c';
const STUDIO = 'https://studio.widget.test';
const SITE = 'https://neolegend.widget.test';
const WIDGET = 'w_neolegend1';
mkdirSync(OUT, { recursive: true });

// Neolegend Sports as in Chris's screenshot: black brand colour, its own callout and welcome, Name / Mobile /
// Message; nobody online and outside hours ("Team back at 9:00 AM EST on Monday"); the AI on.
const CONFIG = {
  id: WIDGET, agent_name: 'Chip', callout_text: 'What would you like to know?',
  welcome_subtext: "What program are you interested in. Let's get you started!",
  theme: { primary_color: '#111111', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [
    { key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true },
    { key: 'message', label: 'Message', required: true },
  ],
  shown_paths: [], hide_paths: [], business_name: 'Neolegend Sports', chat_timeout_minutes: 30,
  team_online: [], assistant_online: true, team_back_at: '9:00 AM EST on Monday',
};

const HOST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neolegend Sports</title><style>body{margin:0;font:16px system-ui;background:#f4f5f7;color:#111}header{padding:20px 24px;background:#fff;border-bottom:1px solid #e5e7eb;font-weight:800;font-size:22px}
main{padding:32px 24px;max-width:760px}h1{font-size:32px;margin:0 0 12px}p{color:#4b5563;line-height:1.6}</style></head>
<body><header>NEOLEGEND SPORTS</header><main><h1>Youth sports programs</h1><p>Soccer, basketball and multi-sport camps for ages 4 to 14.
Register for the winter session today.</p></main>
<script src="${STUDIO}/widget-loader.js" data-widget-id="${WIDGET}" async></script></body></html>`;

const now = () => new Date().toISOString();
let nextId = 500;
const msg = (over) => ({
  id: nextId++, from: 'team', body: '', sent_at: now(), attachments: [], sender: null, is_ai: false, auto_reply: false,
  campaign: null, products: [], event: null, ...over,
});

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const shots = [];
const checks = [];
const ok = (what) => { checks.push(what); console.log('PASS', what); };

async function openSite({ width, height, timezoneId, locale = 'en-US', label }) {
  const submits = [];
  const sends = [];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: 'block', timezoneId, locale });
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.origin === SITE) return route.fulfill({ status: 200, contentType: 'text/html', body: HOST_PAGE });
    if (url.origin !== STUDIO) return route.abort();
    const p = url.pathname;
    if (p === `/api/react/widget-embed/${WIDGET}/config`) return json({ success: true, data: CONFIG });
    if (p === `/api/react/widget-embed/${WIDGET}/team`) {
      return json({ success: true, data: { team_online: [], assistant_online: true, team_back_at: CONFIG.team_back_at } });
    }
    if (p === `/api/react/widgets/${WIDGET}/submit` && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      submits.push(body);
      const first = body.name.split(' ')[0];
      return json({ success: true, data: {
        conversation_token: 'tok-c28c',
        message: msg({ from: 'visitor', body: body.message }),
        // What WidgetAiAgent writes at once, whoever is online and whatever the hours.
        replies: [msg({ is_ai: true, body: `Hi ${first}! Our team is back at 9:00 AM EST on Monday, but I can help right now. `
          + 'Our winter multi-sport camp runs Saturdays for ages 6 to 10. Would you like the schedule?' })],
      } });
    }
    if (p === `/api/react/widgets/${WIDGET}/messages`) {
      if (req.method() === 'POST') {
        const text = (req.postData() || '').match(/name="body"\r\n\r\n([\s\S]*?)\r\n--/)?.[1] || '';
        sends.push(text);
        return json({ success: true, data: {
          message: msg({ from: 'visitor', body: text }),
          replies: [msg({ is_ai: true, body: 'Here it is: Saturdays 9:30 to 11:30 AM, starting January 10. Spots are open now.' })],
        } }, 201);
      }
      return json({ success: true, data: { messages: [], has_more: false } });
    }
    if (p === `/api/react/widgets/${WIDGET}/end`) return json({ success: true });
    const file = path.join(ROOT, 'public', p);
    const type = file.endsWith('.js') ? 'text/javascript' : 'text/html';
    try {
      return route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(`${label} console: ${m.text()}`); });
  await page.goto(`${SITE}/`);
  const frame = page.frameLocator(`#stasht-widget-${WIDGET}`);
  await frame.locator('#w-launcher').waitFor();
  await page.waitForTimeout(400);
  return { context, page, frame, submits, sends };
}

const shot = async (page, name) => {
  const out = `${OUT}/${name}.png`;
  await page.screenshot({ path: out });
  shots.push(out);
};

async function fillAndSend(frame, { name, mobile, message }) {
  await frame.locator('#f-name').fill(name);
  await frame.locator('#f-mobile').fill('');
  await frame.locator('#f-mobile').pressSequentially(mobile);
  await frame.locator('#f-message').fill(message);
}

// --- Desktop, Toronto: Fix 1 end to end + the picker on +1 -------------------------------------------------
{
  const { context, page, frame, submits, sends } = await openSite({ width: 1280, height: 860, timezoneId: 'America/Toronto', label: 'desktop' });

  // Closed: the assistant's face and "Online now" in the teaser, though nobody is online.
  await frame.locator('.callout .face.ai').waitFor();
  assert.equal((await frame.locator('.callout .count').textContent()).trim(), 'Online now');
  ok('closed teaser shows the AI assistant online with nobody online, outside hours');
  await shot(page, 'desktop-1-closed-teaser');

  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  assert.match(await frame.locator('.head .who p').textContent(), /Team back at 9:00 AM EST on Monday/);
  assert.equal(await frame.locator('.head .hface.ai').count(), 1, "the assistant's face in the header");
  ok('open panel: header still says when the team is back, with the assistant in the header');

  // The phone picker: +1 from the Toronto timezone, Canada's flag, Studio's eight countries.
  assert.equal(await frame.locator('#f-mobile-cc').inputValue(), '+1');
  assert.deepEqual(await frame.locator('#f-mobile-cc option').allTextContents(), ['+91', '+1', '+44', '+86', '+61', '+33', '+49', '+81']);
  assert.equal(await frame.locator('.cc .flag svg').getAttribute('width'), '24', "Canada's flag (24 wide, as in Studio)");
  assert.equal(await frame.locator('#f-mobile-cc').getAttribute('aria-label'), 'Country code');
  ok('Mobile Number has the country-code picker on +1 (America/Toronto), Canada flag, Studio countries');
  await shot(page, 'desktop-2-open-form-picker');

  // A too-short +1 number is caught before sending.
  await fillAndSend(frame, { name: 'Jordan Parker', mobile: '416 555 012', message: 'Do you have a winter camp for my 8 year old?' });
  await frame.locator('#f-send').click();
  await frame.locator('.err[role="alert"]').first().waitFor();
  assert.match(await frame.locator('.err[role="alert"]').first().textContent(), /valid phone number/);
  assert.equal(submits.length, 0, 'nothing sent');
  ok('an incomplete +1 number is rejected in the browser');

  await frame.locator('#f-mobile').fill('');
  await frame.locator('#f-mobile').pressSequentially('(416) 555-0123');
  await frame.locator('#f-send').click();
  await frame.locator('.panel.chat .ai-tag').first().waitFor();
  assert.equal(submits.length, 1);
  assert.equal(submits[0].mobile, '+14165550123', 'E.164 to /submit');
  assert.equal(submits[0].name, 'Jordan Parker');
  ok(`/submit got mobile ${submits[0].mobile}`);
  assert.equal(await frame.locator('.sys[role="note"]').first().textContent(), "You're chatting with our AI assistant. A team member can join at any time.");
  assert.match(await frame.locator('.row.bot .bubble').last().textContent(), /I can help right now/);
  ok('the AI notice and the AI reply show straight after the form, outside hours with nobody online');
  await page.waitForTimeout(300);
  await shot(page, 'desktop-3-ai-answers-form');

  await frame.locator('#c-input').fill('Yes please, what time on Saturdays?');
  await frame.locator('#c-send').click();
  await frame.locator('.row.bot .bubble', { hasText: 'Saturdays 9:30 to 11:30 AM' }).waitFor();
  assert.deepEqual(sends, ['Yes please, what time on Saturdays?']);
  ok('the AI answers the next chat message too');
  await page.waitForTimeout(300);
  await shot(page, 'desktop-4-ai-answers-chat');
  await context.close();
}

// --- 390 px, London: the picker starts on +44; a UK number goes as +44; a pasted +1 number moves the code -----
{
  const { context, page, frame, submits } = await openSite({ width: 390, height: 844, timezoneId: 'Europe/London', label: 'phone' });
  await shot(page, 'phone-1-closed-teaser');
  await frame.locator('#w-launcher').click();
  await frame.locator('.panel').waitFor();
  assert.equal(await frame.locator('#f-mobile-cc').inputValue(), '+44');
  assert.equal(await frame.locator('.cc .flag svg').getAttribute('width'), '20');
  assert.equal(await frame.locator('.cc .flag svg rect').first().getAttribute('fill'), '#012169', 'the UK flag');
  ok('390px, Europe/London: the picker starts on +44 with the UK flag');

  // The row fits the panel: picker 112px, number box takes the rest, nothing overflows.
  const row = await frame.locator('.phone').boundingBox();
  const cc = await frame.locator('.cc').boundingBox();
  const input = await frame.locator('#f-mobile').boundingBox();
  const formBox = await frame.locator('form').boundingBox();
  assert.equal(Math.round(cc.width), 112);
  assert.ok(input.width > 120, `number box ${input.width}px wide`);
  assert.ok(row.x + row.width <= formBox.x + formBox.width + 0.5, 'row inside the form');
  assert.ok(Math.abs(cc.height - input.height) < 1, 'picker as tall as the number box');
  ok(`390px layout: picker ${Math.round(cc.width)}px, number box ${Math.round(input.width)}px, same height`);
  await shot(page, 'phone-2-open-form-picker-uk');

  // Pasting a full +1 number moves the code to the picker.
  await frame.locator('#f-mobile').fill('+1 212 555 0187');
  assert.equal(await frame.locator('#f-mobile-cc').inputValue(), '+1');
  assert.equal(await frame.locator('#f-mobile').inputValue(), '2125550187');
  ok('a pasted "+1 212 555 0187" moves +1 to the picker and keeps 2125550187 in the box');

  // Back to the UK and a national number with its trunk 0.
  await frame.locator('#f-mobile-cc').selectOption('+44');
  assert.equal(await frame.locator('.cc .flag svg rect').first().getAttribute('fill'), '#012169');
  await fillAndSend(frame, { name: 'Amelia Hughes', mobile: '07911 123456', message: 'Do you run holiday camps?' });
  await frame.locator('#f-send').click();
  await frame.locator('.panel.chat .ai-tag').first().waitFor();
  assert.equal(submits[0].mobile, '+447911123456');
  ok(`390px: /submit got mobile ${submits[0].mobile}`);
  await page.waitForTimeout(300);
  await shot(page, 'phone-3-ai-answers-form');
  await context.close();
}

// --- Other places: the default follows the timezone -----------------------------------------------------------
for (const [timezoneId, locale, expected] of [
  ['America/New_York', 'en-US', '+1'], ['Asia/Kolkata', 'en-IN', '+91'], ['Australia/Sydney', 'en-AU', '+61'],
  ['Europe/Berlin', 'de-DE', '+49'], ['America/Mexico_City', 'es-MX', '+1'],
]) {
  const { context, frame } = await openSite({ width: 1280, height: 860, timezoneId, locale, label: timezoneId });
  await frame.locator('#w-launcher').click();
  assert.equal(await frame.locator('#f-mobile-cc').inputValue(), expected, timezoneId);
  ok(`${timezoneId}: picker starts on ${expected}`);
  await context.close();
}

await browser.close();
shots.forEach((s) => console.log('shot', s));
if (pageErrors.length) {
  console.error('page errors:\n' + pageErrors.join('\n'));
  process.exit(1);
}
console.log(`${checks.length} checks passed`);
