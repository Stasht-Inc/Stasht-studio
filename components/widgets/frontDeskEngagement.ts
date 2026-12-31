// Front Desk engagement numbers (Chris, 31 Dec 2026): visitors who opened the chat, visitors who chatted (a message sent or
// a flow choice tapped) and leads, for the widgets list (last 30 days) and the Leads Report's Engagement section (its
// From / To). Pure helpers: no React, no network, so `node --test` loads it. The API counts a visitor once a day per kind
// (public/widget-core.js engagementBody → WidgetEngagement on the web API), and nothing before its SQL has run.

export interface FrontDeskEngagement {
  opened: number;
  chatted: number;
  leads: number;
}

/** The widgets list's `engagement` (GET /widgets): the last `days` days. */
export interface WidgetEngagementSummary extends FrontDeskEngagement {
  days: number;
}

export const ENGAGEMENT_EMPTY_TEXT = 'No Front Desk visits in this date range.';

const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
};

/** A widget row's `engagement` as numbers; null when absent (an older API, or before the SQL). */
export function widgetEngagementFrom(raw: unknown): WidgetEngagementSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return { days: n(r.days) || 30, opened: n(r.opened), chatted: n(r.chatted), leads: n(r.leads) };
}

/**
 * GET /storeels/report/engagement's answer (or its `data`) as numbers; null when it is not one (an error, an older API)
 * or before the SQL (`ready` false): the report then shows no Engagement section at all.
 */
export function normalizeEngagementReport(res: unknown): FrontDeskEngagement | null {
  const body: any = res && typeof res === 'object' ? ((res as any).totals ? res : (res as any).data) : null;
  if (!body || typeof body !== 'object' || body.ready === false || !body.totals || typeof body.totals !== 'object') return null;
  const t = body.totals;
  return { opened: n(t.opened), chatted: n(t.chatted), leads: n(t.leads) };
}

/** Nothing at all in the range. */
export function isEngagementEmpty(e: FrontDeskEngagement | null | undefined): boolean {
  return !e || (!e.opened && !e.chatted && !e.leads);
}

/**
 * The share lost from one step to the next (0.67 = 67% fewer), or null when there is no drop to show: nothing at the
 * first step, or more at the next (leads from before counting started).
 */
export function engagementDrop(from: number, to: number): number | null {
  const a = n(from);
  const b = n(to);
  if (a === 0 || b > a) return null;
  return Math.round(((a - b) / a) * 1000) / 1000;
}

/** "−67%" (a drop), "0%" (none), or "—" when there is no drop to show. */
export function formatEngagementDrop(drop: number | null | undefined): string {
  if (drop === null || drop === undefined || !Number.isFinite(drop)) return '—';
  const pct = Math.round(drop * 100);
  return pct === 0 ? '0%' : `−${pct}%`;
}

/** The Engagement section's three tiles (Chris: 1–2 word labels), each after the first with the drop from the one before. */
export function engagementReportTiles(e: FrontDeskEngagement): { label: string; value: string; hint: string }[] {
  return [
    {
      label: 'Opened',
      value: String(e.opened),
      hint: 'Visitors who opened Front Desk: the chat button, the greeting or a page pop-up, or Ask us. Each visitor counts once a day.',
    },
    {
      label: 'Chatted',
      value: `${e.chatted} (${formatEngagementDrop(engagementDrop(e.opened, e.chatted))})`,
      hint: 'Visitors who sent a message or tapped a choice. In brackets: the drop from Opened.',
    },
    {
      label: 'Leads',
      value: `${e.leads} (${formatEngagementDrop(engagementDrop(e.chatted, e.leads))})`,
      hint: 'New Front Desk leads: visitors who left their details. In brackets: the drop from Chatted.',
    },
  ];
}

/** The widget row's short line ("12 opened · 4 chatted"); '' when there is nothing to show. */
export function widgetEngagementLine(e: WidgetEngagementSummary | null | undefined): string {
  if (!e) return '';
  return `${e.opened} opened · ${e.chatted} chatted`;
}

/** The row line's tooltip: what the numbers are and over which days. */
export function widgetEngagementTitle(e: WidgetEngagementSummary | null | undefined): string {
  if (!e) return '';
  const leads = e.leads === 1 ? '1 lead' : `${e.leads} leads`;
  return `Last ${e.days} days: ${e.opened} opened the chat, ${e.chatted} chatted, ${leads}.`;
}
