// tests/widget/widget-import-alert.test.mjs — when the widget builder shows "Import your website" at the top
// (Chris 9 Dec 2026): until the website is imported and ready with text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsWebsiteImport } from '../../components/widgets/widgetHelpers.ts';

const website = (over = {}) => ({ id: 2, kind: 'website', name: 'https://body.example', status: 'ready', error: null, chars: 5400, pages: 2, imported_at: '2026-12-09T10:00:00Z', ...over });
const file = (over = {}) => ({ id: 1, kind: 'file', name: 'hours.txt', status: 'ready', error: null, chars: 1200, pages: null, imported_at: null, ...over });

test('not loaded yet (or the load failed): no alert', () => {
  assert.equal(needsWebsiteImport(null), false);
});

test('a brand-new widget or one with no website: alert', () => {
  assert.equal(needsWebsiteImport([]), true);
  assert.equal(needsWebsiteImport([file()]), true, 'files alone do not count');
});

test('a website that is not ready: alert', () => {
  for (const status of ['failed', 'blocked', 'importing']) {
    assert.equal(needsWebsiteImport([website({ status, chars: 0 })]), true, status);
  }
  assert.equal(needsWebsiteImport([website({ chars: 0 })]), true, 'ready but empty');
});

test('an imported website: no alert', () => {
  assert.equal(needsWebsiteImport([website()]), false);
  assert.equal(needsWebsiteImport([file({ status: 'failed' }), website()]), false);
  // The nightly refresh (or another tab) re-reading a site that already has text: still no alert.
  assert.equal(needsWebsiteImport([website({ status: 'importing', chars: 5000 })]), false);
  assert.equal(needsWebsiteImport([website({ status: 'failed', chars: 5000 })]), true, 'failed: import again');
});
