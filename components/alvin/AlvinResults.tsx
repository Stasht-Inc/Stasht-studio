import { useState } from 'react';
import type { AlvinLeadDraft, AlvinResultRow, AlvinResults as Results } from '../../services/alvinAPI';

// Alvin v3 (contract §1, §3): what Alvin found in the account, listed under its answer (meta.results), and a reply it
// wrote for one lead (meta.draft). Built in the panel's own card style (AlvinActionCard), no new visual language.

const GRADIENT = 'linear-gradient(135deg, #ff60e0 0%, #6c60ff 100%)';
const CARD = 'mt-[7px] w-full max-w-[290px] rounded-[14px] border border-[#e0deff] bg-white shadow-[0_2px_10px_rgba(108,96,255,0.08)] text-[12.25px] leading-[18px] text-[#1e2939]';
const PILL = 'shrink-0 max-w-[96px] truncate px-[7px] py-[1px] rounded-full bg-[#f0eeff] text-[#6c60ff] text-[10.5px] font-semibold leading-[15px]';
const SMALL_BUTTON =
  'shrink-0 inline-flex items-center h-[26px] px-[10px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[11.5px] font-medium text-[#6c60ff] hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]';

// "now", "5m ago", "2h ago", "3d ago", then the date.
export function shortAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const MAX_ROWS = 10;

export function AlvinResults({
  results,
  onOpen,
  onSeeAll,
}: {
  results: Results;
  onOpen: (open: NonNullable<AlvinResultRow['open']>) => void;
  onSeeAll: (page: string) => void;
}) {
  const rows = (results.rows ?? []).slice(0, MAX_ROWS);
  if (rows.length === 0) return null;
  const total = typeof results.total === 'number' ? results.total : rows.length;
  return (
    <div className={`${CARD} overflow-hidden`} data-name="AlvinResults">
      <div className="flex items-baseline justify-between gap-[8px] px-[12px] pt-[9px] pb-[6px]">
        <p className="min-w-0 truncate font-semibold text-[12.5px] text-[#101828]">{results.title}</p>
        <span className="shrink-0 text-[11px] text-[#6a7282] tabular-nums">{total}</span>
      </div>
      <ul className="flex flex-col border-t border-[#f0eeff]">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-[8px] px-[12px] py-[7px] border-b border-[#f0eeff] last:border-b-0" data-name="AlvinResultRow">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-[6px] min-w-0">
                <p className="min-w-0 truncate font-semibold text-[12.25px] text-[#1e2939]">{r.label}</p>
                {r.badge ? <span className={PILL} title={r.badge}>{r.badge}</span> : null}
              </div>
              {(r.sub || r.time) && (
                <p className="flex min-w-0 gap-[5px] text-[11px] leading-[15px] text-[#6a7282]">
                  {r.sub ? <span className="min-w-0 truncate">{r.sub}</span> : null}
                  {r.time ? <span className="shrink-0 text-[#99a1af]">{r.sub ? '· ' : ''}{shortAgo(r.time)}</span> : null}
                </p>
              )}
            </div>
            {r.open?.kind && r.open.id ? (
              <button type="button" onClick={() => onOpen(r.open!)} className={SMALL_BUTTON} aria-label={`Open ${r.label}`}>
                Open
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {results.more?.page ? (
        <div className="px-[12px] py-[7px] border-t border-[#f0eeff] bg-[#faf9ff]">
          <button
            type="button"
            onClick={() => onSeeAll(results.more!.page)}
            title={results.more.label}
            data-name="AlvinResultsSeeAll"
            className="inline-flex items-center gap-[4px] text-[12px] font-medium text-[#6c60ff] hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] rounded-[4px]"
          >
            See all
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AlvinDraft({ draft, onUse }: { draft: AlvinLeadDraft; onUse: (draft: AlvinLeadDraft) => void }) {
  const [used, setUsed] = useState(false);
  if (!draft.body) return null;
  const email = draft.channel === 'email';
  return (
    <div className={`${CARD} px-[13px] py-[12px]`} data-name="AlvinDraft">
      <div className="flex items-center justify-between gap-[8px]">
        <p className="min-w-0 truncate font-semibold text-[13px] text-[#101828]">{draft.lead_name || 'Reply'}</p>
        <span className={PILL}>{email ? 'Email' : 'Text'}</span>
      </div>
      {email && draft.subject ? (
        <div className="mt-[8px] flex flex-col">
          <span className="text-[11px] text-[#99a1af]">Subject</span>
          <span className="break-words">{draft.subject}</span>
        </div>
      ) : null}
      <p className="mt-[8px] rounded-[10px] border border-[#f0eeff] bg-[#faf9ff] px-[10px] py-[8px] whitespace-pre-wrap break-words" data-name="AlvinDraftBody">
        {draft.body}
      </p>
      <button
        type="button"
        onClick={() => {
          onUse(draft);
          setUsed(true);
        }}
        className="mt-[10px] h-[30px] px-[13px] rounded-[9px] text-white text-[12px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] focus-visible:ring-offset-1"
        style={{ backgroundImage: GRADIENT }}
      >
        Use this reply
      </button>
      {used && (
        <p role="status" className="mt-[7px] text-[11px] text-[#6a7282]">In the message box. Press Send when ready.</p>
      )}
    </div>
  );
}
