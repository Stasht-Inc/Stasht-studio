// Ask us… as a conversation in Studio's preview (Chris, 12 Dec 2026, "Front Desk — conversation flow update"): the same
// flow as the live widget (public/widget-embed.js askStart … askSend), drawn by FrontDeskPreviewChat. public/widget-core.js
// is not part of the app bundle, so its helpers are mirrored here; tests/widget/askConversation.test.mjs checks the two
// agree. The state below is a pure, immutable machine: nothing here talks to the network, and nothing is ever saved
// (the preview's form send never reaches /submit).

// --- Mirrors of widget-core.js (ASK_* … askReplyOutcome) ---------------------------------------------------------------

export const ASK_INTENT_QUESTION = 'Happy to help. What are you inquiring about?';
export const ASK_INTENT_LEGEND = 'What are you inquiring about?';
export const ASK_INTENTS: ReadonlyArray<{ id: AskIntentId; label: string }> = [{ id: 'general', label: 'General question' }, { id: 'quote', label: 'Quotation' }];
export const ASK_OPEN_DELAY_MS = 600;
export const ASK_STEP_DELAY_MS = 550;
export const ASK_QUOTE_LEAD = 'I can get a quote over to you. I just need a few details and the team will price it up.';
export const ASK_CARDS_MAX = 6;
export const ASK_TURNS_MAX = 20;
export const ASK_REPLY_TURNS_MAX = 16;
export const ASK_TURN_BODY_MAX = 1000;
export const ASK_CARD_VIEW = 'View';
const MESSAGE_MAX = 320; // the live form's message box
const NAME_MAX = 200;

export type AskIntentId = 'general' | 'quote';
export interface AskCard { id: number; title: string; url: string | null; image: string | null; sku: string | null; spec: string | null; price: string | null }
export interface AskForm { kind: 'quote' | 'rep'; intent: 'quote' | 'handover'; prefill: string; placeholder: string; button: string }
export type AskReplyOutcome = { kind: 'answer'; reply: string } | { kind: 'busy' } | { kind: 'handover'; teamClosed: boolean };

const sentenceName = (name: string | null | undefined): string => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') : '');
const chars = (s: string, max: number): string => [...s].slice(0, max).join('');

export function askGeneralText(name: string, forms = 1): string {
  const q = `What would you like to know about the ${sentenceName(name)}?`;
  return forms > 1 ? `${q} We keep it in ${forms} forms — tap another if it suits better.` : q;
}
export function askChoiceEcho(name: string): string {
  return `Tell me about the ${sentenceName(name)}.`;
}
export function askChoiceReply(name: string): string {
  return `What would you like to know about the ${sentenceName(name)} — stock, sizes, lead time or price?`;
}
export function askHandoverText(teamClosed = false): string {
  const base = 'That one is better answered by someone on our team. Leave your details and a representative will come back to you';
  return teamClosed ? `${base} — first thing if we are closed.` : `${base}.`;
}
export function askOpener(name: string): string {
  const clean = sentenceName(name);
  return clean ? `I want to know more about ${clean}.` : '';
}

export function askFormFor(kind: 'quote' | 'rep', { name = '', question = '' }: { name?: string; question?: string } = {}): AskForm {
  if (kind === 'quote') {
    return { kind: 'quote', intent: 'quote', prefill: `Quote request — ${sentenceName(name)}.`, placeholder: 'How many, and when do you need it?', button: 'Send request' };
  }
  return { kind: 'rep', intent: 'handover', prefill: chars(String(question || '').trim(), MESSAGE_MAX), placeholder: 'Anything else that would help?', button: 'Send to a rep' };
}

/** The form's fields with a message box (an optional one when the owner's form has none): the pre-filled message shows. */
export function askFormFields<T extends { key: string; label: string; required: boolean }>(fields: T[]): (T | { key: 'message'; label: string; required: boolean })[] {
  return fields.some((f) => f.key === 'message') ? fields : [...fields, { key: 'message', label: 'Message', required: false }];
}

function idOf(value: unknown): number | null {
  const s = typeof value === 'number' ? String(value) : value;
  return typeof s === 'string' && /^[1-9][0-9]{0,15}$/.test(s) ? Number(s) : null;
}
function shortText(value: unknown, max: number): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return [...text].length > max ? `${[...text].slice(0, max - 1).join('')}…` : text;
}
// widget-core safeWebUrl (a product page: http or https, no user name / password) and safeHttpsUrl (a photo).
function webUrl(value: unknown, httpsOnly: boolean): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if (httpsOnly) return url.protocol === 'https:' ? url.href : null;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}
function cardFrom(raw: unknown): AskCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = idOf(r.id);
  const title = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
  if (id === null || !title) return null;
  return { id, title, url: webUrl(r.url, false), image: webUrl(r.image, true), sku: shortText(r.sku, 40), spec: shortText(r.spec, 80), price: shortText(r.price, 24) };
}

/** GET …/ask/products/{id}'s body → the chosen product's card first, then its family's variants, one per id, at most 6. */
export function askCardsFrom(body: unknown): AskCard[] {
  const data = body && typeof body === 'object' ? (body as { data?: unknown }).data : null;
  const chosen = cardFrom(data);
  if (!chosen) return [];
  const cards = [chosen];
  const variants = (data as { variants?: unknown }).variants;
  for (const raw of Array.isArray(variants) ? variants : []) {
    if (cards.length === ASK_CARDS_MAX) break;
    const card = cardFrom(raw);
    if (card && !cards.some((c) => c.id === card.id)) cards.push(card);
  }
  return cards;
}

export function askTurnsFrom(turns: ReadonlyArray<{ from: string; body: string }>, max = ASK_TURNS_MAX): { from: 'visitor' | 'ai'; body: string }[] {
  const list: { from: 'visitor' | 'ai'; body: string }[] = [];
  for (const t of Array.isArray(turns) ? turns : []) {
    if (!t || (t.from !== 'visitor' && t.from !== 'ai')) continue;
    const body = chars(String(t.body || '').trim(), ASK_TURN_BODY_MAX).trim();
    if (body) list.push({ from: t.from, body });
  }
  if (list.length <= max) return list;
  return max > 1 ? [list[0], ...list.slice(list.length - (max - 1))] : list.slice(-max);
}

export function askReplyOutcome(status: number, body: unknown): AskReplyOutcome {
  if (status === 429) return { kind: 'busy' };
  const b = body && typeof body === 'object' ? body as { success?: boolean; data?: unknown } : null;
  const data = status >= 200 && status < 300 && b && b.success !== false && b.data && typeof b.data === 'object' ? b.data as Record<string, unknown> : null;
  const teamClosed = !!data && data.team_closed === true;
  const reply = data && data.handover !== true && typeof data.reply === 'string' ? data.reply.trim() : '';
  return reply ? { kind: 'answer', reply } : { kind: 'handover', teamClosed };
}

/** widget-core askSplitAtRepeatedQuestion: a hand-over's question shows once, as the form's message, in its place. */
export function askSplitAtRepeatedQuestion<T extends { from: string; body: string }>(turns: T[], message: string): { before: T[]; after: T[] } {
  const same = (t: string) => String(t || '').replace(/\s+/g, ' ').trim();
  const sent = same(message);
  if (sent) {
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].from === 'visitor') {
        if (same(turns[i].body) === sent) return { before: turns.slice(0, i), after: turns.slice(i + 1) };
        break;
      }
    }
  }
  return { before: turns, after: [] };
}

// --- A page flow's details "Only for pricing" (Chris, 28 Dec 2026): mirrors of widget-core FLOW_PRICING_* … -------------
// The flow's chat at its AI step asks test-chat/flow-reply (the owner's preview twin of …/flow/reply); a pricing ask or a
// hand-over opens Ask us…'s form inside the thread. tests/widget/flow-pricing.test.mjs checks these agree with the live.

// A pricing flow's opening question after a choice (widget-core flowChatOpener, Chris 29 Dec 2026).
export const FLOW_OPENER_PRODUCTS = 'What products are you interested in?';
export const FLOW_OPENER_GENERAL = 'What would you like to know?';
export const FLOW_PRICING_LEAD = 'Happy to get you pricing. Leave your email and phone and our team will send it to you.';
export const FLOW_PRICING_PREFILL = 'Pricing request.';

export interface FlowReplyProduct { title: string; url: string; image: string | null; sku?: string | null; spec?: string | null; price?: string | null }
export type FlowReplyOutcome =
  | { kind: 'answer'; reply: string; products: FlowReplyProduct[] }
  | { kind: 'quote'; teamClosed: boolean }
  | { kind: 'busy' }
  | { kind: 'handover'; teamClosed: boolean };

// The reply's product cards as the thread draws them (title and an http(s) page; the thread shows at most 3).
function flowReplyProducts(raw: unknown): FlowReplyProduct[] {
  if (!Array.isArray(raw)) return [];
  const list: FlowReplyProduct[] = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object') continue;
    const r = p as Record<string, unknown>;
    const url = webUrl(r.url, false);
    const title = typeof r.title === 'string' ? r.title.trim() : '';
    if (!url || !title || list.some((c) => c.url === url)) continue;
    list.push({ title, url, image: webUrl(r.image, true), sku: shortText(r.sku, 40), spec: shortText(r.spec, 80), price: shortText(r.price, 24) });
  }
  return list;
}

/** widget-core flowReplyOutcome: an answer (with its cards), a pricing ask ('quote'), the cap / throttle, else a person. */
export function flowReplyOutcome(status: number, body: unknown): FlowReplyOutcome {
  if (status === 429) return { kind: 'busy' };
  const b = body && typeof body === 'object' ? body as { success?: boolean; data?: unknown } : null;
  const data = status >= 200 && status < 300 && b && b.success !== false && b.data && typeof b.data === 'object' ? b.data as Record<string, unknown> : null;
  const teamClosed = !!data && data.team_closed === true;
  if (data && data.handover === true && data.intent === 'quote') return { kind: 'quote', teamClosed };
  const reply = data && data.handover !== true && typeof data.reply === 'string' ? data.reply.trim() : '';
  return reply ? { kind: 'answer', reply, products: flowReplyProducts(data?.products) } : { kind: 'handover', teamClosed };
}

/** widget-core flowPricingFormFor: Ask us…'s Quotation form with "Pricing request.", or its hand-over form. */
export function flowPricingFormFor(kind: 'quote' | 'rep', { question = '' }: { question?: string } = {}): AskForm {
  return kind === 'quote' ? { ...askFormFor('quote'), prefill: FLOW_PRICING_PREFILL } : askFormFor('rep', { question });
}

// --- Preview only: the confirmation the live server writes after /submit (WidgetSubmissionController) --------------------

/**
 * A pricing flow's form went out (no product): "Thanks Jordan. The team at ‹business› has your request and will come
 * back with pricing shortly. Anything else in the meantime?", or the hand-over's "A representative has your question…".
 */
export function flowConfirmationText(kind: 'quote' | 'rep', { name = '', business = '', teamClosed = false }: {
  name?: string; business?: string | null; teamClosed?: boolean;
} = {}): string {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  const thanks = first ? `Thanks ${first}.` : 'Thanks.';
  const when = teamClosed ? 'first thing' : 'shortly';
  const team = (business ?? '').trim() ? `The team at ${(business ?? '').trim()}` : 'Our team';
  return kind === 'quote'
    ? `${thanks} ${team} has your request and will come back with pricing ${when}. Anything else in the meantime?`
    : `${thanks} A representative has your question and will be in touch ${when}. Anything else in the meantime?`;
}

/** "Thanks Jordan. The team at ‹business› has your request for the ‹p› and will come back with a price shortly. …" */
export function askConfirmationText(kind: 'quote' | 'rep', { name = '', product = '', business = '', teamClosed = false }: {
  name?: string; product?: string; business?: string | null; teamClosed?: boolean;
} = {}): string {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  const thanks = first ? `Thanks ${first}.` : 'Thanks.';
  const when = teamClosed ? 'first thing' : 'shortly';
  const p = sentenceName(product);
  const team = (business ?? '').trim() ? `The team at ${(business ?? '').trim()}` : 'Our team';
  return kind === 'quote'
    ? `${thanks} ${team} has your request for the ${p} and will come back with a price ${when}. Anything else in the meantime?`
    : `${thanks} A representative has your question about the ${p} and will be in touch ${when}. Anything else in the meantime?`;
}

// --- The conversation (the live widget's state.askConvo) ---------------------------------------------------------------

export interface AskTurn {
  id: number;
  from: 'visitor' | 'ai' | 'system'; // system: a gray line in the preview only (the test cap), never sent
  body: string;
  choice?: { chosen: AskIntentId | null; locked: boolean }; // the intent pills inside this AI message
  cards?: AskCard[]; // the chosen product's card(s) under General question
}

export interface AskConvo {
  product: { id: number; name: string };
  cards: AskCard[];
  turns: AskTurn[];
  nextId: number;
  form: AskForm | null;
  replying: boolean;
  teamClosed: boolean; // the last reply's team_closed: the preview's confirmation says "first thing" then
}

function push(c: AskConvo, turn: Omit<AskTurn, 'id'>): AskConvo {
  return { ...c, turns: [...c.turns, { ...turn, id: c.nextId }], nextId: c.nextId + 1 };
}

/** A tap with no preview chat running: the opener. A tap during one carries on in the same thread (an open form folds away). */
export function askStart(prev: AskConvo | null, product: { id: number; name: string }, cards: AskCard[] = []): AskConvo {
  const base: AskConvo = prev
    ? { ...prev, turns: prev.turns.map((t) => (t.choice && !t.choice.chosen ? { ...t, choice: { ...t.choice, locked: true } } : t)) }
    : { product, cards, turns: [], nextId: 1, form: null, replying: false, teamClosed: false };
  return push({ ...base, product, cards, form: null }, { from: 'visitor', body: askOpener(product.name) });
}

/** ASK_OPEN_DELAY_MS later: "What are you inquiring about?" with the pills. */
export function askIntentQuestion(c: AskConvo): AskConvo {
  return push(c, { from: 'ai', body: ASK_INTENT_QUESTION, choice: { chosen: null, locked: false } });
}

/** A pill chosen: both lock, the choice is echoed as the visitor. The branch runs ASK_STEP_DELAY_MS later (askBranch). */
export function askChooseIntent(c: AskConvo, turnId: number, intent: AskIntentId): AskConvo {
  const turn = c.turns.find((t) => t.id === turnId);
  const label = ASK_INTENTS.find((i) => i.id === intent)?.label;
  if (!turn?.choice || turn.choice.chosen || turn.choice.locked || !label) return c;
  const turns = c.turns.map((t) => (t.id === turnId ? { ...t, choice: { chosen: intent, locked: false } } : t));
  return push({ ...c, turns }, { from: 'visitor', body: label });
}

/** General question: the card(s) and the open question. Quotation: the lead-in and the form. */
export function askBranch(c: AskConvo, intent: AskIntentId): AskConvo {
  if (intent === 'quote') return { ...push(c, { from: 'ai', body: ASK_QUOTE_LEAD }), form: askFormFor('quote', { name: c.product.name }) };
  return push(c, { from: 'ai', body: askGeneralText(c.product.name, c.cards.length), cards: c.cards });
}

/** A card tapped: that product from now on (an open form folds away); the reply follows ASK_STEP_DELAY_MS later. */
export function askChooseCard(c: AskConvo, card: AskCard): AskConvo {
  return push({ ...c, product: { id: card.id, name: card.title }, form: null }, { from: 'visitor', body: askChoiceEcho(card.title) });
}
export function askChosenReply(c: AskConvo, name: string): AskConvo {
  return push(c, { from: 'ai', body: askChoiceReply(name) });
}

/** A typed message on its way (null while one is out or a form is open). */
export function askVisitorSend(c: AskConvo, text: string): AskConvo | null {
  const body = text.trim();
  if (!body || c.replying || c.form) return null;
  return { ...push(c, { from: 'visitor', body: chars(body, ASK_TURN_BODY_MAX) }), replying: true };
}

/** …/ask/reply's turns for the message just sent: ≤ 16, the last the visitor's. */
export function askReplyTurns(c: AskConvo): { from: 'visitor' | 'ai'; body: string }[] {
  return askTurnsFrom(c.turns, ASK_REPLY_TURNS_MAX);
}

/** The answer (a bubble), the hand-over (its lead-in and the rep form, the question pre-filled), or the test cap (a line). */
export function askWithOutcome(c: AskConvo, outcome: AskReplyOutcome, busyMessage = "You're sending messages quickly. Please wait a moment and try again."): AskConvo {
  const done = { ...c, replying: false };
  if (outcome.kind === 'answer') return push(done, { from: 'ai', body: outcome.reply });
  if (outcome.kind === 'busy') return push(done, { from: 'system', body: busyMessage });
  const question = [...c.turns].reverse().find((t) => t.from === 'visitor')?.body ?? '';
  return { ...push({ ...done, teamClosed: outcome.teamClosed }, { from: 'ai', body: askHandoverText(outcome.teamClosed) }), form: askFormFor('rep', { name: c.product.name, question }) };
}
