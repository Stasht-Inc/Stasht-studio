import type { Lead } from '../services/leadsAPI';
import { flowStartedNote } from './flowStarted.ts';

// Formatting for the inbox-style Leads list (spec 2026-09-23 §5), modelled on
// Chris's reference: "Mon, Sep 21, 2026 4:49 PM", one-line excerpt with a
// "✓ Sam" prefix on messages we sent.

export function formatInboxDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${date} ${time}`;
}

// Narrower tables: "Sep 21, 2026 4:49 PM" (no weekday).
export function formatInboxDateMedium(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${date} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

// Phone cards: "Sep 23, 3:52 PM" (year only when it isn't this year).
export function formatInboxDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${date}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

export function inboxExcerpt(lead: Lead): { prefix: string | null; text: string } {
  const m = lead.latest_message;
  if (!m) return { prefix: null, text: '—' };
  const prefix = m.direction === 'outbound' ? `✓ ${m.sender_name || 'You'}` : null;
  // A page flow's "Started from /" placeholder reads as the note it is (utils/flowStarted, Deepak 16 Dec 2026).
  const started = m.direction === 'inbound' && m.channel === 'widget' ? flowStartedNote(m.body) : null;
  const text = started ?? (m.body?.trim() ? m.body.trim() : m.attachment_name ? `File: ${m.attachment_name}` : '—');
  return { prefix, text };
}

// Phone in (647) 913-1301 form when it's a North American number; else as stored.
export function formatPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  const ten = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (ten.length === 10) return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  return raw;
}

export function leadContactLine(lead: Lead): string {
  return formatPhone(lead.user?.phone_number) || lead.user?.email || '—';
}

export function leadPhone(lead: Lead): string {
  return formatPhone(lead.user?.phone_number);
}

export function leadEmail(lead: Lead): string {
  return lead.user?.email?.trim() ?? '';
}

export function isUnread(lead: Lead): boolean {
  return unreadTotal(lead) > 0;
}

// A row's unread number (Chris 9 Dec 2026: the red dot shows it, so the rows add up to the sidebar's red count):
// unread messages + unread comments, as the sidebar counts them. A lead marked unread with "Read" arrives as 1.
export function unreadTotal(lead: Lead): number {
  return Math.max(0, (lead.unread_count ?? 0) + (lead.comment_unread_count ?? 0));
}

// The number inside the red dot: up to 99, then "99+" so the dot stays small.
export function unreadDotLabel(count: number): string {
  return count > 99 ? '99+' : String(count);
}

// Initials for an avatar fallback ("Brian Felicio" → "BF").
export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
