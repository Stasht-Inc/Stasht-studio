// Chris 17 Dec 2026: "When you tap Leads on the left sidebar it should take you back … everyone is doing this instead of
// tapping the top arrow back. We need both." The sidebar's and the phone bottom bar's Leads tap send this; the Leads page
// closes any open lead / group / conversation and shows the list (as "‹ Leads" does). Only those taps send it, never an
// internal navigation to Leads (a notification opening a lead must stay open).
export const LEADS_SHOW_LIST_EVENT = 'stasht-leads-show-list';

export function requestLeadsList(): void {
  try {
    window.dispatchEvent(new CustomEvent(LEADS_SHOW_LIST_EVENT));
  } catch {
    // no window (tests): nothing to tell
  }
}
