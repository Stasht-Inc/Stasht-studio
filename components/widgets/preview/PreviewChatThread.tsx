import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { ChatItem, ChatState, PreviewForm, Product } from './previewChat';
import PreviewFormCard from './PreviewFormCard';
import { TEXT_MAX } from './previewChat';
import { flowStartedNote } from '../../../utils/flowStarted';
import {
  AI_NOTICE, bodyWithoutProducts, COMPOSER_PLACEHOLDER, endsWithShowMoreQuestion, FLOW_CONTINUE, isShowMoreReply, PRODUCT_CARDS_LABEL, PRODUCT_CARDS_LIMIT, PRODUCT_SHOW_MORE, productCardsMore,
  productCardsShown, productSpecLine,
} from './frontDeskLook';
import { BagIcon, ClipIcon, SendIcon } from './FrontDeskParts';
import { ASK_CARD_VIEW, ASK_INTENT_LEGEND, ASK_INTENTS, type AskCard, type AskIntentId } from './askConversation';

// The live test chat's thread and composer, drawn with the live widget's own markup (public/widget-embed.js chatLog(),
// messageRow(), flowChoices() / widget-core flowStepView(), productCards(), composer()) inside the preview's .fdw
// wrapper: the AI disclosure bar, visitor bubbles on the brand tint, the assistant's white bubbles with the AI tag,
// product rows under "From the stock list", the thread growing once a reply carries cards.

type AgentItem = Extract<ChatItem, { kind: 'agent' }>;

/** An AI reply's product cards: every one with an http(s) page (up to 9 since 2 Jan 2027; 3 show at first). */
const cardsOf = (it: AgentItem): Product[] => (it.products ?? []).filter((p) => /^https?:\/\//i.test(p.url));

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
export function ThreadRows({ items, assistantSpeaks, locked = false, ticks = {}, onTick, onAnswer, timeOf, avatarUrl = null, onChoose, onPickCard, shown, onShowMore }: {
  items: ChatItem[];
  /**
   * "Show more" (Chris, 2 Jan 2027): how many cards show, by the reply item itself (3 when absent), and the link's
   * action. By the item, not its id: a restarted chat numbers its items again and must not inherit counts. None: 3, no link.
   */
  shown?: Map<ChatItem, number>;
  onShowMore?: (item: ChatItem, total: number) => void;
  /** Ask us… (Chris, 12 Dec 2026): a pill chosen inside the AI's question; a product card tapped. None: shown, inert. */
  onChoose?: (itemId: number, intent: AskIntentId) => void;
  onPickCard?: (card: AskCard) => void;
  /** The agent's picture beside each AI reply, as on the live widget (12 Dec 2026); none: as before. */
  avatarUrl?: string | null;
  assistantSpeaks: boolean;
  locked?: boolean;
  ticks?: Record<string, string[]>;
  onTick?: (stepId: string, ids: string[]) => void;
  onAnswer?: (input: { optionIds?: string[]; text?: string; continue?: boolean; form?: PreviewForm }) => void;
  timeOf: (id: number) => string;
}) {
  const avatar = avatarUrl && /^https:\/\//i.test(avatarUrl) ? avatarUrl : null;
  const firstAgent = assistantSpeaks ? items.find((it) => it.kind === 'agent')?.id : undefined;
  return (
    <>
      {items.map((it) => {
        if (it.kind === 'system') return <div key={it.id} className="sys joined" role="note">{it.body}</div>;
        if (it.kind === 'visitor') {
          // A page flow sent with no message: the "Started from /page" placeholder is a note (as the live widget).
          const started = flowStartedNote(it.body);
          if (started) return <div key={it.id} className="sys joined" role="note">{started}</div>;
          return (
            <div key={it.id} className="msg me">
              {it.body.trim() !== '' && <div className="bubble">{it.body}</div>}
              {timeOf(it.id) && <span className="meta">{timeOf(it.id)}</span>}
            </div>
          );
        }
        const products = cardsOf(it);
        const visible = products.slice(0, productCardsShown(products.length, shown?.get(it)));
        // The live widget's bodyWithoutProducts: the reply's text without the pages its cards carry.
        const body = products.length > 0 ? bodyWithoutProducts(it.body, products) : it.body;
        const askCards = it.askCards ?? [];
        return [
          it.id === firstAgent && <p key={`n${it.id}`} className="sys" role="note">{AI_NOTICE}</p>,
          <div key={it.id} className={`${products.length > 0 || askCards.length > 0 ? 'msg bot wide' : 'msg bot'}${assistantSpeaks && avatar ? ' has-av' : ''}`}>
            {assistantSpeaks && avatar && <span className="mav" aria-hidden="true"><img src={avatar} alt="" /></span>}
            {body.trim() !== '' && <div className="bubble">{body}</div>}
            {/* A quote form (2 Jan 2027): its card until answered (then the visitor's bubble says it). */}
            {it.step?.fields?.length ? (!it.step.answered && !locked && (
              <PreviewFormCard key={`form-${it.id}`} stepId={it.step.stepId} fields={it.step.fields} onSend={(form) => onAnswer?.({ form })} />
            )) : it.step && (
              <Choices item={it} locked={locked} ticks={ticks[it.step.stepId] ?? []}
                onTick={(ids) => onTick?.(it.step!.stepId, ids)} onPick={(ids) => onAnswer?.(it.step!.type === 'visitor_question' ? { continue: true } : { optionIds: ids })} />
            )}
            {it.choice && <AskChoice choice={it.choice} onChoose={onChoose ? (intent) => onChoose(it.id, intent) : undefined} />}
            {products.length > 0 && (
              <div className="cards">
                <span className="cards-label">{PRODUCT_CARDS_LABEL}</span>
                {visible.map((p, i) => <ProductCard key={`${p.url}-${i}`} product={p} />)}
                {onShowMore && visible.length < products.length && (
                  <button className="cards-more" type="button" onClick={() => onShowMore(it, products.length)}>{PRODUCT_SHOW_MORE}</button>
                )}
              </div>
            )}
            {askCards.length > 0 && (
              <div className="cards">
                <span className="cards-label">{PRODUCT_CARDS_LABEL}</span>
                {askCards.map((p) => <AskCardRow key={p.id} card={p} onPick={onPickCard} />)}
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
  pendingMessage, chat, typing, onAnswer, composer = true, agentName = '', avatarUrl = null, onChoose, onPickCard, clip = true, withForm = false,
  focusComposer = 0,
}: {
  avatarUrl?: string | null;
  // Ask us… (Chris, 12 Dec 2026): the pills and the product cards (ThreadRows); no paperclip in its typing box (`clip`);
  // the form inside the thread below (`withForm`: the thread keeps room above it); a new `focusComposer` focuses the box.
  onChoose?: (itemId: number, intent: AskIntentId) => void;
  onPickCard?: (card: AskCard) => void;
  clip?: boolean;
  withForm?: boolean;
  focusComposer?: number;
  pendingMessage: string | null; // the form message while pick-flow runs (before the chat state exists)
  chat: ChatState | null;
  typing: boolean;
  onAnswer: (input: { optionIds?: string[]; text?: string; continue?: boolean; form?: PreviewForm }) => void;
  // false = no message box: a page flow's questions before its contact form (Ask after answers), as on the live widget.
  composer?: boolean;
  agentName?: string;
}) {
  const [draft, setDraft] = useState('');
  const [ticks, setTicks] = useState<Record<string, string[]>>({}); // an open checklist's ticks, by step id
  const [shown, setShown] = useState<Map<ChatItem, number>>(() => new Map()); // "Show more": cards showing, by reply item
  const [revealed, setRevealed] = useState(0); // a "yes" showed more: the thread scrolls to them
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tallRef = useRef(false);
  const inputId = useId();
  const items: ChatItem[] = chat?.items ?? (pendingMessage !== null ? [{ id: 0, kind: 'visitor', body: pendingMessage }] : []);
  const timeOf = useItemTimes(items);
  const busy = typing || !chat;
  // The thread grows once a reply carries product cards, and stays tall for the session (live threadTall()).
  if (!tallRef.current && items.some((it) => it.kind === 'agent' && ((it.products ?? []).length > 0 || (it.askCards ?? []).length > 0))) tallRef.current = true;
  const assistantSpeaks = !(chat?.askAfter || chat?.details);
  const showMore = (item: ChatItem, total: number) => setShown((s) => new Map(s).set(item, productCardsMore(total, s.get(item))));
  // The live widget's showMoreOnYes: a short "yes" while the last message is a reply with hidden cards shows the next 3
  // here; nothing goes to the AI (no test reply used).
  const yesShowsMore = (text: string) => {
    const last = items[items.length - 1];
    if (!last || last.kind !== 'agent' || !isShowMoreReply(text)) return false;
    const cards = cardsOf(last);
    // Only right after "Want me to show more?" (review 2 Jan 2027): after another question the "yes" goes to the AI.
    if (!endsWithShowMoreQuestion(bodyWithoutProducts(last.body, cards))) return false;
    if (productCardsShown(cards.length, shown.get(last)) >= productCardsShown(cards.length, PRODUCT_CARDS_LIMIT)) return false;
    showMore(last, cards.length);
    setRevealed((n) => n + 1);
    return true;
  };

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, typing, withForm, revealed]);

  useEffect(() => {
    if (focusComposer) inputRef.current?.focus();
  }, [focusComposer]);

  const grow = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };
  const submit = () => {
    const text = draft.trim();
    if (!text || busy) return;
    if (!yesShowsMore(text)) onAnswer({ text });
    setDraft('');
    requestAnimationFrame(grow);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };

  return (
    <>
      <div ref={listRef} className={withForm ? 'thread log withform' : tallRef.current ? 'thread log tall' : 'thread log'} aria-live="polite">
        {/* An Ask after flow's own questions carry no time (live: they aren't sent yet); the server's thread does. */}
        <ThreadRows items={items} assistantSpeaks={assistantSpeaks} avatarUrl={avatarUrl} locked={busy} ticks={ticks} timeOf={assistantSpeaks ? timeOf : () => ''}
          onTick={(stepId, ids) => setTicks((t) => ({ ...t, [stepId]: ids }))} onAnswer={onAnswer} onChoose={onChoose} onPickCard={onPickCard}
          shown={shown} onShowMore={showMore} />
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
            {clip && <button className="clip" type="button" aria-label="Attach a photo or PDF (not in the preview)" aria-disabled="true"><ClipIcon /></button>}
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

  // A Visitor question: only its Continue (widget-core flowStepView); nothing once answered or on the last step.
  if (step.type === 'visitor_question') {
    if (answered || !step.continueLabel) return null;
    return (
      <div className="flow" data-flow-step={step.stepId}>
        <button className="send fcontinue" type="button" disabled={busy} onClick={() => onPick([])}>{step.continueLabel}</button>
      </div>
    );
  }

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

// Ask us…'s intent pills (widget-core inThreadChoice): a fieldset with a hidden legend and real radios drawn as pills; once
// chosen both lock, the chosen one filled, the other dimmed (widget-embed.html .ichoice).
function AskChoice({ choice, onChoose }: { choice: { chosen: AskIntentId | null; locked: boolean }; onChoose?: (intent: AskIntentId) => void }) {
  const name = useId();
  const done = choice.chosen !== null;
  return (
    <fieldset className={done ? 'ichoice done' : 'ichoice'}>
      <legend className="sr">{ASK_INTENT_LEGEND}</legend>
      {ASK_INTENTS.map((o) => (
        <label key={o.id}>
          <input type="radio" id={`${name}-${o.id}`} name={name} value={o.id} checked={choice.chosen === o.id} disabled={done || choice.locked || !onChoose}
            onChange={(e) => { if (e.target.checked) onChoose?.(o.id); }} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

// A card in the Ask us… conversation (widget-embed.js askCard()): a button choosing that product, with a small View link
// to its page when it has one (a new tab in the preview).
function AskCardRow({ card, onPick }: { card: AskCard; onPick?: (card: AskCard) => void }) {
  const [failed, setFailed] = useState(false);
  const spec = productSpecLine(card);
  return (
    <div className="pc pick">
      <button className="pc-choose" type="button" disabled={!onPick} onClick={() => onPick?.(card)}>
        <span className="thumb" aria-hidden="true">
          {card.image && !failed
            ? <img src={card.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
            : <BagIcon />}
        </span>
        <span className="pc-main">
          <span className="pc-name">{card.title}</span>
          {spec && <span className="pc-spec">{spec}</span>}
        </span>
        {card.price && <span className="pc-price">{card.price}</span>}
      </button>
      {card.url && <a className="pc-view" href={card.url} target="_blank" rel="noopener noreferrer" aria-label={`${ASK_CARD_VIEW} ${card.title}`}>{ASK_CARD_VIEW}</a>}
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
