// FD-44: products and vehicles a rep sends into the website chat from Studio show as the AI's cards, and the bubble
// drops the links those cards carry (whatever the rep typed stays).
//
//   node tests/widget/ui/fd44-rep-cards.mjs
//
// The embed and core come from this checkout's public/; every API call is answered here (nothing leaves this machine).
// Screenshots go to FD44_SHOTS (default: the handoff folder's fd44/shots).
import { mkdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import assert from 'node:assert/strict';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OUT = process.env.FD44_SHOTS || '/Users/deepaksharma/Pictures/Personal-Works/Stasht-Project/handoff-20261114/fd44/shots';
const ORIGIN = 'https://studio.widget.test';
const WIDGET = 'w_royalwood1';
mkdirSync(OUT, { recursive: true });

// Product photos as SVG: a wood swatch per product.
const swatch = (a, b) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${a}"/>`
  + `<path d="M0 14h64M0 30h64M0 46h64" stroke="${b}" stroke-width="5"/></svg>`;
const PHOTOS = {
  'oak.svg': swatch('#d9a86c', '#b9864a'), 'walnut.svg': swatch('#7a4e2d', '#5c3a20'), 'pine.svg': swatch('#ecd3a0', '#d3b57b'),
  'cedar.svg': swatch('#b5653b', '#8f4a28'), 'maple.svg': swatch('#f1dcb5', '#d9bf8f'), 'chris.svg': swatch('#f4d6b8', '#e8b48f'),
};
const photo = (name) => `https://cdn.widget.test/${name}`;
const SHOP = 'https://www.royalwoodshop.example';
const CAMP = 'https://restapi.stasht.example/share/memory/products-for-pat-6761?s=Xk29aLm';
const CARS = 'https://restapi.stasht.example/share/memory/vehicles-just-for-you-6762?s=Pq81zZt';

const P = {
  oak: { title: 'Rift & Quartered White Oak Plank 5″', url: `${SHOP}/products/white-oak-plank-5`, image: photo('oak.svg'), sku: 'RWO-5', spec: '5″ wide · Natural', price: '$12.40' },
  walnut: { title: 'Black Walnut Live Edge Slab', url: `${SHOP}/products/walnut-slab`, image: photo('walnut.svg'), sku: 'BW-LE', spec: '8/4 · Kiln dried', price: '$389' },
  pine: { title: '1x8 Shiplap Wall Ceiling Paneling', url: `${SHOP}/products/1x8-shiplap`, image: photo('pine.svg'), sku: 'SH-18', spec: 'Primed', price: '$3.15' },
  cedar: { title: 'Western Red Cedar Decking', url: `${SHOP}/products/cedar-decking`, image: photo('cedar.svg'), sku: null, spec: null, price: '$7.90' },
  maple: { title: 'Hard Maple Butcher Block', url: `${SHOP}/products/maple-block`, image: photo('maple.svg'), sku: 'HM-BB', spec: null, price: null },
};
const line = (p) => `${p.title.length > 40 ? `${p.title.slice(0, 40)}...` : p.title}: ${p.url}`;

const CHRIS = { name: 'Chris', avatar_url: photo('chris.svg'), initials: 'CB', color: '#10B981' };
const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString();
const msg = (over) => ({ attachments: [], sender: null, is_ai: false, auto_reply: false, campaign: null, products: [], event: null, sent_at: minutesAgo(2), ...over });
const ask = msg({ id: 101, from: 'visitor', body: 'Hi, I am redoing my dining room. What would you suggest?', sent_at: minutesAgo(6) });
const rep = (id, body, over = {}) => msg({ id, from: 'team', body, sender: CHRIS, ...over });

const SCENARIOS = [
  {
    name: 'rep-1-product',
    messages: [ask, rep(110, `Hi Pat, as promised.\n\nHere is a product picked for you: ${P.oak.url}`, { products: [P.oak] })],
    cards: 1, camp: false, text: 'Hi Pat, as promised.\n\nHere is a product picked for you:',
  },
  {
    name: 'rep-3-products',
    messages: [ask, rep(111, `Here are 3 products picked for you:\n${line(P.oak)}\n${line(P.walnut)}\n${line(P.pine)}`, { products: [P.oak, P.walnut, P.pine] })],
    cards: 3, camp: false, text: 'Here are 3 products picked for you:',
  },
  {
    // 6 products: the first 3 as cards, then "View all 6"; the whole list and "+1 more" leave the bubble.
    name: 'rep-6-products',
    messages: [ask, rep(112, `Hi Pat!\n\nHere are 6 products picked for you:\n${[P.oak, P.walnut, P.pine, P.cedar, P.maple].map(line).join('\n')}\n+1 more: ${CAMP}`,
      { products: [P.oak, P.walnut, P.pine], campaign: { title: 'Products for Pat', url: CAMP, kind: 'products', products: 6, image: photo('oak.svg') } })],
    cards: 3, camp: true, campCta: 'View all 6', campAfterCards: true, text: 'Hi Pat!\n\nHere are 6 products picked for you:',
  },
  {
    // 6 products none of which has a photo: the campaign card alone (today's behaviour), the list stays as links.
    name: 'rep-6-products-no-photos',
    messages: [ask, rep(115, `Here are 6 products picked for you:\n${[P.oak, P.walnut, P.pine, P.cedar, P.maple].map(line).join('\n')}\n+1 more: ${CAMP}`,
      { campaign: { title: 'Products for Pat', url: CAMP, kind: 'products', products: 6, image: null } })],
    cards: 0, camp: true, campCta: 'View 6 products', textHas: ['Here are 6 products picked for you:', line(P.maple).replace('https://', '')] /* links show without https:// */, textHasNot: ['+1 more', CAMP],
  },
  {
    // Manual products (Studio's Products page): one with a buy link, one whose line carries the campaign link.
    name: 'rep-manual-products',
    messages: [ask, rep(116, `Here are 2 products picked for you:\nWalnut Stool: https://pay.example.com/walnut-stool\nCherry Bench: ${CAMP}`, { products: [
      { title: 'Walnut Stool', url: 'https://pay.example.com/walnut-stool', image: photo('walnut.svg'), sku: 'HM-1', spec: null, price: '$180' },
      { title: 'Cherry Bench', url: CAMP, image: photo('cedar.svg'), sku: 'HM-2', spec: null, price: '$640' },
    ] })],
    cards: 2, camp: false, text: 'Here are 2 products picked for you:',
  },
  {
    name: 'rep-vehicles',
    messages: [ask, rep(113, `Here are 4 new car listings that match your criteria: ${CARS}`, { campaign: { title: 'Vehicles Just for You', url: CARS, vehicles: 4 } })],
    cards: 0, camp: true, text: 'Here are 4 new car listings that match your criteria:',
  },
  {
    name: 'rep-plain-text',
    messages: [ask, rep(114, `We open at 9 tomorrow — see ${SHOP}/hours for holiday hours.`)],
    cards: 0, camp: false, text: `We open at 9 tomorrow — see ${SHOP.replace('https://', '')}/hours for holiday hours.`,
  },
  {
    // The AI's cards next to a rep's, for the look (the same first product, so the rows can be compared exactly).
    name: 'ai-vs-rep',
    messages: [
      ask,
      msg({ id: 120, from: 'team', is_ai: true, sent_at: minutesAgo(5), body: `For a dining room, our white oak and walnut are popular. Tap a product below to see it on our website. ${P.oak.url} ${P.walnut.url}`, products: [P.oak, P.walnut] }),
      rep(121, `Chris here! The oak again, and one more you might like:\n${line(P.oak)}\n${line(P.cedar)}`, { products: [P.oak, P.cedar] }),
    ],
    cards: 2, camp: false, text: 'Chris here! The oak again, and one more you might like:',
  },
];

const config = () => ({
  id: WIDGET, agent_name: 'Chip (AI Assistant)', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#6C60FF', logo_url: null, bubble_position: 'bottom-right' },
  form_fields: [{ key: 'name', label: 'Name', required: true }, { key: 'mobile', label: 'Mobile Number', required: true }, { key: 'message', label: 'Message', required: true }],
  shown_paths: [], business_name: 'Royal Wood', team_online: [CHRIS], assistant_online: true,
});

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const pageErrors = [];
const shots = [];
const checks = [];

async function run(s, { width, height, tag }) {
  const label = `${s.name}-${tag}`;
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.hostname === 'cdn.widget.test') return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PHOTOS[url.pathname.slice(1)] || '' });
    if (url.origin !== ORIGIN) return route.abort();
    if (url.pathname.endsWith('/config')) return json({ success: true, data: config() });
    if (url.pathname.endsWith('/team')) return json({ success: true, data: { team_online: [CHRIS], assistant_online: true, team_back_at: null } });
    if (url.pathname.endsWith('/messages')) {
      const after = Number(url.searchParams.get('after') || 0);
      return json({ success: true, data: { messages: s.messages.filter((m) => m.id > after), has_more: false } });
    }
    const file = path.join(ROOT, 'public', url.pathname);
    const type = file.endsWith('.js') ? 'text/javascript' : 'text/html';
    try {
      return route.fulfill({ status: 200, contentType: type, body: readFileSync(file) });
    } catch {
      return route.fulfill({ status: 404, body: '' });
    }
  });
  await context.addInitScript(([key]) => {
    localStorage.setItem(key, JSON.stringify({ token: 'tok-fd44', updatedAt: Date.now() }));
  }, [`stasht-widget-chat:${WIDGET}`]);
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) pageErrors.push(`${label} console: ${m.text()}`); });
  await page.goto(`${ORIGIN}/widget-embed.html?w=${WIDGET}&vw=${width}&vh=${height}&path=/`);
  await page.addStyleTag({ content: 'html, body { background: #eef0f5 !important; }' });
  await page.waitForSelector('#w-launcher, .panel');
  await page.click('#w-launcher');
  await page.waitForSelector('.panel');
  const repMsg = page.locator('.msg.bot').last();
  await repMsg.waitFor();
  await page.waitForTimeout(500);

  // The rep's message: its cards, its campaign card, and the text left in its bubble.
  assert.equal(await repMsg.locator('.pc').count(), s.cards, `${label}: product cards`);
  assert.equal(await repMsg.locator('.camp').count(), s.camp ? 1 : 0, `${label}: campaign card`);
  if (s.campCta) assert.equal((await repMsg.locator('.camp .camp-cta').textContent()).trim(), s.campCta, `${label}: campaign card text`);
  if (s.campAfterCards) {
    const order = await repMsg.evaluate((el) => [...el.children].map((c) => c.className));
    assert.ok(order.indexOf('camps') > order.indexOf('cards'), `${label}: the campaign card under the product cards (${order})`);
  }
  const bubble = (await repMsg.locator('.bubble').count()) ? await repMsg.locator('.bubble').innerText() : '';
  if (s.text !== undefined) assert.equal(bubble.trim(), s.text, `${label}: bubble text`);
  for (const t of s.textHas || []) assert.ok(bubble.includes(t), `${label}: keeps ${t}`);
  for (const t of s.textHasNot || []) assert.ok(!bubble.includes(t), `${label}: drops ${t}`);
  for (const p of Object.values(P)) {
    if (s.cards && s.messages.at(-1).products.some((c) => c.url === p.url)) assert.ok(!bubble.includes(p.url), `${label}: carded page ${p.url} not in the bubble`);
  }
  assert.equal(await repMsg.locator('.who-name').innerText(), 'Chris', `${label}: the rep's name under it`);
  if (s.cards) {
    // Rows identical to the AI's: the same markup (label, photo, name, spec, price) and the photo loaded.
    assert.equal((await repMsg.locator('.cards .cards-label').textContent()).trim(), 'From the stock list');
    const imgs = await repMsg.locator('.pc .thumb img').evaluateAll((els) => els.map((e) => e.complete && e.naturalWidth > 0));
    assert.ok(imgs.length === s.cards && imgs.every(Boolean), `${label}: photos loaded ${JSON.stringify(imgs)}`);
  }
  if (s.name === 'ai-vs-rep') {
    const ai = page.locator('.msg.bot').filter({ has: page.locator('.ai-tag') }).first();
    const look = (loc) => loc.locator('.pc').first().evaluate((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { cls: el.className, kids: [...el.children].map((c) => c.className), h: Math.round(r.height), w: Math.round(r.width), bg: cs.backgroundColor, border: cs.border, radius: cs.borderRadius };
    });
    const [a, b] = [await look(ai), await look(repMsg)];
    assert.deepEqual(b, a, `${label}: a rep's card looks exactly like the AI's`);
    assert.equal(await ai.locator('.pc').count(), 2);
    checks.push(`${label}: rep card markup/size/style identical to the AI's (${JSON.stringify(a)})`);
  }
  // The thread never scrolls sideways.
  const overflow = await page.locator('#c-log').evaluate((el) => el.scrollWidth - el.clientWidth);
  assert.ok(overflow <= 0, `${label}: no sideways scroll (${overflow})`);
  checks.push(`${label}: ${s.cards} product card(s), campaign card ${s.camp ? 'yes' : 'no'}, bubble ${JSON.stringify(bubble.trim().slice(0, 60))}`);

  const out = `${OUT}/fd44-${label}.png`;
  await page.locator('#root').screenshot({ path: out });
  shots.push(out);
  await context.close();
}

for (const vp of [{ width: 1440, height: 900, tag: '1440' }, { width: 390, height: 844, tag: '390' }]) {
  for (const s of SCENARIOS) await run(s, vp);
}
await browser.close();
checks.forEach((c) => console.log('PASS', c));
shots.forEach((s) => console.log('shot', s));
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log(`\n${checks.length} checks passed, no page errors.`);
