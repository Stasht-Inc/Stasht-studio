import { useEffect, useState } from 'react';
import WidgetCommentsSheet from './WidgetCommentsSheet';
import { apiRequest } from '../utils/authUtils';
import { toast } from 'sonner';

export type BeforeAfterItem = {
  id: string;
  beforeUrl: string;
  afterUrl: string;
  beforeCaption: string;
  afterCaption: string;
  /** The saved date, shown like a moment's date ("Dec 7, 2026"). */
  dateText: string | null;
  /** The saved date (yyyy-mm-dd), for editing. */
  date?: string | null;
  afterPostId: string | null;
  widget_order: number;
  createdAt: number;
};

/** Maps a raw widget from the API (widget_type before_after) to the card's shape. */
export function beforeAfterFromRaw(w: any): BeforeAfterItem {
  const data = w?.widget_data || {};
  const rawDate: string = data.date || '';
  // The app saves "Dec 9, 2026"; Studio saves "2026-12-09". Either is shown; without a saved date, the day it was created.
  const parsed = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
    ? new Date(`${rawDate.slice(0, 10)}T00:00:00`)
    : rawDate ? new Date(rawDate) : (w?.created_at ? new Date(w.created_at) : null);
  const dateText = parsed && !isNaN(parsed.getTime())
    ? parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  return {
    id: w?.id?.toString() || `ba_${data.before_url || ''}`,
    beforeUrl: data.before_url || '',
    afterUrl: data.after_url || '',
    beforeCaption: data.before_caption || '',
    afterCaption: data.after_caption || '',
    dateText,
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
export default function BeforeAfterCard({ widget, authorName, authorAvatar, location, memoryId, isAuthenticated, currentUser, onEdit, shareUrl }: {
  widget: BeforeAfterItem;
  authorName?: string | null;
  authorAvatar?: string | null;
  /** The campaign's location, shown on the left of the date row like a moment's. */
  location?: string | null;
  /** The campaign, for the card's own comments. */
  memoryId?: string | number | null;
  isAuthenticated?: boolean;
  currentUser?: { name?: string | null; avatar?: string | null } | null;
  /** The owner's Edit (opens the editor). Omitted when the viewer can't edit. */
  onEdit?: () => void;
  /** The campaign's public link, for Share. Omitted when the campaign isn't published. */
  shareUrl?: string | null;
}) {
  const [showComments, setShowComments] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  // The count shown on the card, loaded once the card appears.
  useEffect(() => {
    if (!memoryId) return;
    let cancelled = false;
    apiRequest(`/memory-images/widgets/${widget.id}/comments`, { method: 'GET' })
      .then((res: any) => {
        const list = res?.data?.data || res?.data || [];
        if (!cancelled && Array.isArray(list)) setCommentCount(list.length);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [memoryId, widget.id]);
  const [showAfter, setShowAfter] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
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
  }, [showAfter]);

  const url = showAfter ? widget.afterUrl : widget.beforeUrl;
  const caption = showAfter ? widget.afterCaption : widget.beforeCaption;
  const current = showAfter ? 1 : 0;
  const [menuOpen, setMenuOpen] = useState(false);
  // Share: the system share sheet where there is one, else copy the link.
  const shareCard = async (url: string) => {
    try {
      if (navigator.share) { await navigator.share({ url, title: authorName || 'Stasht' }); return; }
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      // Cancelled or blocked: nothing to do.
    }
  };
  const initials = (authorName || '').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2) || 'U';

  return (
    <div className="bg-white rounded-2xl shadow-md overflow-hidden">
      <div
        className="relative aspect-[4/5] bg-gray-100 cursor-pointer select-none rounded-t-2xl overflow-hidden"
        onClick={() => setShowAfter((v) => !v)}
        role="button"
        aria-label={`Show ${showAfter ? 'before' : 'after'} photo`}
      >
        {url && <img src={url} alt={showAfter ? 'After' : 'Before'} className="absolute inset-0 w-full h-full object-cover" draggable={false} />}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex gap-1 pointer-events-none">
          {[0, 1].map((index) => (
            <div key={index} className="h-[3px] flex-1 rounded-full bg-white/35 overflow-hidden">
              <div
                className="h-full bg-white rounded-full origin-left"
                style={{ transform: `scaleX(${index < current ? 1 : index === current ? progress : 0})` }}
              />
            </div>
          ))}
        </div>
        <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-full bg-black/55 text-white text-xs font-semibold pointer-events-none">
          {showAfter ? 'After' : 'Before'}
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
          {memoryId && (
            <button
              type="button"
              onClick={() => setShowComments(true)}
              className="flex items-center gap-1 text-sm text-gray-600 hover:text-[#6C60FF] shrink-0"
              aria-label="Comments"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              <span>{commentCount}</span>
            </button>
          )}
          {(onEdit || shareUrl) && (
            <div className="relative shrink-0">
              <button type="button" onClick={() => setMenuOpen((v) => !v)} aria-label="More" className="w-8 h-8 flex items-center justify-center rounded-full text-gray-600 hover:bg-gray-100">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-9 z-20 w-40 rounded-xl bg-white shadow-lg border border-gray-100 py-1">
                  {onEdit && (
                    <button type="button" className="w-full text-left px-3 py-2 text-sm text-gray-800 hover:bg-gray-50" onClick={() => { setMenuOpen(false); onEdit(); }}>Edit</button>
                  )}
                  {shareUrl && (
                    <button type="button" className="w-full text-left px-3 py-2 text-sm text-gray-800 hover:bg-gray-50" onClick={() => { setMenuOpen(false); void shareCard(shareUrl); }}>Share</button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        {memoryId && (
          <WidgetCommentsSheet
            open={showComments}
            onOpenChange={setShowComments}
            memoryId={memoryId}
            widgetId={widget.id}
            onCountChange={setCommentCount}
            authorName={authorName}
            authorAvatar={authorAvatar}
            description={caption}
            isAuthenticated={isAuthenticated}
            currentUser={currentUser}
          />
        )}
        {(location || widget.dateText) && (
          <div className="flex items-center justify-between gap-2 text-sm text-gray-600 mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              {location && (
                <>
                  <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
                  </svg>
                  <span className="truncate">{location}</span>
                </>
              )}
            </div>
            {widget.dateText && (
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span className="whitespace-nowrap">{widget.dateText}</span>
              </div>
            )}
          </div>
        )}
        {caption.trim() && (
          <p className="whitespace-pre-line" style={{ color: '#364153', fontSize: '16px', lineHeight: '24px' }}>{caption}</p>
        )}
      </div>
    </div>
  );
}
