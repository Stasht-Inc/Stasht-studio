// tests/utils/person-request-ring.test.mjs — a visitor asking for a person rings once (Chris, 2 Jan 2027): a 440 + 480 Hz
// call tone, not the two-beep's 880/1175 Hz, one ring per call, and never a throw without Web Audio.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const made = [];
class FakeParam { setValueAtTime() {} exponentialRampToValueAtTime() {} }
class FakeContext {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
  createGain() { return { gain: new FakeParam(), connect() {} }; }
  createOscillator() {
    const osc = { type: '', started: 0, hz: [], frequency: { setValueAtTime: (hz) => osc.hz.push(hz) }, connect() {}, start() { osc.started++; }, stop() {} };
    made.push(osc);
    return osc;
  }
}

test('one call is one ring of the 440 + 480 Hz tones', async () => {
  globalThis.window = { AudioContext: FakeContext };
  const { playPersonRequestRing, RING_TONES } = await import('../../components/leads/personRequestRing.ts');
  playPersonRequestRing();
  assert.deepEqual(RING_TONES, [440, 480]);
  assert.equal(made.length, 2);
  assert.deepEqual(made.map((o) => o.hz), [[440], [480]]);
  assert.deepEqual(made.map((o) => o.started), [1, 1]);
});

test('no Web Audio: nothing happens and nothing throws', async () => {
  globalThis.window = {};
  const { playPersonRequestRing } = await import('../../components/leads/personRequestRing.ts');
  assert.doesNotThrow(() => playPersonRequestRing());
});
