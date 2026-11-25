// tests/utils/videoPoster.test.mjs
// Deepak, 25 Nov 2026: an iPhone moment video showed a grey box on the timeline and a broken image in the Media panel.
// The web API stores a poster next to each moment video ("<video key>.poster.jpg", MomentVideoTrim::posterKey);
// Studio derives the same URL (none → the first-frame fallback).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isVideoSrc, videoPosterUrl, videoFrameSrc } from '../../utils/videoPoster.ts';
import { uploadedMomentVideoFrom } from '../../utils/momentVideo.ts';

test('the poster sits next to the video, the same key the web API writes', () => {
  assert.equal(videoPosterUrl('https://b.s3.us-east-2.amazonaws.com/vendor-portal/memories/9/IMG_9372_1_abc.mp4'), 'https://b.s3.us-east-2.amazonaws.com/vendor-portal/memories/9/IMG_9372_1_abc.poster.jpg');
  assert.equal(videoPosterUrl('https://b.s3.amazonaws.com/x/1700_abc.MOV?X-Amz=1#t=0.1'), 'https://b.s3.amazonaws.com/x/1700_abc.poster.jpg');
  assert.equal(videoPosterUrl('/cd-vid/tour.webm'), '/cd-vid/tour.poster.jpg');
});

test('no poster for photos, local picks or non-URLs', () => {
  assert.equal(videoPosterUrl('https://b/x/photo.jpg'), null);
  assert.equal(videoPosterUrl('blob:http://localhost/abc'), null);
  assert.equal(videoPosterUrl('data:video/mp4;base64,AAAA'), null);
  assert.equal(videoPosterUrl(''), null);
  assert.equal(videoPosterUrl(null), null);
  assert.equal(videoPosterUrl('clip.mp4'), null);
});

test('video URLs are recognised by their path, query ignored', () => {
  assert.equal(isVideoSrc('https://b/x/a.mp4?sig=1'), true);
  assert.equal(isVideoSrc('https://b/x/a.MOV'), true);
  assert.equal(isVideoSrc('https://b/x/a.jpg'), false);
  assert.equal(isVideoSrc('https://b/x/mp4-guide.png'), false);
});

test('the first-frame fallback src', () => {
  assert.equal(videoFrameSrc('https://b/x/a.mp4'), 'https://b/x/a.mp4#t=0.1');
  assert.equal(videoFrameSrc('blob:http://l/abc'), 'blob:http://l/abc');
});

test('upload-video’s thumbnailUrl is kept with the uploaded video', () => {
  assert.deepEqual(uploadedMomentVideoFrom({ fileUrl: 'https://s3/a.mp4', compressedSizeMB: 2, thumbnailUrl: 'https://s3/a.poster.jpg' }), { fileUrl: 'https://s3/a.mp4', sizeMB: 2, thumbnailUrl: 'https://s3/a.poster.jpg' });
  assert.deepEqual(uploadedMomentVideoFrom({ fileUrl: 'https://s3/a.mp4', compressedSizeMB: 2, thumbnailUrl: null }), { fileUrl: 'https://s3/a.mp4', sizeMB: 2 });
});
