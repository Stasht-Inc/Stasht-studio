// A Storeel sent to a Single person lands in Leads (Chris, 29 Nov 2026: "after you send it, it should take you to the
// leads window ... SMS does not work that way. It sends the text and shows up in leads. So this should work the same
// way?"). The web API assigns the person's lead to the sender and answers its id (storeel-send `lead_id`); Create
// Campaign can be opened from the Campaigns page, the Sidebar or a campaign page, so, as for requestOpenCampaign, it
// asks App by event, and App opens that lead's conversation on the Leads page (handleOpenLead, as a lead notification
// does).
import type { StoreelSendSummary } from './storeelSend';

export const OPEN_LEAD_EVENT = 'stasht-open-lead';

/**
 * The lead to open after a send: only a Single person send's (the API answers lead_id for those alone). All leads,
 * Lead groups and Lists sends answer none, and an older API sends no lead_id at all: then Studio stays where it is.
 */
export function leadToOpen(summary: Pick<StoreelSendSummary, 'lead_id'> | null | undefined): number | null {
  const id = Number(summary?.lead_id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function requestOpenLead(leadId: number): void {
  window.dispatchEvent(new CustomEvent(OPEN_LEAD_EVENT, { detail: { leadId } }));
}
