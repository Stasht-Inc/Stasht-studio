// tests/utils/socialShare.test.mjs — N3 (Deepak 25 Nov 2026): the live QR link's social share options.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHARE_TARGETS, shareText, shareUrl } from '../../utils/socialShare.ts';

const URL_ = 'https://studio.stasht.com/published-memory/picnic?qr=LAB3XK9PQZ';

test('five networks, short labels', () => {
  assert.deepEqual(SHARE_TARGETS.map((t) => t.label), ['Facebook', 'X', 'LinkedIn', 'WhatsApp', 'Email']);
});

test('each link carries the live URL, encoded', () => {
  for (const { target } of SHARE_TARGETS) {
    const s = shareUrl(target, URL_, 'Summer Picnic');
    assert.ok(s.includes(encodeURIComponent(URL_)), `${target}: ${s}`);
  }
  assert.ok(shareUrl('facebook', URL_).startsWith('https://www.facebook.com/sharer/sharer.php?u='));
  assert.ok(shareUrl('whatsapp', URL_, 'Summer Picnic').startsWith('https://wa.me/?text=Summer%20Picnic'));
  assert.ok(shareUrl('email', URL_, 'Summer Picnic').startsWith('mailto:?subject=Summer%20Picnic'));
});

test('message text', () => {
  assert.equal(shareText('  Summer Picnic '), 'Summer Picnic — add your moments');
  assert.equal(shareText(''), 'Add your moments');
});
