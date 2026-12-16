// Chris 16 Dec 2026: the profile menu showed "2482 East Hastings Street, …" while Profile Settings had no location.
// The menu used the copy of the user this browser stored long ago whenever the server's location was empty. Now the
// server's location wins and an empty one is hidden; the stored copy follows. Mocked API, 1280 + 390.
// node tests/account/dropdown-location-16dec.mjs   (dev server: DL_BASE, default http://localhost:5404; DL_SHOTS = shots)
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const BASE = process.env.DL_BASE || 'http://localhost:5404';
const OUT = process.env.DL_SHOTS || '/private/tmp/claude-501/dropdown-location-16dec/shots';
mkdirSync(OUT, { recursive: true });
const OLD = '2482 East Hastings Street, Vancouver';
const USER = { id: 690, external_user_id: 941, name: 'Christian Beckermann', email: 'chris@stasht.test', role: '2', status: 1, is_activated: true, location: OLD };

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await pw.chromium.launch({ headless: true, channel: 'chrome' });

try {
  for (const [width, height, tag] of [[1280, 900, 'd'], [390, 844, 'm']]) {
    for (const [serverLocation, label] of [['', 'empty'], ['Toronto, ON', 'set']]) {
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', isMobile: width < 1024, hasTouch: width < 1024 });
      await context.addInitScript(([seed]) => {
        if (sessionStorage.getItem('dl-seeded')) return;
        sessionStorage.setItem('dl-seeded', '1');
        localStorage.clear();
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      }, [{ stasht_token: 't', stasht_user: USER, view_type: 'personal' }]);
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (!['localhost', '127.0.0.1'].includes(url.hostname)) return route.abort('blockedbyclient');
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const p = url.pathname.replace(/^\/api\/react/, '');
        if (p === '/user/profile') return route.fulfill({ json: { success: true, data: { user: { ...USER, location: serverLocation, plan_name: 'Professional' } } } });
        return route.fulfill({ json: { success: true, data: [] } });
      });
      const page = await context.newPage();
      page.on('pageerror', (e) => pageErrors.push(e.message));
      await page.goto(`${BASE}/`);
      await page.waitForTimeout(5000);
      // Open the profile menu: the chevron in the header's account area (Profile-ddwn), or the phone avatar.
      const desk = page.locator('[data-name="Profile-ddwn"]').filter({ visible: true });
      if (await desk.count()) await desk.locator('button, [role=button], svg').last().click({ force: true });
      else await page.mouse.click(width - 29, 40); // the phone header's round avatar, top right
      await page.waitForTimeout(2500);
      const text = await page.evaluate(() => document.body.innerText);
      const menuOpen = /Sign Out/i.test(text);
      expect(menuOpen, `${tag}/${label}: the profile menu opened`);
      if (label === 'empty') {
        expect(!text.includes('East Hastings'), `${tag}/empty: the old address is hidden`);
      } else {
        expect(text.includes('Toronto, ON'), `${tag}/set: the server's location shows`);
        expect(!text.includes('East Hastings'), `${tag}/set: not the old one`);
      }
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('stasht_user') || '{}').location);
      expect(stored === serverLocation, `${tag}/${label}: the stored copy follows the server (${JSON.stringify(stored)})`);
      await page.screenshot({ path: `${OUT}/dl-${tag}-${label}.png` });
      await context.close();
    }
  }
} catch (e) {
  failures.push(String((e && e.stack) || e));
  console.log(e);
}
await browser.close();
console.log('page errors:', pageErrors.filter((e) => !/Stripe/.test(e)).length, pageErrors.filter((e) => !/Stripe/.test(e)).slice(0, 5));
console.log(failures.length ? `FAILURES ${failures.length}:\n` + failures.join('\n') : 'ALL PASS');
process.exit(failures.length ? 1 : 0);
