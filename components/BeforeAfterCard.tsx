import { useEffect, useState } from 'react';

export type BeforeAfterItem = {
  id: string;
  beforeUrl: string;
  afterUrl: string;
  beforeCaption: string;
  afterCaption: string;
  afterPostId: string | null;
  widget_order: number;
  createdAt: number;
};

/** Maps a raw widget from the API (widget_type before_after) to the card's shape. */
export function beforeAfterFromRaw(w: any): BeforeAfterItem {
  const data = w?.widget_data || {};
  return {
    id: w?.id?.toString() || `ba_${data.before_url || ''}`,
    beforeUrl: data.before_url || '',
    afterUrl: data.after_url || '',
    beforeCaption: data.before_caption || '',
    afterCaption: data.after_caption || '',
    afterPostId: w?.after_post_id ? w.after_post_id.toString() : null,
    widget_order: w?.widget_order ?? 0,
    createdAt: w?.created_at ? new Date(w.created_at).getTime() : 0,
  };
}

const SECONDS_PER_SIDE = 5;
const STEPS = 100;

/**
 * Before & After on the timeline: one photo at a time, with segmented bars at the top (Before, then After).
 * The current bar fills over 5 seconds, then the other photo shows, and the cycle repeats.
 * Tapping the photo switches sides straight away.
 */
export default function BeforeAfterCard({ widget }: { widget: BeforeAfterItem }) {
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

  return (
    <div className="w-full rounded-2xl bg-white overflow-hidden border border-gray-200">
      <div
        className="relative w-full aspect-[10/11] bg-gray-100 cursor-pointer select-none"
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
      {caption && <p className="p-3 text-sm text-gray-800 break-words">{caption}</p>}
    </div>
  );
}
