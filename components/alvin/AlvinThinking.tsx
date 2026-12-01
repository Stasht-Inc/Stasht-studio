import { useEffect, useId, useState } from 'react';
import type { AlvinLiveStep, AlvinStep } from '../../services/alvinAPI';

// Alvin's "Thinking" steps (handoff-20261114/alvin-thinking-contract.md, "What the person sees"). Layout from Deepak's
// reference: spinner + "Thinking…" + seconds on the right, steps on a thin grey line, small grey detail chips.
// Alvin's own gradient for the spinner; everything else grey (no new palette). Shimmer / spin stop under
// prefers-reduced-motion (styles/globals.css .alvin-shimmer-*, motion-reduce:animate-none).

/** "N sec" from milliseconds: rounded, at least 1 (contract §3). */
export function secondsLabel(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))} sec`;
}

function Spinner() {
  const gid = useId().replace(/:/g, '');
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" data-name="AlvinThinkingSpinner">
      <defs>
        <linearGradient id={`alvin-spin-${gid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="15%" stopColor="#ff60e0" />
          <stop offset="60%" stopColor="#6c60ff" />
        </linearGradient>
      </defs>
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="#ede9ff" strokeWidth="2" />
      <path d="M8 1.5a6.5 6.5 0 0 1 6.5 6.5" fill="none" stroke={`url(#alvin-spin-${gid})`} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#99a1af" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function Chips({ detail }: { detail?: string[] }) {
  if (!detail?.length) return null;
  return (
    <div className="flex flex-wrap gap-[4px] pl-[18px]">
      {detail.map((d, i) => (
        <span key={i} className="inline-flex items-center h-[22px] px-[8px] rounded-full bg-[#f3f4f6] text-[12px] leading-[16px] text-[#4a5565] max-w-full truncate">
          {d}
        </span>
      ))}
    </div>
  );
}

/** Steps on the thin grey line. `current` = index of the step still running (shimmers); -1 = all done. */
function StepList({ steps, current }: { steps: (AlvinStep | AlvinLiveStep)[]; current: number }) {
  return (
    <ol className="flex flex-col gap-[7px]" data-name="AlvinThinkingSteps">
      {steps.map((s, i) => {
        const now = i === current;
        return (
          <li key={'id' in s && s.id ? s.id : i} className="flex flex-col gap-[4px] min-w-0" data-step-state={now ? 'current' : 'done'}>
            <div className="flex items-start gap-[6px] min-w-0">
              <span className="h-[17px] w-[12px] flex items-center justify-center shrink-0">
                {now ? <span className="size-[6px] rounded-full bg-[#99a1af]" aria-hidden="true" /> : <Check />}
              </span>
              <span className={`text-[12px] leading-[17px] break-words min-w-0 ${now ? 'alvin-shimmer-text text-[#364153]' : 'text-[#6a7282]'}`}>{s.label}</span>
            </div>
            <Chips detail={s.detail} />
          </li>
        );
      })}
    </ol>
  );
}

/** While Alvin works: "Thinking…" (or "Working…" on a card) + live seconds + shimmer lines, then the steps. */
export function AlvinThinking({ label, startedAt, steps }: { label: string; startedAt: number; steps: AlvinLiveStep[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const seconds = Math.max(1, Math.floor((now - startedAt) / 1000));
  const current = steps[steps.length - 1];
  return (
    <div className="w-full min-w-0" data-name="AlvinThinking">
      <div className="flex items-center gap-[8px]">
        <Spinner />
        <span className="text-[13px] leading-[18px] font-semibold text-[#1e2939]">{label}</span>
        <span className="ml-auto text-[12px] leading-[18px] text-[#6a7282] tabular-nums" data-name="AlvinThinkingSeconds">{seconds} sec</span>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {current ? current.label : label}
      </p>
      <div className="mt-[8px] ml-[7px] border-l-2 border-[#e5e7eb] pl-[12px] py-[2px]">
        {steps.length === 0 ? (
          <div className="flex flex-col gap-[6px] py-[2px]" aria-hidden="true" data-name="AlvinThinkingShimmer">
            <span className="block h-[10px] w-full rounded-[4px] alvin-shimmer-bar" />
            <span className="block h-[10px] w-[72%] rounded-[4px] alvin-shimmer-bar" />
          </div>
        ) : (
          <StepList steps={steps} current={steps.length - 1} />
        )}
      </div>
    </div>
  );
}

/** After: one line ("Thought for 9 sec ›" / "Done in 4 sec ›"); tap shows the steps again. Collapsed by default. */
export function AlvinThoughtLine({ verb, ms, steps }: { verb: 'Thought for' | 'Done in'; ms?: number | null; steps?: AlvinStep[] | null }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const list = (steps ?? []).filter((s) => s && typeof s.label === 'string' && s.label !== '');
  if (!list.length && !ms) return null;
  const text = ms ? `${verb} ${secondsLabel(ms)}` : verb === 'Done in' ? 'Done' : 'Thought it through';
  if (!list.length) {
    return <span className="text-[12px] leading-[17px] text-[#6a7282]" data-name="AlvinThoughtLine">{text}</span>;
  }
  return (
    <div className="min-w-0" data-name="AlvinThoughtLine">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-[3px] min-h-[24px] rounded-[6px] text-[12px] leading-[17px] hover:text-[#364153] ${open ? 'text-[#364153]' : 'text-[#6a7282]'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#99a1af]`}
      >
        {text}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      {open && (
        <div id={panelId} className="mt-[4px] mb-[2px] ml-[7px] border-l-2 border-[#e5e7eb] pl-[12px] py-[2px]">
          <StepList steps={list} current={-1} />
        </div>
      )}
    </div>
  );
}
