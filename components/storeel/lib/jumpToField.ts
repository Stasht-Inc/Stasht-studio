// Chris 29 Nov 2026 (point 2): "*To send now: Choose who gets this Storeel" at the bottom "should take you to the label
// that holds the error … Auto scroll to where the issue is!" Pressing Save / Send while a reason stops it (or the red
// line itself) brings that field into view, puts the focus in it and flashes it briefly — the newsletter composer's
// HTML-box jump (newsletters/lib/htmlMode jumpToHtmlBox: centred, smooth unless reduced motion, 1.6 s ring), with the
// ring drawn by `[data-st-flash]` in styles/globals.css so any field can wear it.

export const FLASH_ATTR = 'data-st-flash';
export const FLASH_MS = 1600;

const timers = new WeakMap<HTMLElement, number>();

function flash(el: HTMLElement) {
  const old = timers.get(el);
  if (old) window.clearTimeout(old);
  el.setAttribute(FLASH_ATTR, '');
  timers.set(el, window.setTimeout(() => { el.removeAttribute(FLASH_ATTR); timers.delete(el); }, FLASH_MS));
}

/**
 * Scrolls `scroll` (else the first flashed element, else `focus`) to the middle, focuses `focus` without scrolling
 * again, and flashes each of `flash`. False when there is nothing to go to.
 */
export function jumpToField({ focus = null, flash: flashed = [], scroll = null }: {
  focus?: HTMLElement | null;
  flash?: Array<HTMLElement | null | undefined>;
  scroll?: HTMLElement | null;
}): boolean {
  if (typeof document === 'undefined') return false;
  const rings = flashed.filter((el): el is HTMLElement => Boolean(el));
  const target = scroll ?? rings[0] ?? focus;
  if (!target) return false;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  focus?.focus({ preventScroll: true });
  rings.forEach(flash);
  return true;
}

/** The element itself when it is shown (not display:none / hidden), else null. */
export function shown<T extends HTMLElement>(el: T | null | undefined): T | null {
  if (!el) return null;
  return el.getClientRects().length > 0 ? el : null;
}
