// Add a Moment's uploads (Deepak, 25 Nov 2026): the picker takes photos AND videos. A photo goes exactly as before
// (upload-image-with-metadata, EXIF orientation); a video goes the way "+" → Video sends it (P5): read into memory first
// (a Mac Photos pick is written by macOS at pick time), then memories/upload-video with purpose=moment — the web API keeps
// its first 30 seconds. Never refused for its length.

import { ensureInMemory, isVideoFile } from './uploadFiles.ts';
import type { UploadedMomentVideo } from './momentVideo.ts';

/** A picked file goes up as a photo or as a moment video. */
export function momentUploadKind(file: { name: string; type: string }): 'photo' | 'video' {
  return isVideoFile(file) ? 'video' : 'photo';
}

export type MomentUpload<P> =
  | { kind: 'photo'; file: File; photo: P }
  | { kind: 'video'; file: File; video: UploadedMomentVideo };

/**
 * Upload one picked file for a moment. `photo` is today's photo upload (unchanged); `video` is uploadMomentVideo.
 * The video is first copied into memory (`inMemory`, ensureInMemory by default); the copy is what comes back as `file`.
 */
export async function uploadMomentFile<P>(file: File, handlers: {
  photo(file: File): Promise<P>;
  video(file: File): Promise<UploadedMomentVideo>;
  inMemory?(file: File): Promise<File>;
}): Promise<MomentUpload<P>> {
  if (momentUploadKind(file) === 'video') {
    const copy = await (handlers.inMemory ?? ensureInMemory)(file);
    const video = await handlers.video(copy);
    return { kind: 'video', file: copy, video };
  }
  return { kind: 'photo', file, photo: await handlers.photo(file) };
}

/** "Photo failed to upload: …" / "Video failed to upload: …" (Add all's message for a failed file). */
export function momentUploadFailedMessage(file: { name: string; type: string } | undefined, reason: string): string {
  const what = file && momentUploadKind(file) === 'video' ? 'Video' : 'Photo';
  return `${what} failed to upload: ${reason}. Please remove it and try again.`;
}
