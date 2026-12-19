// Chris 16 Dec 2026: "Linda is gone. I have replaced her name and avatar, and it isn't working on the top bar!"
// Mocked API, 1440 + 390: a property view stored as "Linda L." shows the server's "Amy P." and photo once Studio loads,
// and a later Profile Settings save (its event) brings the next change. Nothing leaves this machine.
// node tests/account/identity-refresh-16dec.mjs   (dev server: IR_BASE, default http://localhost:5403; IR_SHOTS = shots)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const BASE = process.env.IR_BASE || 'http://localhost:5403';
const OUT = process.env.IR_SHOTS || '/private/tmp/claude-501/identity-refresh-16dec/shots';
mkdirSync(OUT, { recursive: true });
const OLD = 'https://s3.test/properties/linda.jpg';
const NEW = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22%3E%3Crect width=%2240%22 height=%2240%22 fill=%22%23e11d48%22/%3E%3C/svg%3E';
const NEWER = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22%3E%3Crect width=%2240%22 height=%2240%22 fill=%22%2316a34a%22/%3E%3C/svg%3E';
const USER = { id: 990, external_user_id: 982, name: 'Amy P.', email: 'info@royalwood.test', role: '2', status: 1, is_activated: true };
const STORED = { id: 106, name: 'Linda L.', username: 'linda-l', unique_id: '7108', image: OLD, user_id: 982, user_role: 'owner', is_creator: true };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });

try {
  for (const [width, height, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
    const server = { name: 'Amy P.', image: NEW, calls: 0 };
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: width < 1024, hasTouch: width < 1024 });
    await context.addInitScript(([seed]) => {
      if (sessionStorage.getItem('ir-seeded')) return;
      sessionStorage.setItem('ir-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }, [{ stasht_token: 't', stasht_user: USER, view_type: 'property', selected_property: STORED, selected_property_owner: '990' }]);
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (!['localhost', '127.0.0.1'].includes(url.hostname)) return url.protocol === 'data:' ? route.continue() : route.abort('blockedbyclient');
      if (!url.pathname.startsWith('/api/')) return route.continue();
      const p = url.pathname.replace(/^\/api\/react/, '');
      if (p === '/properties' && route.request().method() === 'GET') {
        server.calls++;
        return route.fulfill({ json: { status: 'success', data: { properties: [{ ...STORED, name: server.name, image: server.image }] } } });
      }
      return route.fulfill({ json: { success: true, data: [] } });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`${BASE}/`);
    await page.waitForTimeout(6000);

    const headerImg = () => page.evaluate(() => [...document.querySelectorAll('header img, [class*="header"] img, img')].map((i) => i.getAttribute('src')).find((s) => s && (s.startsWith('data:image/svg') || s.includes('linda'))) || null);
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('selected_property') || 'null'));
    expect(server.calls >= 1, `${tag}: Studio asks for the properties on load (${server.calls})`);
    expect((await stored())?.name === 'Amy P.', `${tag}: stored property renamed to Amy P. (${(await stored())?.name})`);
    expect((await headerImg()) === NEW, `${tag}: header shows the new photo`);
    if (tag === 'd') expect(await page.getByText('Amy P.').first().isVisible(), `${tag}: header says Amy P.`);
    expect(!(await page.evaluate(() => document.body.innerText.includes('Linda L.'))), `${tag}: "Linda L." is gone from the page`);
    await page.screenshot({ path: `${OUT}/ir-${tag}1-after-load.png` });

    // A later Profile Settings save.
    server.name = 'Amy Pearson'; server.image = NEWER;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('stasht-account-identity-changed')));
    await page.waitForTimeout(1500);
    expect((await stored())?.name === 'Amy Pearson', `${tag}: a Profile Settings save brings the next name (${(await stored())?.name})`);
    expect((await headerImg()) === NEWER, `${tag}: and the next photo`);
    expect((await stored())?.user_role === 'owner', `${tag}: the rest of the stored property is kept`);
    await page.screenshot({ path: `${OUT}/ir-${tag}2-after-save.png` });
    await context.close();
  }
} catch (e) {
  failures.push(String((e && e.stack) || e));
  console.log(e);
}
await browser.close();
console.log('page errors:', pageErrors.length, pageErrors.slice(0, 5));
console.log(failures.length ? `FAILURES ${failures.length}:\n` + failures.join('\n') : 'ALL PASS');
process.exit(failures.length ? 1 : 0);
