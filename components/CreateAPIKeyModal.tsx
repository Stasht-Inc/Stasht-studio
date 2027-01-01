import React, { useState } from 'react';
import { X, AlertCircle, Copy, CheckCircle2, Globe, Sparkles, ChevronRight } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import {
  EXPIRY_OPTIONS, DEFAULT_EXPIRY_DAYS, KEY_NAME_MAX, keyNameProblem, scopesFor, SEND_HINT, AI_ASSISTANT_DESC, type ApiKeyScope,
} from '../utils/apiKeys';

export interface AccessKeyInput { name: string; scopes: ApiKeyScope[]; expiresInDays: number }
export type AccessKeyResult = { ok: true; key: string } | { ok: false; error: string };

interface CreateAPIKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The original Apps keys (name + description). */
  onCreateKey?: (name: string, description: string) => void;
  /** AI assistant keys (MCP): access + expiry, then the key shown once. With onCreateKey too, the modal first asks
   *  what the key is for; alone, it opens straight on this form. */
  onCreateAccessKey?: (input: AccessKeyInput) => Promise<AccessKeyResult>;
  /** The Claude Code command for a new key, shown under it. */
  setupCommand?: (key: string) => string;
}

const AccessKeyForm: React.FC<{
  onClose: () => void;
  onCreate: (input: AccessKeyInput) => Promise<AccessKeyResult>;
  setupCommand?: (key: string) => string;
}> = ({ onClose, onCreate, setupCommand }) => {
  const [name, setName] = useState('');
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [send, setSend] = useState(false);
  const [days, setDays] = useState<number>(DEFAULT_EXPIRY_DAYS);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState<'key' | 'command' | null>(null);

  const [copyFailed, setCopyFailed] = useState(false);

  // The check shows only once the clipboard really has it; otherwise a short message (no unhandled rejection).
  const copy = async (text: string, what: 'key' | 'command') => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      setCopyFailed(false);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
      setCopyFailed(true);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = keyNameProblem(name);
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError(null);
    const result = await onCreate({ name: name.trim(), scopes: scopesFor(edit, del, send), expiresInDays: days });
    setSaving(false);
    if (result.ok === false) setError(result.error);
    else setCreated(result.key);
  };

  const command = created && setupCommand ? setupCommand(created) : null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-xl font-semibold text-gray-900">{created ? 'Copy your key' : 'New API key'}</h2>
          <button data-testid="api-key-close" onClick={onClose} disabled={saving} className="text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-40" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {created ? (
          <div className="p-6 space-y-4">
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex gap-2">
              <AlertCircle className="w-5 h-5 text-orange-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-orange-800">You won't see it again.</p>
            </div>
            <div className="flex items-center gap-2">
              <code data-testid="api-key-created" className="text-xs sm:text-sm font-mono bg-gray-100 px-2 sm:px-3 py-1.5 rounded text-gray-700 flex-1 min-w-0 break-all">{created}</code>
              <button data-testid="api-key-copy" aria-label="Copy key" onClick={() => void copy(created, 'key')} className="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded transition-colors flex-shrink-0" title="Copy">
                {copied === 'key' ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            {command && (
              <div>
                <label className="text-xs font-medium text-gray-600 mb-1 block">Claude Code</label>
                <div className="flex items-center gap-2">
                  <code data-testid="api-key-command" className="text-xs font-mono bg-gray-100 px-2 sm:px-3 py-1.5 rounded text-gray-700 flex-1 min-w-0 break-all">{command}</code>
                  <button aria-label="Copy command" onClick={() => void copy(command, 'command')} className="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded transition-colors flex-shrink-0" title="Copy">
                    {copied === 'command' ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
            {copyFailed && <p data-testid="api-key-copy-error" role="alert" className="text-sm text-red-600">Couldn't copy. Select it and copy.</p>}
            <div className="flex justify-end">
              <button data-testid="api-key-done" onClick={onClose} className="px-4 py-2 bg-[#6C60FF] text-white rounded-lg font-medium hover:bg-[#5a4fd8] transition-colors">
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="p-6" noValidate>
            <div className="space-y-4">
              <div>
                <label htmlFor="accessKeyName" className="block text-sm font-medium text-gray-700 mb-2">Name</label>
                <input
                  id="accessKeyName"
                  data-testid="api-key-name"
                  type="text"
                  value={name}
                  maxLength={KEY_NAME_MAX}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Claude on my laptop"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6C60FF] focus:border-transparent"
                />
              </div>

              <fieldset>
                <legend className="block text-sm font-medium text-gray-700 mb-2">Access</legend>
                <div className="flex flex-wrap gap-4 text-sm text-gray-700">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked disabled aria-label="Read" className="accent-[#6C60FF]" />
                    Read
                  </label>
                  <label className="flex items-center gap-2">
                    <input data-testid="api-key-edit" type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} className="accent-[#6C60FF]" />
                    Edit
                  </label>
                  <label className="flex items-center gap-2">
                    <input data-testid="api-key-delete" type="checkbox" checked={del} onChange={(e) => setDel(e.target.checked)} className="accent-[#6C60FF]" />
                    Delete
                  </label>
                  <label className="flex items-center gap-2">
                    <input data-testid="api-key-send" type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} className="accent-[#6C60FF]" />
                    Send
                  </label>
                </div>
                <p data-testid="api-key-send-hint" className="text-xs text-gray-500 mt-2">{SEND_HINT}</p>
              </fieldset>

              <div>
                <label htmlFor="accessKeyExpiry" className="block text-sm font-medium text-gray-700 mb-2">Expires</label>
                <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
                  <SelectTrigger
                    id="accessKeyExpiry"
                    data-testid="api-key-expiry"
                    className="w-full h-10 bg-white border-gray-300 rounded-lg text-base text-gray-900 focus:ring-2 focus:ring-[#6C60FF] focus:border-transparent"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white border border-gray-200 rounded-md shadow-lg z-[60] w-[var(--radix-select-trigger-width)]" position="popper" sideOffset={4}>
                    {EXPIRY_OPTIONS.map((o) => (
                      <SelectItem key={o.days} value={String(o.days)} data-testid="api-key-expiry-option" className="cursor-pointer">{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {error && <p data-testid="api-key-error" role="alert" className="text-sm text-red-600">{error}</p>}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button data-testid="api-key-cancel" type="button" onClick={onClose} disabled={saving} className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 transition-colors disabled:opacity-60">
                Cancel
              </button>
              <button data-testid="api-key-submit" type="submit" disabled={saving} className="px-4 py-2 bg-[#6C60FF] text-white rounded-lg font-medium hover:bg-[#5a4fd8] transition-colors disabled:opacity-60">
                Create key
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

/** First step when both kinds can be made: one row per kind, like the Add Widget chooser. */
const KeyKindChooser: React.FC<{ onClose: () => void; onPick: (kind: 'app' | 'ai') => void }> = ({ onClose, onPick }) => {
  const choices = [
    { kind: 'app' as const, label: 'An app or website', desc: 'Client ID and secret', icon: <Globe className="w-5 h-5 text-[#6C60FF]" /> },
    { kind: 'ai' as const, label: 'Claude or another AI assistant', desc: AI_ASSISTANT_DESC, icon: <Sparkles className="w-5 h-5 text-[#6C60FF]" /> },
  ];
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4" role="dialog" aria-modal="true" aria-labelledby="apiKeyKindTitle">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 id="apiKeyKindTitle" className="text-xl font-semibold text-gray-900">What is this key for?</h2>
          <button data-testid="api-key-kind-close" onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 space-y-3">
          {choices.map((c) => (
            <button
              key={c.kind}
              type="button"
              data-testid={`api-key-kind-${c.kind}`}
              onClick={() => onPick(c.kind)}
              className="flex w-full items-center gap-4 p-4 text-left border border-gray-200 rounded-lg hover:bg-gray-50 focus:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6C60FF] cursor-pointer transition-colors"
            >
              <div className="w-10 h-10 flex-shrink-0 rounded-[8px] bg-gray-50 flex items-center justify-center">{c.icon}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">{c.label}</p>
                <p className="text-xs text-gray-500">{c.desc}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

const CreateAPIKeyModal: React.FC<CreateAPIKeyModalProps> = ({ isOpen, onClose, onCreateKey, onCreateAccessKey, setupCommand }) => {
  const [keyName, setKeyName] = useState('');
  const [description, setDescription] = useState('');
  const both = Boolean(onCreateKey && onCreateAccessKey);
  const [kind, setKind] = useState<'app' | 'ai' | null>(null);

  if (!isOpen) return null;

  // Every open starts on the first step.
  const close = () => { setKind(null); onClose(); };

  const chosen: 'app' | 'ai' | null = both ? kind : onCreateAccessKey ? 'ai' : 'app';
  if (chosen === null) return <KeyKindChooser onClose={close} onPick={setKind} />;

  // AI assistant keys: its own form, mounted fresh on every open (so the shown key never survives a close).
  if (chosen === 'ai' && onCreateAccessKey) {
    return <AccessKeyForm onClose={close} onCreate={onCreateAccessKey} setupCommand={setupCommand} />;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (keyName.trim()) {
      onCreateKey?.(keyName.trim(), description.trim());
      setKeyName('');
      setDescription('');
      close();
    }
  };

  const handleClose = () => {
    setKeyName('');
    setDescription('');
    close();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">Create New API Key</h2>
            <p className="text-sm text-gray-600 mt-1">
              Give your API key a descriptive name to help you identify it later.
            </p>
          </div>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6">
          <div className="space-y-4">
            {/* Key Name Field */}
            <div>
              <label htmlFor="keyName" className="block text-sm font-medium text-gray-700 mb-2">
                Key Name
              </label>
              <input
                type="text"
                id="keyName"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="e.g. Production API, Mobile App"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6C60FF] focus:border-transparent"
                required
              />
            </div>

            {/* Description Field */}
            <div>
              <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-2">
                Description (Optional)
              </label>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add a description for this API key..."
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6C60FF] focus:border-transparent resize-none"
              />
            </div>

            {/* Warning Message */}
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 flex gap-2">
              <AlertCircle className="w-5 h-5 text-orange-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-orange-800">
                Make sure to copy your API key after creating it. For security reasons, you won't be able to see it again.
              </p>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#6C60FF] text-white rounded-lg font-medium hover:bg-[#5a4fd8] transition-colors"
            >
              Create Key
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateAPIKeyModal;
