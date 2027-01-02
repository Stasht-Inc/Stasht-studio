// tests/products/ui/popularity-live.mjs — "Most popular" products (Chris 2 Jan 2027), real local end-to-end: the real
// local web API through this checkout's Vite dev server (/api proxy). Nothing is mocked; every non-local request is
// aborted. At 1440 and 390: the Products page opens on Most popular with the most viewed product first and each card's
// views shown; switching to Recently updated / Title A–Z and back re-orders from the API.
//   POP_E2E_DIR=<dir with seed.json + token.txt> POP_SHOTS=<dir> POP_BASE=http://localhost:5188 node tests/products/ui/popularity-live.mjs
import { readFileSync, mkdirSync } from 'fs';
const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const E = process.env.POP_E2E_DIR;
const OUT = process.env.POP_SHOTS;
const BASE = process.env.POP_BASE || 'http://localhost:5188';
if (!E || !OUT) throw new Error('POP_E2E_DIR and POP_SHOTS are required');
mkdirSync(OUT, { recursive: true });
const seed = JSON.parse(readFileSync(`${E}/seed.json`, 'utf8'));
const token = readFileSync(`${E}/token.txt`, 'utf8').trim();
const byViews = [...seed.products].sort((a, b) => b.views - a.views || 0);
let failures = 0;
const expect = (cond, label) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) failures += 1; };
const local = (u) => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);

const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US' });
  await context.route('**/*', (route) => {
    const u = route.request().url();
    if (!local(u) || /^\/(sso-api|s3-proxy)(\/|$)/.test(new URL(u).pathname)) return route.abort('blockedbyclient');
    return route.continue();
  });
  await context.addInitScript(([ls]) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [{ stasht_token: token, stasht_user: seed.owner, view_type: 'personal' }]);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log(`[${width}] pageerror: ${e.message}`));
  const lists = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname === '/api/react/products' && r.method() === 'GET') lists.push(u.searchParams.get('sort')); });

  const titles = async () => page.locator('[data-testid="product-card"] p.line-clamp-2').allInnerTexts();
  const waitOrder = async (first) => page.waitForFunction((t) => document.querySelector('[data-testid="product-card"] p.line-clamp-2')?.textContent === t, first, { timeout: 20000 });

  await page.goto(`${BASE}/products`);
  await page.locator('[data-testid="product-card"]').first().waitFor({ timeout: 60000 });
  await waitOrder(byViews[0].title);
  const sortTrigger = page.getByRole('combobox', { name: 'Sort' });
  expect((await sortTrigger.innerText()).includes('Most popular'), `[${width}] the Sort menu opens on Most popular`);
  expect(lists[0] === 'popular', `[${width}] the first list request asks for sort=popular (got ${lists[0]})`);
  const shown = await titles();
  expect(JSON.stringify(shown) === JSON.stringify(byViews.map((p) => p.title)), `[${width}] most viewed first: ${shown.join(', ')}`);

  const firstCard = page.locator('[data-testid="product-card"]').first();
  const views = firstCard.locator('[data-testid="product-card-views"]');
  expect(await views.getAttribute('aria-label') === `${byViews[0].views} views`, `[${width}] the top card says "${byViews[0].views} views"`);
  const visibleText = (await views.innerText()).trim();
  expect(visibleText === (width < 768 ? String(byViews[0].views) : `${byViews[0].views} views`), `[${width}] views figure reads "${visibleText}"`);
  const zero = seed.products.find((p) => p.views === 0);
  const zeroCard = page.locator('[data-testid="product-card"]', { hasText: zero.title });
  expect(await zeroCard.locator('[data-testid="product-card-views"]').count() === 0, `[${width}] a product with no views shows no views badge`);
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(scroll <= 0, `[${width}] no horizontal page scroll (${scroll})`);
  await page.screenshot({ path: `${OUT}/popular-${width}.png`, fullPage: false });

  const pick = async (label) => {
    await sortTrigger.click();
    await page.getByRole('option', { name: label, exact: true }).click();
  };
  await pick('Recently updated');
  await waitOrder('Maple Shelf');
  expect(lists.at(-1) === null, `[${width}] Recently updated asks with no sort (the API default)`);
  expect((await titles())[0] === 'Maple Shelf', `[${width}] Recently updated: the last changed product first`);
  await page.screenshot({ path: `${OUT}/updated-${width}.png`, fullPage: false });

  await pick('Title A–Z');
  await waitOrder('Cedar Stool');
  const az = await titles();
  expect(JSON.stringify(az) === JSON.stringify([...az].sort()), `[${width}] Title A–Z: ${az.join(', ')}`);

  await pick('Most popular');
  await waitOrder(byViews[0].title);
  expect(lists.at(-1) === 'popular', `[${width}] back to Most popular asks for sort=popular`);
  await sortTrigger.click();
  const options = await page.getByRole('option').allInnerTexts();
  expect(JSON.stringify(options) === JSON.stringify(['Most popular', 'Recently updated', 'Newest', 'Title A–Z', 'Price: low to high', 'Price: high to low']), `[${width}] every sort offered: ${options.join(' | ')}`);
  await page.screenshot({ path: `${OUT}/sort-menu-${width}.png`, fullPage: false });
  await page.keyboard.press('Escape');
  await context.close();
}
await browser.close();
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
