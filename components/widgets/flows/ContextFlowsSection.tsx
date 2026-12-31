// "Context Flows" in the Front Desk widget editor (Chris's prototype, ContactWidgetModal.tsx): one outline row per
// saved flow ("{name}" … "{n} steps · Edit", or "· Hidden") that opens the Context flow builder, show/hide and remove (×) inside
// the same card (Chris 13 Dec 2026: purple outline + faint purple, same card as Allowed domains), then "+ Add" and
// the helper. Flows are saved on their own (not with "Save changes"), straight from the builder.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../ui/button';
import { widgetsAPI } from '../../../services/widgetsAPI';
import ContextFlowBuilder from './ContextFlowBuilder';
import { FLOW_LIMITS, newFlow, startsFromOf, type ContextFlow, type StartsFrom } from './flowModel';
import { SAVED_ROW_CARD } from '../savedRowCard';

export interface ContextFlowsSectionProps {
  // The saved widget's public id; null while the widget is new.
  publicId: string | null;
  // A new widget: save it first (shared with AI knowledge's first-setup save) and resolve with its id, or null.
  ensurePublicId?: () => Promise<string | null>;
  /** The widget's allowed domains (the editor's current list), for links pasted into a page trigger's Pages. */
  domains?: string[];
  /** The saved flows whenever they change, so the homepage preview can show each page's flow (Chris, 9 Dec 2026). */
  onFlowsChange?: (flows: ContextFlow[]) => void;
  /** The builder's Preview: open the homepage preview on this page (the builder closes; the flow is saved). */
  onPreview?: (path: string, from?: StartsFrom, flowId?: number) => void;
  /** Ask us is on for this widget: the builder offers From (Chris, 29 Dec 2026). */
  askUsOn?: boolean;
}

export default function ContextFlowsSection({ publicId, ensurePublicId, domains = [], onFlowsChange, onPreview, askUsOn = false }: ContextFlowsSectionProps) {
  // A widget that is new when the editor opens has no flows, so there is nothing to load (also after it is saved here).
  const [flows, setFlows] = useState<ContextFlow[] | null>(publicId ? null : []);
  const [loadFailed, setLoadFailed] = useState(false);
  const [editing, setEditing] = useState<ContextFlow | null>(null);
  // The open flow's id once saved (a new flow gets one on its first save while the builder stays open).
  const [editingId, setEditingId] = useState<number | undefined>(undefined);
  const open = (f: ContextFlow) => { setEditingId(f.id); setEditing(f); };
  const [preparing, setPreparing] = useState(false);
  useEffect(() => { if (flows) onFlowsChange?.(flows); }, [flows, onFlowsChange]);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const labelId = useId();
  const widgetIdRef = useRef<string | null>(publicId);
  if (publicId) widgetIdRef.current = publicId;

  useEffect(() => {
    if (!publicId) return;
    let live = true;
    void widgetsAPI.listFlows(publicId).then((res) => {
      if (!live) return;
      // A failed list must not get in the way of the rest of the editor: a quiet line, no Add.
      if (res.ok && Array.isArray(res.data)) setFlows(res.data); else setLoadFailed(true);
    });
    return () => { live = false; };
    // Loaded once per editor open (the editor remounts per widget).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const full = (flows?.length ?? 0) >= FLOW_LIMITS.flowsPerWidget;

  const add = async () => {
    if (full || preparing) return;
    let id = widgetIdRef.current;
    if (!id && ensurePublicId) {
      setPreparing(true);
      id = await ensurePublicId();
      setPreparing(false);
    }
    if (!id) return;
    widgetIdRef.current = id;
    open(newFlow());
  };

  // The builder toasts "Flow saved" or the thrown message (the server's 422 text; a 403 plan_required has already
  // opened the upgrade plans in apiRequest). Saving closes the builder, as in the prototype.
  // keepOpen ("Save segment"): the builder stays open on the saved flow.
  const save = async (f: ContextFlow, keepOpen = false): Promise<ContextFlow> => {
    const id = widgetIdRef.current;
    if (!id) throw new Error('Save the widget first.');
    const res = f.id ? await widgetsAPI.updateFlow(id, f.id, f) : await widgetsAPI.createFlow(id, f);
    if (!res.ok || !res.data) throw new Error(res.error || 'Unable to save this flow. Please try again.');
    const saved = res.data;
    setEditingId(saved.id);
    setFlows((list) => {
      const current = list ?? [];
      return current.some((x) => x.id === saved.id) ? current.map((x) => (x.id === saved.id ? saved : x)) : [...current, saved];
    });
    if (!keepOpen) setEditing(null);
    return saved;
  };

  // Show/hide saves at once (no Save needed): flip the row first, flip it back with the server's message on a failure.
  const toggle = async (f: ContextFlow) => {
    const id = widgetIdRef.current;
    if (!id || f.id == null || togglingId != null) return;
    const next = !f.is_enabled;
    const setOne = (enabled: boolean) => setFlows((list) => (list ?? []).map((x) => (x.id === f.id ? { ...x, is_enabled: enabled } : x)));
    setTogglingId(f.id);
    setOne(next);
    const res = await widgetsAPI.setFlowEnabled(id, f.id, next);
    setTogglingId(null);
    if (!res.ok) {
      setOne(!next);
      toast.error(res.error || 'Could not change this flow. Please try again.');
      return;
    }
    toast.success(next ? 'Flow shown' : 'Flow hidden');
  };

  const remove = async (f: ContextFlow) => {
    const id = widgetIdRef.current;
    if (!id || f.id == null || removingId != null) return;
    // Same confirm as the rest of the widget editor.
    if (!window.confirm(`Delete "${f.name}"? This can't be undone.`)) return;
    setRemovingId(f.id);
    const res = await widgetsAPI.deleteFlow(id, f.id);
    setRemovingId(null);
    if (!res.ok) {
      toast.error(res.error || 'Could not delete the flow.');
      return;
    }
    setFlows((list) => (list ?? []).filter((x) => x.id !== f.id));
    toast.success('Flow deleted');
  };

  return (
    <div data-context-flows role="group" aria-labelledby={labelId} className="min-w-0">
      <p id={labelId} className="block text-sm font-medium text-gray-800 mb-1.5">Context Flows</p>
      <div className="space-y-2">
        {flows?.map((f) => (
          <div key={f.id} data-flow-row className={`${SAVED_ROW_CARD} gap-1 pl-1 pr-1`}>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 min-w-0 flex-1 justify-between whitespace-normal text-left hover:bg-[#ECEAFF]"
              onClick={() => open(f)}
            >
              <span className={`min-w-0 break-words ${f.is_enabled ? 'text-gray-900' : 'text-gray-500'}`}>{f.name}</span>
              <span className="shrink-0 text-xs text-gray-600">{startsFromOf(f) === 'ask' ? 'Ask us · ' : startsFromOf(f) === 'link' ? 'Button · ' : ''}{f.steps.length} steps · {f.is_enabled ? 'Edit' : 'Hidden'}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label={`${f.is_enabled ? 'Hide' : 'Show'} ${f.name}`}
              className="h-11 w-11 p-0 hover:bg-[#ECEAFF]"
              disabled={togglingId === f.id}
              onClick={() => void toggle(f)}
            >
              {f.is_enabled
                ? <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                : <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label={`Remove ${f.name}`}
              className="h-11 w-11 p-0 hover:bg-[#ECEAFF]"
              disabled={removingId === f.id}
              onClick={() => void remove(f)}
            >
              {removingId === f.id
                ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                : <X className="h-4 w-4 shrink-0" aria-hidden="true" />}
            </Button>
          </div>
        ))}
        {flows === null && !loadFailed && (
          <p className="flex items-center gap-2 text-xs text-gray-400" role="status">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Loading flows...
          </p>
        )}
        {loadFailed && <p className="text-xs text-gray-400">Couldn't load your flows.</p>}
        {flows !== null && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-xl border-gray-200 hover:bg-gray-50"
            disabled={full || preparing}
            title={full ? `Up to ${FLOW_LIMITS.flowsPerWidget} flows` : undefined}
            onClick={() => void add()}
          >
            {preparing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            Add
          </Button>
        )}
      </div>
      <p className="text-xs text-gray-400 mt-1">Allows you to guide the conversation</p>
      {/* Portalled to <body>: outside the editor's <form> (Enter in a builder field must not save the widget). */}
      {editing && createPortal(
        <ContextFlowBuilder
          key={editing.id ?? 'new'}
          flow={editing}
          publicId={widgetIdRef.current}
          domains={domains}
          otherFlows={(flows ?? []).filter((x) => x.id !== (editing.id ?? editingId))}
          askUsOn={askUsOn}
          onSave={save}
          onClose={() => setEditing(null)}
          onPreview={onPreview && domains.length ? (path, from, flowId) => { setEditing(null); onPreview(path, from, flowId); } : undefined}
        />,
        document.body,
      )}
    </div>
  );
}
