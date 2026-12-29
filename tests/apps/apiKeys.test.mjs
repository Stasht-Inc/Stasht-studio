// tests/apps/apiKeys.test.mjs — AI assistant keys on the Apps page (spec stasht-database 2026-12-29, Part 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPIRY_OPTIONS, DEFAULT_EXPIRY_DAYS, KEY_NAME_MAX, GENERIC_ERROR,
  keyNameProblem, scopesFor, scopesLabel, typeLabel, maskedKey, formatWhen, lastUsedLabel, expiryLabel,
  keyRowFromApi, keysFromResponse, createdFromResponse, errorFrom, mcpUrlFrom, claudeCodeCommand,
} from '../../utils/apiKeys.ts';

const RAW = {
  id: 7, name: 'Claude', type: 'key', last_four: 'Wx9Z', scopes: ['read', 'edit'],
  created_at: '2026-12-29T12:00:00+00:00', last_used_at: null, last_used_ip: null,
  expires_at: '2027-03-29T12:00:00+00:00', expired: false, created_by: null,
};

test('expiry choices are 30 days, 90 days (default) and 1 year; no "never"', () => {
  assert.deepEqual(EXPIRY_OPTIONS.map((o) => [o.days, o.label]), [[30, '30 days'], [90, '90 days'], [365, '1 year']]);
  assert.equal(DEFAULT_EXPIRY_DAYS, 90);
  assert.equal(KEY_NAME_MAX, 60);
});

test('a name is required and at most 60 characters', () => {
  assert.equal(keyNameProblem('   '), 'Add a name.');
  assert.equal(keyNameProblem('a'.repeat(61)), 'Use up to 60 characters.');
  assert.equal(keyNameProblem('  Claude  '), null);
});

test('read is always on; edit and delete are added in order', () => {
  assert.deepEqual(scopesFor(false, false), ['read']);
  assert.deepEqual(scopesFor(false, true), ['read', 'delete']);
  assert.deepEqual(scopesFor(true, true), ['read', 'edit', 'delete']);
  assert.equal(scopesLabel(['read', 'edit']), 'Read, Edit');
  assert.equal(scopesLabel(['read', 'edit', 'delete']), 'Read, Edit, Delete');
});

test('labels are short', () => {
  assert.equal(typeLabel('key'), 'API key');
  assert.equal(typeLabel('oauth'), 'Connected app');
  assert.equal(maskedKey('Wx9Z'), '…Wx9Z');
  assert.equal(formatWhen(null), 'Never');
  assert.equal(formatWhen('not a date'), 'Never');
  assert.equal(formatWhen('2026-12-29T12:00:00+00:00'), 'Dec 29, 2026');
});

test('rows come from the API body and never carry a key', () => {
  const row = keyRowFromApi(RAW);
  assert.deepEqual(row, {
    id: 7, name: 'Claude', type: 'key', lastFour: 'Wx9Z', scopes: ['read', 'edit'], createdAt: RAW.created_at,
    lastUsedAt: null, lastUsedIp: null, expiresAt: RAW.expires_at, expired: false, createdBy: null,
  });
  assert.equal(keyRowFromApi({ name: 'no id' }), null);
  assert.deepEqual(keyRowFromApi({ ...RAW, scopes: ['read', 'admin'] }).scopes, ['read']);
  assert.equal(lastUsedLabel(row), 'Never');
  assert.match(lastUsedLabel({ ...row, lastUsedAt: '2026-12-30T12:00:00Z', lastUsedIp: '203.0.113.7' }), /^Dec 30, 2026, \d{1,2}:\d{2} [AP]M · 203\.0\.113\.7$/);
  assert.match(lastUsedLabel({ ...row, lastUsedAt: '2026-12-30T12:00:00Z' }), /^Dec 30, 2026, \d{1,2}:\d{2} [AP]M$/);
  assert.equal(expiryLabel(row), 'Expires Mar 29, 2027');
  assert.equal(expiryLabel({ ...row, expired: true }), 'Expired');
});

test('list and create bodies', () => {
  assert.deepEqual(keysFromResponse({ success: true, data: { enabled: false, keys: [] } }), { enabled: false, keys: [] });
  assert.equal(keysFromResponse({ success: true, data: { enabled: true, max_active: 10, keys: [RAW, { bad: 1 }] } }).keys.length, 1);
  assert.deepEqual(keysFromResponse(null), { enabled: false, keys: [] });

  const created = createdFromResponse({ success: true, data: { ...RAW, key: 'stasht_sk_' + 'A'.repeat(36) + 'Wx9Z' } });
  assert.equal(created.key.length, 50);
  assert.equal(created.row.id, 7);
  assert.equal(createdFromResponse({ success: true, data: RAW }), null);
});

test('errors: the first validation message, else the server message, else a generic one', () => {
  assert.equal(errorFrom({ errors: { name: ['Add a name (up to 60 characters).'] }, message: 'x' }), 'Add a name (up to 60 characters).');
  assert.equal(errorFrom({ message: 'API keys are available on the Business plan. Upgrade your plan to use them.' }), 'API keys are available on the Business plan. Upgrade your plan to use them.');
  assert.equal(errorFrom({ error: 'Too many requests right now. Please wait a moment and try again.' }), 'Too many requests right now. Please wait a moment and try again.');
  assert.equal(errorFrom({}), GENERIC_ERROR);
});

test('the MCP address and the Claude Code command', () => {
  assert.equal(mcpUrlFrom('https://restapi.stasht.com/api/react', 'https://studio.stasht.com'), 'https://restapi.stasht.com/mcp');
  // Studio's own hosts only proxy /api: /mcp lives on the Web API.
  assert.equal(mcpUrlFrom('/api/react', 'https://studio.stasht.com'), 'https://restapi.stasht.com/mcp');
  assert.equal(mcpUrlFrom('/api/react', 'https://test.stasht.com'), 'https://restapi-staging.stasht.com/mcp');
  assert.equal(mcpUrlFrom('/api/react', 'https://studio.stasht.com', 'https://mcp.example.com/mcp'), 'https://mcp.example.com/mcp');
  assert.equal(mcpUrlFrom('/api/react', 'https://test.stasht.com', ' https://mcp.example.com/mcp '), 'https://mcp.example.com/mcp');
  // Elsewhere (local dev): the API's origin, else this page's origin.
  assert.equal(mcpUrlFrom('http://127.0.0.1:8000/api/react', 'http://localhost:5173'), 'http://127.0.0.1:8000/mcp');
  assert.equal(mcpUrlFrom('/api/react', 'http://localhost:5173'), 'http://localhost:5173/mcp');
  assert.equal(mcpUrlFrom('/api/react', 'http://localhost:5173', 'http://127.0.0.1:8000/mcp'), 'http://127.0.0.1:8000/mcp');
  assert.equal(
    claudeCodeCommand('https://restapi.stasht.com/mcp', 'stasht_sk_abc'),
    'claude mcp add --transport http stasht https://restapi.stasht.com/mcp --header "Authorization: Bearer stasht_sk_abc"',
  );
});
