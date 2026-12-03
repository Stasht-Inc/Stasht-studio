import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { alvinAPI, type AlvinActionCard as AlvinCard, type AlvinLeadDraft, type AlvinLiveStep, type AlvinMessage, type AlvinPageLink, type AlvinResults as AlvinResultList, type AlvinSendResult } from '../../services/alvinAPI';
import AlvinMessageText from './AlvinMessageText';
import AlvinActionCard from './AlvinActionCard';
import { AlvinDraft, AlvinResults } from './AlvinResults';
import { AlvinThinking, AlvinThoughtLine } from './AlvinThinking';
import { upsertStep } from '../../services/alvinStream';
import { momentChoices, photoOptions, type AlvinPhotoOption, type AlvinSuggestion } from './askAlvinSuggestions';
import { fillLeadMessage, leaveLayersForAlvin, refreshAlvinStatus, useAlvinPageItem, type AlvinActionDone, type AlvinContext, type AlvinSetupStep } from './useAlvinEnabled';
import { ACCEPT, DropOverlay, PendingFile, SentFile, attachmentInfo, fileProblem, isImageFile, shrinkImage } from './alvinFiles';
import { HEIC_CONVERT_FAILED, prepareImagesForUpload } from '../../utils/uploadFiles';
import { announceNewslettersChanged } from '../newsletters/lib/campaignsView';
import { announceProductsChanged } from '../../hooks/useProductsStatus';
import { recheckMemoryLimit } from '../../hooks/useMemoryLimit';

// Alvin AI chat panel — Figma "Alvin AI help" › AlvinAIPanel (node 14397:15290), 380 × 779.
// The user bubble, typing dots and error notes are not in the Figma frame; they follow Chris's
// prototype (stasht-studio-2025.figma.site) in the same palette.

const GRADIENT = 'linear-gradient(160deg, #ff60e0 15.959%, #6c60ff 57.472%)';
const SEND_GRADIENT = 'linear-gradient(135deg, #ff60e0 0%, #6c60ff 100%)';
const GREETING = "Hi! I'm Alvin, your AI assistant. Ask me anything about your campaigns, users, or content — I'm here to help.";
const MESSAGE_MAX = 2000;
const DEFAULT_SUGGESTIONS = [
  'How do I create a new campaign?',
  'How do I invite a team member?',
  'How do I set up a property?',
  'How do I embed Front Desk?',
];

// A note from Alvin that only lives in this browser (network errors, the daily limit).
// doneFor: the "done" message of a card confirmed here — its steps show on the card ("Done in N sec"), not here.
type ChatItem = AlvinMessage & { local?: boolean; pending?: boolean; doneFor?: string };

// A stream that broke before its result (review #2): the server may still be answering (it saves the question first).
// Re-read the chat at about 3, 9, 21 and 30 s; the person can also press "Check again". Nothing is ever re-sent.
const RECHECK_DELAYS = [3000, 6000, 12000, 9000];

// The question being recovered: its error note, the server messages known before it was sent, and what was put back in
// the composer (cleared again only if it's still untouched when the answer shows up).
type Recovery = { noteId: string; tempId: string; known: Set<string>; draft: string | null; files: File[]; tries: number; timer: number | null };

// "08:50 AM", as in the design.
function timeLabel(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function AlvinAvatar({ size }: { size: 28 | 36 }) {
  const big = size === 36;
  return (
    <div
      className={`flex items-center justify-center rounded-full shrink-0 ${big ? 'size-[36px]' : 'size-[28px]'}`}
      style={{ backgroundImage: GRADIENT }}
      data-name="AlvinAvatar"
    >
      <img
        src={big ? '/alvin/alvin-logo.svg' : '/alvin/alvin-logo-small.svg'}
        alt=""
        width={big ? 24 : 20}
        height={big ? 20 : 17}
        className={big ? 'block w-6 h-5' : 'block w-5 h-[17px]'}
      />
    </div>
  );
}

// "Take me there": opens the Studio page through App's app-navigate event. On phones the panel
// covers the screen, so it closes to show the page.
function PageLinks({ links, onNavigate }: { links: AlvinPageLink[]; onNavigate: () => void }) {
  return (
    <div className="flex flex-wrap gap-[6px] pt-[7px]">
      {links.map((l) => (
        <button
          key={l.page}
          type="button"
          onClick={() => {
            leaveLayersForAlvin();
            window.dispatchEvent(new CustomEvent('app-navigate', { detail: l.page }));
            onNavigate();
          }}
          className="inline-flex items-center gap-[5px] h-[30px] px-[12px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[12px] leading-[17.5px] font-medium tracking-[-0.018px] text-[#6c60ff] hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
        >
          Take me to {l.label}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      ))}
    </div>
  );
}

function UserAvatar({ user }: { user?: any }) {
  const initial = (user?.name || user?.email || 'U').trim().charAt(0).toUpperCase() || 'U';
  if (user?.profile_image) {
    return <img src={user.profile_image} alt="" className="size-[28px] rounded-full object-cover shrink-0" />;
  }
  return (
    <div className="size-[28px] rounded-full shrink-0 flex items-center justify-center bg-[#6c60ff] text-white text-[11px] font-semibold">
      {initial}
    </div>
  );
}

function AlvinBubble({ children, time, after, before }: { children: React.ReactNode; time?: string; after?: React.ReactNode; before?: React.ReactNode }) {
  return (
    <div className="flex gap-[10.5px] items-start w-full">
      <AlvinAvatar size={28} />
      <div className="flex flex-col items-start min-w-0 flex-1">
        {before && <div className="pb-[4px] max-w-full">{before}</div>}
        <div className="bg-[#f4f3ff] px-[14px] py-[10.5px] rounded-[14px] rounded-tl-[4.75px] max-w-[275px] text-[#1e2939] text-[12.25px] leading-[19.906px] tracking-[-0.018px] break-words">
          {children}
        </div>
        {after}
        {time !== undefined && (
          <div className="pl-[3.5px] pt-[3.5px] text-[#99a1af] text-[11px] leading-[16.5px] tracking-[0.0645px]">{time}</div>
        )}
      </div>
    </div>
  );
}

function UserBubble({ message, time, user, previews }: { message: ChatItem; time: string; user?: any; previews?: string[] }) {
  const files = message.meta?.attachments ?? [];
  let image = 0;
  return (
    <div className="flex gap-[10.5px] items-start justify-end w-full">
      <div className="flex flex-col items-end min-w-0 flex-1">
        <div className="flex flex-col gap-[8px] bg-[#6c60ff] px-[14px] py-[10.5px] rounded-[14px] rounded-tr-[4.75px] max-w-[275px] text-white text-[12.25px] leading-[19.906px] tracking-[-0.018px] whitespace-pre-wrap break-words">
          {files.map((f, i) => (
            <SentFile key={i} info={f} preview={f.kind === 'image' ? previews?.[image++] : undefined} />
          ))}
          {message.body !== '' && <span>{message.body}</span>}
        </div>
        <div className="pr-[3.5px] pt-[3.5px] text-[#99a1af] text-[11px] leading-[16.5px] tracking-[0.0645px]">{time}</div>
      </div>
      <UserAvatar user={user} />
    </div>
  );
}

// Replaces the old typing dots: Alvin's avatar + the live "Thinking…" block.
function ThinkingRow({ startedAt, steps }: { startedAt: number; steps: AlvinLiveStep[] }) {
  return (
    <div className="flex gap-[10.5px] items-start w-full">
      <AlvinAvatar size={28} />
      <div className="min-w-0 flex-1 max-w-[290px] pt-[5px]">
        <AlvinThinking label="Thinking…" startedAt={startedAt} steps={steps} />
      </div>
    </div>
  );
}

export default function AlvinPanel({
  open,
  overLayer = false,
  viewSuggestions = null,
  onViewSuggestionsUsed,
  onClose,
  currentPage,
  user,
  ask,
  onAsked,
  setup = [],
  context = null,
  onContextChange,
}: {
  open: boolean;
  // Opened from the newsletter composer or Create Campaign (z 99999): shown above that window, under its own
  // popovers and dialogs (newsletters/lib/ui LAYER: popover 100005, dialog 100010).
  overLayer?: boolean;
  // "Ask Alvin" buttons (Deepak 1 Dec 2026): suggestions for the screen it was pressed on, shown as chips until one is
  // used or the person sends their own question. Nothing is sent by opening.
  viewSuggestions?: AlvinSuggestion[] | null;
  onViewSuggestionsUsed?: () => void;
  onClose: () => void;
  currentPage?: string | null;
  user?: any;
  // A question to ask as soon as the chat is ready (e.g. a Get Started step); onAsked clears it.
  ask?: string | null;
  onAsked?: () => void;
  // The account's "Getting started" checklist (web API AlvinSetup), shown in an empty chat.
  setup?: AlvinSetupStep[];
  // The campaign / newsletter / product Alvin is working on (sent with every message); × clears it.
  context?: AlvinContext | null;
  onContextChange?: (context: AlvinContext | null) => void;
}) {
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [suggestionsByPage, setSuggestionsByPage] = useState<Record<string, string[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  // The live steps of the question being answered (null while not sending).
  const [thinking, setThinking] = useState<{ startedAt: number; steps: AlvinLiveStep[] } | null>(null);
  const [draft, setDraft] = useState('');
  const [greetingTime, setGreetingTime] = useState(() => timeLabel(null));
  const [pending, setPending] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  // Image previews for questions sent from this browser (the server doesn't keep the files).
  const [previews, setPreviews] = useState<Record<string, string[]>>({});
  // Name + chips for the "Working on" strip (GET /alvin/context). Chips show until the first message about it.
  const [contextInfo, setContextInfo] = useState<{ key: string; name: string; suggestions: string[] } | null>(null);
  const [contextSent, setContextSent] = useState(0);
  const contextKey = context ? `${context.type}:${context.id}` : '';
  // The campaign the page shows (a campaign page), for the photo options' "Add to this campaign".
  const pageItem = useAlvinPageItem();
  // A photo option waiting for "one moment or one each" (2+ photos going into a campaign).
  const [photoPick, setPhotoPick] = useState<AlvinPhotoOption | null>(null);
  // No photos waiting (sent, removed, panel emptied): the question goes too.
  const hasPendingPhotos = pending.some(isImageFile);
  useEffect(() => {
    if (!hasPendingPhotos) setPhotoPick(null);
  }, [hasPendingPhotos]);
  const dragDepth = useRef(0);
  const previewsRef = useRef(previews);
  previewsRef.current = previews;
  // Free the image previews when the panel goes away.
  useEffect(() => () => Object.values(previewsRef.current).flat().forEach((u) => URL.revokeObjectURL(u)), []);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recoveryRef = useRef<Recovery | null>(null);
  // The error note showing "Check again", and whether a re-read is under way.
  const [recovering, setRecovering] = useState<{ noteId: string; checking: boolean } | null>(null);
  const cardTimer = useRef<number | null>(null);

  const stopRecovery = useCallback(() => {
    const r = recoveryRef.current;
    if (r?.timer) window.clearTimeout(r.timer);
    recoveryRef.current = null;
    setRecovering(null);
  }, []);
  useEffect(
    () => () => {
      if (recoveryRef.current?.timer) window.clearTimeout(recoveryRef.current.timer);
      if (cardTimer.current) window.clearTimeout(cardTimer.current);
    },
    [],
  );

  // Load the saved chat the first time the panel opens.
  useEffect(() => {
    if (!open || loaded) return;
    let cancelled = false;
    alvinAPI
      .getConversation()
      .then((conv) => {
        if (cancelled || !conv) return;
        setMessages(conv.messages);
        if (conv.suggestions.length) setSuggestions(conv.suggestions);
        if (conv.suggestions_by_page) setSuggestionsByPage(conv.suggestions_by_page);
        if (conv.messages[0]?.created_at) setGreetingTime(timeLabel(conv.messages[0].created_at));
      })
      .catch(() => {
        // No saved chat to show: start from the greeting and the starter questions.
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, loaded]);

  // A new context: show its name at once when known, then fetch the name (if missing) and its chips.
  // Not found / not allowed (404) → drop the context (even when a name was passed), as the server does.
  useEffect(() => {
    if (!context) {
      setContextInfo(null);
      return;
    }
    const key = `${context.type}:${context.id}`;
    setContextSent(0);
    setContextInfo(context.name ? { key, name: context.name, suggestions: [] } : null);
    let live = true;
    alvinAPI.getContext(context.type, context.id).then((info) => {
      if (!live) return;
      if (info === 'not_found') {
        setContextInfo(null);
        onContextChange?.(null);
      } else if (info) setContextInfo({ key, name: info.name || context.name || '', suggestions: info.suggestions });
      else if (!context.name) onContextChange?.(null);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextKey]);

  // Keep the newest message in view; focus the box when the panel opens.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Esc closes Alvin unless something on top of it (a dialog, a dropdown) already handled the key.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // The message box grows with its text, up to about five lines.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '18px';
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
  }, [draft]);

  // A note from Alvin that only lives in this browser.
  const note = (body: string, links?: AlvinPageLink[]) =>
    setMessages((prev) => [
      ...prev,
      { id: `note-${Date.now()}`, role: 'assistant', body, meta: { failed: true, links }, created_at: new Date().toISOString(), local: true },
    ]);

  // Read the saved chat again (a card's confirm stream broke): show it when it has something this browser doesn't —
  // otherwise keep what's on screen.
  const resync = useCallback(async () => {
    const conv = await alvinAPI.getConversation();
    if (!conv) return null;
    setMessages((prev) => {
      const known = new Set(prev.filter((m) => !m.local && !m.pending).map((m) => String(m.id)));
      const changed = conv.messages.some((m) => !known.has(String(m.id)) || m.meta?.action?.status !== prev.find((p) => String(p.id) === String(m.id))?.meta?.action?.status);
      return changed ? conv.messages : prev;
    });
    return conv;
  }, []);

  // A confirm whose stream broke: show the card's saved state now, then re-read until it has finished (done,
  // cancelled, or a new state that isn't "running"), at the same 3/9/21/30 s as a question. Never confirms again.
  const recoverCard = useCallback(
    (cardId: string, statusBefore: string) => {
      if (cardTimer.current) window.clearTimeout(cardTimer.current);
      let tries = 0;
      const check = async () => {
        cardTimer.current = null;
        const conv = await resync();
        const status = (conv?.messages.find((m) => String(m.id) === cardId)?.meta?.action as AlvinCard | undefined)?.status;
        const finished = status === 'done' || status === 'cancelled' || (status !== undefined && status !== 'running' && status !== statusBefore);
        if (!finished && tries < RECHECK_DELAYS.length) cardTimer.current = window.setTimeout(() => void check(), RECHECK_DELAYS[tries++]);
      };
      void check();
    },
    [resync],
  );

  // One re-read for a question whose stream broke: done only when the saved chat has an ANSWER after that question.
  // Until then the error note (with "Check again") and the person's draft / files stay.
  const checkAnswer = useCallback(async () => {
    const r = recoveryRef.current;
    if (!r) return;
    if (r.timer) {
      window.clearTimeout(r.timer);
      r.timer = null;
    }
    setRecovering({ noteId: r.noteId, checking: true });
    const conv = await alvinAPI.getConversation();
    if (recoveryRef.current !== r) return; // a newer question, Start over, or another check took over
    const msgs = conv?.messages ?? [];
    let qi = -1;
    msgs.forEach((m, i) => {
      if (m.role === 'user' && !r.known.has(String(m.id))) qi = i;
    });
    const answered = qi !== -1 && msgs.slice(qi + 1).some((m) => m.role === 'assistant');
    if (conv && answered) {
      recoveryRef.current = null;
      setRecovering(null);
      const questionId = String(msgs[qi].id);
      setPreviews((prev) => (prev[r.tempId] ? { ...prev, [questionId]: prev[r.tempId] } : prev));
      setMessages(conv.messages);
      if (r.draft !== null) setDraft((d) => (d === r.draft ? '' : d));
      if (r.files.length) setPending((p) => (p.length === r.files.length && p.every((f, i) => f === r.files[i]) ? [] : p));
      refreshAlvinStatus();
      return;
    }
    setRecovering({ noteId: r.noteId, checking: false });
    if (r.tries < RECHECK_DELAYS.length) r.timer = window.setTimeout(() => void checkAnswer(), RECHECK_DELAYS[r.tries++]);
  }, []);

  const viewSuggestionsUsedRef = useRef(onViewSuggestionsUsed);
  viewSuggestionsUsedRef.current = onViewSuggestionsUsed;
  const send = useCallback(
    // contextOverride: this one question's item instead of the "Working on" one (null: none), e.g. a photo option's
    // "Add to this campaign" on a campaign page (Deepak 1 Dec 2026).
    async (raw: string, files: File[] = [], fromOutside = false, contextOverride?: AlvinContext | null) => {
      const ctx = contextOverride === undefined ? context : contextOverride;
      const text = raw.trim();
      if ((!text && files.length === 0) || sending) return;
      if (files.length) {
        try {
          files = await prepareImagesForUpload(files);
        } catch {
          note(HEIC_CONVERT_FAILED);
          return;
        }
      }
      const problem = files.length ? fileProblem(files) : null;
      if (problem) {
        note(problem);
        return;
      }

      stopRecovery();
      viewSuggestionsUsedRef.current?.();
      // The server messages on screen before this question (a dropped stream looks for the question after them).
      const known = new Set(messages.filter((m) => !m.local && !m.pending).map((m) => String(m.id)));
      const tempId = `pending-${Date.now()}`;
      const now = new Date().toISOString();
      const meta = files.length ? { attachments: files.map(attachmentInfo) } : {};
      const imageUrls = files.filter(isImageFile).map((f) => URL.createObjectURL(f));
      if (imageUrls.length) setPreviews((prev) => ({ ...prev, [tempId]: imageUrls }));
      setMessages((prev) => [...prev, { id: tempId, role: 'user', body: text, meta, created_at: now, pending: true }]);
      if (!fromOutside) {
        // A question handed over (Ask Alvin) leaves what the person was typing alone.
        setDraft('');
        setPending([]);
      }
      setSending(true);
      const startedAt = Date.now();
      let liveSteps: AlvinLiveStep[] = [];
      setThinking({ startedAt, steps: [] });
      const onStep = (step: AlvinLiveStep) => {
        liveSteps = upsertStep(liveSteps, step);
        setThinking({ startedAt, steps: liveSteps });
      };
      if (context && ctx === context) setContextSent((n) => n + 1);

      const result: AlvinSendResult = files.length
        ? await alvinAPI.sendWithFiles(text, currentPage ?? null, await Promise.all(files.map(shrinkImage)), ctx, onStep)
        : await alvinAPI.send(text, currentPage ?? null, ctx, onStep);
      setThinking(null);
      // An API that streamed steps but didn't save them on the answer: keep what was shown for "Thought for N sec".
      if (result.ok && result.data && liveSteps.length && !Array.isArray(result.data.answer.meta?.steps)) {
        result.data.answer = {
          ...result.data.answer,
          meta: { ...(result.data.answer.meta ?? {}), steps: liveSteps.map(({ label, detail }) => ({ label, detail })), thought_ms: Date.now() - startedAt },
        };
      }
      const failure = result.ok ? null : result.message;
      // Not sent: put the files back so they don't have to be attached again.
      if (!result.ok && files.length) setPending(files);

      if (result.ok && result.data && imageUrls.length) {
        const questionId = String(result.data.question.id);
        setPreviews((prev) => ({ ...prev, [questionId]: imageUrls }));
      }
      setMessages((prev) => {
        const rest = prev.filter((m) => m.id !== tempId);
        if (result.ok && result.data) return [...rest, result.data.question, result.data.answer];
        // Not saved on the server: keep the question on screen with Alvin's note under it.
        const links = result.code === 'no_credits' ? [{ page: 'billing', label: 'Billing & Payment' }] : undefined;
        return [
          ...rest,
          { id: tempId, role: 'user', body: text, meta, created_at: now, local: true },
          { id: `${tempId}-note`, role: 'assistant', body: failure ?? '', meta: { failed: true, links }, created_at: new Date().toISOString(), local: true },
        ];
      });
      setSending(false);
      if (result.ok) refreshAlvinStatus();
      // The stream broke before the answer: the question (and answer) may still be saved, maybe later. Keep the note
      // and put the question back in the box (if it was emptied and is still empty), then re-read with backoff.
      if (result.dropped) {
        const putBack = !fromOutside && text !== '';
        if (putBack) setDraft((d) => (d === '' ? text : d));
        recoveryRef.current = { noteId: `${tempId}-note`, tempId, known, draft: putBack ? text : null, files, tries: 0, timer: null };
        void checkAnswer();
      }
      // The server names what it worked on (meta.context): keep the strip's name in step.
      const answered = result.ok ? (result.data?.answer.meta?.context as { type?: string; id?: number | string; name?: string } | undefined) : undefined;
      if (context && answered?.name && `${answered.type}:${answered.id}` === `${context.type}:${context.id}`) {
        setContextInfo((prev) => (prev && prev.key === `${context.type}:${context.id}` ? { ...prev, name: answered.name! } : prev));
      }
      inputRef.current?.focus();
    },
    [sending, currentPage, context, messages, stopRecovery, checkAnswer],
  );

  // A question handed over by the Get Started checklist: ask it once the saved chat has loaded
  // (the same question twice within a few seconds, e.g. a double-click, is asked once).
  const lastAsk = useRef<{ text: string; at: number } | null>(null);
  useEffect(() => {
    if (open && loaded && ask && !sending) {
      onAsked?.();
      const recent = lastAsk.current && lastAsk.current.text === ask && Date.now() - lastAsk.current.at < 5000;
      if (!recent) {
        lastAsk.current = { text: ask, at: Date.now() };
        send(ask, [], true);
      }
    }
  }, [open, loaded, ask, sending, send, onAsked]);

  const addFiles = async (picked: File[]) => {
    // An iPhone / Mac HEIC photo is sent as a JPEG (Chris 19 Nov 2026).
    let files: File[];
    try {
      files = await prepareImagesForUpload(picked);
    } catch {
      note(HEIC_CONVERT_FAILED);
      return;
    }
    const problem = fileProblem(files, pending.length);
    if (problem) {
      note(problem);
      return;
    }
    setPending((prev) => [...prev, ...files]);
    inputRef.current?.focus();
  };

  // Dragging files over the panel shows "Drop to send"; dropping sends them with any typed text.
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    // While Alvin is answering, dropped files wait with the others instead of being lost. Photos dropped with nothing
    // typed wait too: Alvin asks what to do with them (photo options below) instead of guessing (Deepak 1 Dec 2026).
    if (sending || (draft.trim() === '' && dropped.some(isImageFile))) addFiles(dropped);
    else send(draft, [...pending, ...dropped]);
  };

  const startOver = async () => {
    if (sending) return;
    stopRecovery();
    if (!(await alvinAPI.startOver())) {
      setMessages((prev) => [
        ...prev,
        { id: `reset-${Date.now()}`, role: 'assistant', body: "Sorry, I couldn't start over just now. Please try again.", meta: { failed: true }, created_at: new Date().toISOString(), local: true },
      ]);
      return;
    }
    Object.values(previews).flat().forEach((u) => URL.revokeObjectURL(u));
    setPreviews({});
    setMessages([]);
    setPending([]);
    setGreetingTime(timeLabel(null));
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft, pending);
    }
  };

  if (!open) return null;

  // A confirmation card changed (confirmed, cancelled, details fixed); add Alvin's "done" message.
  const updateCard = (card: AlvinMessage, done?: AlvinMessage) => {
    if (done) refreshAlvinStatus(); // a property/campaign/invite may tick a setup step
    const action = card.meta?.action as AlvinCard | undefined;
    if (done && action?.status === 'done') {
      // The top bar's AI credits number (useMemoryLimit's ai_connects) shows the charge straight away.
      void recheckMemoryLimit();
      // The page underneath reloads what Alvin made (campaign timeline, Newsletters, Products, Campaigns).
      const detail: AlvinActionDone = { type: action.type, result: action.result ?? null };
      window.dispatchEvent(new CustomEvent('alvin-action-done', { detail }));
      // Lists that already refresh on their own change events (counts, Newsletters list, product categories).
      if (action.result?.kind === 'newsletter' || action.type === 'draft_newsletter') announceNewslettersChanged();
      if (action.result?.kind === 'product' || action.type === 'create_product') announceProductsChanged();
    }
    setMessages((prev) => {
      const next = prev.map((m) => (String(m.id) === String(card.id) ? card : m));
      return done && !next.some((m) => String(m.id) === String(done.id)) ? [...next, { ...done, doneFor: String(card.id) }] : next;
    });
  };

  // A done message carries the same steps as its card's meta.action.steps (thinking contract, API clarification): those
  // show on the card as "Done in N sec", so the done message in the saved chat doesn't repeat them as "Thought for".
  const traceKey = (m: AlvinMessage) => (m.meta?.action ? '' : JSON.stringify(m.meta?.steps ?? null));
  const confirmTraces = new Set(
    messages.map((m) => (m.meta?.action as AlvinCard | undefined)?.steps).filter((st): st is NonNullable<typeof st> => Array.isArray(st) && st.length > 0).map((st) => JSON.stringify(st)),
  );

  const closeOnPhone = () => {
    if (window.matchMedia('(max-width: 767px)').matches) onClose();
  };
  // Alvin v3: a found item's Open (a lead's conversation, a campaign, a product, a newsletter) and "See all".
  const openFound = (target: { kind: string; id: number }) => {
    leaveLayersForAlvin();
    window.dispatchEvent(new CustomEvent('alvin-open-result', { detail: target }));
    closeOnPhone();
  };
  const seeAll = (page: string) => {
    leaveLayersForAlvin();
    window.dispatchEvent(new CustomEvent('app-navigate', { detail: page }));
    closeOnPhone();
  };
  // "Use this reply": into the lead's message box (its conversation opens first when it isn't showing). Never sends.
  // On phones the sheet closes so the filled box shows.
  const applyDraft = (d: AlvinLeadDraft) => {
    const drawerOpen = pageItem?.type === 'lead' && String(pageItem.id) === String(d.lead_id);
    if (!drawerOpen) leaveLayersForAlvin();
    fillLeadMessage({ leadId: Number(d.lead_id), body: d.body, subject: d.subject ?? null, channel: d.channel ?? null }, drawerOpen);
    closeOnPhone();
  };
  const starterQuestions = (currentPage && suggestionsByPage[currentPage]) || suggestions;
  const canSend = (draft.trim().length > 0 || pending.length > 0) && !sending;
  const contextChips = contextInfo && contextInfo.key === contextKey && contextSent === 0 ? contextInfo.suggestions : [];
  const contextName = contextInfo && contextInfo.key === contextKey ? contextInfo.name : '';
  // Photos waiting with nothing typed: what to do with them, for where the person is (Deepak 1 Dec 2026).
  const pendingPhotos = pending.filter(isImageFile).length;
  const showPhotoChips = loaded && !sending && pendingPhotos > 0 && draft.trim() === '';
  const campaignHere: AlvinContext | null = context?.type === 'campaign' ? { ...context, name: contextName || context.name } : pageItem?.type === 'campaign' ? pageItem : null;
  const photoChoices = showPhotoChips ? photoOptions(pendingPhotos, { onCampaign: campaignHere !== null, campaignName: campaignHere?.name, page: currentPage }) : [];
  const sendPhotoOption = (o: AlvinPhotoOption, suffix = '') => {
    setPhotoPick(null);
    void send(o.ask + suffix, pending, false, o.context === 'here' ? campaignHere : o.context === 'none' ? null : undefined);
  };
  const pickPhotoOption = (o: AlvinPhotoOption) => {
    if (o.moments && pendingPhotos >= 2) setPhotoPick(o);
    else sendPhotoOption(o);
  };
  const askingMoments = showPhotoChips && photoPick !== null;
  const showViewChips = loaded && !sending && !showPhotoChips && (viewSuggestions?.length ?? 0) > 0;
  const showContextChips = loaded && !sending && contextChips.length > 0 && !showViewChips && !showPhotoChips;
  const showSuggestions = loaded && messages.length === 0 && !sending && !showContextChips && !showViewChips && !showPhotoChips;
  // A view suggestion: asked as it is, or (fill) put in the message box for the person to finish.
  const pickViewSuggestion = (s: AlvinSuggestion) => {
    if (!s.fill) {
      void send(s.ask);
      return;
    }
    onViewSuggestionsUsed?.();
    setDraft(s.ask);
    window.requestAnimationFrame(() => {
      const box = inputRef.current;
      if (!box) return;
      box.focus();
      box.setSelectionRange(s.ask.length, s.ask.length);
    });
    if (s.attach) fileInputRef.current?.click();
  };

  // Portal to <body>: inside the sticky header (its own stacking layer) the panel would sit under
  // the mobile bottom bar whatever its z-index.
  return createPortal(
    <div
      role="dialog"
      aria-label="Alvin AI"
      data-name="AlvinAIPanel"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      style={overLayer ? { zIndex: 100001 } : undefined}
      className="fixed z-[9000] flex flex-col overflow-hidden bg-white
        inset-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]
        md:inset-auto md:pt-0 md:pb-0 md:right-4 md:top-[64px] md:w-[380px] md:h-[min(779px,calc(100vh-80px))]
        md:border md:border-[#ede9ff] md:rounded-[16px] md:shadow-[0px_8px_40px_0px_rgba(108,96,255,0.18),0px_2px_12px_0px_rgba(0,0,0,0.1)]"
    >
      {dragging && <DropOverlay />}

      {/* Header */}
      <div className="flex items-center justify-between px-[17.5px] py-[14px] border-b border-[#f0f0f5] shrink-0">
        <div className="flex items-center gap-[10.5px]">
          <AlvinAvatar size={36} />
          <div className="flex flex-col">
            <p className="text-[15px] leading-[18.75px] font-semibold tracking-[-0.2344px] text-[#101828]">Alvin AI</p>
            <div className="flex items-center gap-[3.5px] h-[14px]">
              <span className="size-[5px] rounded-full bg-[#00c950]" />
              <span className="text-[10.5px] leading-[14px] font-medium tracking-[0.0923px] text-[#00c950]">Online</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-[3.5px]">
          <button
            type="button"
            onClick={startOver}
            disabled={sending}
            title="Start over"
            aria-label="Start over"
            className="p-[7px] rounded-[8.75px] hover:bg-[#f4f3ff] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
          >
            <img src="/alvin/icon-start-over.svg" alt="" width={14} height={14} className="block size-[14px]" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close"
            aria-label="Close Alvin"
            className="p-[7px] rounded-[8.75px] hover:bg-[#f4f3ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
          >
            <img src="/alvin/icon-close.svg" alt="" width={14} height={14} className="block size-[14px]" />
          </button>
        </div>
      </div>

      {/* What Alvin is working on (Alvin v2 page context) */}
      {context && contextName && (
        <div className="flex items-center gap-[8px] px-[17.5px] py-[8px] bg-[#faf9ff] border-b border-[#f0f0f5] shrink-0" data-name="AlvinContextStrip">
          <span className="flex-1 min-w-0 truncate text-[12px] leading-[17px] text-[#6a7282]">
            Working on: <span className="font-semibold text-[#1e2939]">{contextName}</span>
          </span>
          <button
            type="button"
            onClick={() => onContextChange?.(null)}
            aria-label="Stop working on this"
            title="Clear"
            className="size-[22px] flex items-center justify-center rounded-[6px] text-[#6a7282] hover:bg-[#f0eeff] hover:text-[#1e2939] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-[14px] py-[17.5px]" aria-live="polite">
        <div className="flex flex-col gap-[14px]">
          <AlvinBubble time={greetingTime}>{GREETING}</AlvinBubble>
          {messages.map((m) =>
            m.role === 'user' ? (
              <UserBubble key={m.id} message={m} time={timeLabel(m.created_at)} user={user} previews={previews[String(m.id)]} />
            ) : (
              <AlvinBubble
                key={m.id}
                time={timeLabel(m.created_at)}
                before={!m.local && !m.doneFor && Array.isArray(m.meta?.steps) && !confirmTraces.has(traceKey(m)) ? <AlvinThoughtLine verb="Thought for" ms={m.meta.thought_ms} steps={m.meta.steps} /> : null}
                after={
                  <>
                    {m.meta?.links?.length ? <PageLinks links={m.meta.links} onNavigate={closeOnPhone} /> : null}
                    {!m.local && (m.meta?.results as AlvinResultList | undefined)?.rows?.length ? (
                      <AlvinResults results={m.meta.results as AlvinResultList} onOpen={openFound} onSeeAll={seeAll} />
                    ) : null}
                    {!m.local && (m.meta?.draft as AlvinLeadDraft | undefined)?.body ? <AlvinDraft draft={m.meta.draft as AlvinLeadDraft} onUse={applyDraft} /> : null}
                    {recovering && recovering.noteId === String(m.id) ? (
                      <button
                        type="button"
                        onClick={() => void checkAnswer()}
                        disabled={recovering.checking}
                        data-name="AlvinCheckAgain"
                        className="mt-[5px] ml-[3.5px] text-[11.5px] font-medium text-[#6c60ff] underline underline-offset-2 disabled:no-underline disabled:text-[#99a1af] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] rounded-[4px]"
                      >
                        {recovering.checking ? 'Checking…' : 'Check again'}
                      </button>
                    ) : null}
                    {m.meta?.action && !m.local ? (
                      <AlvinActionCard
                        message={m}
                        onUpdate={updateCard}
                        onResync={() => recoverCard(String(m.id), String((m.meta.action as AlvinCard).status))}
                        onNavigate={(page) => {
                          leaveLayersForAlvin();
                          window.dispatchEvent(new CustomEvent('app-navigate', { detail: page }));
                          closeOnPhone();
                        }}
                        onOpenResult={(result) => {
                          // App.tsx opens it with Studio's own navigation (campaign, product page, draft in the composer).
                          leaveLayersForAlvin();
                          window.dispatchEvent(new CustomEvent('alvin-open-result', { detail: result }));
                          closeOnPhone();
                        }}
                      />
                    ) : null}
                  </>
                }
              >
                <AlvinMessageText text={m.body} />
              </AlvinBubble>
            ),
          )}
          {sending && <ThinkingRow startedAt={thinking?.startedAt ?? Date.now()} steps={thinking?.steps ?? []} />}
        </div>
      </div>

      {/* Photos waiting, nothing typed: what Alvin should do with them */}
      {showPhotoChips && (
        <div className="px-[14px] pb-[12px] shrink-0" data-name="AlvinPhotoOptions">
          <p className="pb-[6px] text-[12px] font-semibold text-[#1e2939]">
            {askingMoments
              ? `How should I add these ${pendingPhotos} photos?`
              : `What should I do with ${pendingPhotos === 1 ? 'this photo' : `these ${pendingPhotos} photos`}?`}
          </p>
          {askingMoments ? (
            <div className="flex flex-col items-start gap-[6.5px]" data-name="AlvinMomentChoice">
              {momentChoices(pendingPhotos).map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => sendPhotoOption(photoPick!, c.suffix)}
                  className="max-w-full h-[34px] px-[14px] py-[7px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[12.25px] leading-[17.5px] font-medium tracking-[-0.018px] text-[#6c60ff] truncate hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
                >
                  {c.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPhotoPick(null)}
                className="h-[30px] px-[6px] text-[12px] font-medium text-[#6a7282] hover:text-[#1e2939] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] rounded-[6px]"
              >
                ← Back
              </button>
            </div>
          ) : (
          <div className="flex flex-col items-start gap-[6.5px]">
            {photoChoices.map((o) => (
              <button
                key={o.label}
                type="button"
                onClick={() => pickPhotoOption(o)}
                className="max-w-full h-[34px] px-[14px] py-[7px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[12.25px] leading-[17.5px] font-medium tracking-[-0.018px] text-[#6c60ff] truncate hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
              >
                {o.label}
              </button>
            ))}
          </div>
          )}
          <p className="pt-[6px] text-[11px] text-[#6a7282]">Or type what you'd like below.</p>
        </div>
      )}

      {/* Suggestions for the screen an "Ask Alvin" button was pressed on */}
      {showViewChips && (
        <div className="px-[14px] pb-[12px] shrink-0" data-name="AlvinViewSuggestions">
          <p className="pb-[6px] text-[11px] font-medium text-[#6a7282]">Try asking</p>
          <div className="flex flex-col items-start gap-[6.5px]">
            {viewSuggestions!.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => pickViewSuggestion(s)}
                className="max-w-full h-[34px] px-[14px] py-[7px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[12.25px] leading-[17.5px] font-medium tracking-[-0.018px] text-[#6c60ff] truncate hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Chips for the item Alvin is working on (from GET /alvin/context) */}
      {showContextChips && (
        <div className="flex flex-col items-start gap-[6.5px] px-[14px] pb-[12px] shrink-0" data-name="AlvinContextChips">
          {contextChips.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              className="max-w-full h-[34px] px-[14px] py-[7px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[12.25px] leading-[17.5px] font-medium tracking-[-0.018px] text-[#6c60ff] truncate hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Getting started (new accounts): each open step asks Alvin to help with it */}
      {showSuggestions && setup.some((s) => !s.done) && (
        <div className="px-[14px] pb-[12px] shrink-0" data-name="AlvinSetup">
          <div className="rounded-[14px] border border-[#e0deff] bg-[#faf9ff] px-[12px] py-[10px]">
            <div className="flex items-baseline justify-between gap-[8px]">
              <p className="text-[12.5px] font-semibold text-[#101828]">Let's get you set up</p>
              <span className="text-[11px] text-[#6a7282] tabular-nums">
                {setup.filter((s) => s.done).length} of {setup.length} done
              </span>
            </div>
            <ul className="mt-[6px] flex flex-col gap-[2px]">
              {setup.map((step) => (
                <li key={step.key}>
                  {step.done ? (
                    <span className="flex items-center gap-[8px] py-[4px] text-[12px] text-[#99a1af] line-through">
                      <span className="size-[16px] rounded-full bg-[#00c950] flex items-center justify-center shrink-0" aria-hidden="true">
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
                      </span>
                      {step.label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => send(step.ask)}
                      className="group w-full flex items-center gap-[8px] py-[4px] text-left text-[12px] font-medium text-[#1e2939] hover:text-[#6c60ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff] rounded-[6px]"
                    >
                      <span className="size-[16px] rounded-full border-[1.5px] border-[#c9c3ff] shrink-0" aria-hidden="true" />
                      <span className="flex-1">{step.label}</span>
                      <span aria-hidden="true" className="text-[#8b7bff] group-hover:translate-x-[2px] transition-transform">→</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Suggested questions */}
      {showSuggestions && !setup.some((s) => !s.done) && (
        <div className="flex flex-col items-start gap-[6.5px] px-[14px] pb-[12px] shrink-0">
          {starterQuestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              className="h-[34px] px-[14px] py-[7px] rounded-full bg-[#faf9ff] border border-[#e0deff] text-[12.25px] leading-[17.5px] font-medium tracking-[-0.018px] text-[#6c60ff] whitespace-nowrap hover:bg-[#f0eeff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-[#f0f0f5] p-[14px] shrink-0">
        {pending.length > 0 && (
          <div className="flex flex-wrap gap-[6px] pb-[8px]" aria-label="Files to send">
            {pending.map((f, i) => (
              <PendingFile key={`${f.name}-${i}`} file={f} onRemove={() => setPending((prev) => prev.filter((_, j) => j !== i))} />
            ))}
          </div>
        )}
        <div className="flex items-center gap-[7px] px-[10.5px] py-[8.75px] rounded-[14px] bg-[#faf9ff] border-[1.5px] border-[#e0deff] focus-within:border-[#b9b2ff]">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={sending}
            title="Attach images or files"
            aria-label="Attach images or files"
            className="size-[25px] flex items-center justify-center rounded-[8.75px] border border-[#d4c9ff] shrink-0 hover:bg-[#f0eeff] disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c60ff]"
          >
            <img src="/alvin/icon-attach.svg" alt="" width={14} height={14} className="block size-[14px]" />
          </button>
          <input
            ref={fileInputRef}
            id="alvin-files"
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) addFiles(files);
            }}
          />
          <label htmlFor="alvin-message" className="sr-only">Ask Alvin anything</label>
          <textarea
            id="alvin-message"
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={MESSAGE_MAX}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask Alvin anything…"
            className="flex-1 min-w-0 h-[18px] resize-none bg-transparent border-0 p-0 outline-none focus:ring-0 text-[12.25px] leading-[18px] tracking-[-0.018px] text-[#1e2939] placeholder:text-[#99a1af]"
          />
          <button
            type="button"
            onClick={() => send(draft, pending)}
            disabled={!canSend}
            aria-label="Send"
            className={`size-[28px] flex items-center justify-center rounded-[12.75px] shrink-0 transition-opacity ${canSend ? 'opacity-100 hover:opacity-90' : 'opacity-40 cursor-not-allowed'}`}
            style={{ backgroundImage: SEND_GRADIENT }}
          >
            <img src="/alvin/icon-send.svg" alt="" width={12.25} height={12.25} className="block size-[12.25px]" />
          </button>
        </div>
        <p className="pt-[7px] text-center text-[11px] leading-[16.5px] tracking-[0.0645px] text-[#99a1af]">Alvin AI · Powered by Stasht</p>
      </div>
    </div>,
    document.body,
  );
}
