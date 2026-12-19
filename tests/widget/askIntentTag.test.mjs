// tests/widget/askIntentTag.test.mjs — Studio Leads' one-word badge for an Ask us… lead's ask_intent (Chris, 12 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { askIntentBadge } from '../../components/leads/askIntent.ts';

test('askIntentBadge: Quote / Rep, nothing otherwise', () => {
  assert.equal(askIntentBadge('quote').label, 'Quote');
  assert.equal(askIntentBadge('handover').label, 'Rep');
  for (const v of [null, undefined, '', 'general', 'QUOTE']) assert.equal(askIntentBadge(v), null, String(v));
});

test('the badge sits beside the asked-about product in the lead\'s conversation, gray like the other tags', () => {
  const drawer = readFileSync(new URL('../../components/LeadDetailDrawer.tsx', import.meta.url), 'utf8');
  const row = drawer.slice(drawer.indexOf('data-testid="lead-ask-product"'), drawer.indexOf('Chris 7 Nov: a lead made from a newsletter list'));
  assert.match(row, /<AskIntentTag intent=\{lead\.ask_intent\}/);
  const tag = readFileSync(new URL('../../components/leads/AskIntentTag.tsx', import.meta.url), 'utf8');
  assert.match(tag, /border-gray-200 bg-gray-100 text-\[12px\] font-medium text-gray-500/);
});
