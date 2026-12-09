import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Upload, X } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import ToneSelectionModal from './ToneSelectionModal';
import { AddCaptionLinks, RetryAIAssistButton } from './AddCaptionLinks';
import { aiCreditsAPI } from '../services/aiCreditsAPI';
import { recheckMemoryLimit } from '../hooks/useMemoryLimit';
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

/** The picked photo as a data URL: the AI caption endpoint reads a picture that is not uploaded yet this way
 *  (as AddMomentModal and RequestMomentModal send it). */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read')));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * One photo (Before or After) and its caption. The caption uses the moment card's own "+ Add caption" / "AI suggest"
 * links and the same flow as PostCard: AI suggest checks credits, asks for the tone (ToneSelectionModal), writes the
 * caption from the photo (POST /memory-images/suggested-description, 1 AI credit), and "Retry AI Assist" asks again
 * at no extra credit.
 */
function PhotoSlotEditor({ label, slot, onChange, memoryId, disabled }: {
  label: 'Before' | 'After';
  slot: Slot;
  onChange: (next: Slot) => void;
  memoryId: string | number;
  disabled: boolean;
}) {
  const key = label.toLowerCase();
  const today = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const inputId = `before-after-${key}-file`;
  const aiSuggestButtonRef = useRef<HTMLButtonElement>(null);
  const [isAddingCaption, setIsAddingCaption] = useState(false);
  const [isToneModalOpen, setIsToneModalOpen] = useState(false);
  const [isAISuggesting, setIsAISuggesting] = useState(false);
  const [isRetryingAI, setIsRetryingAI] = useState(false);
  const [hasAISuggestion, setHasAISuggestion] = useState(false);
  const [selectedTone, setSelectedTone] = useState('personal');
  // The latest slot, so an answer that arrives after the photo was replaced is dropped and typing is never lost.
  const slotRef = useRef(slot);
  slotRef.current = slot;

  const showCaptionField = isAddingCaption || slot.caption !== '';

  const handleAISuggest = async () => {
    if (!slot.file || isAISuggesting) return;
    try {
      const creditCheck = await aiCreditsAPI.checkSufficientCredits('ai_captions', 1);
      if (creditCheck && creditCheck.has_sufficient_credits) {
        setIsToneModalOpen(true);
      } else {
        toast.error('You have run out of AI credits. Please purchase more to continue.');
      }
    } catch {
      // As PostCard: a failed check still opens the tone chooser.
      setIsToneModalOpen(true);
    }
  };

  const suggest = async (tone: string, noCredit: boolean) => {
    const file = slotRef.current.file;
    if (!file) return;
    const image = await readAsDataUrl(file);
    const response = await dashboardAPI.getSuggestedDescription(image, tone, memoryId ? String(memoryId) : undefined, noCredit);
    if (slotRef.current.file !== file) return;
    if (response.success && response.data?.description) {
      onChange({ ...slotRef.current, caption: response.data.description });
      setIsAddingCaption(true);
      setHasAISuggestion(true);
      toast.success(noCredit ? 'New AI suggestion generated!' : 'AI suggestion generated!');
      recheckMemoryLimit();
    } else {
      toast.error(response.error || (noCredit ? 'Failed to retry AI suggestion' : 'Failed to get AI suggestion'));
    }
  };

  const handleToneSelect = async (tone: string) => {
    setSelectedTone(tone);
    setIsToneModalOpen(false);
    setIsAISuggesting(true);
    try { await suggest(tone, false); }
    catch { toast.error('Failed to get AI suggestion'); }
    finally { setIsAISuggesting(false); }
  };

  const handleRetryAISuggestion = async () => {
    if (isRetryingAI) return;
    setIsRetryingAI(true);
    try { await suggest(selectedTone, true); }
    catch { toast.error('Failed to retry AI suggestion'); }
    finally { setIsRetryingAI(false); }
  };

  return (
    <div className="flex flex-col gap-2" data-testid={`before-after-${key}`}>
      <p className="text-[14px] md:text-sm font-medium text-gray-900">{label}</p>
      <input
        id={inputId}
        type="file"
        accept="image/*"
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          onChange({ file, preview: URL.createObjectURL(file), caption: slot.caption });
          setHasAISuggestion(false);
          e.target.value = '';
        }}
      />
      {slot.preview ? (
        <div className="relative rounded-lg border border-gray-200 overflow-hidden">
          <img src={slot.preview} alt={label} className="w-full h-56 object-cover" />
          <button
            type="button"
            aria-label={`Remove ${key} photo`}
            disabled={disabled}
            onClick={() => { onChange({ file: null, preview: null, caption: slot.caption }); setHasAISuggestion(false); }}
            className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        // The photo box of Request a Moment (RequestMomentModal).
        <label
          htmlFor={inputId}
          className="flex flex-col items-center justify-center gap-2 w-full py-8 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:border-[#6C60FF] hover:bg-[#6C60FF]/5 transition-colors"
        >
          <Upload className="w-6 h-6 text-[#6C60FF]" />
          <span className="text-[14px] md:text-sm font-medium text-[#6C60FF]">Choose {key} photo</span>
        </label>
      )}
      {slot.preview && <p className="text-xs text-gray-500">{today}</p>}

      {showCaptionField ? (
        <div className="space-y-2">
          <Textarea
            value={slot.caption}
            onChange={(e) => onChange({ ...slot, caption: e.target.value })}
            placeholder={`Write a caption for the ${key} photo...`}
            aria-label={`${label} caption`}
            data-testid={`before-after-${key}-caption`}
            disabled={disabled}
            className="text-sm resize-none border-gray-300 focus:border-black placeholder:text-gray-400 text-gray-900 !field-sizing-normal"
            style={{ minHeight: '96px', maxHeight: '240px', overflowY: 'auto', outline: 'none', boxShadow: 'none' }}
            autoFocus={isAddingCaption && !hasAISuggestion}
          />
          <div className="flex items-center justify-between gap-2">
            {slot.caption.trim() && hasAISuggestion ? (
              <RetryAIAssistButton onRetry={handleRetryAISuggestion} isRetrying={isRetryingAI} disabled={disabled} testId={`before-after-${key}-retry`} />
            ) : <div />}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { onChange({ ...slot, caption: '' }); setIsAddingCaption(false); setHasAISuggestion(false); }}
              className="text-gray-500 hover:text-gray-700 text-base h-6 px-2"
              disabled={disabled}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <AddCaptionLinks
          addLabel="Add caption"
          onAdd={() => setIsAddingCaption(true)}
          onAISuggest={() => { void handleAISuggest(); }}
          isAISuggesting={isAISuggesting}
          aiSuggestButtonRef={aiSuggestButtonRef}
          aiDisabled={!slot.file || disabled}
          testIdPrefix={`before-after-${key}`}
        />
      )}

      <ToneSelectionModal
        isOpen={isToneModalOpen}
        onClose={() => setIsToneModalOpen(false)}
        onToneSelect={(tone) => { void handleToneSelect(tone); }}
        buttonRef={aiSuggestButtonRef}
      />
    </div>
  );
}

/** Editor for a Before & After widget: one photo before, one after, each with a caption. Same shell as the other
 *  widget editors (WidgetEditorDialogs, RequestMomentModal): white panel, full screen on phones with a pinned footer. */
export default function BeforeAfterEditor({ open, onOpenChange, memoryId, afterPostId, widgetOrder, onSaved, postWidget }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memoryId: string | number;
  afterPostId: string | number | null;
  widgetOrder: number;
  /** The page's own widget POST, which places the widget at the "+" it came from. Without it: a plain POST. */
  postWidget?: (body: { widget_type: string; after_post_id: string | null; widget_order: number; widget_data?: unknown }) => Promise<any>;
  onSaved?: () => void;
}) {
  const [before, setBefore] = useState<Slot>(emptySlot());
  const [after, setAfter] = useState<Slot>(emptySlot());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setBefore(emptySlot()); setAfter(emptySlot()); }
  }, [open]);

  const canSave = !!before.file && !!after.file && !saving;

  const close = (next: boolean) => {
    // Never yank the form away mid-save; the request is already in flight.
    if (!next && saving) return;
    onOpenChange(next);
  };

  const save = async () => {
    if (!before.file || !after.file) return;
    setSaving(true);
    try {
      const beforeUrl = await uploadWidgetPhoto(memoryId, before.file);
      const afterUrl = await uploadWidgetPhoto(memoryId, after.file);
      const body = {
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
        };
      const res = postWidget
        ? await postWidget(body as Parameters<typeof postWidget>[0])
        : await apiRequest(`/memories/${memoryId}/widgets`, { method: 'POST', body: JSON.stringify(body) });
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
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        // Holds picked photos and typed captions, so only the X, Cancel or Save close it (as Request a Moment). This also
        // keeps a click in the tone chooser, which sits outside the panel, from closing it.
        onInteractOutside={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        data-testid="before-after-dialog"
        className="max-w-none md:max-w-[480px] w-full h-full md:h-auto md:max-h-[90vh] bg-white p-0 md:p-6 border-0 shadow-xl md:rounded-lg rounded-none top-0 left-0 translate-x-0 translate-y-0 md:top-[50%] md:left-[50%] md:translate-x-[-50%] md:translate-y-[-50%] flex flex-col [&>button[data-slot=dialog-default-close]]:hidden md:[&>button[data-slot=dialog-default-close]]:flex"
      >
        {/* Mobile Header with title + close */}
        <div className="flex md:hidden items-center justify-between px-4 py-3 border-b border-gray-100 flex-shrink-0">
          <h4 className="font-semibold text-[18px] md:text-lg text-gray-900">Add Before & After</h4>
          <DialogClose asChild>
            <Button variant="ghost" size="sm" disabled={saving} className="h-10 w-10 p-0 hover:bg-gray-100 rounded-full" aria-label="Close">
              <X className="!w-[28px] !h-[28px] text-black" />
            </Button>
          </DialogClose>
        </div>
        {/* Scrollable form body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 md:px-0 md:py-0 md:pr-1">
          <div className="space-y-6">
            <DialogHeader className="space-y-1 pb-2 text-left hidden md:block">
              <DialogTitle className="text-xl md:text-lg font-semibold text-gray-900">Add Before & After</DialogTitle>
            </DialogHeader>
            <PhotoSlotEditor label="Before" slot={before} onChange={setBefore} memoryId={memoryId} disabled={saving} />
            <PhotoSlotEditor label="After" slot={after} onChange={setAfter} memoryId={memoryId} disabled={saving} />
          </div>
        </div>
        {/* Footer action buttons - pinned to bottom on mobile */}
        <div className="flex-shrink-0 flex justify-end gap-3 px-5 py-3 pb-[50px] md:px-0 md:py-0 md:pb-0 md:pt-4 border-t md:border-t-0 border-gray-100">
          <Button
            variant="outline"
            onClick={() => close(false)}
            disabled={saving}
            className="h-12 md:h-10 px-6 text-[14px] md:text-sm border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </Button>
          <Button
            disabled={!canSave}
            onClick={save}
            className="h-12 md:h-10 px-6 text-[14px] md:text-sm bg-[#6C60FF] hover:bg-[#5A52E6] text-white disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
