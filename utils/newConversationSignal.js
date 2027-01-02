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

/** "(n) base" when count > 0, otherwise base; any existing "(n) " prefix is replaced, never stacked. */
export function titleWithCount(baseTitle, count) {
  const base = String(baseTitle ?? '').replace(/^\(\d+\) /, '');
  return count > 0 ? '(' + count + ') ' + base : base;
}
