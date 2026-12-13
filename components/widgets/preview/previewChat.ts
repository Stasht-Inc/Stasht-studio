// The homepage preview's live test chat (Task 16, D12): a pure, framework-free state machine. It runs a saved
// flow's steps the way the server's FlowRunner does (shared routing from flowModel: answerRoute / routeTarget) and
// says what to send to POST /widgets/{id}/test-chat/reply next. Nothing here talks to the network or persists.
import {
  answerRoute, askDetailsOf, handoffPropertyName, isChoiceType, routeTarget, type ContextFlow, type FlowOption, type FlowTeam, type StepType,
} from '../flows/flowModel.ts';
import { askSplitAtRepeatedQuestion, type AskCard, type AskIntentId } from './askConversation.ts';

// sku / spec / price (a display string such as "$148") when the reply carries them, as on the live widget's cards.
export interface Product { title: string; url: string; image: string | null; sku?: string | null; spec?: string | null; price?: string | null }
export interface FlowAnswer { prompt: string; answer: string }

export type ChatItem =
  | { id: number; kind: 'visitor'; body: string }
  | {
    id: number; kind: 'agent'; body: string; products?: Product[];
    // A scripted choice question: its chips. `answered` disables them; `chosen` shows the picked ones pressed.
    step?: { stepId: string; type: StepType; options: FlowOption[]; answered: boolean; chosen: string[] };
    // Ask us… (Chris, 12 Dec 2026): the intent pills inside this message, and the chosen product's card(s) as a picker.
    choice?: { chosen: AskIntentId | null; locked: boolean };
    askCards?: AskCard[];
  }
  | { id: number; kind: 'system'; body: string }; // a gray line (handoff note, errors); never sent to the AI

// What test-chat/reply needs next: null = nothing; flowPayload null = no flow context.
// productId: an Ask us… opener's turn (Products page): test-chat/reply answers about that catalogue item, its card first.
interface PendingAi { fromStep: number | null; flowPayload: { instructions?: string; answers?: FlowAnswer[] } | null; productId?: number }

export interface ChatState {
  items: ChatItem[];
  flow: ContextFlow | null;
  running: boolean; // a flow is waiting for the visitor (or for its AI step)
  handedOff: boolean; // D5: a handoff step ran; the AI stays quiet from then on (live: until a rep hands back)
  stepIndex: number | null; // the step it waits at
  answers: FlowAnswer[];
  pending: PendingAi | null;
  nextId: number;
  teams?: FlowTeam[] | null; // the owner's properties (flow-targets), to name a handoff's team; null = not loaded
  // A page flow set to "Ask after answers" (Chris, 9 Dec 2026): its questions run before the contact form. `details`
  // = the form is showing now (a step needs the server, or the flow ended); stepIndex is that step, or null at the end.
  askAfter?: boolean;
  details?: boolean;
}

/** Shown under a handoff step's message (D5 happens only on the live widget). */
export const HANDOFF_NOTE = "Your team is notified here when it's live.";
/** The same note naming the handoff's property, when it has one we know. */
export function handoffNote(propertyName: string | null | undefined): string {
  const name = (propertyName ?? '').trim();
  return name ? `Your ${name} team is notified here when it's live.` : HANDOFF_NOTE;
}
/** test-chat/reply limits (WidgetTestChatController). */
export const TRANSCRIPT_MAX_TURNS = 20;
export const TEXT_MAX = 2000;
export const ANSWERS_MAX = 25;

const clip = (s: string) => s.slice(0, TEXT_MAX);

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never; // per member of the union
type NewItem = WithoutId<ChatItem>;

function push(state: ChatState, item: NewItem): ChatState {
  return { ...state, items: [...state.items, { ...item, id: state.nextId } as ChatItem], nextId: state.nextId + 1 };
}

/**
 * Send Message is ready: every required field filled, a non-empty first message (the test-chat routes reject an
 * empty one) and, when mobile and email are both shown (contact choice), one of them filled in, as the live widget
 * requires the picked one.
 */
export function canSendForm(fields: { key: string; required: boolean }[], values: Record<string, string>, contactChoice: boolean): boolean {
  const filled = (key: string) => !!values[key]?.trim();
  return fields.every((f) => !f.required || filled(f.key))
    && formMessage(values) !== ''
    && (!contactChoice || filled('mobile') || filled('email'));
}

/** The visitor's first message: the form's message, else whatever they filled in. */
export function formMessage(form: Record<string, string>): string {
  const message = (form.message ?? '').trim();
  return clip(message || Object.values(form).map((v) => v.trim()).filter(Boolean).join('\n'));
}

// Send steps from `index` until one needs the visitor (choice / text), the AI (ai), or the flow ends.
function advance(state: ChatState, index: number | null): ChatState {
  const steps = state.flow?.steps ?? [];
  let s = state;
  for (let i = index; i !== null && i < steps.length; i = routeTarget(steps, i, steps[i].next)) {
    const step = steps[i];
    // Ask after answers: an AI step or a team handoff needs the visitor's details first (widget-core pageFlowWalk).
    if (s.askAfter && (step.type === 'ai' || step.type === 'handoff')) return askForDetails(s, i);
    if (step.type === 'ai') {
      return {
        ...s, running: true, stepIndex: i,
        pending: { fromStep: i, flowPayload: { instructions: clip(step.prompt), answers: answersPayload(s.answers) } },
      };
    }
    if (step.type === 'handoff') {
      s = push(push(s, { kind: 'agent', body: step.prompt }), { kind: 'system', body: handoffNote(handoffPropertyName(step, s.teams ?? null)) });
      return { ...s, running: false, stepIndex: null, handedOff: true };
    }
    if (isChoiceType(step.type)) {
      s = push(s, { kind: 'agent', body: step.prompt, step: { stepId: step.id, type: step.type, options: step.options, answered: false, chosen: [] } });
      return { ...s, running: true, stepIndex: i };
    }
    s = push(s, { kind: 'agent', body: step.prompt });
    if (step.type === 'text') return { ...s, running: true, stepIndex: i };
    // The Contact details node right after this message step (widget-core pageFlowWalk): the form now.
    if (s.askAfter && markedForDetails(step)) return askForDetails(s, routeTarget(steps, i, step.next));
  }
  if (s.askAfter) return askForDetails(s, null);
  return { ...s, running: false, stepIndex: null };
}

// The Contact details node sits right after this main-path step (Chris, 11 Dec 2026; flowModel withContactSlot).
function markedForDetails(step: { details_after?: boolean; segment_id?: string }): boolean {
  return step.details_after === true && !step.segment_id;
}

// After a local answer to `step`: on to `next`, unless the Contact details node comes right after it (the form first,
// then the flow carries on from `next`, as the server's replay does).
function advanceAfter(state: ChatState, step: { details_after?: boolean; segment_id?: string }, next: number | null): ChatState {
  return state.askAfter && markedForDetails(step) ? askForDetails(state, next) : advance(state, next);
}

// Ask after answers: "Almost done. How can we reach you?" and the form. With nothing answered yet (the flow opens with
// an AI step) the form asks on its own, as the live widget's formIntro() does.
function askForDetails(state: ChatState, index: number | null): ChatState {
  const s = state.items.length ? push(state, { kind: 'agent', body: PAGE_FLOW_DETAILS_PROMPT }) : state;
  return { ...s, askAfter: false, details: true, running: false, stepIndex: index };
}

function answersPayload(answers: FlowAnswer[]): FlowAnswer[] {
  return answers.slice(-ANSWERS_MAX).map((a) => ({ prompt: clip(a.prompt), answer: clip(a.answer) }));
}

// After the flow (or a typed message during a choice step): the answers so far as context, when there are any.
function afterFlowPayload(state: ChatState): PendingAi['flowPayload'] {
  return state.flow && state.answers.length ? { answers: answersPayload(state.answers) } : null;
}

function closeChips(state: ChatState, stepId: string, chosen: string[]): ChatState {
  return {
    ...state,
    items: state.items.map((it) => (it.kind === 'agent' && it.step?.stepId === stepId && !it.step.answered
      ? { ...it, step: { ...it.step, answered: true, chosen } } : it)),
  };
}

/**
 * After "Send Message": the visitor's bubble, then the picked flow's first steps, or the AI with no flow.
 * teams = the owner's properties (flow-targets) so a handoff note can name its team; null when not loaded.
 */
export function start(form: Record<string, string>, flow: ContextFlow | null, teams: FlowTeam[] | null = null, productId?: number): ChatState {
  const s = push({ items: [], flow, running: false, handedOff: false, stepIndex: null, answers: [], pending: null, nextId: 1, teams }, { kind: 'visitor', body: formMessage(form) });
  if (flow && flow.steps.length) return advance(s, 0);
  return { ...s, flow: null, pending: { fromStep: null, flowPayload: null, ...(productId ? { productId } : {}) } };
}

// ---------------------------------------------------------------------------------------------------------------------
// Page flows in the preview (Chris, 9 Dec 2026: "it needs to work in preview mode so I can show potential customers").
// The same steps as the live widget (public/widget-embed.js openForPageFlow / pageFlowWalk), nothing sent or saved.

/** widget-core PAGE_FLOW_DETAILS_PROMPT / PAGE_FLOW_CHIPS_MAX / CALLOUT_DELAY_MS. */
export const PAGE_FLOW_DETAILS_PROMPT = 'Almost done. How can we reach you?';
export const PAGE_FLOW_CHIPS_MAX = 4;
// 5 s, as the live widget's greeting and page-flow pop-up since Chris's 9 Dec request.
export const PAGE_FLOW_POPUP_DELAY_MS = 5000;

/** The flow's opening line: its first step's prompt, never an AI or handoff step's (widget-core pageFlowTitle). */
export function pageFlowTitle(flow: ContextFlow | null): string {
  const first = flow?.steps?.[0];
  if (!first || first.type === 'ai' || first.type === 'handoff') return '';
  return (first.prompt ?? '').trim();
}

/** The pop-up over the page (widget-core pageFlowCallout): the opening line (else the greeting) and up to 4 chips. */
export function pageFlowPopup(flow: ContextFlow, fallback: string): { title: string; chips: FlowOption[]; radio: boolean; greeting: boolean } {
  const first = flow.steps[0];
  const title = pageFlowTitle(flow);
  const chips = title && first && (first.type === 'radio' || first.type === 'buttons') ? first.options.slice(0, PAGE_FLOW_CHIPS_MAX) : [];
  return { title: title || fallback, chips, radio: first?.type === 'radio', greeting: !title };
}

/** The visitor's side of a page-flow form sent with no message (widget-core pageFlowStartedText). */
export function pageFlowStartedText(path: string): string {
  return path.startsWith('/') ? `Started from ${path}` : 'Started from your website';
}

/** The form's fields during a page flow: Ask first never requires the message; Ask after hides it (pageFlowFormFields). */
export function pageFlowFields<T extends { key: string; required: boolean }>(fields: T[], flow: ContextFlow): T[] {
  if (askDetailsOf(flow) === 'after') return fields.filter((f) => f.key !== 'message');
  return fields.map((f) => (f.key === 'message' ? { ...f, required: false } : f));
}

/** Send is ready on a page flow's form: every required field, and one of mobile / email when both are shown. */
export function canSendPageForm(fields: { key: string; required: boolean }[], values: Record<string, string>, contactChoice: boolean): boolean {
  const filled = (key: string) => !!values[key]?.trim();
  return fields.every((f) => !f.required || filled(f.key)) && (!contactChoice || filled('mobile') || filled('email'));
}

function emptyChat(flow: ContextFlow, teams: FlowTeam[] | null): ChatState {
  return { items: [], flow, running: false, handedOff: false, stepIndex: null, answers: [], pending: null, nextId: 1, teams };
}

// The pop-up's chip answers the first question (when that question is the one waiting).
function withChip(state: ChatState, chipIds: string[] | undefined): ChatState {
  return chipIds?.length && state.stepIndex === 0 ? answer(state, { optionIds: chipIds }) : state;
}

/**
 * Ask after answers: the panel opens on the flow's questions (and the pop-up's chip, if one was tapped); the contact
 * form comes when a step needs the server or the flow ends (state.details).
 */
export function openAskAfter(flow: ContextFlow, teams: FlowTeam[] | null = null, chipIds?: string[]): ChatState {
  return withChip(advance({ ...emptyChat(flow, teams), askAfter: true }, 0), chipIds);
}

/** Ask after answers: the form was sent. The flow carries on from the step that needed the details. */
export function withDetails(state: ChatState, path: string): ChatState {
  if (!state.details) return state;
  let s: ChatState = { ...state, details: false };
  // The server needs the visitor last (and something to answer): as live, "Started from /page" when nothing was typed.
  if (!s.items.some((it) => it.kind === 'visitor')) s = push(s, { kind: 'visitor', body: pageFlowStartedText(path) });
  return s.stepIndex === null ? { ...s, running: false } : advance(s, s.stepIndex);
}

/**
 * Ask first: the form was sent. The first question and the pop-up's chip (if tapped), the visitor's message (or
 * "Started from /page"), then the flow's steps.
 */
export function startPageFlow(form: Record<string, string>, flow: ContextFlow, path: string, teams: FlowTeam[] | null = null, chipIds?: string[]): ChatState {
  let s = emptyChat(flow, teams);
  const first = flow.steps[0];
  const chosen = chipIds?.length && first && isChoiceType(first.type) ? first.options.filter((o) => chipIds.includes(o.id)) : [];
  if (chosen.length) {
    const label = chosen.map((o) => o.label).join(', ');
    s = push(s, { kind: 'agent', body: first.prompt, step: { stepId: first.id, type: first.type, options: first.options, answered: true, chosen: chosen.map((o) => o.id) } });
    s = push(s, { kind: 'visitor', body: label });
    s = { ...s, answers: [{ prompt: first.prompt, answer: label }] };
  }
  const message = clip((form.message ?? '').trim());
  const opening = message || (chosen.length ? '' : pageFlowStartedText(path));
  if (opening) s = push(s, { kind: 'visitor', body: opening });
  if (!flow.steps.length) return { ...s, pending: { fromStep: null, flowPayload: null } };
  return advance(s, chosen.length ? routeTarget(flow.steps, 0, answerRoute(first, chosen.map((o) => o.id))) : 0);
}

// ---------------------------------------------------------------------------------------------------------------------
// Ask us… as a conversation (Chris, 12 Dec 2026; askConversation.ts runs it until the form is sent).

/** The Ask us… turns as thread items: the visitor's bubbles, the assistant's (pills and cards kept), gray lines. */
export function askChatItems(turns: ReadonlyArray<{ id: number; from: 'visitor' | 'ai' | 'system'; body: string; choice?: { chosen: AskIntentId | null; locked: boolean }; cards?: AskCard[] }>): ChatItem[] {
  return turns.map((t): ChatItem => {
    if (t.from === 'visitor') return { id: t.id, kind: 'visitor', body: t.body };
    if (t.from === 'system') return { id: t.id, kind: 'system', body: t.body };
    return { id: t.id, kind: 'agent', body: t.body, ...(t.choice ? { choice: t.choice } : {}), ...(t.cards?.length ? { askCards: t.cards } : {}) };
  });
}

/**
 * The Ask us… form was sent. The preview sends nothing (the live widget's /submit would make the lead): the conversation
 * so far, the form's message and the confirmation the live server writes, then the normal test chat carries on.
 */
export function startFromAsk(turns: Parameters<typeof askChatItems>[0], message: string, confirmation: string): ChatState {
  // A hand-over's question shows once, as the form's message, in its place (as live, and as the server saves it).
  const { before, after } = askSplitAtRepeatedQuestion([...turns], message);
  const lock = (it: ChatItem) => (it.kind === 'agent' && it.choice ? { ...it, choice: { ...it.choice, locked: true } } : it);
  let s: ChatState = { items: askChatItems(before).map(lock), flow: null, running: false, handedOff: false, stepIndex: null, answers: [], pending: null, nextId: turns.reduce((m, t) => Math.max(m, t.id), 0) + 1 };
  if (message.trim()) s = push(s, { kind: 'visitor', body: clip(message.trim()) });
  for (const it of askChatItems(after).map(lock)) s = push(s, it.kind === 'visitor' ? { kind: 'visitor', body: it.body } : { kind: 'agent', body: it.body });
  return push(s, { kind: 'agent', body: confirmation });
}

/** The visitor tapped chips (optionIds) or typed (text). Ignored while an AI reply is pending. */
export function answer(state: ChatState, input: { optionIds?: string[]; text?: string; productId?: number }): ChatState {
  if (state.pending || state.details) return state;
  const step = state.running && state.stepIndex !== null ? state.flow?.steps[state.stepIndex] : undefined;
  const text = clip((input.text ?? '').trim());

  if (step && isChoiceType(step.type) && input.optionIds?.length) {
    const ids = step.type === 'checkbox' ? input.optionIds : input.optionIds.slice(0, 1);
    const chosen = step.options.filter((o) => ids.includes(o.id)); // the step's order, like the server
    if (!chosen.length) return state;
    const label = chosen.map((o) => o.label).join(', ');
    let s = push(closeChips(state, step.id, chosen.map((o) => o.id)), { kind: 'visitor', body: label });
    s = { ...s, answers: [...s.answers, { prompt: step.prompt, answer: label }] };
    return advanceAfter(s, step, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step, chosen.map((o) => o.id))));
  }
  if (!text) return state;

  if (step && step.type === 'text') {
    const s = push(state, { kind: 'visitor', body: text });
    return advanceAfter({ ...s, answers: [...s.answers, { prompt: step.prompt, answer: text }] }, step, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step)));
  }

  // D5: after a handoff the visitor's messages are shown, and the AI stays quiet.
  if (state.handedOff) return push(state, { kind: 'visitor', body: text });

  // D4: typing during a choice step ends the flow; then (and after any flow, or with none) the AI answers.
  let s = step && isChoiceType(step.type) ? closeChips(state, step.id, []) : state;
  s = push({ ...s, running: false, stepIndex: null }, { kind: 'visitor', body: text });
  return { ...s, pending: { fromStep: null, flowPayload: afterFlowPayload(s), ...(input.productId ? { productId: input.productId } : {}) } };
}

/** The body for test-chat/reply, or null when nothing is waiting for the AI. */
export function needsAi(state: ChatState): null | { transcript: { from: 'visitor' | 'agent'; body: string }[]; flow: PendingAi['flowPayload']; productId?: number } {
  if (!state.pending) return null;
  const turns = state.items
    .filter((it) => it.kind !== 'system' && it.body.trim())
    .map((it) => ({ from: it.kind === 'visitor' ? 'visitor' as const : 'agent' as const, body: clip(it.body) }));
  // The server wants the visitor last: a scripted bubble just before an AI step is dropped (the step's instructions
  // and the answers carry the flow's context).
  while (turns.length && turns[turns.length - 1].from !== 'visitor') turns.pop();
  // At most 20 turns: the form message (the visitor's question) stays first, then the latest 19.
  const transcript = turns.length > TRANSCRIPT_MAX_TURNS ? [turns[0], ...turns.slice(-(TRANSCRIPT_MAX_TURNS - 1))] : turns;
  return { transcript, flow: state.pending.flowPayload, ...(state.pending.productId ? { productId: state.pending.productId } : {}) };
}

// The flow moves on after its AI step (answered, fallback text, or failed: a flow never blocks).
function afterAi(state: ChatState, fromStep: number | null): ChatState {
  if (fromStep === null || !state.flow) return state;
  return advance(state, routeTarget(state.flow.steps, fromStep, state.flow.steps[fromStep].next));
}

/**
 * The AI's reply as a bubble with its product cards. ai:false is the AI-off fallback text: shown for a typed message
 * (what visitors get live), but a flow's AI step is skipped silently and the flow moves on (D6).
 */
export function withAiReply(state: ChatState, reply: { reply: string; products: Product[]; ai?: boolean }): ChatState {
  if (!state.pending) return state;
  const { fromStep } = state.pending;
  const cleared = { ...state, pending: null };
  if (fromStep !== null && reply.ai === false) return afterAi(cleared, fromStep);
  return afterAi(push(cleared, { kind: 'agent', body: reply.reply, products: reply.products ?? [] }), fromStep);
}

/** A 429 / error: the server's message as a gray line; the composer stays usable and a flow moves on. */
export function withAiError(state: ChatState, message: string): ChatState {
  if (!state.pending) return state;
  const { fromStep } = state.pending;
  return afterAi(push({ ...state, pending: null }, { kind: 'system', body: message }), fromStep);
}

/**
 * A 429 from the test chat: the server's own sentence wins only when it is a real refusal such as the daily cap
 * ("You've used today's 30 test replies…"). Laravel's per-minute throttle body ("Too Many Attempts.") returns null,
 * so the caller keeps apiRequest's friendly throttle copy.
 */
export function testChatServerMessage(message: string | undefined | null): string | null {
  const text = (message ?? '').trim();
  if (text === '' || /^too many attempts\.?$/i.test(text)) return null;
  return text;
}
