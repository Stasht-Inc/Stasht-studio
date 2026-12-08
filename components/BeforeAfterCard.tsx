import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiRequest } from '../utils/authUtils';
import { uploadWidgetPhoto } from './BeforeAfterEditor';

export type BeforeAfterItem = {
  id: string;
  beforeUrl: string;
  afterUrl: string;
  beforeCaption: string;
  afterCaption: string;
  /** The saved date, shown like a moment's date ("Dec 7, 2026"). */
  dateText: string | null;
  /** The date as stored (yyyy-MM-dd), for saving the widget again. */
  dateRaw: string;
  afterPostId: string | null;
  widget_order: number;
  createdAt: number;
};

/** Maps a raw widget from the API (widget_type before_after) to the card's shape. */
export function beforeAfterFromRaw(w: any): BeforeAfterItem {
  const data = w?.widget_data || {};
  const rawDate: string = data.date || '';
  const dateText = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
    ? new Date(`${rawDate.slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  return {
    id: w?.id?.toString() || `ba_${data.before_url || ''}`,
    beforeUrl: data.before_url || '',
    afterUrl: data.after_url || '',
    beforeCaption: data.before_caption || '',
    afterCaption: data.after_caption || '',
    dateText,
    dateRaw: rawDate,
    afterPostId: w?.after_post_id ? w.after_post_id.toString() : null,
    widget_order: w?.widget_order ?? 0,
    createdAt: w?.created_at ? new Date(w.created_at).getTime() : 0,
  };
}

const SECONDS_PER_SIDE = 5;
const STEPS = 100;

/**
 * Before & After, laid out like a published moment card: white rounded card, photo on top (4:5), then the author's
 * avatar and name, the date, and the caption for the side showing. Segmented bars at the top of the photo: the
 * current one fills over 5 seconds, then the other photo shows, and the cycle repeats. Tapping the photo switches sides.
 */
export default function BeforeAfterCard({ widget, authorName, authorAvatar, memoryId, onPhotoAdded }: {
  widget: BeforeAfterItem;
  authorName?: string | null;
  authorAvatar?: string | null;
  /** The campaign, for adding a missing photo. Only the owner's editable view passes it. */
  memoryId?: string | number;
  /** Called with the widget's new photos after one is added. */
  onPhotoAdded?: (widgetId: string, beforeUrl: string, afterUrl: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [showAfter, setShowAfter] = useState(false);
  const [progress, setProgress] = useState(0);
  // A card can have only one photo; then that photo shows, and nothing switches.
  const hasBoth = !!widget.beforeUrl && !!widget.afterUrl;
  const displayAfter = hasBoth ? showAfter : (!widget.beforeUrl && !!widget.afterUrl);

  useEffect(() => {
    if (!hasBoth) { setProgress(0); return; }
    // Each side fills its bar, then switches. A tap restarts this effect, so the bar starts again.
    setProgress(0);
    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      setProgress(step / STEPS);
      if (step >= STEPS) {
        window.clearInterval(timer);
        setShowAfter((current) => !current);
      }
    }, (SECONDS_PER_SIDE * 1000) / STEPS);
    return () => window.clearInterval(timer);
  }, [showAfter, hasBoth]);

  const url = displayAfter ? widget.afterUrl : widget.beforeUrl;
  const caption = displayAfter ? widget.afterCaption : widget.beforeCaption;
  const current = displayAfter ? 1 : 0;
  const segments = hasBoth ? [0, 1] : [0];
  const initials = (authorName || '').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2) || 'U';

  // Adds the missing photo, then saves the widget with both sides.
  const addMissingPhoto = async (file: File) => {
    if (!memoryId) return;
    setAdding(true);
    try {
      const uploaded = await uploadWidgetPhoto(memoryId, file);
      const addingAfter = !widget.afterUrl && !!widget.beforeUrl;
      const newBefore = addingAfter ? widget.beforeUrl : uploaded;
      const newAfter = addingAfter ? uploaded : widget.afterUrl;
      const res = await apiRequest(`/memories/${memoryId}/widgets/${widget.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          widget_data: {
            before_url: newBefore || null,
            after_url: newAfter || null,
            before_caption: widget.beforeCaption,
            after_caption: widget.afterCaption,
            date: widget.dateRaw,
          },
        }),
      });
      if (!res.success) throw new Error('save failed');
      onPhotoAdded?.(widget.id, newBefore, newAfter);
    } catch {
      toast.error('Could not add the photo');
    } finally {
      setAdding(false);
    }
  };
  const missing = !hasBoth ? (widget.beforeUrl ? 'after' : 'before') : null;

  return (
    <div className="bg-white rounded-2xl shadow-md overflow-hidden">
      <div
        className="relative aspect-[4/5] bg-gray-100 cursor-pointer select-none rounded-t-2xl overflow-hidden"
        onClick={() => { if (hasBoth) setShowAfter((v) => !v); }}
        role={hasBoth ? 'button' : undefined}
        aria-label={hasBoth ? `Show ${displayAfter ? 'before' : 'after'} photo` : undefined}
      >
        {url && <img src={url} alt={displayAfter ? 'After' : 'Before'} className="absolute inset-0 w-full h-full object-cover" draggable={false} />}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex gap-1 pointer-events-none">
          {segments.map((index) => (
            <div key={index} className="h-[3px] flex-1 rounded-full bg-white/35 overflow-hidden">
              <div
                className="h-full bg-white rounded-full origin-left"
                style={{ transform: `scaleX(${index < current ? 1 : index === current ? (hasBoth ? progress : 1) : 0})` }}
              />
            </div>
          ))}
        </div>
        <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/55 text-white text-xs font-semibold pointer-events-none">
          {displayAfter ? 'After' : 'Before'}
        </span>
      </div>
      <div className="px-4 pt-4 pb-4 bg-white">
        <div className={`flex items-center justify-between gap-2 ${widget.dateText ? 'mb-2' : caption.trim() ? 'mb-3' : 'mb-0'}`}>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="h-10 w-10 rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-gradient-to-br from-[#6C60FF] to-purple-600 text-white text-sm font-medium relative">
              {authorAvatar && (
                <img src={authorAvatar} alt="" className="absolute inset-0 w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
              )}
              <span>{initials}</span>
            </div>
            <p className="text-base font-medium text-gray-900 truncate">{authorName || ''}</p>
          </div>
        </div>
        {widget.dateText && (
          <div className="flex items-center gap-1.5 text-sm text-gray-600 mb-3">
            <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span className="whitespace-nowrap">{widget.dateText}</span>
          </div>
        )}
        {caption.trim() && (
          <p className="whitespace-pre-line" style={{ color: '#364153', fontSize: '16px', lineHeight: '24px' }}>{caption}</p>
        )}
      </div>
        {memoryId && missing && (
          <label className="inline-block mt-3 text-sm font-medium cursor-pointer" style={{ color: '#6C60FF' }}>
            {adding ? 'Adding…' : `+ Add ${missing} photo`}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={adding}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) addMissingPhoto(file);
                e.target.value = '';
              }}
            />
          </label>
        )}
    </div>
  );
}
