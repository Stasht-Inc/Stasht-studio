// Front Desk "Your widgets" order (Chris, "Stasht plan to 3 January"): live widgets first, most
// recently seen on a site at the top, then paused, then drafts. A widget never seen on a site
// falls back to its created date; within a group, newer first.
// Pure, so it's unit-tested (tests/utils/widgetListOrder.test.mjs).

export interface OrderableWidget {
  status: string;
  created_at?: string | null;
  installs?: { last_seen_at: string | null }[] | null;
}

const STATUS_RANK: Record<string, number> = { live: 0, paused: 1, draft: 2 };

const time = (iso: string | null | undefined): number => {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};

/** When the widget was last active: its latest install sighting, else when it was created. */
export function widgetActivityTime(w: OrderableWidget): number {
  let latest = 0;
  for (const i of w.installs || []) latest = Math.max(latest, time(i?.last_seen_at));
  return latest || time(w.created_at);
}

/** A sorted copy: live, then paused, then draft (unknown statuses last); most recently active first. */
export function orderWidgets<T extends OrderableWidget>(widgets: readonly T[]): T[] {
  const rank = (w: T) => STATUS_RANK[w.status] ?? 3;
  return widgets
    .map((w, i) => ({ w, i }))
    .sort((a, b) =>
      rank(a.w) - rank(b.w)
      || widgetActivityTime(b.w) - widgetActivityTime(a.w)
      || time(b.w.created_at) - time(a.w.created_at)
      || a.i - b.i)
    .map(({ w }) => w);
}
