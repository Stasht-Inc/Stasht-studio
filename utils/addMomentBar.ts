// The published page's fixed "Add a moment" bar (Chris, 25 Nov 2026): "I just need you to be able to change button
// text and colour". The owner already sets both in "Share Request a Moment"'s editor, but on the published page that
// button is left out while the bar shows (so visitors don't get two of them) — the bar now wears the owner's words and
// colours instead. With no such widget (a printed QR code opened the page) the bar stays as before.

export const ADD_MOMENT_BAR_DEFAULT_TEXT = 'Add a moment';

/** What ctaWidget's requestMomentCtaForm prefills. */
const EDITOR_DEFAULT_TEXT = 'Share a Moment';

export interface AddMomentBarLook {
  text: string;
  /** Unset = the default purple. */
  buttonColor?: string;
  /** Unset = white. */
  textColor?: string;
}

const isRequestMoment = (w: any) =>
  w && w.widget_type === 'cta' && w.widget_data?.mode === 'request_moment' && w.is_visible !== false && w.admin_approval !== 0;

// Hex, rgb()/rgba() or hsl()/hsla() only — what the editor's colour picker and text box hold.
const COLOR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([0-9.,%\s]+\))$/i;
const cleanColor = (v: unknown): string | undefined => {
  const s = typeof v === 'string' ? v.trim() : '';
  return COLOR.test(s) ? s : undefined;
};

/** The bar's words and colours: the first visible "Share Request a Moment" widget's, in timeline order. */
export function addMomentBarLook(widgets: unknown): AddMomentBarLook {
  const list = Array.isArray(widgets) ? widgets.filter(isRequestMoment) : [];
  const first = list.slice().sort((a: any, b: any) => (a.widget_order ?? 0) - (b.widget_order ?? 0))[0];
  const d = first?.widget_data || {};
  // "Share a Moment" is the words the editor starts with, so a button the owner never changed keeps the bar's own
  // "Add a moment" — existing pages look exactly as before until the owner edits the button.
  const typed = typeof d.buttonText === 'string' ? d.buttonText.trim() : '';
  const text = typed && typed !== EDITOR_DEFAULT_TEXT ? typed : ADD_MOMENT_BAR_DEFAULT_TEXT;
  return { text, buttonColor: cleanColor(d.buttonColor), textColor: cleanColor(d.textColor) };
}
