// Chris 8 Nov 2026 (b), point 2: on the campaign page "Publish" is replaced by "Send", which opens the Storeel stepper
// (Edit Campaign) at its Send card; Edit still opens it at step 1. Every publish option moves into the stepper's
// section at the top of the Send card (Deepak, 9 Nov 2026): View Only / Public / Private (the access-token link),
// Unpublish, and the published link's tools. Same calls as before (the campaign page's handlePublish).
// Chris 29 Nov 2026 (point 1): "we need to remove this step" — no "Publish now", no publish-first text. The section is
// "Visibility": one choice (Public by default) that Save & Send publishes the campaign with. Save Changes applies it
// where sending can't: a live campaign switched to another mode, or Private (a private link is never sent).
// Pure, so `node --test` loads it.

/** POST /memories/{id}/publish roles, in the order the Publish menus have always listed them. */
export const PUBLISH_CHOICES = [
  { key: 'view-only', role: 2, title: 'View Only', description: 'Users can only view the campaign, no comments allowed' },
  { key: 'public', role: 1, title: 'Public', description: 'Anyone can view and leave comments' },
  { key: 'private', role: 3, title: 'Private', description: 'Only visible with a valid access token' },
] as const;

/** The section's heading (Chris 29 Nov 2026: a visibility step, not a publishing one). */
export const VISIBILITY_TITLE = 'Visibility';

export type PublishRole = 1 | 2 | 3;

const LABELS: Record<PublishRole, 'Public' | 'View Only' | 'Private'> = { 1: 'Public', 2: 'View Only', 3: 'Private' };

/** memories.published as one number (review fix: every check uses this): 1 public, 2 view only, 3 private
 *  (access-token link); a numeric string counts; anything else = 0, not published. */
export function publishedRole(published: unknown): 0 | PublishRole {
  const n = typeof published === 'number' ? published : typeof published === 'string' && published.trim() !== '' ? Number(published) : NaN;
  return n === 1 || n === 2 || n === 3 ? n : 0;
}

export function publishStatus(published: unknown): { live: boolean; role: PublishRole | null; label: 'Public' | 'View Only' | 'Private' | null } {
  const n = publishedRole(published);
  if (n) return { live: true, role: n, label: LABELS[n] };
  return { live: false, role: null, label: null };
}

/** The Visibility section at the top of the Send card (Deepak, 9 Nov 2026: "publish on Send", one card). */
export const PUBLISHING_SECTION_ID = 'st-publishing';

/** The section's line: only a private (access-token) campaign has something to say — it can't be sent as it is. No
 *  publish-first line on an unpublished one (Chris 29 Nov 2026: sending publishes it). */
export function publishingLine(published: unknown): string | null {
  return publishedRole(published) === 3 ? "Private link only: it can't be sent. Choose Public or View Only to send it." : null;
}

/** The option chosen when the card opens (Chris 9 Nov 2026: "Publish as Public should be selected already by
 *  default"): Public when not published, else the mode it is in. */
export function defaultPublishChoice(published: unknown): PublishRole {
  return publishedRole(published) || 1;
}

/**
 * Save Changes (no send) applies the chosen visibility (POST /memories/{id}/publish role, switch_role) only where a send
 * can't (Chris 29 Nov 2026, "Publish now" removed): a published campaign switched to another mode, or Private — a
 * private-link campaign is never sent, so saving is what makes its link. An unpublished campaign with Public or View
 * Only chosen stays a draft: Save & Send publishes it.
 */
export function saveAppliesChoice(published: unknown, choice: PublishRole | null | undefined): boolean {
  if (!choice) return false;
  const role = publishedRole(published);
  return role === 0 ? choice === 3 : role !== choice;
}

/** The line under the options: why Private can't be sent, or that another mode switches a published campaign.
 *  saveLabel: the page's save-only button (Create Campaign: "Save as Draft" — Chris 29 Nov 2026, point 1b). */
export function publishChoiceNote(published: unknown, choice: PublishRole, saveLabel = 'Save Changes'): string | null {
  const role = publishedRole(published);
  if (choice === role) return null;
  if (choice === 3) return `A Private campaign can't be sent: only people with its private link can open it. ${saveLabel} makes that link.`;
  return role === 0 ? null : `Save Changes or Save & Send changes it to ${LABELS[choice]}.`;
}

/**
 * "Private should not show Published" (Chris 29 Nov 2026, point 2b): what a private-link campaign says instead — the
 * toast once its link is made (no "Published!" modal), the green link box's heading, and the busy line while it is made.
 */
export const PRIVATE_SAVED_TOAST = 'Private link saved';
export const PRIVATE_LINK_TITLE = 'Private link';

/** The Visibility section's status line ("Published · Public"): not for a private link — the line under it says
 *  "Private link only: …". null: no status line. */
export function publishedStatusLabel(published: unknown): 'Public' | 'View Only' | null {
  const role = publishedRole(published);
  return role === 1 ? 'Public' : role === 2 ? 'View Only' : null;
}

/** The green link box's heading (components/campaign/PublishedLinkPanel): a private link is not "Published". */
export function linkPanelTitle(published: unknown): string {
  return publishedRole(published) === 3 ? PRIVATE_LINK_TITLE : 'Published Campaign';
}

/** The busy line while Save Changes applies the choice: making a private link is not "Publishing". */
export function publishingBusyLabel(choice: PublishRole | null | undefined): string {
  return choice === 3 ? 'Saving private link…' : 'Publishing Campaign...';
}

/** Create Campaign's Save as Draft with Private: the campaign is made but its private link isn't (it stays open, as
 *  Edit Campaign, so Save Changes tries again). */
export const PRIVATE_LINK_FAILED = "Saved as a draft, but the private link wasn't made. Try Save Changes again.";

/** What happens at once, without Save Changes (everything else on the page waits for it): Unpublish, when published. */
export function rightAwayLine(published: unknown): string | null {
  return publishedRole(published) !== 0 ? "Unpublish applies right away. It doesn't need Save Changes." : null;
}

/** The mode Save & Send sends in: the chosen one, else as the API does without one (unpublished → Public). */
export function sendRoleFor(published: unknown, choice: PublishRole | null | undefined): PublishRole {
  return choice ?? defaultPublishChoice(published);
}

/** Why Save & Send is off for the chosen option: a Private (access-token) campaign can't be sent. */
export function choiceSendProblem(choice: PublishRole | null | undefined): string | null {
  return choice === 3 ? "Choose Public or View Only in Visibility. A Private campaign can't be sent." : null;
}

/** The send confirm's line about the campaign: published now (in the chosen mode), or switched to another mode. */
export function confirmPublishLine(published: unknown, choice: PublishRole | null | undefined): string | null {
  const role = publishedRole(published);
  const target = sendRoleFor(published, choice);
  if (target === 3) return null;
  if (role === 0) return `Sending publishes your campaign (${LABELS[target]}), so people can open it.`;
  return target !== role ? `Sending changes your campaign to ${LABELS[target]}.` : null;
}

export type StepperOpensAt = 'campaign' | 'send';

/** Where the stepper scrolls when it opens: Send → the Send card; Edit → the top (step 1). */
export function opensAtTarget(opensAt: StepperOpensAt | undefined | null): string | null {
  return opensAt === 'send' ? 'st-step-send' : null;
}

/** The stepper edits a saved campaign (numeric id). Anything else keeps the old Publish control on the page. */
export function campaignCanOpenStepper(memoryId: unknown): boolean {
  return /^\d+$/.test(String(memoryId ?? ''));
}

/** The send confirm on a private (access-token) campaign: choose another visibility first, at the top of the Send card. */
export const PRIVATE_LINK_SEND_LINE = 'This campaign is shared by private link only. Choose Public or View Only in Visibility at the top of the Send card, then send it.';

/** Review I1: a visibility switch on a published campaign (switch_role; Save Changes since Chris 29 Nov 2026, "Publish
 *  now" before) but the answer says it ended in another mode —
 *  an API without switch_role toggled it off. Studio then publishes it again in the chosen mode, once. Only when the
 *  answer says its mode: a second call on the new API would toggle it off. */
export function switchNeedsRepublish({ switchRole, wasPublished, role, reply }: {
  switchRole: boolean; wasPublished: boolean; role: number; reply: unknown;
}): boolean {
  if (!switchRole || !wasPublished || !reply || typeof reply !== 'object' || !('published' in reply)) return false;
  return Number((reply as { published: unknown }).published) !== role;
}
