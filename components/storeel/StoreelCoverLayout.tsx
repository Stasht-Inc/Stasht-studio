import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { Calendar, Clock, MapPin, MessageSquare, Share2 } from 'lucide-react';
import { avatarAccent, BRAND_ACCENT, isLightColor } from './lib/avatarAccent';

/**
 * The storeel cover: the photo or video behind the campaign's title, pills, counts, dates, author and Continue.
 * The Studio preview and the published page both render it, so they look the same. The caller supplies the data,
 * the background and the author row; the layout, sizes and Continue colour are fixed here.
 */
export interface StoreelCoverLayoutProps {
  /** The cover's height in the screen's CSS pixels. */
  height: number;
  /** The photo or video behind the cover, with its gradient. Fills the cover. */
  background: ReactNode;
  /** The category and label pills at the top left (their own elements, so the caller keeps their colours). */
  topLeft: ReactNode;
  /** The total number of moments (the clock chip at the top right). */
  momentCount: number;
  commentCount?: number;
  shareCount?: number;
  title?: string;
  location?: string;
  dateRange?: string;
  /** The author row: avatar and name. */
  author: ReactNode;
  /** The avatar picture, read for the Continue colour when no primary colour is set. */
  avatarUrl?: string | null;
  /** The campaign's primary colour; when set it is the Continue colour. */
  primaryColor?: string | null;
  /** Makes Continue a button; otherwise it is a plain label. */
  interactive?: boolean;
  onContinue?: () => void;
  /** 0 to 1: the Continue button fades out as the screen scrolls. */
  continueOpacity?: number;
  /** The cover's kind, so a caller's tests can tell a video cover from a photo. */
  coverKind?: string;
  /** Optional: makes the comment count a button (the published page opens the comments). */
  onComments?: () => void;
  /** False hides the comment count altogether (the published cover, until comments are built there). */
  showComments?: boolean;
  /** Optional: makes the share count a button; the menu it opens is passed as shareMenu. */
  onShare?: () => void;
  shareMenu?: ReactNode;
  shareRef?: Ref<HTMLDivElement>;
}

export function StoreelCoverLayout({
  height, background, topLeft, momentCount, commentCount = 0, shareCount = 0, title, location, dateRange, author,
  avatarUrl, primaryColor = null, interactive = false, onContinue, continueOpacity = 1, coverKind,
  onComments, showComments = true, onShare, shareMenu = null, shareRef,
}: StoreelCoverLayoutProps) {
  // The Continue button takes the avatar's main colour; until it is read (or if it can't be), the brand colour.
  const [accent, setAccent] = useState<string>(BRAND_ACCENT);
  useEffect(() => {
    let live = true;
    avatarAccent(avatarUrl).then((c) => { if (live) setAccent(c ?? BRAND_ACCENT); });
    return () => { live = false; };
  }, [avatarUrl]);
  // A light colour turns the button black, so its white text stays readable.
  const base = primaryColor || accent;
  const buttonColor = isLightColor(base) ? '#000000' : base;
  const continueStyle = { backgroundColor: buttonColor };
  const continueClass = 'flex h-[52px] w-full items-center justify-end rounded-t-xl rounded-b-none px-5 text-[16px] font-semibold text-white shadow-sm';
  return (
    <>
    {/* The photo stays at the top while the title, buttons and moments scroll up over it (as the published page). */}
    <div className="sticky top-0 h-0">
    <div className="absolute inset-x-0 top-0 overflow-hidden" style={{ height }}>
      {background}
    </div>
    </div>
    <div className="pointer-events-none relative" style={{ height }} data-testid="storeel-preview-cover" data-cover-kind={coverKind ?? 'none'}>
      {/* The moment counter (the design's clock chip, top right): the total number of moments. */}
      <div data-testid="storeel-preview-moment-count" className="absolute right-[27px] top-[18px] flex h-10 items-center gap-2 rounded-full bg-black/25 px-4 text-[14px] font-semibold text-white backdrop-blur-sm">
        <Clock className="h-[18px] w-[18px]" aria-hidden="true" />{momentCount}
      </div>
      <div className="pointer-events-auto absolute inset-x-0 bottom-0 px-4 text-white" style={{ paddingBottom: 69 }}>
        <div className="flex h-[35px] items-center gap-[5px]">
          {topLeft}
          <span className="pointer-events-auto ml-auto flex flex-shrink-0 items-center gap-2 text-[13px]">
            {showComments ? (onComments ? (
              <button type="button" onClick={onComments} className="flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-[13px] backdrop-blur-sm"><MessageSquare className="h-[18px] w-[18px]" aria-hidden="true" />{commentCount}</button>
            ) : (
              <span aria-hidden="true" className="flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-[13px] backdrop-blur-sm"><MessageSquare className="h-[18px] w-[18px]" aria-hidden="true" />{commentCount}</span>
            )) : null}
            <div className="relative" ref={shareRef}>
              {onShare ? (
                <button type="button" onClick={onShare} className="flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-[13px] backdrop-blur-sm"><Share2 className="h-[18px] w-[18px]" aria-hidden="true" />{shareCount}</button>
              ) : (
                <span aria-hidden="true" className="flex h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-[13px] backdrop-blur-sm"><Share2 className="h-[18px] w-[18px]" aria-hidden="true" />{shareCount}</span>
              )}
              {shareMenu}
            </div>
          </span>
        </div>
        {/* No title yet: no row, so no empty band. */}
        {title ? (
          <div className="mt-1 flex min-h-[36px] items-start gap-3">
            <p data-testid="storeel-preview-title" className="line-clamp-2 min-w-0 flex-1 break-words text-[29px] font-bold leading-[36px]">{title}</p>
          </div>
        ) : null}
        {location || dateRange ? (
          <div className="mt-[6px] flex h-5 min-w-0 items-center gap-4 text-[13.5px]">
            {location ? <span className="flex min-w-0 items-center gap-[6px]"><MapPin className="h-[17px] w-[17px] flex-shrink-0" aria-hidden="true" /><span className="truncate">{location}</span></span> : null}
            {dateRange ? <span className="flex flex-shrink-0 items-center gap-[6px]"><Calendar className="h-[17px] w-[17px]" aria-hidden="true" />{dateRange}</span> : null}
          </div>
        ) : null}
        {author}
        {/* The app's Continue: full width, the label on the right, down to the timeline. */}
        <div className="absolute bottom-0 left-4 right-4 z-30 flex" style={{ opacity: continueOpacity, pointerEvents: continueOpacity < 0.05 ? 'none' : 'auto' }}>
          {interactive ? (
            <button type="button" onClick={onContinue} data-testid="storeel-preview-continue" style={continueStyle}
              className={`${continueClass} hover:opacity-90 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/70`}>
              Continue
            </button>
          ) : (
            <span aria-hidden="true" style={continueStyle} className={continueClass}>Continue</span>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
