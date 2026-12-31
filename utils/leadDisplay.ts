import { formatPhone } from './leadInbox.ts';

// No-form website chats (30 Dec 2026): a widget conversation can start before the visitor gives a name, phone or
// email. Such a lead reads "Website visitor" and "No contact details yet" everywhere team-facing — never blank,
// "null", "undefined" or "Guest". The Leads list sends display_name / has_contact; other payloads (the lead's own
// endpoint) may only carry the user block or the raw viewer_* columns, so everything is derived from those too.

export const WEBSITE_VISITOR = 'Website visitor';
export const NO_CONTACT_DETAILS = 'No contact details yet';

type Contactish = { name?: string | null; email?: string | null; phone_number?: string | null; phone?: string | null } | null | undefined;

export interface LeadDisplayInput {
  user?: Contactish;
  display_name?: string | null;
  has_contact?: boolean;
  viewer_name?: string | null;
  viewer_email?: string | null;
  viewer_phone?: string | null;
}

function clean(value: unknown): string {
  if (typeof value !== 'string') return '';
  const v = value.trim();
  return v === '' || v === 'null' || v === 'undefined' ? '' : v;
}

/** The person's own name, or '' when there is none. */
export function leadPersonName(lead: LeadDisplayInput): string {
  return clean(lead.user?.name) || clean(lead.viewer_name);
}

/** Raw phone as stored ('' when none). */
export function leadRawPhone(lead: LeadDisplayInput): string {
  return clean(lead.user?.phone_number) || clean(lead.user?.phone) || clean(lead.viewer_phone);
}

export function leadRawEmail(lead: LeadDisplayInput): string {
  return clean(lead.user?.email) || clean(lead.viewer_email);
}

/** The lead can be texted or emailed. */
export function leadHasContact(lead: LeadDisplayInput): boolean {
  return !!(leadRawPhone(lead) || leadRawEmail(lead));
}

/** Name, else email, else phone (as the conversation always read), else "Website visitor". */
export function leadDisplayName(lead: LeadDisplayInput): string {
  return leadPersonName(lead) || leadRawEmail(lead) || leadRawPhone(lead) || clean(lead.display_name) || WEBSITE_VISITOR;
}

/** "(647) 913-1301 · amy@example.com", or "No contact details yet". */
export function leadContactText(lead: LeadDisplayInput): string {
  const phone = leadRawPhone(lead);
  return [phone ? formatPhone(phone) : '', leadRawEmail(lead)].filter(Boolean).join(' · ') || NO_CONTACT_DETAILS;
}
