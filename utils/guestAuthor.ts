// A moment a visitor added from the public page ("Add a moment", not signed in) is saved under the campaign OWNER's
// account with the visitor's typed name in `uploaded_name` (web API submitGuestPhoto — the only place that sets it).
// Deepak, 25 Nov 2026: "I added the moment as a not logged in user with a name DD but it shows the main account" —
// those moments show the visitor's name (and their initials, never the owner's photo).

/** The visitor's name on a guest moment, or null for everyone else's. */
export function guestName(post: unknown): string | null {
  const v = (post as { uploaded_name?: unknown } | null)?.uploaded_name;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** The public page's posts with a guest moment's `user` standing for the visitor (name only, no photo). */
export function withGuestAuthors<T>(posts: T): T {
  if (!Array.isArray(posts)) return posts;
  return posts.map((p: any) => {
    const name = guestName(p);
    return name ? { ...p, user: { name, profile_image: null, profile_color: null }, guest: true } : p;
  }) as unknown as T;
}

/** The submit answer: true when the moment went straight onto the campaign (moderation off). */
export function guestMomentLive(body: unknown): boolean {
  const a = (body as { data?: { admin_approval?: unknown } } | null)?.data?.admin_approval;
  return a === 1 || a === '1' || a === true;
}
