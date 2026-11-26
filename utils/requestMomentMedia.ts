// Request a Moment (components/RequestMomentModal.tsx): what a visitor may send. Pure, so `node --test` loads it.
//
// Chris, 26 Nov 2026 (point 8): "when u request a moment, you should also be able to add and take either a video or a
// photo". A photo as before (JPG, JPEG, PNG, HEIC); now also a video (MP4, MOV, WebM, M4V), uploaded to the web API's
// POST /public/upload-moment-video (its first 30 seconds kept, a poster stored next to it) and sent with submit-photo
// as image_url, like an owner's video moment.
//
// The picker has no `capture`, so on a phone it offers the camera (take a photo OR record a video) and the library.
// On an iPhone/iPad it stays image/*,video/* (iOS then hands over a JPEG for a HEIC, and offers "Take Photo or Video").

import { isIosDevice } from './uploadFiles.ts';

export const RM_PHOTO_EXT = ['jpg', 'jpeg', 'png', 'heic'] as const;
export const RM_VIDEO_EXT = ['mp4', 'mov', 'webm', 'm4v'] as const;

const DESKTOP_ACCEPT = '.jpg,.jpeg,.png,.heic,image/jpeg,image/png,image/heic,.mp4,.mov,.webm,.m4v,video/mp4,video/quicktime,video/webm,video/x-m4v';

export function requestMomentAcceptFor(device?: { userAgent?: string; platform?: string; maxTouchPoints?: number }): string {
  return isIosDevice(device) ? 'image/*,video/*' : DESKTOP_ACCEPT;
}

export const RM_TYPE_ERROR = 'Please choose a JPG, PNG or HEIC photo, or an MP4, MOV or WebM video.';

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** 'photo' / 'video' for a file the form takes (by extension, then by type when it has none), else null. */
export function requestMomentFileKind(file: { name: string; type?: string } | null | undefined): 'photo' | 'video' | null {
  if (!file) return null;
  const ext = extensionOf(file.name || '');
  if ((RM_PHOTO_EXT as readonly string[]).includes(ext)) return 'photo';
  if ((RM_VIDEO_EXT as readonly string[]).includes(ext)) return 'video';
  if (ext) return null;
  const type = (file.type || '').toLowerCase();
  if (['image/jpeg', 'image/png', 'image/heic'].includes(type)) return 'photo';
  if (['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v'].includes(type)) return 'video';
  return null;
}

/** The intro line: it says the moment is reviewed only when the campaign moderates (Chris/Deepak 13 Nov: off by default). */
export function requestMomentIntro(moderated: boolean): string {
  return moderated
    ? 'Share your experience by uploading a photo or video and adding a caption. Your submission will be reviewed before it appears in the campaign.'
    : 'Share your experience by uploading a photo or video and adding a caption.';
}

/** The "Get notified" line, the same rule. */
export function requestMomentNotifyLine(moderated: boolean): string {
  return moderated
    ? "Leave your email or mobile and we'll let you know once your moment has been reviewed and added to the campaign."
    : "Leave your email or mobile and we'll let you know about your moment.";
}

/** The public page knows the campaign's own Moderation setting (memories.moderation_enabled; missing = off). */
export function campaignModerated(memory: unknown): boolean {
  // c26: the web API's answer when it gives one (Moderation applies only to a business owner's campaign, and is on).
  const reviewed = (memory as { guest_moments_reviewed?: unknown } | null)?.guest_moments_reviewed;
  if (typeof reviewed === 'boolean') return reviewed;
  const v = (memory as { moderation_enabled?: unknown } | null)?.moderation_enabled;
  return v === true || v === 1 || v === '1';
}
