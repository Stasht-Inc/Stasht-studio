import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { ChatItem, ChatState, Product } from './previewChat';
import { TEXT_MAX } from './previewChat';
import { AI_NOTICE, COMPOSER_PLACEHOLDER, FLOW_CONTINUE, PRODUCT_CARDS_LABEL, PRODUCT_CARDS_MAX, productSpecLine } from './frontDeskLook';
import { BagIcon, ClipIcon, SendIcon } from './FrontDeskParts';

// The live test chat's thread and composer, drawn with the live widget's own markup (public/widget-embed.js chatLog(),
// messageRow(), flowChoices() / widget-core flowStepView(), productCards(), composer()) inside the preview's .fdw
// wrapper: the AI disclosure bar, visitor bubbles on the brand tint, the assistant's white bubbles with the AI tag,
// product rows under "From the stock list", the thread growing once a reply carries cards.

type AgentItem = Extract<ChatItem, { kind: 'agent' }>;

const clock = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** When each message showed (the live widget prints the server's time under each bubble). */
function useItemTimes(items: ChatItem[]): (id: number) => string {
  const times = useRef(new Map<number, string>());
  if (!items.length) times.current.clear();
  return (id: number) => {
    let t = times.current.get(id);
    if (!t) {
      t = clock(new Date());
      times.current.set(id, t);
    }
    return t;
  };
}

/**
 * The thread's rows. `assistantSpeaks` false while an "Ask after answers" flow runs before its form: those questions
 * are the widget's own, not yet the assistant's (live: no AI tag, no disclosure). `locked` disables every answer.
 */
export function ThreadRows({ items, assistantSpeaks, locked = false, ticks = {}, onTick, onAnswer, timeOf, avatarUrl = null }: {
  items: ChatItem[];
  /** The agent's picture beside each AI reply, as on the live widget (12 Dec 2026); none: as before. */
  avatarUrl?: string | null;
  assistantSpeaks: boolean;
  locked?: boolean;
  ticks?: Record<string, string[]>;
  onTick?: (stepId: string, ids: string[]) => void;
  onAnswer?: (input: { optionIds?: string[]; text?: string }) => void;
  timeOf: (id: number) => string;
}) {
  const avatar = avatarUrl && /^https:\/\//i.test(avatarUrl) ? avatarUrl : null;
  const firstAgent = assistantSpeaks ? items.find((it) => it.kind === 'agent')?.id : undefined;
  return (
    <>
      {items.map((it) => {
        if (it.kind === 'system') return <div key={it.id} className="sys joined" role="note">{it.body}</div>;
        if (it.kind === 'visitor') {
          return (
            <div key={it.id} className="msg me">
              {it.body.trim() !== '' && <div className="bubble">{it.body}</div>}
              {timeOf(it.id) && <span className="meta">{timeOf(it.id)}</span>}
            </div>
          );
        }
        const products = (it.products ?? []).filter((p) => /^https?:\/\//i.test(p.url)).slice(0, PRODUCT_CARDS_MAX);
        return [
          it.id === firstAgent && <p key={`n${it.id}`} className="sys" role="note">{AI_NOTICE}</p>,
          <div key={it.id} className={`${products.length > 0 ? 'msg bot wide' : 'msg bot'}${assistantSpeaks && avatar ? ' has-av' : ''}`}>
            {assistantSpeaks && avatar && <span className="mav" aria-hidden="true"><img src={avatar} alt="" /></span>}
            {it.body.trim() !== '' && <div className="bubble">{it.body}</div>}
            {it.step && (
              <Choices item={it} locked={locked} ticks={ticks[it.step.stepId] ?? []}
                onTick={(ids) => onTick?.(it.step!.stepId, ids)} onPick={(ids) => onAnswer?.({ optionIds: ids })} />
            )}
            {products.length > 0 && (
              <div className="cards">
                <span className="cards-label">{PRODUCT_CARDS_LABEL}</span>
                {products.map((p, i) => <ProductCard key={`${p.url}-${i}`} product={p} />)}
              </div>
            )}
            {(assistantSpeaks || timeOf(it.id)) && (
              <span className="meta">
                {assistantSpeaks && <span className="ai-tag">AI</span>}
                {assistantSpeaks && timeOf(it.id) && <span aria-hidden="true">·</span>}
                {timeOf(it.id) && <span>{timeOf(it.id)}</span>}
              </span>
            )}
          </div>,
        ];
      })}
    </>
  );
}

export default function PreviewChatThread({
  pendingMessage, chat, typing, onAnswer, composer = true, agentName = '', avatarUrl = null,
}: {
  avatarUrl?: string | null;
  pendingMessage: string | null; // the form message while pick-flow runs (before the chat state exists)
  chat: ChatState | null;
  typing: boolean;
  onAnswer: (input: { optionIds?: string[]; text?: string }) => void;
  // false = no message box: a page flow's questions before its contact form (Ask after answers), as on the live widget.
  composer?: boolean;
  agentName?: string;
}) {
  const [draft, setDraft] = useState('');
  const [ticks, setTicks] = useState<Record<string, string[]>>({}); // an open checklist's ticks, by step id
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tallRef = useRef(false);
  const inputId = useId();
  const items: ChatItem[] = chat?.items ?? (pendingMessage !== null ? [{ id: 0, kind: 'visitor', body: pendingMessage }] : []);
  const timeOf = useItemTimes(items);
  const busy = typing || !chat;
  // The thread grows once a reply carries product cards, and stays tall for the session (live threadTall()).
  if (!tallRef.current && items.some((it) => it.kind === 'agent' && (it.products ?? []).length > 0)) tallRef.current = true;
  const assistantSpeaks = !(chat?.askAfter || chat?.details);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, typing]);

  const grow = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };
  const submit = () => {
    const text = draft.trim();
    if (!text || busy) return;
    onAnswer({ text });
    setDraft('');
    requestAnimationFrame(grow);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };

  return (
    <>
      <div ref={listRef} className={tallRef.current ? 'thread log tall' : 'thread log'} aria-live="polite">
        {/* An Ask after flow's own questions carry no time (live: they aren't sent yet); the server's thread does. */}
        <ThreadRows items={items} assistantSpeaks={assistantSpeaks} avatarUrl={avatarUrl} locked={busy} ticks={ticks} timeOf={assistantSpeaks ? timeOf : () => ''}
          onTick={(stepId, ids) => setTicks((t) => ({ ...t, [stepId]: ids }))} onAnswer={onAnswer} />
        {typing && (
          <div className="msg bot">
            <div className="bubble typing" role="status" aria-label={`${agentName.trim() || 'The team'} is typing`}>
              <span className="tdot" /><span className="tdot" /><span className="tdot" />
            </div>
          </div>
        )}
      </div>
      {composer && (
        <div className="composer">
          <div className="bar">
            {/* Files never leave the preview: the paperclip is drawn as on the live widget, and does nothing. */}
            <button className="clip" type="button" aria-label="Attach a photo or PDF (not in the preview)" aria-disabled="true"><ClipIcon /></button>
            <label className="sr" htmlFor={inputId}>Type a message</label>
            <textarea
              ref={inputRef}
              id={inputId}
              rows={1}
              placeholder={COMPOSER_PLACEHOLDER}
              maxLength={TEXT_MAX}
              value={draft}
              onChange={(e) => { setDraft(e.target.value); grow(); }}
              onKeyDown={onKey}
            />
            <button className="sendbtn" type="button" aria-label="Send message" disabled={busy || !draft.trim()} onClick={submit}><SendIcon /></button>
          </div>
        </div>
      )}
    </>
  );
}

// A scripted question's answers (widget-core flowStepView): chips for radio / buttons (radio with its dot), a
// checklist + Continue for checkbox. Answered ones stay, disabled, with the visitor's answer pressed.
function Choices({ item, locked: busy, ticks, onTick, onPick }: {
  item: AgentItem; locked: boolean; ticks: string[]; onTick: (ids: string[]) => void; onPick: (ids: string[]) => void;
}) {
  const step = item.step!;
  const answered = step.answered;
  const locked = answered || busy;
  const on = new Set(answered ? step.chosen : ticks);

  if (step.type === 'checkbox') {
    return (
      <fieldset className={answered ? 'flow fcheck done' : 'flow fcheck'} data-flow-step={step.stepId}>
        <legend className="sr">{item.body}</legend>
        {step.options.map((o) => (
          <label key={o.id} className="fbox">
            <input
              type="checkbox"
              value={o.id}
              checked={on.has(o.id)}
              disabled={locked}
              onChange={(e) => onTick(e.target.checked ? [...ticks, o.id] : ticks.filter((x) => x !== o.id))}
            />
            <span>{o.label}</span>
          </label>
        ))}
        {!answered && (
          <button className="send fcontinue" type="button" disabled={locked || !ticks.length} onClick={() => onPick(ticks)}>{FLOW_CONTINUE}</button>
        )}
      </fieldset>
    );
  }

  const radio = step.type === 'radio';
  return (
    <div className={answered ? 'flow done' : 'flow'} role="group" aria-label={item.body} data-flow-step={step.stepId}>
      {step.options.map((o) => (
        <button key={o.id} className={radio ? 'fchip radio' : 'fchip'} type="button" aria-pressed={on.has(o.id)} disabled={locked} onClick={() => onPick([o.id])}>
          {radio && <span className="fdot" />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

// One product the AI found (productCard()): photo (the bag icon when none or it fails), name, "SKU · spec" and the
// price when known; the whole row opens the product's page in a new tab.
function ProductCard({ product }: { product: Product }) {
  const [failed, setFailed] = useState(false);
  const spec = productSpecLine(product);
  const price = typeof product.price === 'string' ? product.price : '';
  return (
    <a className="pc" href={product.url} target="_blank" rel="noopener noreferrer">
      <span className="thumb" aria-hidden="true">
        {product.image && !failed
          ? <img src={product.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
          : <BagIcon />}
      </span>
      <span className="pc-main">
        <span className="pc-name">{product.title}</span>
        {spec && <span className="pc-spec">{spec}</span>}
      </span>
      {price && <span className="pc-price">{price}</span>}
    </a>
  );
}
