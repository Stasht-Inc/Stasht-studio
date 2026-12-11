// utils/offHours.ts — "Business hours only" (Chris 10 Dec 2026). The presence heartbeat tells Studio when the
// account is outside its business hours (POST /presence/heartbeat → off_hours, back_at); the top bar shows an
// "Off hours" pill from this tiny store, so the pill needs no requests of its own.

export interface OffHoursState {
  offHours: boolean;
  backAt: string | null; // e.g. "7:00 AM EST today"; null when unknown
}

export const NOT_OFF_HOURS: OffHoursState = { offHours: false, backAt: null };

/**
 * Reads a heartbeat response. Accepts the raw body or apiRequest's {success, data: body} wrapper.
 * Old servers omit off_hours: that is "not off hours". Never throws.
 */
export function offHoursFromHeartbeat(response: unknown): OffHoursState {
  if (!response || typeof response !== 'object') return NOT_OFF_HOURS;
  let body = response as Record<string, unknown>;
  if (!('off_hours' in body) && body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
    body = body.data as Record<string, unknown>;
  }
  if (body.off_hours !== true) return NOT_OFF_HOURS;
  const backAt = typeof body.back_at === 'string' && body.back_at.trim() !== '' ? body.back_at.trim() : null;
  return { offHours: true, backAt };
}

/** The pill's title / aria-label. */
export function offHoursTitle(backAt: string | null): string {
  return backAt ? `Off hours — back at ${backAt}` : 'Off hours';
}

let state: OffHoursState = NOT_OFF_HOURS;
const listeners = new Set<() => void>();

export function getOffHours(): OffHoursState {
  return state;
}

export function setOffHours(next: OffHoursState): void {
  if (next.offHours === state.offHours && next.backAt === state.backAt) return;
  state = next;
  listeners.forEach((l) => l());
}

export function subscribeOffHours(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
