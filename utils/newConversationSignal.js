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

// One ring per alert, not per open Studio tab (review, 2 Jan 2027): tabs share localStorage. A tab claims the alert ids by
// writing its own random token for them, waits a moment and reads them back: only the tab whose token is still there
// rings, so two tabs polling at the same moment can't both ring (the last write wins, and both read the same result).
export const RUNG_ALERTS_KEY = 'stasht_rung_person_alerts';
const RUNG_KEEP_MS = 24 * 60 * 60 * 1000;
export const CLAIM_SETTLE_MS = 250;

/** A random token for this tab (one per page load). */
export const TAB_TOKEN = Math.random().toString(36).slice(2) + Date.now().toString(36);

function readRung(storage, now) {
  let rung = {};
  try {
    const parsed = JSON.parse(storage.getItem(RUNG_ALERTS_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) rung = parsed;
  } catch { rung = {}; }
  for (const [id, v] of Object.entries(rung)) {
    if (!(v && typeof v === 'object' && typeof v.at === 'number' && now - v.at < RUNG_KEEP_MS)) delete rung[id];
  }
  return rung;
}

/**
 * Resolves true when this tab should ring for ids, false when another tab has (or is about to). storage: a Storage or
 * null (blocked storage: every tab rings, as before). options: { token, now, settleMs, sleep } for tests.
 */
export async function claimRing(storage, ids, options = {}) {
  if (!Array.isArray(ids) || ids.length === 0) return false;
  if (!storage) return true;
  const token = options.token || TAB_TOKEN;
  const now = options.now ?? Date.now();
  const sleep = options.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const keys = ids.map(String);
  const rung = readRung(storage, now);
  if (keys.some((id) => rung[id] !== undefined && rung[id].by !== token)) return false;
  for (const id of keys) rung[id] = { by: token, at: now };
  try { storage.setItem(RUNG_ALERTS_KEY, JSON.stringify(rung)); } catch { return true; }
  await sleep(options.settleMs ?? CLAIM_SETTLE_MS);
  const after = readRung(storage, now);
  return keys.every((id) => after[id] && after[id].by === token);
}

/** "(n) base" when count > 0, otherwise base; any existing "(n) " prefix is replaced, never stacked. */
export function titleWithCount(baseTitle, count) {
  const base = String(baseTitle ?? '').replace(/^\(\d+\) /, '');
  return count > 0 ? '(' + count + ') ' + base : base;
}
