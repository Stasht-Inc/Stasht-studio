// Chris, 26 Nov 2026: the visitor's "Add Media" bar is hidden on the cover and appears once the page is scrolled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { addMediaBarRevealed } = await import('../../utils/addMediaBarReveal.ts');

const phone = { viewportWidth: 390, viewportHeight: 844 };

test('hidden while the cover fills the phone screen (page not scrolled)', () => {
  assert.equal(addMediaBarRevealed({ ...phone, coverBottom: 844 * 0.78 }), false);
});

test('appears once the cover is scrolled up', () => {
  assert.equal(addMediaBarRevealed({ ...phone, coverBottom: 844 * 0.6 }), true);
  assert.equal(addMediaBarRevealed({ ...phone, coverBottom: -200 }), true);
});

test('a small scroll still keeps it hidden', () => {
  assert.equal(addMediaBarRevealed({ ...phone, coverBottom: 844 * 0.7 }), false);
});

test('no cover measured yet on a phone: hidden', () => {
  assert.equal(addMediaBarRevealed({ ...phone, coverBottom: null }), false);
});

test('desktop layout: always shown', () => {
  assert.equal(addMediaBarRevealed({ viewportWidth: 1280, viewportHeight: 800, coverBottom: null }), true);
  assert.equal(addMediaBarRevealed({ viewportWidth: 1024, viewportHeight: 800, coverBottom: 800 }), true);
});

test('a page too short to scroll past the cover: shown at its end', () => {
  assert.equal(addMediaBarRevealed({ ...phone, coverBottom: 844 * 0.7, atPageEnd: true }), true);
});
