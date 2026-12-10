import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { ChevronRight, MessageCircle, SendHorizontal, ShoppingBag } from 'lucide-react';
import type { ChatItem, ChatState, Product } from './previewChat';
import { TEXT_MAX } from './previewChat';

// The live test chat's thread and composer, in the live widget's look (public/widget-embed.html: .bubble, .sys,
// .bubble.typing, .flow/.fchip/.fcheck from Task 11, .camp product cards) translated to Tailwind, in the editor's
// current brand colour.

type Item = ChatItem;
type AgentItem = Extract<ChatItem, { kind: 'agent' }>;
const icon = 'h-4 w-4 shrink-0';
const bubble = 'whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-base leading-6 [overflow-wrap:anywhere]';
// widget-core FLOW_CONTINUE / PRODUCT_CARD_TEXT, and the live composer's placeholder.
const CONTINUE = 'Continue';
const PRODUCT_CTA = 'View product';
const PLACEHOLDER = 'Type a message…';
const TYPING_CSS = '@keyframes fdpTdot{0%,60%,100%{opacity:.35;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}'
  + '.fdp-tdot{animation:fdpTdot 1.2s infinite ease-in-out}@media (prefers-reduced-motion:reduce){.fdp-tdot{animation:none;opacity:.6}}';

export default function PreviewChatThread({
  brand, ink, photo, pendingMessage, chat, typing, onAnswer, composer = true,
}: {
  brand: string;
  ink: string;
  photo: string | null;
  pendingMessage: string | null; // the form message while pick-flow runs (before the chat state exists)
  chat: ChatState | null;
  typing: boolean;
  onAnswer: (input: { optionIds?: string[]; text?: string }) => void;
  // false = no message box: a page flow's questions before its contact form (Ask after answers), as on the live widget.
  composer?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [ticks, setTicks] = useState<Record<string, string[]>>({}); // an open checklist's ticks, by step id
  const listRef = useRef<HTMLDivElement>(null);
  const items: Item[] = chat?.items ?? (pendingMessage !== null ? [{ id: 0, kind: 'visitor', body: pendingMessage }] : []);
  const busy = typing || !chat;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, typing]);

  const submit = () => {
    const text = draft.trim();
    if (!text || busy) return;
    onAnswer({ text });
    setDraft('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };
  const tint: CSSProperties = { backgroundColor: `color-mix(in srgb, ${brand} 7%, #fff)` };

  return (
    <>
      <style>{TYPING_CSS}</style>
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
        {items.map((it) => {
          if (it.kind === 'system') {
            return <p key={it.id} className="mx-auto max-w-[92%] rounded-xl px-3.5 py-2 text-center text-[13px] leading-5 text-gray-600" style={tint}>{it.body}</p>;
          }
          if (it.kind === 'visitor') {
            return (
              <div key={it.id} className="flex justify-end">
                <p className={`${bubble} max-w-[82%]`} style={{ backgroundColor: brand, color: ink }}>{it.body}</p>
              </div>
            );
          }
          return (
            <AgentRow key={it.id} brand={brand} ink={ink} photo={photo}>
              <p className={`${bubble} bg-gray-100 text-gray-800`}>{it.body}</p>
              {it.step && <Choices item={it} brand={brand} ink={ink} ticks={ticks[it.step.stepId] ?? []} disabled={busy}
                onTick={(ids) => setTicks((t) => ({ ...t, [it.step!.stepId]: ids }))} onPick={(ids) => onAnswer({ optionIds: ids })} />}
              {(it.products ?? []).filter((p) => /^https?:\/\//i.test(p.url)).map((p, i) => <ProductCard key={`${p.url}-${i}`} product={p} brand={brand} />)}
            </AgentRow>
          );
        })}
        {typing && (
          <AgentRow brand={brand} ink={ink} photo={photo}>
            <span role="status" aria-label="Typing" className="inline-flex w-max items-center gap-[5px] rounded-2xl bg-gray-100 px-[18px] py-4">
              {[0, 0.15, 0.3].map((d) => <span key={d} className="fdp-tdot h-[7px] w-[7px] rounded-full bg-gray-400" style={{ animationDelay: `${d}s` }} />)}
            </span>
          </AgentRow>
        )}
      </div>
      {composer && <div className="flex shrink-0 items-end gap-2 border-t border-gray-100 px-3 pb-3 pt-2.5">
        <textarea
          rows={1}
          aria-label="Message"
          placeholder={PLACEHOLDER}
          maxLength={TEXT_MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          className="max-h-28 min-h-11 flex-1 resize-none rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fd-brand,#6C60FF)]"
        />
        <button
          type="button"
          aria-label="Send"
          disabled={busy || !draft.trim()}
          onClick={submit}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-45"
          style={{ backgroundColor: brand, color: ink }}
        >
          <SendHorizontal className={icon} />
        </button>
      </div>}
    </>
  );
}

function AgentRow({ brand, ink, photo, children }: { brand: string; ink: string; photo: string | null; children: ReactNode }) {
  return (
    <div className="flex items-end gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full" style={{ backgroundColor: brand, color: ink }} aria-hidden="true">
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <MessageCircle className={icon} />}
      </span>
      <div className="grid min-w-0 max-w-[82%] gap-2">{children}</div>
    </div>
  );
}

// A scripted question's answers: chips for radio / buttons (radio with its dot), a checklist + Continue for checkbox.
function Choices({ item, brand, ink, ticks, disabled, onTick, onPick }: {
  item: AgentItem; brand: string; ink: string; ticks: string[]; disabled: boolean;
  onTick: (ids: string[]) => void; onPick: (ids: string[]) => void;
}) {
  const step = item.step!;
  const locked = step.answered || disabled;
  const on = new Set(step.answered ? step.chosen : ticks);

  if (step.type === 'checkbox') {
    return (
      <fieldset className="grid w-[264px] max-w-full gap-2 rounded-[14px] border border-gray-200 bg-white px-3.5 py-3">
        <legend className="sr-only">{item.body}</legend>
        {step.options.map((o) => (
          <label key={o.id} className={`flex items-center gap-2.5 text-[15px] ${step.answered ? 'text-gray-500' : 'cursor-pointer text-gray-800'}`}>
            <input
              type="checkbox"
              checked={on.has(o.id)}
              disabled={locked}
              className="h-[18px] w-[18px] shrink-0"
              style={{ accentColor: brand }}
              onChange={(e) => onTick(e.target.checked ? [...ticks, o.id] : ticks.filter((x) => x !== o.id))}
            />
            <span className={step.answered && on.has(o.id) ? 'font-medium text-gray-800' : ''}>{o.label}</span>
          </label>
        ))}
        {!step.answered && (
          <button type="button" disabled={locked || !ticks.length} onClick={() => onPick(ticks)}
            className="mt-1 h-10 rounded-xl text-[15px] font-semibold disabled:opacity-45" style={{ backgroundColor: brand, color: ink }}>
            {CONTINUE}
          </button>
        )}
      </fieldset>
    );
  }

  return (
    <div role="group" aria-label={item.body} className="flex min-w-0 flex-wrap gap-2">
      {step.options.map((o) => {
        const pressed = on.has(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={pressed}
            disabled={locked}
            onClick={() => onPick([o.id])}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border-[1.5px] px-3.5 py-2 text-left text-[15px] font-semibold leading-tight ${
              locked && !pressed ? 'opacity-45' : ''} ${locked ? 'cursor-default' : ''}`}
            style={pressed ? { borderColor: brand, backgroundColor: brand, color: ink } : { borderColor: brand, backgroundColor: '#fff', color: brand }}
          >
            {step.type === 'radio' && (
              <span className="grid h-4 w-4 shrink-0 place-content-center rounded-full border-2 border-current">
                {pressed && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
              </span>
            )}
            <span className="min-w-0 break-words">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// One product the AI found: photo (bag icon when none or it fails), title, "View product"; opens in a new tab.
function ProductCard({ product, brand }: { product: Product; brand: string }) {
  const [failed, setFailed] = useState(false);
  const tint = `color-mix(in srgb, ${brand} 12%, #fff)`;
  const hasImg = !!product.image && !failed;
  return (
    <a
      href={product.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex w-[264px] max-w-full items-center gap-3 rounded-[14px] border border-gray-200 bg-white py-3 pl-3.5 pr-3 text-gray-800 no-underline shadow-sm hover:bg-gray-50"
    >
      <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] ${hasImg ? 'h-12 w-12 bg-gray-100' : 'h-[38px] w-[38px]'}`}
        style={hasImg ? undefined : { backgroundColor: tint, color: brand }} aria-hidden="true">
        {hasImg
          ? <img src={product.image!} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-cover" />
          : <ShoppingBag className="h-5 w-5 shrink-0" />}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="line-clamp-2 text-[15px] font-semibold leading-tight">{product.title}</span>
        <span className="text-[13.5px] font-semibold" style={{ color: brand }}>{PRODUCT_CTA}</span>
      </span>
      <ChevronRight className="h-[18px] w-[18px] shrink-0 text-gray-400" aria-hidden="true" />
    </a>
  );
}
