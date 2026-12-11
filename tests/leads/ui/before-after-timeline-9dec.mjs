// 9 Dec 2026 (Chris, points 4 and 6): a Before & After card is a moment.
//  - Published page with only a Before & After: "Timeline • 1", no "No moments to display", the left list names it.
//  - Published page with a Before & After + a photo: counts 2, both listed once.
//  - Campaign page (owner, 1440px): the card shows once on the right, the left timeline lists the card and the
//    photo once each, in the same order as the cards, and the count matches.
// Mocked API: nothing leaves this machine.
// node tests/leads/ui/before-after-timeline-9dec.mjs (dev server: SL_BASE, default http://localhost:5197;
// screenshots: SL_SHOTS, default the current directory).
import pw from '/Users/deepaksharma/.nvm/versions/node/v24.5.0/lib/node_modules/@executeautomation/playwright-mcp-server/node_modules/playwright-core/index.js';

const { chromium } = pw;
const BASE = process.env.SL_BASE || 'http://localhost:5197';
const SHOTS = process.env.SL_SHOTS || '.';
const OWNER = { id: 708, name: 'Royal Wood', email: 'owner@royalwood.test', role: '2', status: 1, is_activated: true, profile_image: null };
// 1x1 PNGs in two colours, so "before" and "after" are told apart in the screenshots.
const PNG_RED = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const PNG_BLUE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG_GREEN = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const MEMORY_ID = 501;
const baWidget = (afterPostId = null) => ({
  id: 77, memory_id: MEMORY_ID, widget_type: 'before_after', after_post_id: afterPostId, widget_order: 0,
  admin_approval: 1, is_visible: 1, created_at: '2026-12-08T15:00:00Z',
  widget_data: { before_url: PNG_RED, after_url: PNG_BLUE, before_caption: 'Kitchen before', after_caption: 'Kitchen after', date: '2026-12-08' },
});
const photo = {
  id: 9001, memory_id: MEMORY_ID, name: 'moment0.jpg', title: '', description: '', image_link: PNG_GREEN, type: 'image',
  capture_date: '2026-12-07', created_at: '2026-12-07T10:00:00Z', admin_approval: 1, parent_id: null,
  user_id: OWNER.id, user: { id: OWNER.id, name: OWNER.name, profile_image: null },
  likes_count: 0, comments_count: 0,
};
const memory = (posts) => ({
  id: MEMORY_ID, title: 'Kitchen refit', description: 'A short story.', user_id: OWNER.id,
  user: { id: OWNER.id, name: OWNER.name, profile_image: null, is_business: 0 },
  last_update_img: null, posts, linked_memories: [], unified_order: null, published: 1, status: 1,
  category: 'Personal', created_at: '2026-12-07T10:00:00Z', updated_at: '2026-12-08T10:00:00Z',
  collaborators: [], is_owner: true, role: 'owner',
});

const failures = [];
const expect = (ok, label) => { if (!ok) failures.push(label); console.log(ok ? '  ok  ' : '  FAIL', label); };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

async function open(name, { path, posts, widgets, width = 1440, signedIn = false, openCampaign = false }) {
  console.log(`\n${name}`);
  const pageErrors = [];
  const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: 'block', locale: 'en-US' });
  const seed = signedIn ? { stasht_token: 'test-token', stasht_user: JSON.stringify(OWNER), view_type: 'personal' } : {};
  await context.addInitScript(([s]) => {
    if (!sessionStorage.getItem('sl-seeded')) {
      sessionStorage.setItem('sl-seeded', '1');
      localStorage.clear();
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
    }
  }, [seed]);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol === 'data:') return route.continue();
    if (!local && !url.pathname.startsWith('/api/react/')) {
      if (url.hostname === 'js.stripe.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=function(){return{elements:function(){return{create:function(){return{mount:function(){},on:function(){},destroy:function(){},unmount:function(){}}},getElement:function(){return null}}}}};' });
      return route.abort('blockedbyclient');
    }
    if (/^\/(sso-api|s3-proxy)(\/|$)/.test(url.pathname)) return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const p = url.pathname.replace(/^\/api\/react/, '');
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204 });
    if (p === '/published-memories') {
      return route.fulfill({ json: { success: true, data: { memory: { ...memory(posts), widgets, published_url: `${BASE}/published-memory/kitchen` }, order_by: 'asc' } } });
    }
    if (p === '/memories' && req.method() === 'GET') {
      return route.fulfill({ json: { success: true, data: { all_memories: { data: [{ ...memory(posts), photos: { count: posts.length } }], total: 1, current_page: 1, last_page: 1 }, sidebar: { categories: { items: [] }, labels: { items: [] } } } } });
    }
    if (p === `/memories/${MEMORY_ID}`) return route.fulfill({ json: { success: true, data: { memory: memory(posts) } } });
    if (p === `/memories/${MEMORY_ID}/widgets`) return route.fulfill({ json: { success: true, data: widgets } });
    if (p.startsWith('/dashboard/')) return route.fulfill({ status: 404, json: { success: false, message: 'Not found' } });
    return route.fulfill({ json: { success: true, data: [] } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(`${BASE}${path}`);
  await page.waitForTimeout(7000);
  if (openCampaign) {
    // The Studio opens a campaign from the Campaigns grid (no address of its own).
    await page.getByText('Kitchen refit').filter({ visible: true }).first().click();
    await page.waitForTimeout(5000);
  }
  return { page, context, pageErrors };
}

const shot = async (page, file) => { await page.screenshot({ path: `${SHOTS}/${file}`, fullPage: false }); console.log(`  shot ${SHOTS}/${file}`); };
const visibleText = (page, text) => page.getByText(text, { exact: false }).filter({ visible: true }).count();

try {
  // ── Published page, only a Before & After ──
  {
    const { page, context, pageErrors } = await open('Published, only a Before & After (1440px)', { path: '/published-memory/kitchen', posts: [], widgets: [baWidget()] });
    await shot(page, 'pub-ba-only-1440.png');
    const info = await page.evaluate(() => {
      const aside = document.querySelector('[data-pub-timeline-list]');
      return {
        noMoments: [...document.querySelectorAll('p')].filter((p) => p.offsetParent && /No moments to display/.test(p.textContent || '')).length,
        sidebarCount: document.querySelector('[data-pub-timeline-count]')?.textContent?.trim() ?? null,
        sidebarItems: aside ? [...aside.querySelectorAll('[data-pub-timeline-entry]')].map((e) => e.getAttribute('data-pub-timeline-entry')) : null,
        sidebarText: aside?.textContent || '',
        cards: [...document.querySelectorAll('[data-pub-widget-id]')].filter((e) => e.offsetParent).length,
      };
    });
    expect(info.noMoments === 0, `no "No moments to display" (${info.noMoments})`);
    expect(info.sidebarCount === '1', `left Timeline count is 1 (${info.sidebarCount})`);
    expect(JSON.stringify(info.sidebarItems) === JSON.stringify(['widget-77']), `left list = the Before & After (${JSON.stringify(info.sidebarItems)})`);
    expect(info.sidebarText.includes('Kitchen before') && !/\bWidget\b/.test(info.sidebarText), 'left entry reads like a moment (its caption, not "Widget")');
    expect(info.cards === 1, `one Before & After card (${info.cards})`);
    expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
    // Sticky bar / hero count ("Timeline • 1 moments" after scrolling)
    await page.mouse.wheel(0, 1200); await page.waitForTimeout(800);
    const heroCounts = await page.evaluate(() => [...document.querySelectorAll('[data-pub-moments-count]')].map((e) => e.textContent?.trim()));
    expect(heroCounts.length > 0 && heroCounts.every((t) => t === '1 moments' || t === '1 moment'), `hero counts say 1 (${JSON.stringify(heroCounts)})`);
    await shot(page, 'pub-ba-only-1440-scrolled.png');
    await context.close();
  }
  {
    const { page, context, pageErrors } = await open('Published, only a Before & After (390px)', { path: '/published-memory/kitchen', posts: [], widgets: [baWidget()], width: 390 });
    await shot(page, 'pub-ba-only-390.png');
    const noMoments = await visibleText(page, 'No moments to display');
    expect(noMoments === 0, `phone: no "No moments to display" (${noMoments})`);
    const count = await page.evaluate(() => document.querySelector('[data-pub-mobile-count]')?.textContent?.trim() ?? null);
    expect(count === '1', `phone: Timeline count is 1 (${count})`);
    expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
    await context.close();
  }

  // ── Published page, Before & After + a photo ──
  {
    const { page, context, pageErrors } = await open('Published, Before & After + photo (1440px)', { path: '/published-memory/kitchen', posts: [photo], widgets: [baWidget()] });
    await shot(page, 'pub-ba-photo-1440.png');
    const info = await page.evaluate(() => {
      const aside = document.querySelector('[data-pub-timeline-list]');
      return {
        noMoments: [...document.querySelectorAll('p')].filter((p) => p.offsetParent && /No moments to display/.test(p.textContent || '')).length,
        sidebarCount: document.querySelector('[data-pub-timeline-count]')?.textContent?.trim() ?? null,
        sidebarItems: aside ? [...aside.querySelectorAll('[data-pub-timeline-entry]')].map((e) => e.getAttribute('data-pub-timeline-entry')) : null,
        cards: [...document.querySelectorAll('[data-pub-widget-id]')].filter((e) => e.offsetParent).length,
      };
    });
    expect(info.noMoments === 0, 'no "No moments to display"');
    expect(info.sidebarCount === '2', `left Timeline count is 2 (${info.sidebarCount})`);
    expect(JSON.stringify(info.sidebarItems) === JSON.stringify(['widget-77', 'post-9001']), `left list = Before & After, then the photo (${JSON.stringify(info.sidebarItems)})`);
    expect(info.cards === 1, `one Before & After card (${info.cards})`);
    expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
    await context.close();
  }

  // ── Campaign page (owner), Before & After + a photo ──
  for (const width of [1440, 390]) {
    const { page, context, pageErrors } = await open(`Campaign page, Before & After + photo (${width}px)`, { path: '/stories', posts: [photo], widgets: [baWidget()], signedIn: true, openCampaign: true, width });
    await shot(page, `campaign-ba-photo-${width}.png`);
    const info = await page.evaluate(() => {
      const vis = (e) => !!(e.offsetParent || e.getClientRects().length) && getComputedStyle(e).visibility !== 'hidden';
      const top = (e) => e.getBoundingClientRect().top + window.scrollY;
      const baCards = [...document.querySelectorAll('[data-ba-card]')].filter(vis);
      const list = document.querySelector('[data-tl-sidebar]');
      const entries = list && vis(list) ? [...list.querySelectorAll('[data-tl-entry]')].filter(vis)
        .sort((a, b) => top(a) - top(b)).map((e) => e.getAttribute('data-tl-entry')) : null;
      // Cards: the Before & After card, and the photo (desktop card: data-post-id; phone card: its image).
      const photoCards = [...document.querySelectorAll('[data-post-id]')].filter(vis).map((e) => ({ id: `post-${e.getAttribute('data-post-id')}`, e }));
      const photoImgs = photoCards.length ? [] : [...document.querySelectorAll('img')].filter((i) => vis(i) && i.src.includes('mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg') && !i.closest('[data-tl-sidebar]') && i.getBoundingClientRect().width > 200).map((e) => ({ id: 'post-9001', e }));
      const cardsCol = [...baCards.map((e) => ({ id: e.getAttribute('data-tl-card'), e })), ...photoCards, ...photoImgs]
        .sort((a, b) => top(a.e) - top(b.e)).map((c) => c.id);
      const listText = list ? list.textContent || '' : '';
      return {
        baCards: baCards.length,
        baInList: list ? [...list.querySelectorAll('[data-ba-card]')].length : 0,
        entries, cardsCol,
        listNamesBa: listText.includes('Kitchen before'),
        count: document.querySelector('[data-tl-count]')?.textContent?.replace(/[^\d]/g, '') ?? null,
        noMoments: [...document.querySelectorAll('h3,p')].filter((p) => vis(p) && /No moments (yet|to display)/.test(p.textContent || '')).length,
        horizontalScroll: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });
    console.log('   ', JSON.stringify(info));
    expect(info.baCards === 1, `the Before & After card shows once (${info.baCards})`);
    expect(info.baInList === 0, 'no Before & After card inside the left timeline');
    if (width === 1440) {
      expect(JSON.stringify(info.entries) === JSON.stringify(['widget-77', 'post-9001']), `left timeline = Before & After, photo (${JSON.stringify(info.entries)})`);
      expect(JSON.stringify(info.cardsCol) === JSON.stringify(info.entries), `cards on the right in the same order (${JSON.stringify(info.cardsCol)})`);
      expect(info.count === '2', `Timeline count is 2 (${info.count})`);
      expect(info.listNamesBa, 'the left entry is named by its caption');
    } else {
      expect(JSON.stringify(info.cardsCol) === JSON.stringify(['widget-77', 'post-9001']), `phone cards: Before & After, photo (${JSON.stringify(info.cardsCol)})`);
    }
    expect(info.noMoments === 0, 'no "No moments" message');
    expect(!info.horizontalScroll, 'no horizontal page scroll');
    expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
    // Scroll the photo's card into view, for a look at both cards.
    await page.evaluate(() => {
      const card = [...document.querySelectorAll('[data-post-id]')].find((e) => e.offsetParent) || document.querySelector('[data-ba-card]');
      card?.scrollIntoView({ block: 'end' });
    });
    await page.waitForTimeout(800);
    await shot(page, `campaign-ba-photo-${width}-scrolled.png`);
    await context.close();
  }
  // ── Campaign page (owner), only a Before & After ──
  {
    const { page, context, pageErrors } = await open('Campaign page, only a Before & After (1440px)', { path: '/stories', posts: [], widgets: [baWidget()], signedIn: true, openCampaign: true });
    await shot(page, 'campaign-ba-only-1440.png');
    const info = await page.evaluate(() => {
      const vis = (e) => !!(e.offsetParent || e.getClientRects().length);
      const list = document.querySelector('[data-tl-sidebar]');
      return {
        baCards: [...document.querySelectorAll('[data-ba-card]')].filter(vis).length,
        entries: list ? [...list.querySelectorAll('[data-tl-entry]')].filter(vis).map((e) => e.getAttribute('data-tl-entry')) : null,
        count: document.querySelector('[data-tl-count]')?.textContent?.replace(/[^\d]/g, '') ?? null,
        noMoments: [...document.querySelectorAll('h3,p')].filter((p) => vis(p) && /No moments (yet|to display)/.test(p.textContent || '')).length,
      };
    });
    console.log('   ', JSON.stringify(info));
    expect(info.baCards === 1, `the card shows once (${info.baCards})`);
    expect(JSON.stringify(info.entries) === JSON.stringify(['widget-77']), `left timeline lists it (${JSON.stringify(info.entries)})`);
    expect(info.count === '1', `Timeline count is 1 (${info.count})`);
    expect(info.noMoments === 0, `no "No moments yet" (${info.noMoments})`);
    expect(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 2).join(' | ')})`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASS');
process.exit(failures.length ? 1 : 0);
