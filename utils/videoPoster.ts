// Moment video posters (Deepak, 25 Nov 2026: an iPhone .MOV moment showed a grey box on the timeline until played,
// and a broken image in the Media panel). The web API now stores a JPG of the frame at ~0.5 s next to every moment
// video it uploads, at "<video key>.poster.jpg" (MomentVideoTrim::posterKey) — no column, so Studio derives the URL
// here. Videos uploaded before that (and any whose poster couldn't be made) have none: the thumbnail then falls back to
// drawing the video's first frame, as before.

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i;

function stripQuery(src: string): string {
  return src.replace(/[?#].*$/, '');
}

/** A stored video by its URL (an http(s) or site URL whose path ends in a video extension). */
export function isVideoSrc(src: string | null | undefined): boolean {
  if (!src || typeof src !== 'string') return false;
  if (/^(blob:|data:)/i.test(src)) return false;
  return VIDEO_EXT.test(stripQuery(src));
}

/** The poster the web API stores next to a moment video, or null for anything that isn't a stored video URL. */
export function videoPosterUrl(src: string | null | undefined): string | null {
  if (!isVideoSrc(src)) return null;
  const s = String(src);
  if (!/^(https?:\/\/|\/)/i.test(s)) return null;
  return stripQuery(s).replace(/\.[A-Za-z0-9]{1,5}$/, '') + '.poster.jpg';
}

/** The `src` that makes a browser draw a video's first frame (the fallback when there is no poster). */
export function videoFrameSrc(src: string): string {
  return /#t=/.test(src) || /^(blob:|data:)/i.test(src) ? src : `${src}#t=0.1`;
}
