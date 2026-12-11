// The Leads Report's "Ask us" section (Chris, 11 Dec 2026: "How are we tracking the ask us widget? We need that in the
// report."). Pure helpers for GET /storeels/report/ask-us: no React, no network, so `node --test` loads it.

export type AskSurface = 'storeel' | 'newsletter' | 'site' | 'preview';

export interface AskReportTotals {
  card_views: number;
  taps: number;
  tap_rate: number | null;
  ask_leads: number;
  launcher_leads: number;
}

export interface AskReportCounts {
  views: number;
  taps: number;
  leads: number;
}

export interface AskReportProduct extends AskReportCounts {
  id: number;
  name: string;
}

export interface AskReportSurface extends AskReportCounts {
  surface: AskSurface;
  label: string;
}

export interface AskReport {
  totals: AskReportTotals;
  products: AskReportProduct[];
  surfaces: AskReportSurface[];
}

export const ASK_REPORT_EMPTY_TEXT = 'No Ask us activity in this date range.';

const SURFACE_ORDER: AskSurface[] = ['storeel', 'newsletter', 'site', 'preview'];
export const ASK_SURFACE_LABELS: Record<AskSurface, string> = {
  storeel: 'Storeel',
  newsletter: 'Newsletter',
  site: 'Website',
  preview: 'Preview',
};

const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
};

const counts = (r: any): AskReportCounts => ({ views: n(r?.views), taps: n(r?.taps), leads: n(r?.leads) });

/** The API answer (or its `data`) as an AskReport; null when it is not one (an error, an older API). */
export function normalizeAskReport(res: unknown): AskReport | null {
  const body: any = res && typeof res === 'object' ? ((res as any).totals ? res : (res as any).data) : null;
  if (!body || typeof body !== 'object' || !body.totals || typeof body.totals !== 'object') return null;
  const t = body.totals;
  const views = n(t.card_views);
  const taps = n(t.taps);
  const rate = Number(t.tap_rate);
  const totals: AskReportTotals = {
    card_views: views,
    taps,
    tap_rate: views > 0 ? (Number.isFinite(rate) && rate >= 0 ? rate : taps / views) : null,
    ask_leads: n(t.ask_leads),
    launcher_leads: n(t.launcher_leads),
  };
  const products: AskReportProduct[] = (Array.isArray(body.products) ? body.products : [])
    .filter((p: any) => p && n(p.id) > 0)
    .map((p: any) => ({
      id: n(p.id),
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim() : `Product #${n(p.id)}`,
      ...counts(p),
    }));
  const bySurface = new Map<string, any>((Array.isArray(body.surfaces) ? body.surfaces : []).map((s: any) => [String(s?.surface), s]));
  const surfaces: AskReportSurface[] = SURFACE_ORDER.map((surface) => ({
    surface,
    label: ASK_SURFACE_LABELS[surface],
    ...counts(bySurface.get(surface)),
  }));
  return { totals, products, surfaces };
}

/** Nothing at all in the range: no views, taps or leads (Ask us or chat button). */
export function isAskReportEmpty(report: AskReport | null | undefined): boolean {
  if (!report) return true;
  const t = report.totals;
  return !t.card_views && !t.taps && !t.ask_leads && !t.launcher_leads;
}

export const formatAskRate = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${Math.round(v * 100)}%`;

/** The four summary tiles: short labels (Chris: 1–2 words) with a one-line hint each. */
export function askReportTiles(totals: AskReportTotals): { label: string; value: string; hint: string }[] {
  return [
    { label: 'Card views', value: String(totals.card_views), hint: 'Times a product card with the Ask us button was seen (once per visitor a day).' },
    { label: 'Taps', value: `${totals.taps} (${formatAskRate(totals.tap_rate)})`, hint: 'Taps on Ask us, and the share of card views that were tapped.' },
    { label: 'Ask us leads', value: String(totals.ask_leads), hint: 'New leads whose chat started from Ask us on a product.' },
    { label: 'Chat leads', value: String(totals.launcher_leads), hint: 'New Front Desk leads that started from the normal chat button.' },
  ];
}

/** Surfaces worth a row: any with activity (all four hidden when there is none). */
export function activeAskSurfaces(report: AskReport | null | undefined): AskReportSurface[] {
  return (report?.surfaces ?? []).filter((s) => s.views || s.taps || s.leads);
}
