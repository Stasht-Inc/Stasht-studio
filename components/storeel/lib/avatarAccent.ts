// The Continue button's colour: the avatar's main colour, read from the picture. Pure helpers are exported so they can
// be tested; `avatarAccent` does the image work and resolves to null when the picture is missing or can't be read
// (for example, when the host blocks cross-origin reads), so the caller falls back to the brand colour.

export const BRAND_ACCENT = '#6C60FF';

type Rgb = [number, number, number];

/** Most common colour among the pixels that are neither near-white, near-black nor grey, as #rrggbb, or null. */
export function dominantColor(pixels: ArrayLike<number>): string | null {
  const counts = new Map<number, number>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    if (a < 200) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    // Skip greys (little saturation) and the very dark or very light ends, which say nothing about the brand.
    if (max - min < 40 || max < 60 || min > 215) continue;
    // Quantise to 32 levels per channel so near-identical pixels count together.
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = -1;
  let bestCount = 0;
  for (const [key, count] of counts) {
    if (count > bestCount) { best = key; bestCount = count; }
  }
  if (best < 0) return null;
  const toRgb = (level: number): number => (level << 3) + 4;
  const rgb: Rgb = [toRgb((best >> 10) & 31), toRgb((best >> 5) & 31), toRgb(best & 31)];
  return '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('');
}

/** Whether a #rrggbb colour is light enough that white text on it would be hard to read (relative luminance > 0.55). */
export function isLightColor(hex: string): boolean {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return luminance > 0.55;
}

/**
 * A URL for the colour read that the browser has not cached without CORS. S3 answers a 'cors=' query with 403, so the key is 'colour'. The avatar is first loaded as a plain <img>,
 * which caches it without the CORS header; reusing that copy for the read fails. A query of its own gives a fresh
 * request that asks for CORS.
 */
export function corsReadUrl(url: string): string {
  return url + (url.includes('?') ? '&' : '?') + 'colour=1';
}

/** The avatar's main colour, or null when it can't be read. */
export function avatarAccent(url: string | null | undefined): Promise<string | null> {
  if (!url || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        resolve(dominantColor(ctx.getImageData(0, 0, size, size).data));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = corsReadUrl(url);
  });
}
