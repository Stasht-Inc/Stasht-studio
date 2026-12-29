// services/apiKeysAPI.ts — AI assistant keys (stasht-database ApiKeyController). Every call returns { ok, … }.
import { apiRequest } from '../utils/authUtils';
import {
  keysFromResponse, createdFromResponse, errorFrom, GENERIC_ERROR, type ApiKeyRow, type ApiKeyScope,
} from '../utils/apiKeys';

export type KeysList = { ok: true; enabled: boolean; keys: ApiKeyRow[] } | { ok: false; error: string };
export type KeyCreated = { ok: true; key: string; row: ApiKeyRow } | { ok: false; error: string };
export type KeyRevoked = { ok: true } | { ok: false; error: string };

export const apiKeysAPI = {
  /** Never from apiRequest's short GET cache: a key made or revoked a moment ago must show. */
  async list(): Promise<KeysList> {
    const res = await apiRequest('/api-keys', { method: 'GET', skipCache: true } as RequestInit);
    if (!res.success) return { ok: false, error: errorFrom(res) };
    return { ok: true, ...keysFromResponse(res.data) };
  },

  async create(input: { name: string; scopes: ApiKeyScope[]; expiresInDays: number }): Promise<KeyCreated> {
    const res = await apiRequest('/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name: input.name, scopes: input.scopes.filter((s) => s !== 'read'), expires_in_days: input.expiresInDays }),
      // A retry after a dropped connection could mint a second key that is never shown; a 429 shows at once.
      noRateLimitRetry: true,
    } as RequestInit);
    if (!res.success) return { ok: false, error: errorFrom(res) };
    const created = createdFromResponse(res.data);
    return created ? { ok: true, ...created } : { ok: false, error: GENERIC_ERROR };
  },

  async revoke(id: number): Promise<KeyRevoked> {
    const res = await apiRequest(`/api-keys/${id}`, { method: 'DELETE' });
    return res.success ? { ok: true } : { ok: false, error: errorFrom(res) };
  },
};
