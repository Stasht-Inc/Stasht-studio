// components/apps/AssistantKeysSection.tsx — AI assistant keys (MCP) on the Apps page: load / create (shown once) /
// revoke, plus their row and revoke confirm. The Apps page shows these rows in its one "Your API Keys" list, next to
// the app keys. While MCP is off on the server (GET /api-keys → enabled: false) there are no rows and the create
// modal offers only app keys.
import React, { useCallback, useEffect, useState } from 'react';
import { Trash2, Calendar, Clock, Shield } from 'lucide-react';
import { toast } from 'sonner';
import type { AccessKeyInput, AccessKeyResult } from '../CreateAPIKeyModal';
import { apiKeysAPI } from '../../services/apiKeysAPI';
import { getApiBaseUrl } from '../../utils/authUtils';
import {
  claudeCodeCommand, expiryLabel, formatWhen, keyKindLabel, lastUsedLabel, maskedKey, mcpUrlFrom, scopesLabel, typeLabel,
  type ApiKeyRow,
} from '../../utils/apiKeys';

const TAG = 'px-2 py-0.5 sm:py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-700 flex-shrink-0';

export function useAssistantKeys() {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [revoking, setRevoking] = useState<ApiKeyRow | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await apiKeysAPI.list();
    if (res.ok) {
      setEnabled(res.enabled);
      setKeys(res.keys);
    }
    setLoaded(true);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = async (input: AccessKeyInput): Promise<AccessKeyResult> => {
    const res = await apiKeysAPI.create(input);
    if (res.ok === false) return { ok: false, error: res.error };
    void load();
    return { ok: true, key: res.key };
  };

  const revoke = async () => {
    if (!revoking || revokeBusy) return;
    setRevokeBusy(true);
    const res = await apiKeysAPI.revoke(revoking.id);
    setRevokeBusy(false);
    setRevoking(null);
    if (res.ok === false) {
      toast.error(res.error);
      return;
    }
    toast.success('Key revoked');
    void load();
  };

  const mcpUrl = mcpUrlFrom(getApiBaseUrl(), window.location.origin, import.meta.env.VITE_MCP_URL as string | undefined);
  const setupCommand = (key: string) => claudeCodeCommand(mcpUrl, key);

  return { enabled, loaded, keys: enabled ? keys : [], create, revoking, setRevoking, revokeBusy, revoke, setupCommand };
}

export const AssistantKeyRow: React.FC<{ k: ApiKeyRow; onRevoke: (k: ApiKeyRow) => void }> = ({ k, onRevoke }) => (
  <div data-testid="assistant-key-row" className="p-3 sm:p-4 hover:bg-gray-50 transition-colors">
    <div className="flex items-start justify-between gap-2">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <h3 className="text-sm sm:text-base font-semibold text-gray-900 truncate max-w-full">{k.name}</h3>
          <span data-testid="key-kind" className={TAG}>{keyKindLabel('ai')}</span>
          {k.type === 'oauth' && <span className={TAG}>{typeLabel(k.type)}</span>}
          {k.expired && <span className={TAG}>Expired</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <code className="text-xs sm:text-sm font-mono bg-gray-100 px-2 sm:px-3 py-1 rounded text-gray-700">{maskedKey(k.lastFour)}</code>
          <span className="flex items-center gap-1 text-xs text-gray-600"><Shield className="w-3.5 h-3.5 flex-shrink-0" />{scopesLabel(k.scopes)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-gray-500">
          <div className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5 flex-shrink-0" /><span>Created {formatWhen(k.createdAt)}</span></div>
          <div className="flex items-center gap-1"><Clock className="w-3.5 h-3.5 flex-shrink-0" /><span>Last used {lastUsedLabel(k)}</span></div>
          <span>{expiryLabel(k)}</span>
          {k.createdBy && <span>By {k.createdBy}</span>}
        </div>
      </div>
      <button
        data-testid="assistant-key-revoke"
        onClick={() => onRevoke(k)}
        className="px-2 py-1.5 text-sm text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors flex items-center gap-1 flex-shrink-0"
        title="Revoke"
        aria-label="Revoke"
      >
        <Trash2 className="w-4 h-4" />
        <span className="hidden sm:inline">Revoke</span>
      </button>
    </div>
  </div>
);

export const RevokeKeyDialog: React.FC<{ k: ApiKeyRow; busy: boolean; onCancel: () => void; onConfirm: () => void }> = ({ k, busy, onCancel, onConfirm }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
    <div className="bg-white rounded-lg shadow-2xl border border-gray-200 w-full max-w-md mx-4">
      <div className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-6 h-6 text-red-600" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-gray-900">Revoke key</h3>
            <p className="text-sm text-gray-600 mt-0.5">It stops working right away.</p>
          </div>
        </div>
        <p className="text-sm font-semibold text-gray-900 mb-4">"{k.name}"</p>
        <div className="flex gap-3 justify-end">
          <button onClick={onCancel} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 transition-colors">
            Cancel
          </button>
          <button data-testid="assistant-key-revoke-confirm" onClick={onConfirm} disabled={busy} className="px-4 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors disabled:opacity-60">
            Revoke
          </button>
        </div>
      </div>
    </div>
  </div>
);
