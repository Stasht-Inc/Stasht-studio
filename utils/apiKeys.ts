// utils/apiKeys.ts — AI assistant keys (Apps page). Pure helpers; the API calls are services/apiKeysAPI.ts.
// Server: stasht-database ApiKeyController (GET/POST /api-keys, DELETE /api-keys/{id}). The full key arrives once,
// in the create response, and is never stored here.

export type ApiKeyScope = 'read' | 'edit' | 'delete' | 'send';

export interface ApiKeyRow {
  id: number;
  name: string;
  type: 'key' | 'oauth';
  lastFour: string;
  scopes: ApiKeyScope[];
  createdAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  expiresAt: string | null;
  expired: boolean;
  createdBy: string | null;
}

export const EXPIRY_OPTIONS: ReadonlyArray<{ days: number; label: string }> = [
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '1 year' },
];
export const DEFAULT_EXPIRY_DAYS = 90;
export const KEY_NAME_MAX = 60;
export const GENERIC_ERROR = 'Something went wrong. Please try again.';

const SCOPES: ApiKeyScope[] = ['read', 'edit', 'delete', 'send'];
const SCOPE_LABELS: Record<ApiKeyScope, string> = { read: 'Read', edit: 'Edit', delete: 'Delete', send: 'Send' };

/** Under the Send checkbox (spec stasht-database 2027-01-01, Part 1). */
export const SEND_HINT = 'Send texts, emails, newsletters and Storeels. Asks for a code first.';

/** "What is this key for?" → the AI assistant choice: the areas Claude can work in. */
export const AI_ASSISTANT_DESC = 'Let Claude work in Front Desk, Newsletters, Leads, Campaigns, Storeels and Products.';

export function keyNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Add a name.';
  if (trimmed.length > KEY_NAME_MAX) return `Use up to ${KEY_NAME_MAX} characters.`;
  return null;
}

export function scopesFor(edit: boolean, del: boolean, send = false): ApiKeyScope[] {
  return SCOPES.filter((s) => s === 'read' || (s === 'edit' && edit) || (s === 'delete' && del) || (s === 'send' && send));
}

export function scopesLabel(scopes: ApiKeyScope[]): string {
  return SCOPES.filter((s) => scopes.includes(s)).map((s) => SCOPE_LABELS[s]).join(', ');
}

export function typeLabel(type: string): string {
  return type === 'oauth' ? 'Connected app' : 'API key';
}

export function maskedKey(lastFour: string): string {
  return `…${lastFour}`;
}

export function formatWhen(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Last used: date and time (the spec's "time and IP"), then the IP. */
export function lastUsedLabel(row: ApiKeyRow): string {
  if (!row.lastUsedAt) return 'Never';
  const d = new Date(row.lastUsedAt);
  if (Number.isNaN(d.getTime())) return 'Never';
  const when = d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  return row.lastUsedIp ? `${when} · ${row.lastUsedIp}` : when;
}

export function expiryLabel(row: ApiKeyRow): string {
  return row.expired ? 'Expired' : `Expires ${formatWhen(row.expiresAt)}`;
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

export function keyRowFromApi(raw: unknown): ApiKeyRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'number' || typeof r.name !== 'string') return null;
  return {
    id: r.id,
    name: r.name,
    type: r.type === 'oauth' ? 'oauth' : 'key',
    lastFour: str(r.last_four) ?? '',
    scopes: Array.isArray(r.scopes) ? SCOPES.filter((s) => (r.scopes as unknown[]).includes(s)) : ['read'],
    createdAt: str(r.created_at),
    lastUsedAt: str(r.last_used_at),
    lastUsedIp: str(r.last_used_ip),
    expiresAt: str(r.expires_at),
    expired: r.expired === true,
    createdBy: str(r.created_by),
  };
}

/** GET /api-keys body ({success, data: {enabled, keys}}). */
export function keysFromResponse(body: unknown): { enabled: boolean; keys: ApiKeyRow[] } {
  const data = body && typeof body === 'object' ? (body as any).data : null;
  if (!data || typeof data !== 'object') return { enabled: false, keys: [] };
  const keys = Array.isArray(data.keys) ? data.keys.map(keyRowFromApi).filter((k: ApiKeyRow | null): k is ApiKeyRow => k !== null) : [];
  return { enabled: data.enabled === true, keys };
}

/** POST /api-keys body: the row plus the key, shown once. */
export function createdFromResponse(body: unknown): { key: string; row: ApiKeyRow } | null {
  const data = body && typeof body === 'object' ? (body as any).data : null;
  const row = keyRowFromApi(data);
  const key = data && typeof data.key === 'string' ? data.key : null;
  return row && key ? { key, row } : null;
}

export function errorFrom(res: { error?: string; message?: string; errors?: unknown }): string {
  if (res.errors && typeof res.errors === 'object') {
    for (const list of Object.values(res.errors as Record<string, unknown>)) {
      if (Array.isArray(list) && typeof list[0] === 'string') return list[0];
    }
  }
  return res.message || res.error || GENERIC_ERROR;
}

/** Studio hosts that only proxy /api: their /mcp is on the Web API. */
const MCP_URL_BY_STUDIO_HOST: Record<string, string> = {
  'studio.stasht.com': 'https://restapi.stasht.com/mcp',
  'test.stasht.com': 'https://restapi-staging.stasht.com/mcp',
};

/** Where /mcp lives: VITE_MCP_URL if set, else the mapped Web API for a known Studio host, else the API's origin
 *  (absolute base), else this page's origin. */
export function mcpUrlFrom(apiBase: string, origin: string, override?: string): string {
  if (override && override.trim() !== '') return override.trim();
  let host = '';
  try { host = new URL(origin).hostname.toLowerCase(); } catch { /* not a URL: fall through */ }
  if (MCP_URL_BY_STUDIO_HOST[host]) return MCP_URL_BY_STUDIO_HOST[host];
  if (/^https?:\/\//i.test(apiBase)) return `${new URL(apiBase).origin}/mcp`;
  return `${origin}/mcp`;
}

export function claudeCodeCommand(url: string, key: string): string {
  return `claude mcp add --transport http stasht ${url} --header "Authorization: Bearer ${key}"`;
}

// ── One list for both kinds (Apps page) ──────────────────────────────────────────────────────────────────────────
// "App" keys are the original client id / secret pairs (GET /user/api-keys → apps); "AI assistant" keys are the rows
// above. The stat cards and the sidebar's Apps badge count both the same way.

export type KeyKind = 'app' | 'ai';

/** The gray tag on each row. */
export function keyKindLabel(kind: KeyKind): string {
  return kind === 'ai' ? 'AI assistant' : 'App';
}

/** What the counts need from an app key: active, and when it was made (ISO, or null). */
export interface AppKeyLike { active: boolean; createdAt: string | null }

const time = (iso: string | null): number => {
  if (!iso) return Number.NaN;
  return new Date(iso).getTime();
};

/** An AI key is active until it is revoked (the list leaves those out) or expired. */
export function isActiveAiKey(row: Pick<ApiKeyRow, 'expired'>): boolean {
  return !row.expired;
}

export function activeKeyCount(apps: ReadonlyArray<AppKeyLike>, ai: ReadonlyArray<Pick<ApiKeyRow, 'expired'>>): number {
  return apps.filter((a) => a.active).length + ai.filter(isActiveAiKey).length;
}

/** Total, active, and the newest created date of either kind (null when there is none with a date). */
export function keyStats(apps: ReadonlyArray<AppKeyLike>, ai: ReadonlyArray<ApiKeyRow>): { total: number; active: number; lastCreatedAt: string | null } {
  let lastCreatedAt: string | null = null;
  let newest = Number.NEGATIVE_INFINITY;
  for (const iso of [...apps.map((a) => a.createdAt), ...ai.map((k) => k.createdAt)]) {
    const t = time(iso);
    if (!Number.isNaN(t) && t > newest) { newest = t; lastCreatedAt = iso; }
  }
  return { total: apps.length + ai.length, active: activeKeyCount(apps, ai), lastCreatedAt };
}

/** Both kinds in one list, newest first. Rows without a date keep their order, after the dated ones. */
export function mergeKeys<A extends AppKeyLike>(apps: ReadonlyArray<A>, ai: ReadonlyArray<ApiKeyRow>): Array<{ kind: 'app'; key: A } | { kind: 'ai'; key: ApiKeyRow }> {
  const all: Array<{ kind: 'app'; key: A } | { kind: 'ai'; key: ApiKeyRow }> = [
    ...apps.map((key) => ({ kind: 'app' as const, key })),
    ...ai.map((key) => ({ kind: 'ai' as const, key })),
  ];
  const rank = (t: number) => (Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t);
  return all
    .map((item, i) => ({ item, i, t: rank(time(item.key.createdAt)) }))
    .sort((a, b) => (b.t - a.t) || (a.i - b.i))
    .map(({ item }) => item);
}

/** The sidebar's Apps badge: active keys of both kinds. Without the AI list (call failed) it is the old count:
 *  every app key. */
export function appsBadgeCount(apps: ReadonlyArray<AppKeyLike>, ai: ReadonlyArray<Pick<ApiKeyRow, 'expired'>> | null): number {
  return ai ? activeKeyCount(apps, ai) : apps.length;
}

/** GET /user/api-keys body → the app keys' count fields (the page and the sidebar read it the same way). */
export function appKeysFromResponse(body: unknown): Array<AppKeyLike & { raw: Record<string, unknown> }> {
  const b = body && typeof body === 'object' ? (body as any) : {};
  const list = b.data?.data?.apps || b.data?.apps || [];
  if (!Array.isArray(list)) return [];
  return list.filter((r: unknown) => r && typeof r === 'object').map((r: Record<string, unknown>) => ({
    active: r.status === 1, // as the row's Active tag reads it
    createdAt: typeof r.created_at === 'string' ? r.created_at : null,
    raw: r,
  }));
}

/** Sidebar listens for this so its Apps badge follows the page after a key is made, deleted or revoked. */
export const APPS_COUNT_EVENT = 'apps-count-refresh';
