// Chris, 26 Nov 2026 (visitor campaign page on a phone): "Hide add media on cover, add on scroll so it appears when u
// scroll". The phone layout's cover is 78vh tall; the visitor's "Add Media" bar stays out of the way while the cover
// fills the screen and slides up once it has been scrolled about a quarter of the way off (its bottom edge at or above
// 60% of the screen), or once the page is scrolled to its end (a page too short to scroll that far still gets the
// bar). The desktop layout (lg, 1024px and up) has no such cover: the bar always shows there.
// Pure, so `node --test` loads it.

export const ADD_MEDIA_BAR_DESKTOP_MIN = 1024;
export const ADD_MEDIA_BAR_REVEAL_AT = 0.6;

export function addMediaBarRevealed({ viewportWidth, viewportHeight, coverBottom, atPageEnd = false }: {
  viewportWidth: number;
  viewportHeight: number;
  /** The page is scrolled to its end (or can't scroll). */
  atPageEnd?: boolean;
  /** The phone cover's bottom edge from the top of the screen (getBoundingClientRect().bottom); null: no cover shown. */
  coverBottom: number | null;
}): boolean {
  if (viewportWidth >= ADD_MEDIA_BAR_DESKTOP_MIN) return true;
  if (coverBottom === null) return false;
  if (atPageEnd) return true;
  return coverBottom <= viewportHeight * ADD_MEDIA_BAR_REVEAL_AT;
}
