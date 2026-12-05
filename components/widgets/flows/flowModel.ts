// Context flow model: types, step catalogue, defaults, forward-only move and validation.
// Mirrors Chris's prototype (ky = catalogue, g9 = newStep, gq = newFlow, E = moveStep,
// C = validation). Kept dependency-free so node --test can import it directly.

export type StepType = 'message' | 'radio' | 'checkbox' | 'buttons' | 'text' | 'ai' | 'handoff';
export type Route = 'next' | 'end' | string;
export interface FlowOption { id: string; label: string; next: Route }
export interface FlowStep {
  id: string; type: StepType; title: string; prompt: string; next: Route; options: FlowOption[];
  // Team handoff only: the property whose team gets the conversation (null = the widget's own team). Other types never carry it.
  property_id?: number | null;
}
// GET /widgets/{publicId}/flow-targets: the widget owner's properties a handoff can go to.
export interface FlowTeam { property_id: number; name: string }
export interface ContextFlow {
  id?: number;
  name: string;
  trigger_instruction: string;
  steps: FlowStep[];
  is_enabled: boolean;
  updated_at?: string;
}

// D9 limits. These must match the server (web API); change them here and there together.
export const FLOW_LIMITS = {
  flowsPerWidget: 10,
  steps: 25,
  options: 8,
  name: 80,
  stepTitle: 60,
  message: 1000,
  aiInstructions: 2000,
  option: 60,
  trigger: 500,
} as const;

export const MAX_FLOWS_PER_WIDGET = FLOW_LIMITS.flowsPerWidget;
export const MAX_STEPS = FLOW_LIMITS.steps;
export const MAX_OPTIONS = FLOW_LIMITS.options;
export const MAX_NAME = FLOW_LIMITS.name;
export const MAX_STEP_TITLE = FLOW_LIMITS.stepTitle;
export const MAX_MESSAGE = FLOW_LIMITS.message;
export const MAX_AI_INSTRUCTIONS = FLOW_LIMITS.aiInstructions;
export const MAX_OPTION = FLOW_LIMITS.option;
export const MAX_TRIGGER = FLOW_LIMITS.trigger;

export const DEFAULT_FLOW_NAME = 'New conversation flow';
export const DEFAULT_TRIGGER = 'When a visitor starts a conversation';

export const STEP_TYPES: { type: StepType; label: string; detail: string }[] = [
  { type: 'message', label: 'Message', detail: 'Say something' },
  { type: 'radio', label: 'Radio buttons', detail: 'Choose one answer' },
  { type: 'checkbox', label: 'Checkboxes', detail: 'Choose multiple' },
  { type: 'buttons', label: 'Buttons', detail: 'Offer quick replies' },
  { type: 'text', label: 'Text input', detail: 'Collect a response' },
  { type: 'ai', label: 'AI response', detail: 'Give AI instructions' },
  { type: 'handoff', label: 'Team handoff', detail: 'Let a person take over' },
];

export const CHOICE_TYPES: StepType[] = ['radio', 'checkbox', 'buttons'];

const DEFAULT_PROMPTS: Record<StepType, string> = {
  message: "Hi there! Let's find the right fit for you.",
  radio: 'What can we help you with today?',
  checkbox: 'Which services are you interested in?',
  buttons: 'What would you like to do next?',
  text: 'Is there anything else we should know?',
  ai: "Use the visitor's answers to recommend the best next step. Be helpful and concise.",
  handoff: "Thanks! I'll pass your answers to our team so they can help.",
};

export const DEFAULT_OPTION_LABELS = ['Explore products', 'Ask a question'];

export const VALIDATION_FLOW_MESSAGE = 'Add a flow name, trigger, and at least one step.';
/** Under the Flow name field when a save is refused for it (field errors go under the field). */
export const FLOW_NAME_REQUIRED_MESSAGE = 'Add a flow name.';
export const VALIDATION_STEP_MESSAGE = 'Give every step a title, prompt, and non-empty choices.';
// A Team handoff without a property (or one no longer in the owner's list); the server says the same on a 422.
export const PROPERTY_REQUIRED_MESSAGE = 'Choose a property.'; // the field error under the select
// The save toast (Chris's prototype, verbatim).
export const PROPERTY_SAVE_MESSAGE = 'Choose a property for every Team handoff step.';

// Step and option ids are client UUIDs (server accepts ^[A-Za-z0-9-]{1,36}$).
export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
}

export function isChoiceType(type: StepType): boolean {
  return CHOICE_TYPES.includes(type);
}

export function newStep(type: StepType): FlowStep {
  const label = STEP_TYPES.find((s) => s.type === type)?.label ?? type;
  const step: FlowStep = {
    id: newId(),
    type,
    title: label,
    prompt: DEFAULT_PROMPTS[type],
    next: 'next',
    options: isChoiceType(type) ? DEFAULT_OPTION_LABELS.map((l) => ({ id: newId(), label: l, next: 'next' as Route })) : [],
  };
  return type === 'handoff' ? { ...step, property_id: null } : step;
}

// A handoff's property_id as the server wants it (a positive int or null); every other step loses the key.
function withPropertyShape(step: FlowStep): FlowStep {
  const { property_id: raw, ...rest } = step;
  if (step.type !== 'handoff') return rest;
  const id = Number(raw ?? 0); // '' and null become 0, so null
  return { ...rest, property_id: Number.isInteger(id) && id > 0 ? id : null };
}

export function newFlow(name: string = DEFAULT_FLOW_NAME): ContextFlow {
  return {
    name,
    trigger_instruction: DEFAULT_TRIGGER,
    steps: [newStep('radio'), newStep('ai')],
    is_enabled: true,
  };
}

// Swap a step with its neighbour, then reset any link that no longer points forward to 'next'
// (a link to an unknown step also becomes 'next'), so a flow always ends.
export function moveStep(flow: ContextFlow, index: number, delta: -1 | 1): ContextFlow {
  const target = index + delta;
  if (index < 0 || index >= flow.steps.length || target < 0 || target >= flow.steps.length) return flow;
  const steps = [...flow.steps];
  [steps[index], steps[target]] = [steps[target], steps[index]];
  const position = new Map(steps.map((s, i) => [s.id, i]));
  const fix = (route: Route, at: number): Route =>
    route === 'next' || route === 'end' || (position.get(route) ?? -1) > at ? route : 'next';
  return {
    ...flow,
    steps: steps.map((s, i) => ({
      ...s,
      next: fix(s.next, i),
      options: s.options.map((o) => ({ ...o, next: fix(o.next, i) })),
    })),
  };
}

// Trim what the visitor will read (name, trigger, option labels) before saving.
export function normalizeFlow(flow: ContextFlow): ContextFlow {
  return {
    ...flow,
    name: flow.name.trim(),
    trigger_instruction: flow.trigger_instruction.trim(),
    steps: flow.steps.map((s) => ({
      ...withPropertyShape(s),
      options: s.options.map((o) => ({ ...o, label: o.label.trim() })),
    })),
  };
}

// The chosen property's name from the loaded list, or null (none chosen, not in the list, or the list isn't loaded).
export function handoffPropertyName(step: FlowStep, teams: FlowTeam[] | null): string | null {
  if (step.type !== 'handoff' || step.property_id == null || !teams) return null;
  return teams.find((t) => t.property_id === Number(step.property_id))?.name ?? null;
}

/**
 * Index of the first Team handoff whose property is missing or not in the owner's list, or -1. With no properties
 * ([]) the property can't be chosen, so saving is allowed; when the list failed to load (null) only the server checks.
 */
export function firstPropertyErrorIndex(flow: ContextFlow, teams: FlowTeam[] | null): number {
  if (!teams || !teams.length) return -1;
  return flow.steps.findIndex((s) => s.type === 'handoff' && handoffPropertyName(s, teams) === null);
}

/**
 * Where the builder's own toasts go (5 Dec 2026): Studio's Toaster is top-right, over the header's Test flow / Save flow,
 * so on screens wide enough for sonner's side toasts they go bottom-right. Narrower, sonner shows them full width at the
 * top, which clears the wrapped header's buttons: null keeps that default.
 */
export const BUILDER_TOAST_WIDE = '(min-width: 600px)';
export function builderToastPosition(wide: boolean): 'bottom-right' | null {
  return wide ? 'bottom-right' : null;
}

/** The Test tab's gray note after a handoff bubble. */
export function handedToNote(name: string): string {
  return `Handed to ${name}`;
}

/**
 * The Leads "Flow answers" value for a handoff entry. The API records "Handed to {name}", or
 * "Handed to: not available (kept the widget's team)" when the property was gone at run time.
 */
export function handedToValue(answer: string): string {
  const text = answer.trim();
  if (/^handed to:\s*not available/i.test(text)) return 'Not available';
  const m = /^handed to\s+(.+)$/i.exec(text);
  return m ? m[1].trim() : text;
}

function promptLimit(type: StepType): number {
  return type === 'ai' ? FLOW_LIMITS.aiInstructions : FLOW_LIMITS.message;
}

function isStepInvalid(s: FlowStep): boolean {
  const title = s.title.trim();
  const prompt = s.prompt.trim();
  if (!title || !prompt || title.length > FLOW_LIMITS.stepTitle || prompt.length > promptLimit(s.type)) return true;
  if (s.options.length > FLOW_LIMITS.options) return true;
  if (isChoiceType(s.type)) {
    return !s.options.length || s.options.some((o) => !o.label.trim() || o.label.trim().length > FLOW_LIMITS.option);
  }
  return false;
}

// Index of the first step validateFlow would reject, or -1 (the builder selects and scrolls to it).
export function firstInvalidStepIndex(flow: ContextFlow): number {
  return flow.steps.findIndex(isStepInvalid);
}

// The server ends the flow at a handoff step whatever its `next` says, so the builder stores 'end' too.
export function forceHandoffEnd(flow: ContextFlow): ContextFlow {
  return { ...flow, steps: flow.steps.map((s) => (s.type === 'handoff' && s.next !== 'end' ? { ...s, next: 'end' } : s)) };
}

// Returns one of the two verbatim messages, or null when the flow can be saved.
export function validateFlow(flow: ContextFlow): string | null {
  const name = flow.name.trim();
  const trigger = flow.trigger_instruction.trim();
  if (
    !name || !trigger || !flow.steps.length ||
    name.length > FLOW_LIMITS.name || trigger.length > FLOW_LIMITS.trigger ||
    flow.steps.length > FLOW_LIMITS.steps
  ) {
    return VALIDATION_FLOW_MESSAGE;
  }
  return flow.steps.some(isStepInvalid) ? VALIDATION_STEP_MESSAGE : null;
}

// Runtime routing, the same as the server's FlowRunner (resolveAnswer + target). Used by the builder's Test tab
// and the homepage preview's test chat, so the three never disagree.
// The route an answer takes: a radio / buttons option's own route, unless it is 'next' (or missing), in which case
// the step's "After this step"; checkbox, text and every other step follow the step.
export function answerRoute(step: FlowStep, optionIds: string[] = []): Route {
  if (step.type === 'radio' || step.type === 'buttons') {
    const chosen = step.options.find((o) => o.id === optionIds[0]);
    const route = chosen?.next || 'next';
    if (route !== 'next') return route;
  }
  return step.next || 'next';
}

// Where a route from step `from` leads: the following step for 'next', a later step by id, or null (the end) for
// 'end', an unknown id, or one that points backwards or at itself.
export function routeTarget(steps: FlowStep[], from: number, route: Route): number | null {
  if (route === 'end') return null;
  if (route === 'next' || !route) return from + 1 < steps.length ? from + 1 : null;
  const to = steps.findIndex((s) => s.id === route);
  return to > from ? to : null;
}
