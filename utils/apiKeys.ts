// utils/apiKeys.ts — AI assistant keys (Apps page). Pure helpers; the API calls are services/apiKeysAPI.ts.
// Server: stasht-database ApiKeyController (GET/POST /api-keys, DELETE /api-keys/{id}). The full key arrives once,
// in the create response, and is never stored here.

export type ApiKeyScope = 'read' | 'edit' | 'delete';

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

const SCOPES: ApiKeyScope[] = ['read', 'edit', 'delete'];
const SCOPE_LABELS: Record<ApiKeyScope, string> = { read: 'Read', edit: 'Edit', delete: 'Delete' };

export function keyNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Add a name.';
  if (trimmed.length > KEY_NAME_MAX) return `Use up to ${KEY_NAME_MAX} characters.`;
  return null;
}

export function scopesFor(edit: boolean, del: boolean): ApiKeyScope[] {
  return SCOPES.filter((s) => s === 'read' || (s === 'edit' && edit) || (s === 'delete' && del));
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
