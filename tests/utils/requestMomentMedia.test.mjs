// tests/utils/requestMomentMedia.test.mjs
// Chris, 26 Nov 2026 (point 8): a visitor's Request a Moment takes a photo OR a video (taken or picked); a video goes to
// the public route POST /public/upload-moment-video. The form says "reviewed" only when the campaign moderates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestMomentAcceptFor, requestMomentFileKind, requestMomentIntro, requestMomentNotifyLine, campaignModerated, RM_TYPE_ERROR } from '../../utils/requestMomentMedia.ts';
import { PUBLIC_MOMENT_VIDEO_PATH } from '../../utils/momentVideo.ts';

test('photos as before, and now MP4 / MOV / WebM / M4V videos; anything else refused', () => {
  for (const n of ['a.jpg', 'B.JPEG', 'c.png', 'IMG_1.HEIC']) assert.equal(requestMomentFileKind({ name: n, type: '' }), 'photo', n);
  for (const n of ['clip.mp4', 'IMG_2.MOV', 'rec.webm', 'x.m4v']) assert.equal(requestMomentFileKind({ name: n, type: '' }), 'video', n);
  for (const n of ['a.gif', 'b.pdf', 'c.avi', 'd.mkv']) assert.equal(requestMomentFileKind({ name: n, type: '' }), null, n);
  // No extension (some phone pickers): by type.
  assert.equal(requestMomentFileKind({ name: 'capture', type: 'video/quicktime' }), 'video');
  assert.equal(requestMomentFileKind({ name: 'capture', type: 'image/jpeg' }), 'photo');
  assert.equal(requestMomentFileKind({ name: 'capture', type: 'application/pdf' }), null);
  assert.equal(requestMomentFileKind(null), null);
  assert.match(RM_TYPE_ERROR, /photo.*video/);
});

test('the picker: photos and videos, no capture; iPhone gets image/*,video/* (Take Photo or Video)', () => {
  const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' };
  assert.equal(requestMomentAcceptFor(iphone), 'image/*,video/*');
  const desk = requestMomentAcceptFor({ userAgent: 'Mozilla/5.0 (Linux; Android 14)' });
  for (const t of ['image/jpeg', 'image/png', 'image/heic', 'video/mp4', 'video/quicktime', 'video/webm', '.mov', '.mp4']) assert.ok(desk.split(',').includes(t), t);
  assert.equal(PUBLIC_MOMENT_VIDEO_PATH, '/public/upload-moment-video');
});

test('"reviewed" only when the campaign moderates (missing = off)', () => {
  assert.match(requestMomentIntro(true), /reviewed/);
  assert.doesNotMatch(requestMomentIntro(false), /review/);
  assert.match(requestMomentIntro(false), /photo or video/);
  assert.match(requestMomentNotifyLine(true), /reviewed/);
  assert.doesNotMatch(requestMomentNotifyLine(false), /review/);
  assert.equal(campaignModerated({ moderation_enabled: true }), true);
  assert.equal(campaignModerated({ moderation_enabled: 1 }), true);
  assert.equal(campaignModerated({ moderation_enabled: false }), false);
  assert.equal(campaignModerated({ moderation_enabled: null }), false);
  assert.equal(campaignModerated({}), false);
  assert.equal(campaignModerated(null), false);
  // c26: the API's guest_moments_reviewed wins (a non-business owner with Moderation on is never reviewed)
  assert.equal(campaignModerated({ moderation_enabled: 1, guest_moments_reviewed: false }), false);
  assert.equal(campaignModerated({ moderation_enabled: 0, guest_moments_reviewed: true }), true);
});
