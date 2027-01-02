// The homepage preview's live test chat (Task 16, D12): a pure, framework-free state machine. It runs a saved
// flow's steps the way the server's FlowRunner does (shared routing from flowModel: answerRoute / routeTarget) and
// says what to send to POST /widgets/{id}/test-chat/reply next. Nothing here talks to the network or persists.
import {
  answerRoute, askDetailsOf, continueLabelOf, handoffPropertyName, isChoiceType, QUESTION_CANT_ANSWER, routeTarget, sampleProductCard, fillProductText, type ContextFlow, type FlowOption, type FlowTeam, type StepType,
} from '../flows/flowModel.ts';
import {
  askHandoverText, askSplitAtRepeatedQuestion, askTurnsFrom, ASK_REPLY_TURNS_MAX, FLOW_OPENER_GENERAL, FLOW_OPENER_PRODUCTS, FLOW_PRICING_LEAD, flowPricingFormFor,
  type AskCard, type AskForm, type AskIntentId, type FlowReplyOutcome,
} from './askConversation.ts';
import { formAnswerPayload, formAnswerText, formValueErrors, isFormStep, type FlowField } from '../flows/flowFields.ts';

// sku / spec / price (a display string such as "$148") when the reply carries them, as on the live widget's cards.
export interface Product { title: string; url: string; image: string | null; sku?: string | null; spec?: string | null; price?: string | null }
export interface FlowAnswer { prompt: string; answer: string }

export type ChatItem =
  | { id: number; kind: 'visitor'; body: string }
  | {
    id: number; kind: 'agent'; body: string; products?: Product[];
    // A scripted choice question: its chips. `answered` disables them; `chosen` shows the picked ones pressed.
    // continueLabel: a Visitor question's button; null = none (the last step on its path).
    // fields: a quote form (2 Jan 2027), filled in on its card and sent as one answer.
    step?: { stepId: string; type: StepType; options: FlowOption[]; answered: boolean; chosen: string[]; continueLabel?: string | null; fields?: FlowField[] };
    // Ask us… (Chris, 12 Dec 2026): the intent pills inside this message, and the chosen product's card(s) as a picker.
    choice?: { chosen: AskIntentId | null; locked: boolean };
    askCards?: AskCard[];
  }
  | { id: number; kind: 'system'; body: string }; // a gray line (handoff note, errors); never sent to the AI

// What test-chat/reply needs next: null = nothing; flowPayload null = no flow context.
// productId: an Ask us… opener's turn (Products page): test-chat/reply answers about that catalogue item, its card first.
// stay: a Visitor question's answer (the flow stays on the step). flowPayload.questions_answered: an AI step reached by a
// Visitor question's Continue after questions (the live rule, 1 Jan 2027: it doesn't answer the last question again).
interface PendingAi { fromStep: number | null; flowPayload: { instructions?: string; answers?: FlowAnswer[]; questions_answered?: boolean } | null; productId?: number; stay?: boolean }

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
  // "Only for pricing" (Chris, 28 Dec 2026): asked as Ask after answers, but its AI step is a chat with no form
  // (pricingChat): `from` = the chat's first item; `waiting` = a message is out to test-chat/flow-reply; `form` = the
  // pricing / hand-over form inside the thread; `teamClosed` from the last reply; `seed` = the visitor's last flow answer,
  // the first visitor turn of every flow-reply (widget-core flowReplySeed), null when the AI step opens the flow.
  // flowAnswers = the answers as /flow/reply takes them ({step_id, option_ids} / {step_id, text}).
  pricing?: boolean;
  // 'never' (the Contact details card removed, Chris 29 Dec 2026): chats as pricing (test-chat/flow-reply answers a
  // pricing ask with the AI), and the end of the flow brings no form; a handoff still does (widget-core noForm).
  noForm?: boolean;
  pricingChat?: { from: number; waiting: boolean; form: AskForm | null; teamClosed: boolean; seed: string | null };
  flowAnswers?: PageFlowAnswer[];
  // An Ask us flow (29 Dec 2026): the tapped product (its AI step and flow-reply answer about it) and the visitor's opener.
  askProductId?: number;
  askOpener?: string;
  askName?: string; // the tapped product's name: "Asked about {name}" when the form goes with nothing typed
}

/** One answer as …/flow/reply and /submit take them (widget-core pageFlowAnswer). */
export type PageFlowAnswer = { step_id: string; option_ids: string[] } | { step_id: string; text: string } | { step_id: string; fields: Record<string, string | string[]> };

/** A quote form's values on its card: field id → text (a dropdown: the option id); upload fields by picked file names. */
export interface PreviewForm { values: Record<string, string>; fileNames: Record<string, string[]> }

/** An Ask us… tap that starts an Ask us flow (Chris, 29 Dec 2026): the visitor's opener and the tapped product. */
export interface AskStart { productId?: number; opener: string; name?: string }

/** An Ask us flow's form sent with no message (widget-core askFlowStartedText / the web API's ASK_FLOW_BODY). */
export function askFlowStartedText(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  return clean ? `Asked about ${clean}` : '';
}

/**
 * The builder's Preview of an Ask us flow (ContactWidgetManager previewAsk): it taps Ask us once, on the page the preview
 * opens (visit 0). Another page or a reload is a new, normal visit: its launcher flow pops up as live, no tap repeated.
 */
export function builderAskForVisit<T>(ask: T | null, visit: number): T | null {
  return visit === 0 ? ask : null;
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
    // Only for pricing: its AI step is a chat, no form (widget-core pageFlowWalk with chatAtAi). After answers it asks
    // test-chat/flow-reply at once with the last answer (the live flowChatStart); first in the flow, it waits.
    if (s.askAfter && s.pricing && step.type === 'ai') {
      // An Ask us flow opening on its AI step: the opener is the first visitor turn (widget-core askFlowSeed).
      const seed = s.answers.length ? s.answers[s.answers.length - 1].answer.trim() || null : (s.askOpener?.trim() || null);
      const lastAnswer = s.flowAnswers?.[s.flowAnswers.length - 1];
      const choice = !!lastAnswer && 'option_ids' in lastAnswer && Array.isArray(lastAnswer.option_ids) && lastAnswer.option_ids.length > 0;
      // A choice (e.g. "Explore products"): ask what they're after, no AI call (live flowChatOpener, Chris 29 Dec 2026).
      if (seed && choice) {
        const opener = /product|shop|browse|catalog/i.test(seed) ? FLOW_OPENER_PRODUCTS : FLOW_OPENER_GENERAL;
        const at = s.items.length;
        return { ...push(s, { kind: 'agent', body: opener }), askAfter: false, running: false, stepIndex: i, pricingChat: { from: at, waiting: false, form: null, teamClosed: false, seed } };
      }
      return { ...s, askAfter: false, running: false, stepIndex: i, pricingChat: { from: s.items.length, waiting: !!seed, form: null, teamClosed: false, seed } };
    }
    // A Visitor question (Chris, 31 Dec 2026): Ask after answers asks for the details first (widget-core pageFlowWalk);
    // otherwise its message with Continue (none when it's the last step on its path) and the typing box.
    if (step.type === 'visitor_question') {
      if (s.askAfter && !s.pricing) return askForDetails(s, i);
      const last = routeTarget(steps, i, step.next) === null;
      s = push(s, { kind: 'agent', body: fillProductText(step.prompt, s.askName), step: { stepId: step.id, type: step.type, options: [], answered: false, chosen: [], continueLabel: last ? null : continueLabelOf(step) } });
      return { ...s, running: true, stepIndex: i };
    }
    // Ask after answers: an AI step or a team handoff needs the visitor's details first (widget-core pageFlowWalk).
    if (s.askAfter && (step.type === 'ai' || step.type === 'handoff')) return askForDetails(s, i);
    if (step.type === 'ai') {
      return {
        ...s, running: true, stepIndex: i,
        pending: { fromStep: i, flowPayload: { instructions: clip(step.prompt), answers: answersPayload(s.answers) }, ...(s.askProductId ? { productId: s.askProductId } : {}) },
      };
    }
    if (step.type === 'handoff') {
      s = push(push(s, { kind: 'agent', body: fillProductText(step.prompt, s.askName) }), { kind: 'system', body: handoffNote(handoffPropertyName(step, s.teams ?? null)) });
      return { ...s, running: false, stepIndex: null, handedOff: true };
    }
    // A Product card (Ask us flows, 2 Jan 2027): its message (if any) and the tapped product's card (the sample one in the
    // preview), then on by itself as the live widget's walk.
    if (step.type === 'product') {
      s = push(s, { kind: 'agent', body: fillProductText(step.prompt, s.askName).trim(), askCards: [sampleProductCard(s.askName)] });
      continue;
    }
    if (isChoiceType(step.type)) {
      s = push(s, { kind: 'agent', body: fillProductText(step.prompt, s.askName), step: { stepId: step.id, type: step.type, options: step.options, answered: false, chosen: [] } });
      return { ...s, running: true, stepIndex: i };
    }
    // A quote form (2 Jan 2027): its card waits with the fields.
    s = push(s, isFormStep(step)
      ? { kind: 'agent', body: fillProductText(step.prompt, s.askName), step: { stepId: step.id, type: step.type, options: [], answered: false, chosen: [], fields: step.fields } }
      : { kind: 'agent', body: fillProductText(step.prompt, s.askName) });
    if (step.type === 'text') return { ...s, running: true, stepIndex: i };
    // The Contact details node right after this message step (widget-core pageFlowWalk): the form now.
    if (s.askAfter && markedForDetails(step)) return askForDetails(s, routeTarget(steps, i, step.next));
  }
  if (s.askAfter) return s.noForm ? { ...s, running: false, stepIndex: null } : askForDetails(s, null);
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

/**
 * Ask first opened with no chip tapped (the launcher, an Ask us tap): the first question's answers above the form, as the
 * live widget's formIntro() (Chris, 11 Dec 2026). A pick is kept with the form, as a pop-up chip is. Radio / buttons only
 * (the pop-up's chips); none once one is picked, nor for the walk-first modes, which ask it in the thread.
 */
export function askFirstChoices(flow: ContextFlow | null, chipIds: string[]): FlowOption[] {
  const first = flow?.steps?.[0];
  if (!flow || !first || askDetailsOf(flow) !== 'first' || chipIds.length || !pageFlowTitle(flow)) return [];
  return first.type === 'radio' || first.type === 'buttons' ? first.options : [];
}

/** The visitor's side of a page-flow form sent with no message (widget-core pageFlowStartedText). */
export function pageFlowStartedText(path: string): string {
  return path.startsWith('/') ? `Started from ${path}` : 'Started from your website';
}

/**
 * The form's fields during a page flow: Ask first never requires the message; Ask after hides it, and so do Only for
 * pricing at a handoff or the end and 'never' at a handoff (pageFlowFormFields).
 */
export function pageFlowFields<T extends { key: string; required: boolean }>(fields: T[], flow: ContextFlow): T[] {
  if (askDetailsOf(flow) !== 'first') return fields.filter((f) => f.key !== 'message');
  return fields.map((f) => (f.key === 'message' ? { ...f, required: false } : f));
}

/** Send is ready on a page flow's form: every required field, and one of mobile / email when both are shown. */
export function canSendPageForm(fields: { key: string; required: boolean }[], values: Record<string, string>, contactChoice: boolean): boolean {
  const filled = (key: string) => !!values[key]?.trim();
  return fields.every((f) => !f.required || filled(f.key)) && (!contactChoice || filled('mobile') || filled('email'));
}

// An Ask us flow (ask): the product on its AI step / flow-reply, and the opener as the visitor's first bubble.
function emptyChat(flow: ContextFlow, teams: FlowTeam[] | null, ask?: AskStart): ChatState {
  const s: ChatState = { items: [], flow, running: false, handedOff: false, stepIndex: null, answers: [], pending: null, nextId: 1, teams,
    ...(ask?.productId ? { askProductId: ask.productId } : {}), ...(ask?.opener ? { askOpener: ask.opener } : {}),
    ...(ask?.name ? { askName: ask.name } : {}) };
  return ask?.opener ? push(s, { kind: 'visitor', body: ask.opener }) : s;
}

// The pop-up's chip answers the first question (when that question is the one waiting).
function withChip(state: ChatState, chipIds: string[] | undefined): ChatState {
  return chipIds?.length && state.stepIndex === 0 ? answer(state, { optionIds: chipIds }) : state;
}

/**
 * Ask after answers: the panel opens on the flow's questions (and the pop-up's chip, if one was tapped); the contact
 * form comes when a step needs the server or the flow ends (state.details).
 */
export function openAskAfter(flow: ContextFlow, teams: FlowTeam[] | null = null, chipIds?: string[], ask?: AskStart): ChatState {
  return withChip(advance({ ...emptyChat(flow, teams, ask), askAfter: true }, 0), chipIds);
}

/**
 * Only for pricing: the panel opens on the flow's questions as Ask after answers; at its AI step the visitor chats
 * (pricingChat), and a handoff or the end brings the form as Ask after answers.
 */
export function openPricing(flow: ContextFlow, teams: FlowTeam[] | null = null, chipIds?: string[], ask?: AskStart): ChatState {
  return withChip(advance({ ...emptyChat(flow, teams, ask), askAfter: true, pricing: true, flowAnswers: [] }, 0), chipIds);
}

/**
 * No contact form ('never'): as Only for pricing (the chat at its AI step; the server answers a pricing ask), but the end
 * of the flow brings no form; only a handoff or the AI handing over does.
 */
export function openNoContact(flow: ContextFlow, teams: FlowTeam[] | null = null, chipIds?: string[], ask?: AskStart): ChatState {
  return withChip(advance({ ...emptyChat(flow, teams, ask), askAfter: true, pricing: true, noForm: true, flowAnswers: [] }, 0), chipIds);
}

/** Ask after answers: the form was sent. The flow carries on from the step that needed the details. */
export function withDetails(state: ChatState, path: string): ChatState {
  if (!state.details) return state;
  let s: ChatState = { ...state, details: false };
  // The server needs the visitor last (and something to answer): as live, "Started from /page" when nothing was typed,
  // and for an Ask us flow "Asked about {name}" (widget-embed.js submit(): askFlowStartedText first).
  if (!s.items.some((it) => it.kind === 'visitor')) {
    s = push(s, { kind: 'visitor', body: (s.askName ? askFlowStartedText(s.askName) : '') || pageFlowStartedText(path) });
  }
  return s.stepIndex === null ? { ...s, running: false } : advance(s, s.stepIndex);
}

/**
 * Ask first: the form was sent. The first question and the pop-up's chip (if tapped), the visitor's message (or
 * "Started from /page"), then the flow's steps.
 */
export function startPageFlow(form: Record<string, string>, flow: ContextFlow, path: string, teams: FlowTeam[] | null = null, chipIds?: string[], ask?: AskStart): ChatState {
  // An Ask us flow: its opener sits in the form's message box, not as a bubble.
  let s = emptyChat(flow, teams, ask ? { ...ask, opener: '' } : undefined);
  const first = flow.steps[0];
  const chosen = chipIds?.length && first && isChoiceType(first.type) ? first.options.filter((o) => chipIds.includes(o.id)) : [];
  if (chosen.length) {
    const label = chosen.map((o) => o.label).join(', ');
    s = push(s, { kind: 'agent', body: first.prompt, step: { stepId: first.id, type: first.type, options: first.options, answered: true, chosen: chosen.map((o) => o.id) } });
    s = push(s, { kind: 'visitor', body: label });
    s = { ...s, answers: [{ prompt: first.prompt, answer: label }] };
  }
  const message = clip((form.message ?? '').trim());
  const opening = message || (chosen.length ? '' : (ask?.name ? askFlowStartedText(ask.name) : pageFlowStartedText(path)));
  if (opening) s = push(s, { kind: 'visitor', body: opening });
  if (!flow.steps.length) return { ...s, pending: { fromStep: null, flowPayload: null, ...(s.askProductId ? { productId: s.askProductId } : {}) } };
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
export function answer(state: ChatState, input: { optionIds?: string[]; text?: string; productId?: number; continue?: boolean; form?: PreviewForm }): ChatState {
  if (state.pending || state.details) return state;
  const step = state.running && state.stepIndex !== null ? state.flow?.steps[state.stepIndex] : undefined;
  const text = clip((input.text ?? '').trim());

  // Only for pricing at its AI step: a typed message goes to test-chat/flow-reply (needsFlowReply), one at a time.
  if (state.pricingChat) {
    if (!text || state.pricingChat.waiting || state.pricingChat.form) return state;
    const s = push(state, { kind: 'visitor', body: text });
    return { ...s, pricingChat: { ...state.pricingChat, waiting: true } };
  }

  // A Visitor question: a typed question goes to test-chat/reply with the step's instructions; Continue moves on.
  if (step && step.type === 'visitor_question') {
    if (input.continue) return continueQuestion(state);
    if (!text) return state;
    const s = push(state, { kind: 'visitor', body: text });
    return { ...s, pending: { fromStep: state.stepIndex, stay: true, flowPayload: { instructions: clip(step.ai_instructions ?? ''), answers: answersPayload(s.answers) } } };
  }

  // A quote form's Send: checked as the live widget (the card shows the errors), then the answer in words, as the server.
  if (step && isFormStep(step) && input.form) {
    const fields = step.fields ?? [];
    if (Object.keys(formValueErrors(fields, input.form.values, input.form.fileNames)).length) return state;
    const body = formAnswerText(fields, input.form.values, input.form.fileNames);
    let s = push(closeChips(state, step.id, []), { kind: 'visitor', body });
    s = { ...s, answers: [...s.answers, { prompt: step.prompt, answer: body }], ...withFlowAnswer(s, formAnswerPayload(step.id, fields, input.form.values, input.form.fileNames)) };
    return advanceAfter(s, step, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step)));
  }

  if (step && isChoiceType(step.type) && input.optionIds?.length) {
    const ids = step.type === 'checkbox' ? input.optionIds : input.optionIds.slice(0, 1);
    const chosen = step.options.filter((o) => ids.includes(o.id)); // the step's order, like the server
    if (!chosen.length) return state;
    const label = chosen.map((o) => o.label).join(', ');
    let s = push(closeChips(state, step.id, chosen.map((o) => o.id)), { kind: 'visitor', body: label });
    s = { ...s, answers: [...s.answers, { prompt: step.prompt, answer: label }], ...withFlowAnswer(s, { step_id: step.id, option_ids: chosen.map((o) => o.id) }) };
    return advanceAfter(s, step, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step, chosen.map((o) => o.id))));
  }
  if (!text) return state;

  if (step && step.type === 'text' && !isFormStep(step)) {
    const s = push(state, { kind: 'visitor', body: text });
    return advanceAfter({ ...s, answers: [...s.answers, { prompt: step.prompt, answer: text }], ...withFlowAnswer(s, { step_id: step.id, text: text.slice(0, 1000) }) }, step, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step)));
  }

  // D5: after a handoff the visitor's messages are shown, and the AI stays quiet.
  if (state.handedOff) return push(state, { kind: 'visitor', body: text });

  // D4: typing during a choice step ends the flow; then (and after any flow, or with none) the AI answers.
  // A quote form too: typing instead of filling it in ends the flow, as live.
  let s = step && (isChoiceType(step.type) || isFormStep(step)) ? closeChips(state, step.id, []) : state;
  s = push({ ...s, running: false, stepIndex: null }, { kind: 'visitor', body: text });
  return { ...s, pending: { fromStep: null, flowPayload: afterFlowPayload(s), ...(input.productId ? { productId: input.productId } : {}) } };
}

/**
 * Continue on the Visitor question the preview waits on: its button goes, and the flow carries on at its `next`. After a
 * question the chat is a lead chat, as live (…/flow/start): the steps after it run as the server runs them, and an AI
 * step reached here follows its own instructions without answering the last question again (questions_answered).
 */
export function continueQuestion(state: ChatState): ChatState {
  const i = state.stepIndex;
  const step = state.running && i !== null ? state.flow?.steps[i] : undefined;
  if (!step || step.type !== 'visitor_question' || state.pending) return state;
  const at = state.items.findIndex((it) => it.kind === 'agent' && it.step?.stepId === step.id);
  const asked = state.items.slice(at + 1).filter((it) => it.kind === 'visitor').length;
  let s = closeChips(state, step.id, []);
  s = { ...s, ...withFlowAnswer(s, { step_id: step.id, option_ids: [] }), ...(asked > 0 ? { askAfter: false, pricing: false, noForm: false } : {}) };
  const next = advance(s, routeTarget(s.flow!.steps, i!, step.next));
  if (asked > 0 && next.pending?.flowPayload && next.pending.fromStep !== null && next.flow?.steps[next.pending.fromStep]?.type === 'ai') {
    return { ...next, pending: { ...next.pending, flowPayload: { ...next.pending.flowPayload, questions_answered: true } } };
  }
  return next;
}

// Only for pricing keeps the answers as /flow/reply takes them (max 25, as /submit).
function withFlowAnswer(state: ChatState, a: PageFlowAnswer): Partial<ChatState> {
  return state.flowAnswers ? { flowAnswers: [...state.flowAnswers, a].slice(0, ANSWERS_MAX) } : {};
}

/**
 * Only for pricing: the body for test-chat/flow-reply (the same as the live …/flow/reply's), or null when no message is
 * waiting. turns = the chat at the AI step only (≤ 16, the visitor's last); the flow's own answers go as flow_answers.
 */
export function needsFlowReply(state: ChatState, path = ''): null | {
  flow_id: number; flow_answers: PageFlowAnswer[]; turns: { from: 'visitor' | 'ai'; body: string }[]; page_path?: string; product_id?: number;
} {
  const chat = state.pricingChat;
  if (!chat?.waiting) return null;
  const turns = askTurnsFrom([
    ...(chat.seed ? [{ from: 'visitor', body: chat.seed }] : []),
    ...state.items.slice(chat.from).filter((it) => it.kind !== 'system').map((it) => ({ from: it.kind === 'visitor' ? 'visitor' : 'ai', body: it.body })),
  ], ASK_REPLY_TURNS_MAX);
  return {
    flow_id: state.flow?.id ?? 0, flow_answers: (state.flowAnswers ?? []).slice(0, ANSWERS_MAX), turns,
    ...(path.startsWith('/') ? { page_path: path.slice(0, 200) } : {}),
    ...(state.askProductId ? { product_id: state.askProductId } : {}),
  };
}

/**
 * test-chat/flow-reply's outcome (askConversation flowReplyOutcome): the AI's bubble and cards; a pricing ask → the
 * pricing lead-in and form; a hand-over → its lead-in and the rep form (the question pre-filled); the cap → a gray line.
 */
export function withFlowReply(state: ChatState, outcome: FlowReplyOutcome, busyMessage = "You're sending messages quickly. Please wait a moment and try again."): ChatState {
  const chat = state.pricingChat;
  if (!chat?.waiting) return state;
  const done = { ...chat, waiting: false };
  if (outcome.kind === 'answer') return { ...push(state, { kind: 'agent', body: outcome.reply, products: outcome.products }), pricingChat: done };
  if (outcome.kind === 'busy') return { ...push(state, { kind: 'system', body: busyMessage }), pricingChat: done };
  if (outcome.kind === 'quote') {
    return { ...push(state, { kind: 'agent', body: FLOW_PRICING_LEAD }), pricingChat: { ...done, form: flowPricingFormFor('quote'), teamClosed: outcome.teamClosed } };
  }
  const question = [...state.items.slice(chat.from)].reverse().find((it) => it.kind === 'visitor')?.body ?? chat.seed ?? '';
  return {
    ...push(state, { kind: 'agent', body: askHandoverText(outcome.teamClosed) }),
    pricingChat: { ...done, form: flowPricingFormFor('rep', { question }), teamClosed: outcome.teamClosed },
  };
}

/**
 * Only for pricing: the form inside the thread was sent. The preview sends nothing (live: /submit with the answers,
 * ask_intent and ask_turns): the chat so far, the form's message (a hand-over's question shows once, in its place) and
 * the confirmation the live server writes; then the normal test chat carries on, the flow's answers as context.
 */
export function withPricingForm(state: ChatState, message: string, confirmation: string): ChatState {
  const chat = state.pricingChat;
  if (!chat?.form) return state;
  const wrapped = state.items.slice(chat.from).map((item) => ({ from: item.kind === 'visitor' ? 'visitor' : 'ai', body: item.body, item }));
  const { before, after } = askSplitAtRepeatedQuestion(wrapped, message);
  let s: ChatState = {
    ...state, items: [...state.items.slice(0, chat.from), ...before.map((w) => w.item)],
    pricingChat: undefined, pricing: false, askAfter: false, running: false, stepIndex: null,
  };
  if (message.trim()) s = push(s, { kind: 'visitor', body: clip(message.trim()) });
  for (const { item } of after) s = push(s, item.kind === 'visitor' ? { kind: 'visitor', body: item.body } : item.kind === 'system' ? { kind: 'system', body: item.body } : { kind: 'agent', body: item.body });
  return push(s, { kind: 'agent', body: confirmation });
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
  if (state.pending.stay) {
    if (reply.ai !== false) return push(cleared, { kind: 'agent', body: reply.reply, products: reply.products ?? [] });
    // As live: the can't-answer line once per step.
    const from = cleared.items.findIndex((it) => it.kind === 'agent' && it.step?.stepId === cleared.flow?.steps[fromStep ?? -1]?.id);
    return cleared.items.slice(from + 1).some((it) => it.kind === 'agent' && it.body === QUESTION_CANT_ANSWER)
      ? cleared : push(cleared, { kind: 'agent', body: QUESTION_CANT_ANSWER });
  }
  if (fromStep !== null && reply.ai === false) return afterAi(cleared, fromStep);
  return afterAi(push(cleared, { kind: 'agent', body: reply.reply, products: reply.products ?? [] }), fromStep);
}

/** A 429 / error: the server's message as a gray line; the composer stays usable and a flow moves on. */
export function withAiError(state: ChatState, message: string): ChatState {
  if (!state.pending) return state;
  const { fromStep } = state.pending;
  if (state.pending.stay) return push({ ...state, pending: null }, { kind: 'system', body: message });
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
