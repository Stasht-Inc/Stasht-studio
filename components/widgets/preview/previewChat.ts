// The homepage preview's live test chat (Task 16, D12): a pure, framework-free state machine. It runs a saved
// flow's steps the way the server's FlowRunner does (shared routing from flowModel: answerRoute / routeTarget) and
// says what to send to POST /widgets/{id}/test-chat/reply next. Nothing here talks to the network or persists.
import {
  answerRoute, handoffPropertyName, isChoiceType, routeTarget, type ContextFlow, type FlowOption, type FlowTeam, type StepType,
} from '../flows/flowModel.ts';

export interface Product { title: string; url: string; image: string | null }
export interface FlowAnswer { prompt: string; answer: string }

export type ChatItem =
  | { id: number; kind: 'visitor'; body: string }
  | {
    id: number; kind: 'agent'; body: string; products?: Product[];
    // A scripted choice question: its chips. `answered` disables them; `chosen` shows the picked ones pressed.
    step?: { stepId: string; type: StepType; options: FlowOption[]; answered: boolean; chosen: string[] };
  }
  | { id: number; kind: 'system'; body: string }; // a gray line (handoff note, errors); never sent to the AI

// What test-chat/reply needs next: null = nothing; flowPayload null = no flow context.
interface PendingAi { fromStep: number | null; flowPayload: { instructions?: string; answers?: FlowAnswer[] } | null }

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
  }
  return { ...s, running: false, stepIndex: null };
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
export function start(form: Record<string, string>, flow: ContextFlow | null, teams: FlowTeam[] | null = null): ChatState {
  const s = push({ items: [], flow, running: false, handedOff: false, stepIndex: null, answers: [], pending: null, nextId: 1, teams }, { kind: 'visitor', body: formMessage(form) });
  if (flow && flow.steps.length) return advance(s, 0);
  return { ...s, flow: null, pending: { fromStep: null, flowPayload: null } };
}

/** The visitor tapped chips (optionIds) or typed (text). Ignored while an AI reply is pending. */
export function answer(state: ChatState, input: { optionIds?: string[]; text?: string }): ChatState {
  if (state.pending) return state;
  const step = state.running && state.stepIndex !== null ? state.flow?.steps[state.stepIndex] : undefined;
  const text = clip((input.text ?? '').trim());

  if (step && isChoiceType(step.type) && input.optionIds?.length) {
    const ids = step.type === 'checkbox' ? input.optionIds : input.optionIds.slice(0, 1);
    const chosen = step.options.filter((o) => ids.includes(o.id)); // the step's order, like the server
    if (!chosen.length) return state;
    const label = chosen.map((o) => o.label).join(', ');
    let s = push(closeChips(state, step.id, chosen.map((o) => o.id)), { kind: 'visitor', body: label });
    s = { ...s, answers: [...s.answers, { prompt: step.prompt, answer: label }] };
    return advance(s, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step, chosen.map((o) => o.id))));
  }
  if (!text) return state;

  if (step && step.type === 'text') {
    const s = push(state, { kind: 'visitor', body: text });
    return advance({ ...s, answers: [...s.answers, { prompt: step.prompt, answer: text }] }, routeTarget(s.flow!.steps, state.stepIndex!, answerRoute(step)));
  }

  // D5: after a handoff the visitor's messages are shown, and the AI stays quiet.
  if (state.handedOff) return push(state, { kind: 'visitor', body: text });

  // D4: typing during a choice step ends the flow; then (and after any flow, or with none) the AI answers.
  let s = step && isChoiceType(step.type) ? closeChips(state, step.id, []) : state;
  s = push({ ...s, running: false, stepIndex: null }, { kind: 'visitor', body: text });
  return { ...s, pending: { fromStep: null, flowPayload: afterFlowPayload(s) } };
}

/** The body for test-chat/reply, or null when nothing is waiting for the AI. */
export function needsAi(state: ChatState): null | { transcript: { from: 'visitor' | 'agent'; body: string }[]; flow: PendingAi['flowPayload'] } {
  if (!state.pending) return null;
  const turns = state.items
    .filter((it) => it.kind !== 'system' && it.body.trim())
    .map((it) => ({ from: it.kind === 'visitor' ? 'visitor' as const : 'agent' as const, body: clip(it.body) }));
  // The server wants the visitor last: a scripted bubble just before an AI step is dropped (the step's instructions
  // and the answers carry the flow's context).
  while (turns.length && turns[turns.length - 1].from !== 'visitor') turns.pop();
  // At most 20 turns: the form message (the visitor's question) stays first, then the latest 19.
  const transcript = turns.length > TRANSCRIPT_MAX_TURNS ? [turns[0], ...turns.slice(-(TRANSCRIPT_MAX_TURNS - 1))] : turns;
  return { transcript, flow: state.pending.flowPayload };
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
