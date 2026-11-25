// tests/utils/momentUpload.test.mjs
// Deepak, 25 Nov 2026: Add a Moment's picker greyed out videos (accept=photos only) and sent every file as a photo.
// Now it takes photos AND videos: a photo goes exactly as before, a video goes the way "+" → Video sends it
// (read into memory, then memories/upload-video purpose=moment — the web API keeps its first 30 s).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { momentUploadKind, uploadMomentFile, momentUploadFailedMessage } from '../../utils/momentUpload.ts';
import { mediaAcceptFor, imageAcceptFor } from '../../utils/uploadFiles.ts';
import { momentVideoNote } from '../../utils/momentVideo.ts';

const file = (name, type, bytes = 'x') => new File([bytes], name, { type });

test('videos are videos, photos are photos (by type, or by extension when there is no type)', () => {
  assert.equal(momentUploadKind(file('clip.mp4', 'video/mp4')), 'video');
  assert.equal(momentUploadKind(file('IMG_1.MOV', 'video/quicktime')), 'video');
  assert.equal(momentUploadKind(file('rec.webm', '')), 'video');
  assert.equal(momentUploadKind(file('a.mov', 'application/octet-stream')), 'video');
  assert.equal(momentUploadKind(file('a.jpg', 'image/jpeg')), 'photo');
  assert.equal(momentUploadKind(file('IMG_2.HEIC', '')), 'photo');
  assert.equal(momentUploadKind(file('a.png', 'image/png')), 'photo');
});

test('a photo goes through the photo upload only, untouched', async () => {
  const calls = [];
  const photo = file('a.jpg', 'image/jpeg');
  const res = await uploadMomentFile(photo, {
    photo: async (f) => { calls.push(['photo', f]); return { success: true, data: { fileUrl: 'https://s3/a.jpg' } }; },
    video: async () => { calls.push(['video']); throw new Error('no'); },
    inMemory: async () => { calls.push(['inMemory']); throw new Error('no'); },
  });
  assert.equal(res.kind, 'photo');
  assert.equal(res.file, photo);
  assert.deepEqual(res.photo, { success: true, data: { fileUrl: 'https://s3/a.jpg' } });
  assert.deepEqual(calls.map((c) => c[0]), ['photo']);
  assert.equal(calls[0][1], photo);
});

test('a video is read into memory first, then sent as a moment video (never through the photo upload)', async () => {
  const calls = [];
  const picked = file('clip.mov', 'video/quicktime', 'video-bytes');
  const copy = file('clip.mov', 'video/quicktime', 'video-bytes');
  const res = await uploadMomentFile(picked, {
    photo: async () => { calls.push('photo'); return null; },
    inMemory: async (f) => { calls.push('inMemory'); assert.equal(f, picked); return copy; },
    video: async (f) => { calls.push('video'); assert.equal(f, copy); return { fileUrl: 'https://s3/clip.mp4', sizeMB: 1.2 }; },
  });
  assert.deepEqual(calls, ['inMemory', 'video']);
  assert.equal(res.kind, 'video');
  assert.equal(res.file, copy);
  assert.deepEqual(res.video, { fileUrl: 'https://s3/clip.mp4', sizeMB: 1.2 });
});

test('a mixed pick keeps its order and sends each file its own way', async () => {
  const picks = [file('1.jpg', 'image/jpeg'), file('2.mp4', 'video/mp4'), file('3.png', 'image/png')];
  const handlers = {
    photo: async (f) => ({ url: `photo:${f.name}` }),
    video: async (f) => ({ fileUrl: `video:${f.name}`, sizeMB: 0 }),
    inMemory: async (f) => f,
  };
  const out = [];
  for (const f of picks) out.push(await uploadMomentFile(f, handlers));
  assert.deepEqual(out.map((r) => r.kind), ['photo', 'video', 'photo']);
  assert.deepEqual(out.map((r) => (r.kind === 'video' ? r.video.fileUrl : r.photo.url)), ['photo:1.jpg', 'video:2.mp4', 'photo:3.png']);
});

test('a failed video upload rejects (the modal marks it failed)', async () => {
  await assert.rejects(uploadMomentFile(file('c.mp4', 'video/mp4'), {
    photo: async () => null, inMemory: async (f) => f, video: async () => { throw new Error("The video couldn't be uploaded. Please try again."); },
  }), /couldn't be uploaded/);
});

test("Add all's failure message says video for a video", () => {
  assert.equal(momentUploadFailedMessage(file('c.mp4', 'video/mp4'), 'Upload failed'), 'Video failed to upload: Upload failed. Please remove it and try again.');
  assert.equal(momentUploadFailedMessage(file('a.jpg', 'image/jpeg'), 'Upload failed'), 'Photo failed to upload: Upload failed. Please remove it and try again.');
});

test("Add a Moment's picker accept includes videos on computers and iPhones (photos stay offered)", () => {
  const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 };
  const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 };
  const desk = mediaAcceptFor(mac);
  assert.ok(desk.startsWith(imageAcceptFor(mac)));
  for (const t of ['video/*', 'video/quicktime', '.mov', '.mp4', '.heic']) assert.ok(desk.includes(t), t);
  assert.equal(mediaAcceptFor(iphone), 'image/*,video/*');
});

test('the 30-second note (P5) shows for a long video only', () => {
  assert.equal(momentVideoNote(40), 'Only the first 30 seconds will be used.');
  assert.equal(momentVideoNote(20), null);
  assert.equal(momentVideoNote(null), null);
});
