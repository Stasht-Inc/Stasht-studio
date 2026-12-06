// Chris 27 Nov 2026, mocked API, 1280 + 390:
//  A. Header (account menu): the AI credits ("120 credits", from /user/check-memory-limit ai_connects) in place of the
//     "Property" badge; the menu shows the badge under the name instead of the inviting business ("Serpa Chrysler"),
//     which the header already shows. Personal view: credits as before, no badge anywhere, the menu keeps its email.
//     External account view: same as the property view. Nothing (not "0 credits") until the balance has loaded.
//  B. Lead → Contact Details: the name is plain bold text on open (no outline / border / ring, not focused).
//  C. Lead → Correspondence: gray thread, the lead's messages white, the lead's avatar a colour (not gray); the
//     dealer's own messages stay dark.
// node tests/leads/ui/c27g-header-lead-view.mjs   (dev server: C27G_BASE, default http://localhost:5412;
//   C27G_SHOTS = screenshot dir). Every API call is answered here; every non-local request is aborted.
import { mkdirSync } from 'fs';
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.C27G_BASE || 'http://localhost:5412';
const OUT = process.env.C27G_SHOTS || '/private/tmp/claude-501/c27g/shots';
mkdirSync(OUT, { recursive: true });

const CHRIS = { id: 150, external_user_id: 1500, name: 'Chris Beck', email: 'chris@serpa.test', role: '2', status: 1, is_activated: true };
const SERPA = { id: 1, external_user_id: 1, name: 'Serpa Chrysler', profile_image: null };
// A property Serpa Chrysler invited Chris into, and Chris's own External account (made for him, external-only).
const SHARED = { id: 77, name: 'Chris Beck', is_creator: false, account_type: 'internal', invited_by: SERPA, status: 1, is_active: true };
const EXTERNAL = { id: 78, name: 'Chris Beck', is_creator: false, account_type: 'external', account_created_for_property: true, is_own_external_account: true, user_id: 1500, invited_by: SERPA, status: 1, is_active: true };
const now = new Date().toISOString();
const earlier = new Date(Date.now() - 3600e3).toISOString();
const MARK = {
  id: 21, source: 'memory', user: { id: null, name: "Mark Smith - Today's Vehicles", email: 'mark@example.test', phone_number: '+14165550123' },
  story: { id: 5, title: "Today's Vehicles" }, campaign_deleted: false, source_list: null, status: null, engagement: 2, comments: [],
  messages_count: 2, sent_count: 1, received_count: 1, unread_count: 0, comment_unread_count: 0, last_engaged_at: now, first_seen_at: earlier,
  last_activity_at: now, property_id: null, assignee: null, latest_message: { body: 'Is the Ram still available?', direction: 'inbound', channel: 'sms', sender_name: null, sent_at: now, attachment_name: null },
  notes: null, can_message: true, is_rollup: false, can_assign: true, can_accept: false, account: null, can_delete: true, waiting: false, released_from: null,
  claimed: false, can_open: true, can_remove: false, joined: false, can_join: false, can_mark_unread: false,
};
const MESSAGES = [
  { id: 1, parent_message_id: null, direction: 'outbound', channel: 'sms', body: 'Hi Mark, here are the vehicles we picked for you.', subject: null, status: 'sent', is_ai: false, is_read: true, sent_at: earlier, sender_name: 'Chris Beck', attachments: [] },
  { id: 2, parent_message_id: null, direction: 'inbound', channel: 'sms', body: 'Is the Ram still available?', subject: null, status: 'received', is_ai: false, is_read: true, sent_at: now, attachments: [] },
];

const failures = [];
const pageErrors = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open({ width, height, view, property = null, path = '/leads', creditsDelay = 0, rows = [SHARED] }) {
  const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'en-US', hasTouch: width < 1024, isMobile: width < 1024 });
  const seed = { stasht_token: 'chris-token', stasht_user: CHRIS, view_type: view };
  if (property) { seed.selected_property = property; seed.selected_property_owner = String(CHRIS.id); }
  await context.addInitScript(([s]) => {
    if (sessionStorage.getItem('c27g-seeded')) return;
    sessionStorage.setItem('c27g-seeded', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, [seed]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    const remoteApi = !local && url.pathname.startsWith('/api/react/');
    if (!local && !remoteApi) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      if (url.hostname === 'apis.google.com' && url.pathname === '/js/api.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.gapi={load:function(n,c){var f=typeof c==="function"?c:(c&&c.callback);if(f)f();}};' });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    if (p === '/user/check-memory-limit') {
      if (creditsDelay) await new Promise((r) => setTimeout(r, creditsDelay));
      return route.fulfill({ json: { success: true, data: { limit_status: { status: 'within_limit', current_memories: 3, memory_limit: 50 }, ai_connects: 120 } } });
    }
    if (p === '/user/storage-overview') return route.fulfill({ json: { success: true, data: { storage_overview: { plan_name: 'Professional' } } } });
    if (p === '/properties' && req.method() === 'GET') {
      // An external-only account lands in its External view by itself, so it is only listed in that scenario.
      const shared = rows;
      return route.fulfill({ json: { success: true, data: { properties: shared, owned_properties: [], shared_properties: shared, owned_count: 0, shared_count: 2, total_count: 2 } } });
    }
    if (p === '/leads' && req.method() === 'GET') return route.fulfill({ json: { total: 1, status_counts: {}, messages_total: 0, tab_counts: { open: 1, closed: 0 }, leads: [MARK], team_leads: null } });
    if (p === '/leads/unread-count') return route.fulfill({ json: { total_unread_messages: 0, total_unread_comments: 0, total_unread: 0 } });
    if (/^\/leads\/21\/messages$/.test(p)) return route.fulfill({ json: { messages: MESSAGES, events: [], visitor_online: false, widget_ai: null } });
    if (/^\/leads\/\d+\/messages\/mark-read$/.test(p)) return route.fulfill({ json: { marked_read: 0 } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}${path}`);
  return { context, page };
}

const shot = async (page, file) => { const path = `${OUT}/${file}.png`; await page.screenshot({ path }); console.log('shot', path); };
const GRAYS = ['rgb(229, 231, 235)', 'rgb(243, 244, 246)', 'rgb(249, 250, 251)', 'rgb(209, 213, 219)', 'rgb(156, 163, 175)', 'rgb(107, 114, 128)'];
const noHorizontalScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function openMenu(page, width) {
  // Desktop: the chevron next to the name; phones: the avatar in the top bar.
  if (width >= 768) await page.locator('[data-name="Dropdown"]').filter({ visible: true }).first().click();
  else {
    await page.locator('header div.rounded-full.cursor-pointer').filter({ visible: true }).last().click();
  }
  const menu = page.locator('div.absolute.w-64').filter({ visible: true }).first();
  await menu.waitFor({ state: 'visible', timeout: 10000 });
  return menu;
}

try {
  for (const [width, height, tag] of [[1280, 900, 'd'], [390, 844, 'm']]) {
    // ───────── A: header + menu, in each view
    for (const [view, property, label] of [['property', SHARED, 'property'], ['property', EXTERNAL, 'external'], ['personal', null, 'personal']]) {
      const { page, context } = await open({ width, height, view, property, path: '/dashboard', creditsDelay: 1500, rows: property === EXTERNAL ? [SHARED, EXTERNAL] : [SHARED] });
      await page.locator('header').first().waitFor({ state: 'visible', timeout: 40000 });
      await page.waitForTimeout(400);
      const header = page.locator('[data-name="Profile-ddwn"]').first();
      if (width >= 1280) {
        // Before the balance loads: no number at all.
        const early = await header.locator('[data-testid="header-credits"]').count();
        expect(early === 0 || !/\b0 credits/.test(await header.innerText()), `${tag}A ${label}: no "0 credits" before the balance loads`);
        await header.locator('[data-testid="header-credits"]').filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 15000 });
        const text = await header.innerText();
        expect(/120 credits/.test(text), `${tag}A ${label}: header shows "120 credits" (${JSON.stringify(text)})`);
        expect(!/\bProperty\b/.test(text), `${tag}A ${label}: no "Property" badge in the header`);
        if (property) expect(/Serpa Chrysler/.test(text) && /Chris Beck/.test(text), `${tag}A ${label}: header keeps the name and the business`);
        else expect(!/Serpa Chrysler/.test(text), `${tag}A ${label}: personal header is the person's own (${JSON.stringify(text)})`);
      } else {
        await page.waitForTimeout(2000);
      }
      await shot(page, `c27g-${tag}A-${label}-header`);
      const menu = await openMenu(page, width);
      await page.waitForTimeout(300);
      const menuText = await menu.innerText();
      const info = menu.locator('> div').first();
      const infoText = await info.innerText();
      if (property) {
        expect(await info.getByTestId('account-type-badge').filter({ visible: true }).count() === 1, `${tag}A ${label}: menu shows the Property badge under the name`);
        expect(!/Serpa Chrysler/.test(infoText), `${tag}A ${label}: menu no longer repeats "Serpa Chrysler" (${JSON.stringify(infoText)})`);
        expect(/Chris Beck/.test(infoText), `${tag}A ${label}: menu keeps the name`);
      } else {
        expect(!/\bProperty\b/.test(infoText) && /chris@serpa\.test/.test(infoText), `${tag}A ${label}: personal menu unchanged (name + email, no badge) (${JSON.stringify(infoText)})`);
      }
      if (width < 1280) expect(/120 credits/.test(infoText), `${tag}A ${label}: menu shows the credits where the header has no room`);
      else expect(!/120 credits/.test(infoText), `${tag}A ${label}: desktop menu does not repeat the header's credits`);
      expect(/Build /.test(menuText), `${tag}A ${label}: build line still there`);
      expect(await noHorizontalScroll(page), `${tag}A ${label}: no horizontal page scroll`);
      await shot(page, `c27g-${tag}A-${label}-menu`);
      await context.close();
    }

    // ───────── B + C: the lead view
    {
      const { page, context } = await open({ width, height, view: 'personal' });
      await page.getByText("Mark Smith - Today's Vehicles").filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 40000 });
      await page.waitForTimeout(600);
      await page.getByText("Mark Smith - Today's Vehicles").filter({ visible: true }).first().click();
      const bubble = page.locator('[data-inbound-bubble]').filter({ visible: true }).first();
      await bubble.waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(800);

      // C. Thread, bubbles, avatar.
      const column = page.locator('[data-thread-column]').first();
      const colBg = await column.evaluate((el) => getComputedStyle(el).backgroundColor);
      const bubbleBg = await bubble.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(colBg === 'rgb(243, 244, 246)', `${tag}C: thread background is the gray the lead's bubble used (${colBg})`);
      expect(bubbleBg === 'rgb(255, 255, 255)', `${tag}C: lead's bubble is white (${bubbleBg})`);
      const outBg = await page.locator('[data-outbound-bubble]').filter({ visible: true }).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(outBg === 'rgb(32, 34, 36)', `${tag}C: dealer's own bubble stays dark (${outBg})`);
      const threadAvatar = page.locator('[data-thread-column] [data-lead-avatar]').filter({ visible: true }).first();
      const av = await threadAvatar.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, fg: getComputedStyle(el).color, text: el.textContent }));
      expect(!GRAYS.includes(av.bg), `${tag}C: lead's avatar is a colour, not gray (${av.bg})`);
      expect(av.fg === 'rgb(255, 255, 255)' || av.fg === 'rgb(31, 41, 55)', `${tag}C: initials readable (${av.fg} on ${av.bg}, "${av.text}")`);
      const viewed = page.getByText(/Mark viewed/).filter({ visible: true }).first();
      expect(await viewed.count() === 1, `${tag}C: system row "Mark viewed …" still shown`);
      await shot(page, `c27g-${tag}C-thread`);

      // B. Contact Details name (md+: the right column; phones: the sheet from the name).
      if (width >= 768) {
        const nameBtn = page.locator('aside [data-testid="lead-name-edit"]').filter({ visible: true }).first();
        await nameBtn.waitFor({ state: 'visible', timeout: 10000 });
        const st = await nameBtn.evaluate((el) => { const s = getComputedStyle(el); return { outline: s.outlineStyle + ' ' + s.outlineWidth, border: s.borderTopWidth + ' ' + s.borderTopStyle, shadow: s.boxShadow, focused: document.activeElement === el }; });
        expect(!st.focused, `${tag}B: name is not focused on open`);
        expect(/none|0px/.test(st.outline) && /0px|none/.test(st.border) && (st.shadow === 'none' || !st.shadow), `${tag}B: name has no outline / border / ring on open (${JSON.stringify(st)})`);
        const sideAv = await page.locator('aside [data-lead-avatar]').first().evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(sideAv === av.bg, `${tag}C: Contact Details avatar has the same colour as the thread's (${sideAv})`);
        await shot(page, `c27g-${tag}B-contact-details`);
        // Keyboard users still see where they are.
        await nameBtn.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        const ring = await nameBtn.evaluate((el) => ({ shadow: getComputedStyle(el).boxShadow, focused: document.activeElement === el }));
        expect(ring.focused && ring.shadow !== 'none', `${tag}B: tabbing to the name shows a focus ring (${ring.shadow})`);
        // Editing shows the field.
        await nameBtn.click();
        const input = page.getByTestId('lead-name-input').filter({ visible: true }).first();
        await input.waitFor({ state: 'visible', timeout: 5000 });
        await page.waitForTimeout(200);
        expect(await input.evaluate((el) => document.activeElement === el), `${tag}B: clicking the name edits it (field focused)`);
        await shot(page, `c27g-${tag}B-name-editing`);
        await page.keyboard.press('Escape');
      } else {
        await page.getByTestId('lead-name-details-trigger').filter({ visible: true }).first().click();
        const sheet = page.getByRole('dialog', { name: 'Contact Details' });
        await sheet.waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(600);
        const nameBtn = sheet.getByTestId('lead-name-edit');
        const st = await nameBtn.evaluate((el) => { const s = getComputedStyle(el); return { outline: s.outlineStyle + ' ' + s.outlineWidth, border: s.borderTopWidth, shadow: s.boxShadow, focused: document.activeElement === el }; });
        expect(!st.focused, `${tag}B: sheet name is not focused on open (${JSON.stringify(st)})`);
        expect(/none|0px/.test(st.outline) && st.border === '0px' && (st.shadow === 'none' || !st.shadow), `${tag}B: sheet name has no outline / border / ring on open (${JSON.stringify(st)})`);
        const sheetAv = await sheet.locator('[data-lead-avatar]').first().evaluate((el) => getComputedStyle(el).backgroundColor);
        expect(sheetAv === av.bg, `${tag}C: sheet avatar has the same colour as the thread's (${sheetAv})`);
        await shot(page, `c27g-${tag}B-contact-details-sheet`);
      }
      expect(await noHorizontalScroll(page), `${tag}: lead view — no horizontal page scroll`);
      await context.close();
    }
  }
} catch (e) {
  failures.push(`exception: ${e.message}`);
  console.error(e);
} finally {
  await browser.close();
}
if (pageErrors.length) console.log('page errors:', pageErrors);
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nALL PASSED');
process.exit(failures.length ? 1 : 0);
