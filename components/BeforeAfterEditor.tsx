import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { apiRequest, dashboardAPI, getApiBaseUrl, tokenUtils } from '../utils/authUtils';

type Slot = { file: File | null; preview: string | null; caption: string };

const emptySlot = (): Slot => ({ file: null, preview: null, caption: '' });

/** Uploads one photo for a Before & After widget and returns its public URL. */
async function uploadWidgetPhoto(memoryId: string | number, file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file);
  const token = tokenUtils.getToken();
  const res = await fetch(`${getApiBaseUrl()}/memories/${memoryId}/widgets/photo`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const json = await res.json().catch(() => ({}));
  const url = json?.data?.url ?? json?.url;
  if (!res.ok || !url) throw new Error(json?.message || 'The photo did not upload.');
  return url as string;
}

/** Reads a picked photo as a data URL, the form the AI description endpoint takes. */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function PhotoSlotEditor({ label, slot, onChange, busy, onAssist }: {
  label: 'Before' | 'After';
  slot: Slot;
  onChange: (next: Slot) => void;
  busy: boolean;
  onAssist: () => void;
}) {
  const today = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-gray-900">{label}</p>
      {slot.preview ? (
        <div className="relative rounded-xl overflow-hidden">
          <img src={slot.preview} alt={label} className="w-full h-56 object-cover rounded-xl" />
          <button
            type="button"
            aria-label={`Remove ${label.toLowerCase()} photo`}
            onClick={() => onChange({ file: null, preview: null, caption: slot.caption })}
            className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center"
          >×</button>
        </div>
      ) : (
        <label className="flex items-center justify-center h-40 rounded-xl bg-gray-100 text-[#6C60FF] text-sm font-medium cursor-pointer hover:bg-gray-200">
          Choose {label.toLowerCase()} photo
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              onChange({ file, preview: URL.createObjectURL(file), caption: slot.caption });
              e.target.value = '';
            }}
          />
        </label>
      )}
      {slot.preview && <p className="text-xs text-gray-500">{today}</p>}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={slot.caption}
          placeholder="Add caption..."
          onChange={(e) => onChange({ ...slot, caption: e.target.value })}
          className="flex-1 min-w-0 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:border-[#6C60FF]"
        />
        {slot.preview && slot.caption.trim() === '' && (
          <button
            type="button"
            disabled={busy}
            onClick={onAssist}
            className="shrink-0 text-sm font-medium text-[#6C60FF] disabled:opacity-50"
          >
            {busy ? 'Thinking…' : 'AI Assist'}
          </button>
        )}
      </div>
    </div>
  );
}

/** Editor for a Before & After widget: one photo before, one after, each with a caption. */
/** A saved Before & After being edited (the page's own copy of the card). */
export type EditingWidget = { id: string; beforeUrl: string; afterUrl: string; beforeCaption: string; afterCaption: string; date?: string | null };
export type SavedWidget = { id: string; beforeUrl: string; afterUrl: string; beforeCaption: string; afterCaption: string; date: string };

export default function BeforeAfterEditor({ open, onOpenChange, memoryId, afterPostId, widgetOrder, onSaved, editing }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memoryId: string | number;
  afterPostId: string | number | null;
  widgetOrder: number;
  onSaved?: (updated?: SavedWidget) => void;
  /** Set to edit this saved Before & After instead of adding one. */
  editing?: EditingWidget | null;
}) {
  const [before, setBefore] = useState<Slot>(emptySlot());
  const [after, setAfter] = useState<Slot>(emptySlot());
  const [saving, setSaving] = useState(false);
  const [beforeBusy, setBeforeBusy] = useState(false);
  const [afterBusy, setAfterBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setBefore({ file: null, preview: editing.beforeUrl, caption: editing.beforeCaption });
      setAfter({ file: null, preview: editing.afterUrl, caption: editing.afterCaption });
    } else {
      setBefore(emptySlot()); setAfter(emptySlot());
    }
  }, [open, editing]);

  /** AI Assist: writes a caption for this photo (the same request the moment modal uses). */
  const assist = async (slot: Slot, setSlot: (next: Slot) => void, setBusy: (b: boolean) => void) => {
    if (!slot.file) return;
    setBusy(true);
    try {
      const dataUrl = await readAsDataUrl(slot.file);
      const res = await dashboardAPI.getSuggestedDescription(dataUrl, 'personal', String(memoryId));
      const text = res.success ? String(res.data?.description ?? '').trim() : '';
      if (!text) { toast.error('No suggestion came back. Try again.'); return; }
      setSlot({ ...slot, caption: text });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI Assist failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const canSave = editing ? !!before.preview && !!after.preview && !saving : !!before.file && !!after.file && !saving;

  const save = async () => {
    if (editing) {
      // Editing: a photo that wasn't changed keeps its saved URL.
      setSaving(true);
      try {
        const beforeUrl = before.file ? await uploadWidgetPhoto(memoryId, before.file) : editing.beforeUrl;
        const afterUrl = after.file ? await uploadWidgetPhoto(memoryId, after.file) : editing.afterUrl;
        const date = editing.date || new Date().toISOString().slice(0, 10);
        const res = await apiRequest(`/memories/${memoryId}/widgets/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            widget_data: { before_url: beforeUrl, after_url: afterUrl, before_caption: before.caption, after_caption: after.caption, date },
          }),
        });
        if (!res.success) { toast.error('Failed to save Before & After'); return; }
        toast.success('Before & After saved');
        onSaved?.({ id: editing.id, beforeUrl, afterUrl, beforeCaption: before.caption, afterCaption: after.caption, date });
        onOpenChange(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to save Before & After');
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!before.file || !after.file) return;
    setSaving(true);
    try {
      const beforeUrl = await uploadWidgetPhoto(memoryId, before.file);
      const afterUrl = await uploadWidgetPhoto(memoryId, after.file);
      const res = await apiRequest(`/memories/${memoryId}/widgets`, {
        method: 'POST',
        body: JSON.stringify({
          widget_type: 'before_after',
          after_post_id: afterPostId,
          widget_order: widgetOrder,
          widget_data: {
            before_url: beforeUrl,
            after_url: afterUrl,
            before_caption: before.caption,
            after_caption: after.caption,
            date: new Date().toISOString().slice(0, 10),
          },
        }),
      });
      if (!res.success) { toast.error('Failed to add Before & After'); return; }
      toast.success('Before & After added');
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add Before & After');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold text-gray-900">{editing ? 'Edit Before & After' : 'Add Before & After'}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-6 max-h-[70vh] overflow-y-auto pr-1">
          <PhotoSlotEditor
            label="Before"
            slot={before}
            onChange={setBefore}
            busy={beforeBusy}
            onAssist={() => assist(before, setBefore, setBeforeBusy)}
          />
          <PhotoSlotEditor
            label="After"
            slot={after}
            onChange={setAfter}
            busy={afterBusy}
            onAssist={() => assist(after, setAfter, setAfterBusy)}
          />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!canSave} onClick={save} className="bg-[#6C60FF] hover:bg-[#5B50E6] text-white">
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
