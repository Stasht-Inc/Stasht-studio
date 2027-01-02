// A new chat or lead alert while Studio is open (no-form conversations, 30 Dec 2026): play a short sound once and show a
// count in the browser tab title, e.g. "(1) Stasht Studio". Pure: the caller keeps the seen ids and sets document.title.

// A visitor asked for a person while someone was online (Chris, 2 Jan 2027): its own bell type, and a ring instead of
// the two-beep (alertSoundFor).
export const PERSON_REQUEST_TYPE = 'lead_person_request';

export const LEAD_ALERT_TYPES = ['lead_unassigned', 'lead_message', 'lead_reply', 'lead_assigned', PERSON_REQUEST_TYPE];

const isUnread = (n) => n.is_read === false || n.is_read === 0 || n.is_read === undefined || n.is_read === null;

/** True for an unread notification of one of the lead alert types. */
export function isUnreadLeadAlert(n) {
  return !!n && typeof n === 'object' && LEAD_ALERT_TYPES.includes(n.type) && isUnread(n);
}

/** Ids (as strings) of unread lead-type notifications that are not in prevIds. */
export function newLeadAlertIds(prevIds, notifications) {
  if (!Array.isArray(notifications)) return [];
  const seen = prevIds instanceof Set ? prevIds : new Set();
  const out = [];
  for (const n of notifications) {
    if (!isUnreadLeadAlert(n) || n.id === undefined || n.id === null) continue;
    const id = String(n.id);
    if (!seen.has(id)) out.push(id);
  }
  return out;
}

/**
 * Which sound a poll plays for its new lead alerts: 'ring' when one of them is a person request (it rings once, whatever
 * else came in), 'chime' for any other new lead alert, null when nothing is new.
 */
export function alertSoundFor(prevIds, notifications) {
  const ids = new Set(newLeadAlertIds(prevIds, notifications));
  if (ids.size === 0) return null;
  const person = notifications.some((n) => n && n.type === PERSON_REQUEST_TYPE && ids.has(String(n.id)));
  return person ? 'ring' : 'chime';
}

/** Ids (as strings) of the new (unseen, unread) person-request alerts in this poll. */
export function newPersonAlertIds(prevIds, notifications) {
  const ids = new Set(newLeadAlertIds(prevIds, notifications));
  if (ids.size === 0 || !Array.isArray(notifications)) return [];
  return notifications.filter((n) => n && n.type === PERSON_REQUEST_TYPE && ids.has(String(n.id))).map((n) => String(n.id));
}

// One ring per alert, not per open Studio tab (review, 2 Jan 2027): the tab that rings first records the alert ids in
// localStorage (shared by every tab of this browser); another tab's poll finds them there and stays quiet.
export const RUNG_ALERTS_KEY = 'stasht_rung_person_alerts';
const RUNG_KEEP_MS = 24 * 60 * 60 * 1000;

/**
 * True when this tab should ring for ids (none of them rung by another tab yet), recording them as rung. storage: a
 * Storage (localStorage) or null; without one (blocked storage) every tab rings, as before. Entries older than a day
 * are dropped.
 */
export function claimRing(storage, ids, now = Date.now()) {
  if (!Array.isArray(ids) || ids.length === 0) return false;
  if (!storage) return true;
  let rung = {};
  try {
    const parsed = JSON.parse(storage.getItem(RUNG_ALERTS_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rung = parsed;
  } catch { rung = {}; }
  for (const [id, at] of Object.entries(rung)) if (!(typeof at === 'number' && now - at < RUNG_KEEP_MS)) delete rung[id];
  if (ids.some((id) => rung[String(id)] !== undefined)) return false;
  for (const id of ids) rung[String(id)] = now;
  try { storage.setItem(RUNG_ALERTS_KEY, JSON.stringify(rung)); } catch { /* blocked: ring anyway */ }
  return true;
}

/** "(n) base" when count > 0, otherwise base; any existing "(n) " prefix is replaced, never stacked. */
export function titleWithCount(baseTitle, count) {
  const base = String(baseTitle ?? '').replace(/^\(\d+\) /, '');
  return count > 0 ? '(' + count + ') ' + base : base;
}
