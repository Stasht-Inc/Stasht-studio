// Screenshots of the Front Desk engagement numbers (Chris, 31 Dec 2026): the widgets list's row line and the Leads Report's
// Engagement section (with, then before, the web API's SQL). Needs `npx vite --port 5216` running in this checkout.
//   FD_UI_BASE=http://localhost:5216 node tests/widget/ui/fd-engagement-shots.mjs
// Every API call is answered here. Screenshots go to FD_ENGAGEMENT_SHOTS (default: /private/tmp/fd-engagement-shots).
import { mkdirSync } from 'fs';
import assert from 'node:assert/strict';

const pw = (await import(process.env.PLAYWRIGHT_CORE
  || '/Users/deepaksharma/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core/index.js')).default;
const { chromium } = pw;
const BASE = process.env.FD_UI_BASE || 'http://localhost:5216';
const OUT = process.env.FD_ENGAGEMENT_SHOTS || '/private/tmp/fd-engagement-shots';
mkdirSync(OUT, { recursive: true });

const widget = (over) => ({
  id: 'w_rjsqmjyrar', name: 'Royal Wood website', status: 'live', agent_name: 'Chip', callout_text: null, welcome_subtext: null,
  theme: { primary_color: '#5B3A29', logo_url: null, bubble_position: 'bottom-right' }, allowed_domains: ['royalwoodshop.com'],
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-12-30T10:00:00Z', leads_count: 57,
  installs: [{ host: 'royalwoodshop.com', first_seen_at: '2026-11-02T10:00:00Z', last_seen_at: new Date().toISOString() }],
  property_id: null, property: null, ...over,
});

async function shoot({ name, view, width, engagementReady = true }) {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (p.endsWith('/widgets')) {
      return json({ success: true, data: [
        widget({ engagement: { days: 30, opened: 128, chatted: 41, leads: 12 } }),
        widget({ id: 'w_bbbbbbbbbb', name: 'Showroom kiosk', status: 'paused', leads_count: 1, installs: [], engagement: { days: 30, opened: 0, chatted: 0, leads: 0 } }),
        widget({ id: 'w_cccccccccc', name: 'Before the SQL', leads_count: 3, engagement: null }),
      ], team_options: [], business_plan_required: false });
    }
    if (p.endsWith('/storeels/report/engagement')) {
      return json(engagementReady
        ? { success: true, from: '2026-12-01', to: '2026-12-31', widget_count: 2, ready: true, totals: { opened: 128, chatted: 41, leads: 12 } }
        : { success: true, from: '2026-12-01', to: '2026-12-31', widget_count: 2, ready: false, totals: { opened: 0, chatted: 0, leads: 3 } });
    }
    if (p.endsWith('/storeels/report/ask-us')) {
      return json({ success: true, widget_count: 2, ready: { events: true, leads: true },
        totals: { card_views: 340, taps: 51, tap_rate: 0.15, ask_leads: 4, launcher_leads: 8 },
        products: [{ id: 1, name: '4x8 White Oak', views: 120, taps: 22, leads: 3 }],
        surfaces: [{ surface: 'site', views: 300, taps: 45, leads: 3 }, { surface: 'newsletter', views: 40, taps: 6, leads: 1 }] });
    }
    if (p.endsWith('/storeels/report')) {
      return json({ success: true, rows: [], totals: { sends: 0, delivered: 0, failed: 0, unconfirmed: 0, clicked: 0, click_rate: null, viewed: 0, view_rate: null,
        reached_100: 0, median_depth_pct: null, replied: 0, reply_rate: null, median_response_seconds: null, answered_24h: 0, unanswered_24h: 0,
        said_yes: 0, yes_rate: null, visited: 0, sold: 0 } });
    }
    if (p.endsWith('/storeels/my-properties')) return json({ success: true, properties: [] });
    return json({ success: true, data: {} });
  });
  await page.goto(`${BASE}/tests/widget/ui/fd-engagement.html?view=${view}`);
  if (view === 'widgets') {
    await page.getByText('Royal Wood website').waitFor();
    const lines = await page.getByText(/opened · .* chatted/).allTextContents();
    assert.deepEqual(lines, ['128 opened · 41 chatted', '0 opened · 0 chatted'], 'one line per widget with numbers; none before the SQL');
    assert.equal(await page.getByText('128 opened · 41 chatted').getAttribute('title'), 'Last 30 days: 128 opened the chat, 41 chatted, 12 leads.');
    assert.equal(await page.getByText('57 leads').count(), 1, 'the leads count stays');
  } else {
    await page.getByRole('heading', { name: 'Ask us' }).waitFor();
    await page.waitForTimeout(400);
    if (engagementReady) {
      const section = page.getByTestId('engagement-report');
      await section.getByText('41 (−68%)').waitFor();
      await section.getByText('12 (−71%)').waitFor();
    } else {
      assert.equal(await page.getByTestId('engagement-report').count(), 0, 'before the SQL: no Engagement section');
    }
  }
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  await browser.close();
  assert.deepEqual(errors, [], errors.join(' | '));
  console.log('PASS', name);
}

await shoot({ name: 'widgets-1440', view: 'widgets', width: 1440 });
await shoot({ name: 'widgets-390', view: 'widgets', width: 390 });
await shoot({ name: 'report-1440', view: 'report', width: 1440 });
await shoot({ name: 'report-390', view: 'report', width: 390 });
await shoot({ name: 'report-before-sql-1440', view: 'report', width: 1440, engagementReady: false });
console.log(`ALL PASS; shots in ${OUT}`);
