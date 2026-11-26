// tests/utils/trialStatusCache.test.mjs — c26 (Chris 26 Nov 2026): the trial banner on every page asks once per login/view.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cachedTrialStatus, clearTrialStatusCache, TRIAL_STATUS_TTL_MS } from '../../utils/trialStatusCache.ts';

const counter = (value = { ok: true }) => { const f = async () => { f.calls++; return value; }; f.calls = 0; return f; };

test('same key within the TTL asks once', async () => {
  clearTrialStatusCache();
  const f = counter();
  await cachedTrialStatus('t|personal', f, 1000);
  await cachedTrialStatus('t|personal', f, 2000);
  assert.equal(f.calls, 1);
});

test('another token or view asks again', async () => {
  clearTrialStatusCache();
  const f = counter();
  await cachedTrialStatus('a|personal', f, 0);
  await cachedTrialStatus('a|property:5', f, 0);
  await cachedTrialStatus('b|property:5', f, 0);
  assert.equal(f.calls, 3);
});

test('expires after the TTL', async () => {
  clearTrialStatusCache();
  const f = counter();
  await cachedTrialStatus('k', f, 0);
  await cachedTrialStatus('k', f, TRIAL_STATUS_TTL_MS + 1);
  assert.equal(f.calls, 2);
});

test('a failure is not kept; no key → null without a call', async () => {
  clearTrialStatusCache();
  let calls = 0;
  const bad = async () => { calls++; throw new Error('x'); };
  assert.equal(await cachedTrialStatus('k', bad, 0), null);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await cachedTrialStatus('k', bad, 1), null);
  assert.equal(calls, 2);
  const f = counter();
  assert.equal(await cachedTrialStatus(null, f), null);
  assert.equal(f.calls, 0);
});

test('clear forgets', async () => {
  clearTrialStatusCache();
  const f = counter();
  await cachedTrialStatus('k', f, 0);
  clearTrialStatusCache();
  await cachedTrialStatus('k', f, 0);
  assert.equal(f.calls, 2);
});
