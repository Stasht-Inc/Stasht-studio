// Ask us… on product cards (Chris, 9 Dec 2026; plan front-desk-ask-us-plan-20261210): pure helpers shared by the Front
// Desk builder, the published campaign page and the Products page. No React, no network: `node --test` loads it.

/** The management API's widget field (contract A). Absent from an older API: treated as "not connected". */
export interface AskUsInfo {
  enabled: boolean;
  /** Newsletters and Storeels' own switch (Deepak 16 Dec 2026); older APIs omit it (it then followed `enabled`). */
  pages_enabled?: boolean;
  label?: string | null;
  variant?: AskVariant | null;
  ready: boolean;
  reason?: 'not_connected' | 'importing' | 'no_products' | null;
  product_count?: number | null;
  stats_30d?: AskStats | null;
}

export interface AskStats {
  card_views: number;
  taps: number;
  ask_leads: number;
  launcher_leads: number;
}

export type AskVariant = 'button' | 'icon' | 'link';
export const ASK_VARIANTS: { value: AskVariant; label: string }[] = [
  { value: 'button', label: 'Button' },
  { value: 'icon', label: 'Icon' },
  { value: 'link', label: 'Link' },
];
export const ASK_LABEL_DEFAULT = 'Ask us…';
export const ASK_LABEL_MAX = 20;

const REASON_TEXT: Record<string, string> = {
  not_connected: 'Connect Storefront to turn this on',
  importing: 'Waiting for the first import',
  no_products: 'No products imported yet',
};

/**
 * What the builder shows: `available` (the API knows Ask us…), `ready` (Storefront connected, first import done, ≥1
 * product), the reason in plain words when not ready, and how many products it can go on.
 */
export const ASK_UNSAVED_TEXT = 'Save the widget first';

export function askUsState(info: AskUsInfo | null | undefined, { unsaved = false }: { unsaved?: boolean } = {}): { available: boolean; ready: boolean; reasonText: string; productCount: number } {
  if (unsaved) return { available: false, ready: false, reasonText: ASK_UNSAVED_TEXT, productCount: 0 };
  if (!info || typeof info !== 'object') return { available: false, ready: false, reasonText: REASON_TEXT.not_connected, productCount: 0 };
  const ready = info.ready === true;
  const count = Math.max(0, Number(info.product_count) || 0);
  return {
    available: true,
    ready,
    reasonText: ready ? '' : REASON_TEXT[info.reason || 'not_connected'] || REASON_TEXT.not_connected,
    productCount: count,
  };
}

/** The label box's error (shown under it), or null. */
export function askLabelProblem(label: string): string | null {
  const t = label.trim();
  if (!t) return 'Enter a label.';
  if (t.length > ASK_LABEL_MAX) return `Keep it to ${ASK_LABEL_MAX} characters.`;
  return null;
}

export function askVariantOf(value: unknown): AskVariant {
  return value === 'icon' || value === 'link' ? value : 'button';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Last 30 days: 9 taps from 120 card views · 3 leads from Ask us… vs 11 from the chat button"; '' with no numbers. */
export function askStatsLine(stats: AskStats | null | undefined): string {
  if (!stats) return '';
  const n = (v: unknown) => Math.max(0, Number(v) || 0);
  const views = n(stats.card_views), taps = n(stats.taps), ask = n(stats.ask_leads), launcher = n(stats.launcher_leads);
  if (!views && !taps && !ask && !launcher) return '';
  return `Last 30 days: ${plural(taps, 'tap', 'taps')} from ${plural(views, 'card view', 'card views')} · `
    + `${plural(ask, 'lead', 'leads')} from Ask us… vs ${launcher} from the chat button`;
}

/**
 * The button's accessible name (spec: per product, never just "Ask us"), starting with the visible label (WCAG 2.5.3):
 * "Ask us about 4x8 White Oak" for the default label, "{label} — {name}" for a custom one.
 */
export function askUsName(name: string | null | undefined, label: string | null | undefined = ASK_LABEL_DEFAULT): string {
  const t = (name ?? '').trim() || 'this product';
  const l = (label ?? '').trim() || ASK_LABEL_DEFAULT;
  if (l === ASK_LABEL_DEFAULT || l.replace(/[.…\s]+$/, '').toLowerCase() === 'ask us') return `Ask us about ${t}`;
  return `${l} — ${t}`;
}

/** A Products card the API will answer for (askable = a browsable website import): website origin, own, active. */
export function askableProduct(p: { origin?: string; read_only?: boolean; status?: string; availability?: string } | null | undefined): boolean {
  return !!p && p.origin === 'website' && p.read_only !== true && p.status === 'active' && p.availability !== 'retired';
}

/** A product moment's catalogue item id (contract D): `catalog_item_id` when sent, else from type_id `catalog_<id>_…`. */
export function catalogItemIdOf(post: { type_id?: unknown; catalog_item_id?: unknown } | null | undefined): number | null {
  const direct = Number(post?.catalog_item_id);
  if (Number.isInteger(direct) && direct > 0) return direct;
  const m = typeof post?.type_id === 'string' ? /^catalog_(\d+)_/.exec(post.type_id) : null;
  const id = m ? Number(m[1]) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The distinct catalogue item ids of the product moments on a page, at most 50 (contract G). */
export function askViewIds(posts: readonly { type_id?: unknown; catalog_item_id?: unknown }[]): number[] {
  const out: number[] = [];
  for (const p of posts) {
    const id = catalogItemIdOf(p);
    if (id !== null && !out.includes(id)) out.push(id);
    if (out.length === 50) break;
  }
  return out;
}

/** The published campaign payload's Front Desk (contract D), or null when absent / unusable. */
export function frontDeskOf(payload: unknown): { widgetId: string; label: string; variant: AskVariant; productIds: Set<number> } | null {
  const fd = payload && typeof payload === 'object' ? (payload as { front_desk?: unknown }).front_desk : null;
  if (!fd || typeof fd !== 'object') return null;
  const widgetId = (fd as { widget_id?: unknown }).widget_id;
  if (typeof widgetId !== 'string' || !/^w_[a-z0-9]{10}$/.test(widgetId)) return null;
  const ask = (fd as { ask?: { label?: unknown; variant?: unknown } }).ask;
  if (!ask || typeof ask !== 'object') return null;
  const label = typeof ask.label === 'string' && ask.label.trim() ? ask.label.trim().slice(0, ASK_LABEL_MAX) : ASK_LABEL_DEFAULT;
  // The catalogue items the API will answer for on this page (front_desk.product_ids). No list: no buttons.
  const raw = (fd as { product_ids?: unknown }).product_ids;
  const productIds = new Set<number>(Array.isArray(raw) ? raw.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);
  return { widgetId, label, variant: askVariantOf(ask.variant), productIds };
}

/** The widget whose Ask us… is on and ready, most recently updated first (plan decision 3), or null. */
export function askWidgetOf<T extends { updated_at?: string | null; status?: string; ask_us?: AskUsInfo | null }>(widgets: readonly T[]): T | null {
  const on = widgets.filter((w) => w.ask_us?.enabled === true && w.ask_us?.ready === true && w.status === 'live');
  on.sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
  return on[0] ?? null;
}

/** The visitor's opener (mirrors widget-core askOpener): "I want to know more about 4x8 White Oak." */
export function askOpenerText(name: string | null | undefined): string {
  const clean = (name ?? '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  return clean ? `I want to know more about ${clean}.` : '';
}
