// Desktop alerts are offered until someone turns them on (no-form conversations, 30 Dec 2026). "Not now" on the Leads bar
// or the bell toast hides the offer for a while (7 days by default), per user per browser. Pure: the caller passes the
// storage (localStorage) and the time. Blocked storage or rubbish in it never throws and never counts as snoozed.
// The old one-time key (stasht_desktop_alerts_asked_<id>) is deliberately not read: anyone who said "Not now" to the old
// toast gets the offer again.

const DAY_MS = 24 * 60 * 60 * 1000;

export function snoozeKey(userId) {
  return `stasht_desktop_alerts_snooze_${userId}`;
}

function hasUser(userId) {
  return userId !== null && userId !== undefined && String(userId) !== '';
}

export function isSnoozed(storage, userId, now) {
  if (!storage || !hasUser(userId)) return false;
  try {
    const raw = storage.getItem(snoozeKey(userId));
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const until = parsed && typeof parsed === 'object' ? parsed.until : null;
    return typeof until === 'number' && Number.isFinite(until) && Number(now) < until;
  } catch {
    return false;
  }
}

// Returns the time the snooze ends (ms), or null when there is no user.
export function snooze(storage, userId, now, days = 7) {
  if (!hasUser(userId)) return null;
  const until = Number(now) + days * DAY_MS;
  try {
    storage?.setItem(snoozeKey(userId), JSON.stringify({ until }));
  } catch {
    // private mode / blocked storage: the caller hides the offer for this visit
  }
  return until;
}
