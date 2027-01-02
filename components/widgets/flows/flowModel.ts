// Context flow model: types, step catalogue, defaults, forward-only move and validation.
// Mirrors Chris's prototype (ky = catalogue, g9 = newStep, gq = newFlow, E = moveStep,
// C = validation). Free of browser/React imports so `npx tsx --test` can import it directly.
import { hidePathFromInput } from '../widgetHelpers';
import { newId } from './ids';
import { FIELD_LIMITS, fieldDefinitionErrors, fieldsInvalid, fieldsShape, type FlowField } from './flowFields';

export type StepType = 'message' | 'product' | 'radio' | 'checkbox' | 'buttons' | 'text' | 'ai' | 'visitor_question' | 'handoff';
/** "Tag the lead" (2 Jan 2027): '' = none. */
export type LeadTag = '' | 'quote' | 'rep';
export type Route = 'next' | 'end' | string;
export interface FlowOption { id: string; label: string; next: Route }
export interface FlowStep {
  id: string; type: StepType; title: string; prompt: string; next: Route; options: FlowOption[];
  // Team handoff only: the property whose team gets the conversation (null = the widget's own team). Other types never carry it.
  property_id?: number | null;
  // Visitor question only (Chris, 31 Dec 2026): the AI's private instructions ('' = its normal knowledge only) and the
  // Continue button's words. Other types never carry them (normalizeFlow strips them).
  ai_instructions?: string;
  continue_label?: string;
  // Branch segments (Chris's prototype, 6 Dec 2026): the steps an answer's "Add branch" made. Main-path steps have none.
  segment_id?: string;
  segment_label?: string;
  branch_parent_id?: string; // the Radio buttons / Buttons step the answer belongs to
  branch_option_id?: string; // the answer
  inherited_from_id?: string; // a main-path step copied into this branch once every answer had a branch
  branch_placeholder?: boolean; // the "{answer} branch" message Add branch starts with
  // The Contact details node sits right after this main-path step (page flows asking 'after'; Chris, 11 Dec 2026). At
  // most one step carries it; contactSlot() / withContactSlot() read and write it.
  details_after?: boolean;
  // Text input only: a quote form (Chris, 2 Jan 2027). Other types never carry it (normalizeFlow strips it).
  fields?: FlowField[];
  // Team handoff and Text input only (Ask us as an editable flow, 2 Jan 2027): reaching the handoff, or answering the text
  // step, tags the lead Quote or Rep in Leads. Absent / '' = none (normalizeFlow sends none).
  lead_tag?: LeadTag | null;
}
// GET /widgets/{publicId}/flow-targets: the widget owner's properties a handoff can go to.
export interface FlowTeam { property_id: number; name: string }
// Page triggers (Chris, 7 Dec 2026): 'first' = the contact form opens when the visitor taps the pop-up; 'after' = the
// visitor answers the questions first, then leaves their details before the AI or team step. 'pricing' (Chris, 28 Dec
// 2026: "only ask for email and phone when the visitor asks for pricing"): asked as 'after', but at the AI step the
// visitor chats with no form; the form comes when they ask for pricing, the AI hands over, or at a team handoff / the end.
// 'never' (Chris, 29 Dec 2026: a client wants no contact form): the Contact details card is removed. The visitor chats
// at the AI step as for 'pricing', but a pricing ask gets an AI answer; the form only comes before a team handoff or when
// the AI hands over (the team needs a name and mobile to reply). "Add contact form" brings the card back ('after').
export type AskDetails = 'first' | 'after' | 'pricing' | 'never';
export type FlowStart = 'message' | 'pages';
export type StartsFrom = 'launcher' | 'ask' | 'link';
/**
 * What the trigger's page is checked against: the widget's allowed domains, and the pages other flows already use; a
 * website button flow's short name against the other flows' (otherHandles).
 */
export interface PageContext { domains?: string[]; otherPages?: string[]; otherHandles?: string[] }
export interface ContextFlow {
  id?: number;
  name: string;
  trigger_instruction: string;
  steps: FlowStep[];
  is_enabled: boolean;
  updated_at?: string;
  // The page addresses the flow pops up on ([] or absent = it starts when a message matches). An older API sends none.
  trigger_pages?: string[];
  ask_details?: AskDetails;
  // "From" (Chris, 29 Dec 2026): the Front-end launcher (its page pop-up, as before) or the Ask us button on a product card.
  // Absent (an older API) = 'launcher'.
  starts_from?: StartsFrom;
  // "Website button or link" (Chris, 31 Dec 2026): the short name a button or link on the site names (#stasht-<name>,
  // data-stasht-flow="<name>"). Only on a 'link' flow; null / absent otherwise (and from an older API).
  link_handle?: string | null;
  // Builder-only: the Trigger's "Page URL" as typed (Chris's prototype, 7 Dec 2026: one page per flow). Filled = a page
  // flow. Never sent: normalizeFlow() turns it into trigger_pages.
  page_url?: string;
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
  continueLabel: 30, // a Visitor question's Continue button
  // A Text input step's quote form (2 Jan 2027): flowFields.ts FIELD_LIMITS is the one source (= the web API's FlowForm).
  fields: FIELD_LIMITS.fields,
  fieldLabel: FIELD_LIMITS.label,
  dropdownOptions: FIELD_LIMITS.dropdownOptions,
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
export const MAX_CONTINUE_LABEL = FLOW_LIMITS.continueLabel;

/** The Visitor question step (= FlowDefinition::QUESTION) and its copy. */
export const QUESTION_TYPE = 'visitor_question' as const;
export const DEFAULT_CONTINUE_LABEL = 'Continue'; // = FlowDefinition::DEFAULT_CONTINUE_LABEL
/** What the visitor sees when the AI can't answer a question (= FlowRunner::CANT_ANSWER). */
export const QUESTION_CANT_ANSWER = 'Thanks, the team will reply here.';
export const AI_INSTRUCTIONS_LABEL = 'AI instructions';
export const CONTINUE_LABEL_LABEL = 'Continue button label';
/** The Test panel's gray line for a question when the widget isn't saved yet (no test-chat to ask). */
export const QUESTION_TEST_OFFLINE = 'Save the widget to test AI answers.';

export const DEFAULT_FLOW_NAME = 'New conversation flow';
export const DEFAULT_TRIGGER = 'When a visitor starts a conversation';

// ---- Page triggers (Chris, 7 Dec 2026; his trigger settings prototype) ----------------------------------------------
// One "Page URL" per flow, under "When should this flow start?", with the trigger instruction always shown. A filled
// Page URL makes it a page flow: it pops up on that page (its instruction is then optional). One flow per page.
/** What the server stores as the trigger instruction of a page flow saved with an empty one (FlowDefinition::PAGE_TRIGGER). */
export const PAGE_TRIGGER = 'When a visitor opens this page';
export const PAGE_URL_HELP = 'Only one context flow can be assigned to each page.';
export const PAGE_TAKEN_MESSAGE = 'Another flow already uses this page.'; // = FlowDefinition::PAGE_TAKEN
export const PAGE_URL_REQUIRED_MESSAGE = 'Add a page URL.';

// ---- "From" (Chris, 29 Dec 2026) ----------------------------------------------------------------------------------
// Under "When should this flow start?", only while Ask us is on for the widget (or the flow already starts from it).
export const FROM_LABEL = 'From';
export const STARTS_FROM_CHOICES: ReadonlyArray<{ value: StartsFrom; label: string }> = [
  { value: 'launcher', label: 'Front-end launcher' },
  { value: 'ask', label: 'Ask us button' },
  { value: 'link', label: 'Website button or link' },
];
/** Every page (widget-core ALL_PAGES / FlowDefinition::ALL_PAGES). */
export const ALL_PAGES = '/*';
/** What the server stores as an Ask us flow's empty trigger instruction (FlowDefinition::ASK_TRIGGER). */
export const ASK_TRIGGER = 'When a visitor taps Ask us';
export const ASK_PAGE_URL_HELP = 'Only one Ask us flow can be assigned to each page. Use /* for all pages.';

export function startsFromOf(flow: ContextFlow): StartsFrom {
  return flow.starts_from === 'ask' || flow.starts_from === 'link' ? flow.starts_from : 'launcher';
}

export function withStartsFrom(flow: ContextFlow, value: StartsFrom): ContextFlow {
  if (value === startsFromOf(flow)) return flow;
  // To or from a website button flow (31 Dec 2026): a trigger still on a starting point's default wording ("When a visitor
  // opens this page", …) is cleared, so the new one's default shows and is stored. Typed wording is kept.
  // A new flow's own wording (DEFAULT_TRIGGER) counts too: it read "starts a conversation" on a button flow (31 Dec QA).
  const defaults = [DEFAULT_TRIGGER, PAGE_TRIGGER, ASK_TRIGGER, LINK_TRIGGER];
  const clear = (value === 'link' || startsFromOf(flow) === 'link') && defaults.includes(flow.trigger_instruction.trim());
  return { ...flow, starts_from: value, ...(clear ? { trigger_instruction: '' } : {}) };
}

/** The pages the other flows with this flow's starting point use (one flow per page for each starting point). */
export function pagesTakenBy(others: ContextFlow[], flow: ContextFlow): string[] {
  const from = startsFromOf(flow);
  return others.filter((o) => (flow.id == null || o.id !== flow.id) && startsFromOf(o) === from).flatMap((o) => o.trigger_pages ?? []);
}

/**
 * The From dropdown shows while Ask us is on, and on a flow SAVED as an Ask us flow (so it can be changed back). The saved
 * value, not the working copy: switching From to the launcher mid-edit never hides the dropdown (final review S3).
 */
export function showsFromChoice(savedStartsFrom: StartsFrom, askUsOn: boolean): boolean {
  return askUsOn || savedStartsFrom === 'ask';
}

/**
 * From's choices (31 Dec 2026): the Front-end launcher and Website button or link always; Ask us button only where
 * showsFromChoice() says (Ask us on, or the flow saved as an Ask us flow). So From now always shows.
 */
export function fromChoicesFor(savedStartsFrom: StartsFrom, askUsOn: boolean): ReadonlyArray<{ value: StartsFrom; label: string }> {
  return STARTS_FROM_CHOICES.filter((c) => c.value !== 'ask' || showsFromChoice(savedStartsFrom, askUsOn));
}

// ---- "Website button or link" (Chris, 31 Dec 2026, Paneless Glass: "Get a Quote") ----------------------------------
// The flow has no page (its Page URL field is hidden): a button or link on any page of the site opens it by its short
// name, a link ending #stasht-<name> or data-stasht-flow="<name>" on an existing button. One flow per name.
/** What the server stores as a link flow's empty trigger instruction (FlowDefinition::LINK_TRIGGER). */
export const LINK_TRIGGER = 'When a visitor taps a website button or link';
export const LINK_HANDLE_LABEL = 'Short name';
export const LINK_HANDLE_HELP = 'Lowercase letters, numbers and dashes, like quote. One flow per name.';
export const LINK_HANDLE_MAX = 40; // = WidgetContextFlow::LINK_HANDLE_MAX
export const LINK_HANDLE_ERROR = 'Use lowercase letters, numbers and dashes (up to 40).'; // = FlowDefinition::LINK_ERROR
export const LINK_TAKEN_MESSAGE = 'Another flow already uses this name.'; // = FlowDefinition::LINK_TAKEN
/** The two ways to hook a button, under the short name (each with its Copy button). */
export const LINK_HOOK_LABEL = 'Link';
export const LINK_ATTRIBUTE_LABEL = 'Button attribute';
export const LINK_HOOK_HELP = 'Use the link as any button\'s address, or add the attribute to an existing button. Works on every page with the widget.';

/** widget-core flowHandleFrom / the server's rule: trimmed, lowercase, letters, digits and dashes, no dash at an end. */
export function linkHandleValue(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const handle = raw.trim().toLowerCase();
  return handle.length <= LINK_HANDLE_MAX && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(handle) ? handle : null;
}

/** The short name as it is typed: lowercase, a space becomes a dash, anything else that can't be in it is dropped. */
export function linkHandleInput(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, LINK_HANDLE_MAX);
}

export function linkHandleOf(flow: ContextFlow): string {
  return typeof flow.link_handle === 'string' ? flow.link_handle : '';
}

/** The short names the other website button flows use (one flow per name). */
export function linkHandlesTakenBy(others: ContextFlow[], flow: ContextFlow): string[] {
  return others
    .filter((o) => (flow.id == null || o.id !== flow.id) && startsFromOf(o) === 'link')
    .map((o) => linkHandleValue(o.link_handle))
    .filter((h): h is string => h !== null);
}

/** Why the short name can't be saved (under the field), or null. */
export function linkHandleProblem(flow: ContextFlow, otherHandles: string[] = []): string | null {
  const handle = linkHandleValue(flow.link_handle);
  if (!handle) return LINK_HANDLE_ERROR;
  return otherHandles.some((h) => h.toLowerCase() === handle) ? LINK_TAKEN_MESSAGE : null;
}

/** What the owner copies: a link ending #stasht-<name>, and the attribute for an existing button. */
export function linkSnippets(handle: string): { link: string; attribute: string } {
  return { link: `#stasht-${handle}`, attribute: `data-stasht-flow="${handle}"` };
}

// widget-core flowPagesMatch's rules (pathMatchesAny: whole path, any case, trailing slash ignored, "/x/*" includes "/x",
// "*" elsewhere any characters; and a home-page flow runs on "/index.html" too), so the homepage preview runs the flow the
// live widget would on that page.
function patternRegex(raw: string): RegExp | null {
  const pattern = raw.trim().length > 1 ? raw.trim().replace(/\/+$/, '') : raw.trim();
  if (!pattern.startsWith('/')) return null;
  const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  if (pattern.length > 2 && pattern.endsWith('/*')) return new RegExp(`^${pattern.slice(0, -2).split('*').map(esc).join('.*')}(?:/.*)?$`, 'i');
  return new RegExp(`^${pattern.split('*').map(esc).join('.*')}$`, 'i');
}

// widget-core HOME_PAGE: "/", "/index.html", "/index.htm" or "/index.php" (any case, trailing slash ignored).
const HOME_PAGE = /^\/(?:index\.(?:html?|php))?$/i;
const isHome = (raw: string) => HOME_PAGE.test(raw.length > 1 ? raw.replace(/\/+$/, '') || '/' : raw);

const trimmedPath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') || '/' : path);

function exactPageMatch(path: string, patterns: string[]): boolean {
  return path.startsWith('/') && patterns.some((raw) => patternRegex(raw)?.test(trimmedPath(path)) ?? false);
}

function homePageAlias(path: string, patterns: string[]): boolean {
  return path.startsWith('/') && isHome(trimmedPath(path)) && patterns.some((raw) => isHome(raw.trim()));
}

export function pageMatches(path: string, patterns: string[]): boolean {
  return exactPageMatch(path, patterns) || homePageAlias(path, patterns);
}

// widget-core firstPageMatch: an exact match first, then the home-page alias (final review S4).
function firstPageMatch(flows: ContextFlow[], path: string, pagesOf: (f: ContextFlow) => string[]): ContextFlow | null {
  return flows.find((f) => exactPageMatch(path, pagesOf(f))) ?? flows.find((f) => homePageAlias(path, pagesOf(f))) ?? null;
}

const runs = (f: ContextFlow) => f.is_enabled && (f.trigger_pages?.length ?? 0) > 0;

/** The launcher's page flow for this page (widget-core pageFlowFor): the first shown launcher flow whose pages match. */
export function launcherFlowForPage(flows: ContextFlow[], path: string): ContextFlow | null {
  return firstPageMatch(flows.filter((f) => runs(f) && startsFromOf(f) === 'launcher'), path, (f) => f.trigger_pages ?? []);
}

/** The Ask us flow for this page (widget-core askFlowFor): a specific page first, else one set to all pages. */
export function askFlowForPage(flows: ContextFlow[], path: string): ContextFlow | null {
  const ask = flows.filter((f) => runs(f) && startsFromOf(f) === 'ask');
  return firstPageMatch(ask, path, (f) => (f.trigger_pages ?? []).filter((p) => p.trim() !== ALL_PAGES))
    ?? ask.find((f) => (f.trigger_pages ?? []).some((p) => p.trim() === ALL_PAGES))
    ?? null;
}

// ---- Contact details node (Chris, 11 Dec 2026: "the form is in the context flow and we can move it") -------------------
// On a page flow the contact form is a card on the canvas. It can be moved or removed (ask_details 'never', Chris 29 Dec
// 2026); where it sits is the data:
// at the top = ask_details 'first'; after main-path step k = 'after' + details_after on step k; at the bottom (or right
// before the first AI / Team handoff step) = 'after' with no marker. It never goes below the first AI or handoff step.
export const CONTACT_ID = 'contact-details';
export const CONTACT_TITLE = 'Contact details';
/** The Contact details card's third choice (Chris, 28 Dec 2026): the form only for pricing (or a hand-over). */
export const ASK_PRICING_LABEL = 'Only for pricing';
/** The node's line under its title: ask first also takes the visitor's message; asked after, the form has none. */
export function contactSummary(flow: ContextFlow): string {
  const ask = askDetailsOf(flow);
  if (ask === 'pricing') return `Name and mobile, ${ASK_PRICING_LABEL.toLowerCase()}`;
  // 'never': no card; the Test flow's row before a team handoff.
  return ask === 'first' ? 'Name, mobile and message' : 'Name and mobile';
}
/** The Contact details card's Remove button, and the Add step menu's choice that brings the card back. */
export const REMOVE_CONTACT_LABEL = 'Remove contact form';
export const ADD_CONTACT_LABEL = 'Contact form';
export const ADD_CONTACT_DETAIL = 'Ask for name and mobile';
/**
 * The Contact details card's choices: where the card sits (Ask first at the top, Ask after answers below a step: the
 * labels of the 7 Dec dropdown it replaced) or Only for pricing.
 */
export const ASK_DETAILS_CHOICES: ReadonlyArray<{ value: AskDetails; label: string }> = [
  { value: 'first', label: 'Ask first' },
  { value: 'after', label: 'Ask after answers' },
  { value: 'pricing', label: ASK_PRICING_LABEL },
];
/**
 * The flow with that choice: Ask first puts the card at the top; Ask after answers and Only for pricing at the lowest
 * slot (right above the first AI / Team handoff step, else the bottom). Choosing what it already is changes nothing (an
 * Ask after answers card keeps its place).
 */
export function withAskDetails(flow: ContextFlow, value: AskDetails): ContextFlow {
  if (value === askDetailsOf(flow)) return flow;
  if (value === 'never') return { ...flow, ask_details: 'never', steps: flow.steps.map(withoutMarker) };
  const placed = withContactSlot({ ...flow, ask_details: value }, value === 'first' ? 0 : maxContactSlot(flow));
  return { ...placed, ask_details: value };
}
export const CONTACT_HELP = "Visitors leave their name and number here. Drag it to choose when it's asked, or remove it.";

/** Remove the Contact details card (ask_details 'never'). */
export function removeContact(flow: ContextFlow): ContextFlow {
  return withAskDetails(flow, 'never');
}
/** "Add contact form": the card back at the lowest slot, as Ask after answers (withAskDetails). */
export function addContact(flow: ContextFlow): ContextFlow {
  return withAskDetails(flow, 'after');
}
/** The Add step menu offers "Contact form" on a page flow whose card was removed. */
export function canAddContact(flow: ContextFlow): boolean {
  return flowStart(flow) === 'pages' && askDetailsOf(flow) === 'never';
}

/**
 * Page flow when its Page URL (as typed, else its saved pages) is filled. A website button flow runs as a page flow does
 * (its contact form card, ask_details), though it has no page (31 Dec 2026).
 */
export function flowStart(flow: ContextFlow): FlowStart {
  if (startsFromOf(flow) === 'link') return 'pages';
  if (typeof flow.page_url === 'string') return flow.page_url.trim() ? 'pages' : 'message';
  return (flow.trigger_pages?.length ?? 0) > 0 ? 'pages' : 'message';
}

export function askDetailsOf(flow: ContextFlow): AskDetails {
  return flow.ask_details === 'after' || flow.ask_details === 'pricing' || flow.ask_details === 'never' ? flow.ask_details : 'first';
}

/** A saved page ("/financing") as a link on the widget's website (its first domain), as the owner typed it; else as is. */
export function pageUrlFor(path: string | undefined, domains: string[] = []): string {
  if (!path) return '';
  return path.startsWith('/') && domains[0] ? `https://${domains[0]}${path}` : path;
}

/** The widget's website ("https://example.com/", its first domain), or '' when it has none. */
export function websiteUrl(domains: string[] = []): string {
  return domains[0] ? `https://${domains[0]}/` : '';
}

/**
 * A flow from the API (or a new one) as the builder edits it: page fields filled in, Page URL from the saved page.
 * Chris, 7 Dec 2026: the Page URL is never empty: a flow without a page starts with the website's address (the owner
 * changes it when another flow already uses that page; Save says so).
 */
export function withPageFields(flow: ContextFlow, domains: string[] = []): ContextFlow {
  const pages = Array.isArray(flow.trigger_pages) ? flow.trigger_pages.filter((p) => typeof p === 'string') : [];
  return { ...flow, trigger_pages: pages, ask_details: askDetailsOf(flow), starts_from: startsFromOf(flow), page_url: flow.page_url || pageUrlFor(pages[0], domains) || websiteUrl(domains) };
}

/** The Page URL reduced to the page address the server stores, or why it can't be (same rules as the widget's page lists). */
function pagePath(flow: ContextFlow, domains: string[]): { path: string; error?: undefined } | { path?: undefined; error: string } {
  const raw = typeof flow.page_url === 'string' ? flow.page_url : (flow.trigger_pages?.[0] ?? '');
  return hidePathFromInput(raw, domains);
}

/**
 * Why the Page URL can't be saved (for under the field), or null. In the builder (page_url set) it is required; a flow
 * that never went through the builder (no page_url) and has no pages is a message flow: null.
 */
export function triggerPagesProblem(flow: ContextFlow, ctx: PageContext = {}): string | null {
  // A website button flow has no page: its short name instead.
  if (startsFromOf(flow) === 'link') return linkHandleProblem(flow, ctx.otherHandles);
  if (typeof flow.page_url === 'string' && !flow.page_url.trim()) return PAGE_URL_REQUIRED_MESSAGE;
  if (flowStart(flow) !== 'pages') return null;
  const result = pagePath(flow, ctx.domains ?? []);
  if (result.error !== undefined) return result.error;
  const taken = (ctx.otherPages ?? []).some((p) => p.toLowerCase() === result.path.toLowerCase());
  return taken ? PAGE_TAKEN_MESSAGE : null;
}

/** The Trigger card's title: the instruction (a page flow's empty one shows what the server will store). */
export function triggerSummary(flow: ContextFlow): string {
  const t = flow.trigger_instruction.trim();
  if (t) return t;
  if (flowStart(flow) !== 'pages') return '';
  if (startsFromOf(flow) === 'link') return LINK_TRIGGER;
  return startsFromOf(flow) === 'ask' ? ASK_TRIGGER : PAGE_TRIGGER;
}

/** The Trigger card's line under the title: the Page URL, or '' (the card then offers "Add a page URL"). */
export function triggerPageLabel(flow: ContextFlow): string {
  // A website button flow: its link, once it has a valid short name.
  if (startsFromOf(flow) === 'link') {
    const handle = linkHandleValue(flow.link_handle);
    return handle ? linkSnippets(handle).link : '';
  }
  return flowStart(flow) === 'pages' ? (typeof flow.page_url === 'string' ? flow.page_url.trim() : (flow.trigger_pages?.[0] ?? '')) : '';
}

export const STEP_TYPES: { type: StepType; label: string; detail: string }[] = [
  { type: 'message', label: 'Message', detail: 'Say something' },
  { type: 'product', label: 'Product card', detail: 'Show the tapped product' },
  { type: 'radio', label: 'Radio buttons', detail: 'Choose one answer' },
  { type: 'checkbox', label: 'Checkboxes', detail: 'Choose multiple' },
  { type: 'buttons', label: 'Buttons', detail: 'Offer quick replies' },
  { type: 'text', label: 'Text input', detail: 'Collect a response' },
  { type: 'ai', label: 'AI response', detail: 'Give AI instructions' },
  { type: 'visitor_question', label: 'Visitor question', detail: 'Visitor asks, AI answers' },
  { type: 'handoff', label: 'Team handoff', detail: 'Let a person take over' },
];

export const CHOICE_TYPES: StepType[] = ['radio', 'checkbox', 'buttons'];

const DEFAULT_PROMPTS: Record<StepType, string> = {
  message: "Hi there! Let's find the right fit for you.",
  product: '', // an optional message above the card
  radio: 'What can we help you with today?',
  checkbox: 'Which services are you interested in?',
  buttons: 'What would you like to do next?',
  text: 'Is there anything else we should know?',
  ai: "Use the visitor's answers to recommend the best next step. Be helpful and concise.",
  visitor_question: "Anything else you'd like to know?",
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

// Step and option ids are client UUIDs (ids.ts; re-exported so nothing that imports it from here changes).
export { newId } from './ids';

// ---- Ask us as an editable flow (Deepak, 2 Jan 2027) ----------------------------------------------------------------
/** The Product card step (= FlowDefinition::PRODUCT): the product the visitor tapped Ask us on, with its family variants. */
export const PRODUCT_TYPE = 'product' as const;
/** = FlowDefinition::PRODUCT_ONLY_ASK. */
export const PRODUCT_ONLY_ASK_MESSAGE = 'Product cards only work in Ask us flows.';
export const PRODUCT_MESSAGE_LABEL = 'Message above the card';
export const PRODUCT_HINT = 'Shows the product the visitor tapped Ask us on, with its other sizes or finishes. The flow then moves on.';
/** The Preview and the Test panel's stand-in for the tapped product. */
export const SAMPLE_PRODUCT = { title: 'Sample product', spec: 'The product the visitor tapped', price: '$148' } as const;

/**
 * The Preview's and the Test panel's card for a Product card step: the tapped product's name when the preview knows it,
 * else the sample product (the live widget shows the real product and its variants).
 */
export function sampleProductCard(name?: string | null): { id: number; title: string; url: null; image: null; sku: null; spec: string | null; price: string | null } {
  const title = (name ?? '').trim();
  return title
    ? { id: 0, title, url: null, image: null, sku: null, spec: null, price: null }
    : { id: 0, title: SAMPLE_PRODUCT.title, url: null, image: null, sku: null, spec: SAMPLE_PRODUCT.spec, price: SAMPLE_PRODUCT.price };
}

/** "{product}" in step text (= widget-core FLOW_PRODUCT_PLACEHOLDER / FlowDefinition::PRODUCT_PLACEHOLDER). */
export const PRODUCT_PLACEHOLDER = '{product}';
/** How the builder, its canvas and the Test panel show the placeholder. */
export const PRODUCT_CHIP = '‹product›';
export const PRODUCT_PLACEHOLDER_HELP = 'Type {product} for the product the visitor tapped.';

/** The builder's view of step text: {product} shown as ‹product›. */
export function productChipText(text: string): string {
  return text.split(PRODUCT_PLACEHOLDER).join(PRODUCT_CHIP);
}

/**
 * {product} at run time (the Preview): the tapped product's name, else "this product" (a leading "the " goes with it) —
 * widget-core fillProduct()'s rule.
 */
export function fillProductText(text: string, name?: string | null): string {
  if (!text.includes(PRODUCT_PLACEHOLDER)) return text;
  const clean = (name ?? '').replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '');
  if (clean) return text.split(PRODUCT_PLACEHOLDER).join(clean);
  return text.replace(/\b[Tt]he \{product\}/g, 'this product').split(PRODUCT_PLACEHOLDER).join('this product');
}

/** The Test panel's gray line after a tagged step: "Tagged Quote" / "Tagged Rep", or null. */
export function leadTagNote(step: FlowStep): string | null {
  const tag = canTagLead(step) ? leadTagOf(step) : '';
  return tag ? `Tagged ${LEAD_TAG_CHOICES.find((c) => c.value === tag)?.label}` : null;
}

/** The step library for this flow: the Product card only on an Ask us flow (the server refuses it elsewhere). */
export function stepTypesFor(flow: ContextFlow): typeof STEP_TYPES {
  return startsFromOf(flow) === 'ask' ? STEP_TYPES : STEP_TYPES.filter((t) => t.type !== PRODUCT_TYPE);
}

export const LEAD_TAG_LABEL = 'Tag the lead';
export const LEAD_TAG_CHOICES: ReadonlyArray<{ value: LeadTag; label: string }> = [
  { value: '', label: 'None' },
  { value: 'quote', label: 'Quote' },
  { value: 'rep', label: 'Rep' },
];
export const LEAD_TAG_HELP = 'Leads shows this tag once the visitor gets here.';

/** Team handoff and Text input steps can tag the lead (= FlowDefinition::LEAD_TAG_TYPES). */
export function canTagLead(step: FlowStep): boolean {
  return step.type === 'handoff' || step.type === 'text';
}

export function leadTagOf(step: FlowStep): LeadTag {
  return step.lead_tag === 'quote' || step.lead_tag === 'rep' ? step.lead_tag : '';
}

// lead_tag as the server wants it: 'quote' / 'rep' on a handoff or text step; none anywhere else (or for None).
function withTagShape(step: FlowStep): FlowStep {
  const { lead_tag: _tag, ...rest } = step;
  const tag = leadTagOf(step);
  return canTagLead(step) && tag ? { ...rest, lead_tag: tag } : rest;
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
  if (type === 'handoff') return { ...step, property_id: null };
  return type === QUESTION_TYPE ? { ...step, ai_instructions: '', continue_label: DEFAULT_CONTINUE_LABEL } : step;
}

// A handoff's property_id as the server wants it (a positive int or null); every other step loses the key.
function withPropertyShape(step: FlowStep): FlowStep {
  const { property_id: raw, ...rest } = step;
  if (step.type !== 'handoff') return rest;
  const id = Number(raw ?? 0); // '' and null become 0, so null
  return { ...rest, property_id: Number.isInteger(id) && id > 0 ? id : null };
}

// A Visitor question's fields as the server wants them (trimmed; a blank label is the default); every other step loses them.
function withQuestionShape(step: FlowStep): FlowStep {
  const { ai_instructions: ai, continue_label: label, ...rest } = step;
  if (step.type !== QUESTION_TYPE) return rest;
  return { ...rest, ai_instructions: (ai ?? '').trim(), continue_label: (label ?? '').trim() || DEFAULT_CONTINUE_LABEL };
}

export function newFlow(name: string = DEFAULT_FLOW_NAME): ContextFlow {
  return {
    name,
    trigger_instruction: DEFAULT_TRIGGER,
    steps: [newStep('radio'), newStep('ai')],
    is_enabled: true,
    trigger_pages: [],
    // New flows ask for details after the questions (the Contact details node at the bottom; Chris, 11 Dec 2026).
    ask_details: 'after',
    // page_url: the builder fills it with the website's address (withPageFields).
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

// ---- Contact details node: its slot, and drag-to-reorder of the main path (Chris, 11 Dec 2026, points 3 and 4) -------

const withoutMarker = (s: FlowStep): FlowStep => {
  if (!('details_after' in s)) return s;
  const { details_after: _gone, ...rest } = s;
  return rest;
};

/** True when the canvas shows the Contact details node: page flows only (a message flow always asks first). */
export function hasContactNode(flow: ContextFlow): boolean {
  return flowStart(flow) === 'pages' && askDetailsOf(flow) !== 'never';
}

/**
 * The lowest slot the node may take: right before the first main-path AI, Visitor question or Team handoff step (they
 * need the visitor's details), else the bottom (the number of main-path steps).
 */
export function maxContactSlot(flow: ContextFlow): number {
  const main = mainSteps(flow);
  const at = main.findIndex((s) => s.type === 'ai' || s.type === QUESTION_TYPE || s.type === 'handoff');
  return at >= 0 ? at : main.length;
}

/**
 * Where the node sits: 0 = before step 01 ('first'); k = after the k-th main-path step; clamped to maxContactSlot. Only
 * for pricing sits at the lowest slot (it never asks mid-flow; a stale marker is ignored).
 */
export function contactSlot(flow: ContextFlow): number {
  const ask = askDetailsOf(flow);
  if (ask === 'first') return 0;
  const main = mainSteps(flow);
  const max = maxContactSlot(flow);
  if (ask === 'pricing') return max;
  const marked = main.findIndex((s) => s.details_after === true);
  return marked >= 0 && marked + 1 < max ? marked + 1 : max;
}

/**
 * The flow with the node at `slot` (clamped): 0 → 'first' and no marker; the lowest slot → 'after' and no marker; in
 * between → 'after' and details_after on the main-path step just above it. Segment steps never carry it. Only for
 * pricing stays so while the node stays at the lowest slot (steps reordered around it); moved up, it is placed again.
 */
export function withContactSlot(flow: ContextFlow, slot: number): ContextFlow {
  // No card ('never'): nothing to place, and a stale marker is dropped.
  if (askDetailsOf(flow) === 'never') return { ...flow, steps: flow.steps.map(withoutMarker) };
  const max = maxContactSlot(flow);
  const at = Math.max(0, Math.min(Math.round(slot), max));
  // A flow whose first step is an AI or handoff step can only ask first... but 'after' then shows the form at once too:
  // keep what it has when there's no room (max 0).
  if (at === 0 && max === 0) return { ...flow, steps: flow.steps.map(withoutMarker) };
  if (askDetailsOf(flow) === 'pricing' && at === max) return { ...flow, ask_details: 'pricing', steps: flow.steps.map(withoutMarker) };
  const mark = at > 0 && at < max ? mainSteps(flow)[at - 1]?.id : undefined;
  return {
    ...flow,
    ask_details: at === 0 ? 'first' : 'after',
    steps: flow.steps.map((s) => (s.id === mark ? { ...s, details_after: true } : withoutMarker(s))),
  };
}

/** The main path as the canvas lists it: main-path step ids, with CONTACT_ID at its slot on a page flow. */
export function mainOrder(flow: ContextFlow): string[] {
  const ids = mainSteps(flow).map((s) => s.id);
  if (hasContactNode(flow)) ids.splice(contactSlot(flow), 0, CONTACT_ID);
  return ids;
}

/**
 * Test flow (12 Dec 2026, staging test FD-17): whether the contact form comes before this step, as on the website. A
 * main-path step below the Contact details node: yes. A branch step: no (the form waits for the main path). The end of
 * the flow (`null`): yes, so a branch that ends the flow still asks for details, like the widget does.
 */
export function contactBefore(flow: ContextFlow, stepId: string | null): boolean {
  // No contact form ('never'): only before a team handoff on a page flow (the team needs a name and mobile), never at
  // the end.
  if (flowStart(flow) === 'pages' && askDetailsOf(flow) === 'never') {
    return stepId !== null && flow.steps.find((s) => s.id === stepId)?.type === 'handoff';
  }
  if (!hasContactNode(flow)) return false;
  if (stepId === null) return true;
  // Only for pricing: no form before the AI step (the visitor chats there); before a team handoff, as on the website.
  if (askDetailsOf(flow) === 'pricing') return flow.steps.find((s) => s.id === stepId)?.type === 'handoff';
  const order = mainOrder(flow);
  const at = order.indexOf(stepId);
  return at >= 0 && at > order.indexOf(CONTACT_ID);
}

/**
 * True when a main-path step can't be dragged and nothing can go below it: the last step once every answer of it has a
 * branch (the steps after it would be copied into the branches).
 */
export function isPinnedStep(flow: ContextFlow, stepId: string): boolean {
  const main = mainSteps(flow);
  return mainEndsInBranches(flow) && main[main.length - 1]?.id === stepId;
}

/**
 * Reorder the main path to `order` (main-path ids plus CONTACT_ID, as mainOrder gives). Branch segments stay tied to
 * their step (orderSteps places them); a link that no longer points forward becomes 'next' (moveStep's rule). The node
 * lands where it was dropped, clamped above the first AI / Team handoff step. Unknown or missing ids: unchanged flow.
 */
export function arrangeMain(flow: ContextFlow, order: string[]): ContextFlow {
  const main = mainSteps(flow);
  const stepIds = order.filter((id) => id !== CONTACT_ID);
  if (stepIds.length !== main.length || new Set(stepIds).size !== main.length || stepIds.some((id) => !main.some((s) => s.id === id))) return flow;
  // A pinned last step stays last.
  const pinned = main.find((s) => isPinnedStep(flow, s.id));
  if (pinned && stepIds[stepIds.length - 1] !== pinned.id) return flow;
  const byId = new Map(main.map((s) => [s.id, s]));
  const steps = [...stepIds.map((id) => byId.get(id) as FlowStep), ...flow.steps.filter((s) => s.segment_id)];
  const moved = moveFix({ ...flow, steps });
  if (!hasContactNode(flow)) return moved;
  const slot = order.indexOf(CONTACT_ID);
  return withContactSlot(moved, slot >= 0 ? slot : contactSlot(flow));
}

/**
 * Move one item of the main path up or down by one place (the keyboard's way to reorder): a step swaps with its
 * neighbouring step (the Contact details node keeps its place), the node swaps with its neighbouring step.
 */
export function moveMainItem(flow: ContextFlow, id: string, delta: -1 | 1): ContextFlow {
  const order = mainOrder(flow);
  if (id === CONTACT_ID) {
    const at = order.indexOf(id);
    const to = at + delta;
    if (at < 0 || to < 0 || to >= order.length) return flow;
    [order[at], order[to]] = [order[to], order[at]];
    return arrangeMain(flow, order);
  }
  const steps = order.filter((x) => x !== CONTACT_ID);
  const at = steps.indexOf(id);
  const to = at + delta;
  if (at < 0 || to < 0 || to >= steps.length) return flow;
  [steps[at], steps[to]] = [steps[to], steps[at]];
  const slot = order.indexOf(CONTACT_ID);
  if (slot >= 0) steps.splice(slot, 0, CONTACT_ID);
  return arrangeMain(flow, steps);
}

/** Whether the keyboard's Move up / Move down can move this main-path item (a step or CONTACT_ID). */
export function canMoveMainItem(flow: ContextFlow, id: string, delta: -1 | 1): boolean {
  const next = moveMainItem(flow, id, delta);
  return next !== flow && mainOrder(next).join() !== mainOrder(flow).join();
}

// Trim what the visitor will read (name, trigger, option labels) before saving.
// The Page URL is sent as trigger_pages (its page address; [] = message mode); ask_details is 'first', 'after', 'pricing'
// or 'never'.
// A message flow never keeps the page default as its instruction (the AI would match messages against it).
export function normalizeFlow(flow: ContextFlow, domains: string[] = []): ContextFlow {
  const pageMode = flowStart(flow) === 'pages';
  const link = startsFromOf(flow) === 'link';
  let pages: string[] = [];
  if (pageMode && !link) {
    const result = pagePath(flow, domains);
    pages = result.error === undefined ? [result.path] : [(flow.page_url ?? flow.trigger_pages?.[0] ?? '').trim()];
  }
  // The Contact details marker as the canvas shows it (a stale one dropped); a message flow never keeps one.
  const placed = pageMode ? withContactSlot(flow, contactSlot(flow)) : { ...flow, steps: flow.steps.map(withoutMarker) };
  const { page_url: _typed, link_handle: _handle, ...rest } = placed;
  const trigger = flow.trigger_instruction.trim();
  return {
    ...rest,
    name: flow.name.trim(),
    trigger_instruction: !pageMode && trigger === PAGE_TRIGGER ? DEFAULT_TRIGGER : trigger,
    trigger_pages: pages,
    ask_details: askDetailsOf(placed),
    starts_from: startsFromOf(flow),
    // A website button flow's short name (the server checks it again); any other flow sends none.
    ...(link ? { link_handle: linkHandleOf(flow).trim().toLowerCase() } : {}),
    steps: orderSteps(placed.steps).map((s) => ({
      ...withTagShape(fieldsShape(withQuestionShape(withPropertyShape(s)))),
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
 * "Widget's team (default)" (2 Jan 2027, the Ask us flow template): a handoff with no property keeps the widget's own lead
 * routing (the server's null), so it can be saved as it is. Studio shows it as the Property select's first choice.
 */
export const DEFAULT_TEAM_LABEL = "Widget's team (default)";

/**
 * Index of the first Team handoff whose property is no longer in the owner's list, or -1. None chosen is the widget's own
 * team (DEFAULT_TEAM_LABEL) and saves. With no properties ([]), or when the list failed to load (null), only the server checks.
 */
export function firstPropertyErrorIndex(flow: ContextFlow, teams: FlowTeam[] | null): number {
  if (!teams || !teams.length) return -1;
  return flow.steps.findIndex((s) => s.type === 'handoff' && s.property_id != null && handoffPropertyName(s, teams) === null);
}

/**
 * Where the builder's own toasts go (5 Dec 2026): Studio's Toaster is top-right, over the header's Test flow / Save flow,
 * so on screens wide enough for sonner's side toasts they go bottom-right. Narrower (7 Dec 2026), the top full-width
 * toast covered the wrapped header's Save flow after a refused save, so they go to the bottom too (over the status bar).
 */
export const BUILDER_TOAST_WIDE = '(min-width: 600px)';
export function builderToastPosition(wide: boolean): 'bottom-right' | 'bottom-center' {
  return wide ? 'bottom-right' : 'bottom-center';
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
  if (!title || (!prompt && s.type !== PRODUCT_TYPE) || title.length > FLOW_LIMITS.stepTitle || prompt.length > promptLimit(s.type)) return true;
  if (s.type === QUESTION_TYPE && ((s.ai_instructions ?? '').trim().length > FLOW_LIMITS.aiInstructions
    || (s.continue_label ?? '').trim().length > FLOW_LIMITS.continueLabel)) return true;
  if (s.options.length > FLOW_LIMITS.options) return true;
  if (s.type === 'text' && s.fields?.length && fieldsInvalid(s.fields)) return true;
  if (isChoiceType(s.type)) {
    return !s.options.length || s.options.some((o) => !o.label.trim() || o.label.trim().length > FLOW_LIMITS.option);
  }
  return false;
}

/** Field errors shown under a step's fields after a refused save (Chris, 6 Dec 2026: an empty option gave only a toast). */
export const STEP_TITLE_REQUIRED_MESSAGE = 'Add a step name.';
export const STEP_PROMPT_REQUIRED_MESSAGE = 'Add a message.';
export const AI_PROMPT_REQUIRED_MESSAGE = 'Add instructions for the AI.';
export const OPTION_REQUIRED_MESSAGE = 'Add a name for this option, or remove it.';
export const OPTIONS_REQUIRED_MESSAGE = 'Add at least one option.';
export interface StepFieldErrors {
  title?: string; prompt?: string; options?: string; option: Record<string, string>;
  // A quote form's fields (2 Jan 2027): the list, each field by id, each dropdown option by id.
  fields?: string; field?: Record<string, string>; fieldOption?: Record<string, string>;
}

export function stepFieldErrors(s: FlowStep): StepFieldErrors {
  const errors: StepFieldErrors = { option: {} };
  if (!s.title.trim()) errors.title = STEP_TITLE_REQUIRED_MESSAGE;
  if (!s.prompt.trim() && s.type !== PRODUCT_TYPE) errors.prompt = s.type === 'ai' ? AI_PROMPT_REQUIRED_MESSAGE : STEP_PROMPT_REQUIRED_MESSAGE;
  if (isChoiceType(s.type)) {
    if (!s.options.length) errors.options = OPTIONS_REQUIRED_MESSAGE;
    for (const o of s.options) if (!o.label.trim()) errors.option[o.id] = OPTION_REQUIRED_MESSAGE;
  }
  if (s.type === 'text' && s.fields?.length) Object.assign(errors, fieldDefinitionErrors(s.fields));
  return errors;
}

// Index of the first step validateFlow would reject, or -1 (the builder selects and scrolls to it).
export function firstInvalidStepIndex(flow: ContextFlow): number {
  return flow.steps.findIndex(isStepInvalid);
}

// The server ends the flow at a handoff step whatever its `next` says, so the builder stores 'end' too.
export function forceHandoffEnd(flow: ContextFlow): ContextFlow {
  return { ...flow, steps: flow.steps.map((s) => (s.type === 'handoff' && s.next !== 'end' ? { ...s, next: 'end' } : s)) };
}

// Returns one of the verbatim messages, or null when the flow can be saved. A page flow needs no trigger instruction
// (the server stores PAGE_TRIGGER for an empty one), but its Page URL must be a page of the website no other flow uses.
export function validateFlow(flow: ContextFlow, ctx: PageContext = {}): string | null {
  const name = flow.name.trim();
  const trigger = flow.trigger_instruction.trim();
  const pageMode = flowStart(flow) === 'pages';
  if (
    !name || (!trigger && !pageMode) || !flow.steps.length ||
    name.length > FLOW_LIMITS.name || trigger.length > FLOW_LIMITS.trigger ||
    flow.steps.length > FLOW_LIMITS.steps
  ) {
    return VALIDATION_FLOW_MESSAGE;
  }
  const pages = triggerPagesProblem(flow, ctx);
  if (pages) return pages;
  if (flow.steps.some(isStepInvalid)) return VALIDATION_STEP_MESSAGE;
  return startsFromOf(flow) !== 'ask' && flow.steps.some((s) => s.type === PRODUCT_TYPE) ? PRODUCT_ONLY_ASK_MESSAGE : null;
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
  if (route === 'next' || !route) {
    // The next step of the same branch segment (main-path steps skip every branch), as FlowRunner::target.
    const segment = steps[from]?.segment_id;
    const to = steps.findIndex((s, i) => i > from && s.segment_id === segment);
    return to >= 0 ? to : null;
  }
  const to = steps.findIndex((s) => s.id === route);
  return to > from ? to : null;
}

/** No step follows this one on its path (End, or nothing after it): a Visitor question then shows no Continue. */
export function isLastOnPath(flow: ContextFlow, stepId: string): boolean {
  const at = flow.steps.findIndex((s) => s.id === stepId);
  return at < 0 || routeTarget(flow.steps, at, flow.steps[at].next) === null;
}

/** A Visitor question's button words. */
export function continueLabelOf(step: FlowStep): string {
  return (step.continue_label ?? '').trim() || DEFAULT_CONTINUE_LABEL;
}

/** Leads' row for a Visitor question (= FlowRunner::questionsText). */
export function questionsText(count: number): string {
  if (count <= 0) return 'No questions';
  return count === 1 ? '1 question asked' : `${count} questions asked`;
}

/** The Flow answers card's label column: "Handed to" for a handoff, the step title for a Visitor question, else the prompt. */
export function flowAnswerLabel(a: { kind?: string; title?: string | null; prompt?: string | null }): string {
  if (a.kind === 'handoff') return 'Handed to';
  if (a.kind === 'product') return 'Product';
  if (a.kind === 'questions') return a.title ?? '';
  return a.prompt ?? '';
}

/**
 * test-chat/reply's transcript for a Visitor question in the Test panel: the step's prompt as the assistant, then the
 * questions and answers (gray lines left out), the latest 20 (the server's limit; the visitor's question stays last).
 */
export function questionTestTranscript(prompt: string, thread: { from: 'visitor' | 'agent' | 'system'; body: string }[]): { from: 'visitor' | 'agent'; body: string }[] {
  const turns = [{ from: 'agent' as const, body: prompt }, ...thread.filter((t) => t.from !== 'system').map((t) => ({ from: t.from as 'visitor' | 'agent', body: t.body.slice(0, 2000) }))];
  return turns.slice(-20);
}


// ---------------------------------------------------------------------------------------------------------------------
// Branch segments: Chris's prototype (6 Dec 2026, ContextFlowBuilder.tsx), ported. An answer of a Radio buttons / Buttons
// step can have its own branch: a segment of steps that only visitors who chose it go through, shown under the step in
// "Branch segments". The steps stay one list (branch steps are added at the end); "Next step" moves within a segment.

export const BRANCH_PLACEHOLDER_PROMPT = 'Continue the conversation for visitors who choose';
export const SEGMENT_STEP_MESSAGE = 'Give every step in this segment a title, prompt, and non-empty choices.';
export const SEGMENT_PROPERTY_MESSAGE = 'Choose a property for every Team handoff step in this segment.';

const SEGMENT_KEYS = ['segment_id', 'segment_label', 'branch_parent_id', 'branch_option_id'] as const;
const segmentOf = (s?: FlowStep | null): Partial<FlowStep> =>
  s?.segment_id ? Object.fromEntries(SEGMENT_KEYS.map((k) => [k, s[k]])) : {};

export function canBranch(step: FlowStep): boolean {
  return (step.type === 'radio' || step.type === 'buttons') && step.options.length > 0;
}

/** The first step of an answer's branch, if it has one. */
export function branchFor(flow: ContextFlow, stepId: string, optionId: string): FlowStep | undefined {
  return flow.steps.find((s) => s.branch_parent_id === stepId && s.branch_option_id === optionId);
}

/** The main-path steps (no segment), in order. */
export function mainSteps(flow: ContextFlow): FlowStep[] {
  return flow.steps.filter((s) => !s.segment_id);
}

/** The branch segments started from a step, each as its steps in order. */
export function segmentsUnder(flow: ContextFlow, stepId: string): FlowStep[][] {
  const groups = new Map<string, FlowStep[]>();
  for (const s of flow.steps) {
    if (!s.segment_id) continue;
    const g = groups.get(s.segment_id);
    if (g) g.push(s); else groups.set(s.segment_id, [s]);
  }
  return [...groups.values()].filter((g) => g[0].branch_parent_id === stepId);
}

/** True when the main path's last step has a branch for every answer: the main "+ Add step" is then hidden. */
export function mainEndsInBranches(flow: ContextFlow): boolean {
  const main = mainSteps(flow);
  const last = main[main.length - 1];
  return !!last && canBranch(last) && last.options.every((o) => !!branchFor(flow, last.id, o.id));
}

/** A new step: at the end of the list, in the same segment as `from` (the selected step), else on the main path. */
export function addStepTo(flow: ContextFlow, type: StepType, from?: FlowStep | null): { flow: ContextFlow; step: FlowStep } {
  const base = newStep(type);
  const step: FlowStep = { ...(type === 'handoff' ? { ...base, next: 'end' } : base), ...segmentOf(from) };
  // A branch's last step ends the flow (the "{answer} branch" message starts that way): the new step follows it instead,
  // so what the canvas shows under it is what the visitor gets.
  const segment = step.segment_id;
  const tail = segment ? [...flow.steps].reverse().find((s) => s.segment_id === segment) : undefined;
  const steps = flow.steps.map((s) => (s === tail && s.next === 'end' && s.type !== 'handoff' ? { ...s, next: 'next' } : s));
  return { flow: normalizeBranches({ ...flow, steps: [...steps, step] }), step };
}

/**
 * "Add branch" / "Edit branch" on an answer. With a branch already: select its first step. Otherwise start one with a
 * "{answer} branch" message that ends the flow; the answer routes to it. Returns the step to select: the asking step
 * once every answer has a branch, else the new branch step.
 */
export function addBranch(flow: ContextFlow, stepId: string, optionId: string): { flow: ContextFlow; selectId: string } {
  const step = flow.steps.find((s) => s.id === stepId);
  const option = step?.options.find((o) => o.id === optionId);
  if (!step || !option || !canBranch(step)) return { flow, selectId: stepId };
  const existing = branchFor(flow, stepId, optionId);
  if (existing) return { flow, selectId: existing.id };
  const label = option.label.trim();
  const allOthers = step.options.every((o) => o.id === optionId || !!branchFor(flow, stepId, o.id));
  const placeholder: FlowStep = {
    ...newStep('message'),
    title: `${label || 'Answer'} branch`.slice(0, FLOW_LIMITS.stepTitle),
    prompt: `${BRANCH_PLACEHOLDER_PROMPT} “${label || 'this answer'}”.`,
    next: 'end',
    segment_id: newId(),
    segment_label: label || 'Untitled answer',
    branch_parent_id: stepId,
    branch_option_id: optionId,
    branch_placeholder: true,
  };
  const steps = flow.steps.map((s) => (s.id === stepId
    ? { ...s, options: s.options.map((o) => (o.id === optionId ? { ...o, next: placeholder.id } : o)) }
    : s));
  return { flow: normalizeBranches({ ...flow, steps: [...steps, placeholder] }), selectId: allOthers ? stepId : placeholder.id };
}

/** Remove an answer and its whole branch. */
export function removeOption(flow: ContextFlow, stepId: string, optionId: string): ContextFlow {
  const segments = new Set(flow.steps.filter((s) => s.branch_parent_id === stepId && s.branch_option_id === optionId).map((s) => s.segment_id));
  const gone = new Set(flow.steps.filter((s) => s.segment_id && segments.has(s.segment_id)).map((s) => s.id));
  return normalizeBranches({
    ...flow,
    steps: flow.steps.filter((s) => !gone.has(s.id)).map((s) => ({
      ...s,
      next: gone.has(s.next) ? 'next' : s.next,
      options: s.id === stepId
        ? s.options.filter((o) => o.id !== optionId)
        : s.options.map((o) => ({ ...o, next: gone.has(o.next) ? 'next' : o.next })),
    })),
  });
}

/** Rename an answer; its branch's label follows. */
export function renameOption(flow: ContextFlow, stepId: string, optionId: string, label: string): ContextFlow {
  return {
    ...flow,
    steps: flow.steps.map((s) => (s.id === stepId
      ? { ...s, options: s.options.map((o) => (o.id === optionId ? { ...o, label } : o)) }
      : s.branch_parent_id === stepId && s.branch_option_id === optionId ? { ...s, segment_label: label || 'Untitled answer' } : s)),
  };
}

/** Delete a step; anything that pointed at it goes to "Next step". */
export function deleteStepById(flow: ContextFlow, stepId: string): ContextFlow {
  return normalizeBranches({
    ...flow,
    steps: flow.steps.filter((s) => s.id !== stepId).map((s) => ({
      ...s,
      next: s.next === stepId ? 'next' : s.next,
      options: s.options.map((o) => ({ ...o, next: o.next === stepId ? 'next' : o.next })),
    })),
  });
}

/** Move a step up or down among the steps of its own segment (or the main path). */
export function moveInSegment(flow: ContextFlow, stepId: string, delta: -1 | 1): ContextFlow {
  const at = flow.steps.findIndex((s) => s.id === stepId);
  const step = flow.steps[at];
  if (!step) return flow;
  const same = flow.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.segment_id === step.segment_id);
  const pos = same.findIndex(({ s }) => s.id === stepId);
  const other = same[pos + delta];
  if (!other) return flow;
  const steps = [...flow.steps];
  [steps[at], steps[other.i]] = [steps[other.i], steps[at]];
  if (step.segment_id && step.branch_parent_id && step.branch_option_id) {
    // The answer always starts its branch at the segment's first step.
    const first = steps.find((s) => s.segment_id === step.segment_id);
    return {
      ...flow,
      steps: steps.map((s) => (s.id === step.branch_parent_id
        ? { ...s, options: s.options.map((o) => (o.id === step.branch_option_id ? { ...o, next: first?.id || 'next' } : o)) }
        : s)),
    };
  }
  return moveFix({ ...flow, steps });
}

// After a move: any route that no longer points forward becomes 'next' (a flow always ends).
function moveFix(flow: ContextFlow): ContextFlow {
  const position = new Map(flow.steps.map((s, i) => [s.id, i]));
  const fix = (route: Route, at: number): Route =>
    route === 'next' || route === 'end' || (position.get(route) ?? -1) > at ? route : 'next';
  return { ...flow, steps: flow.steps.map((s, i) => ({ ...s, next: fix(s.next, i), options: s.options.map((o) => ({ ...o, next: fix(o.next, i) })) })) };
}

/** "After this step" choices: the later steps of the same segment, plus the current choice. */
export function laterInSegment(flow: ContextFlow, stepId: string, current?: Route): { id: string; title: string }[] {
  const at = flow.steps.findIndex((s) => s.id === stepId);
  const step = flow.steps[at];
  return flow.steps
    .filter((s, i) => (i > at && s.segment_id === step?.segment_id) || s.id === current)
    .map((s) => ({ id: s.id, title: s.segment_id ? `${s.segment_label}: ${s.title}` : s.title }));
}

// Prototype tqe: once EVERY answer of a step has a branch, the steps after that step (on its path) can no longer be
// reached from it, so each branch gets its own copy of them (tagged inherited_from_id) and they leave the path.
function inheritAfter(flow: ContextFlow, stepId: string): ContextFlow {
  const step = flow.steps.find((s) => s.id === stepId);
  if (!step || !canBranch(step)) return flow;
  const branches = step.options.map((o) => branchFor(flow, step.id, o.id));
  if (branches.some((b) => !b?.segment_id)) return flow;
  const path = flow.steps.filter((s) => s.segment_id === step.segment_id);
  const after = path.slice(path.findIndex((s) => s.id === step.id) + 1);
  if (!after.length) return flow;
  const moved = new Set(after.map((s) => s.id));
  let steps = flow.steps.filter((s) => !moved.has(s.id));
  for (const b of branches) {
    if (!b?.segment_id) continue;
    const have = new Set(steps.filter((s) => s.segment_id === b.segment_id).map((s) => s.inherited_from_id).filter(Boolean));
    const copy = after.filter((s) => !have.has(s.inherited_from_id || s.id));
    if (!copy.length) continue;
    const ids = new Map(copy.map((s) => [s.id, newId()]));
    const seg = steps.filter((s) => s.segment_id === b.segment_id);
    const tail = seg[seg.length - 1];
    steps = steps.map((s) => (s.id === tail?.id && s.type !== 'handoff' ? { ...s, next: 'next' } : s)); // a handoff always ends
    const reroute = (r: Route): Route => ids.get(r) || (r === 'next' || r === 'end' ? r : 'end');
    steps.push(...copy.map((s) => ({
      ...s,
      id: ids.get(s.id) as string,
      next: reroute(s.next),
      options: s.options.map((o) => ({ ...o, id: newId(), next: reroute(o.next) })),
      // A quote form's field and dropdown option ids are unique within the flow (the server checks), so a copy re-mints them.
      ...(s.fields ? { fields: s.fields.map((f) => ({ ...f, id: newId(), ...(f.options ? { options: f.options.map((o) => ({ ...o, id: newId() })) } : {}) })) } : {}),
      segment_id: b.segment_id,
      segment_label: b.segment_label,
      branch_parent_id: b.branch_parent_id,
      branch_option_id: b.branch_option_id,
      inherited_from_id: s.inherited_from_id || s.id,
    })));
  }
  return { ...flow, steps };
}

/**
 * Prototype A7, run after every branch change: copy steps into branches where every answer has one, then drop each
 * branch's untouched "{answer} branch" placeholder once real (copied) steps follow in that branch.
 */
export function normalizeBranches(flow: ContextFlow): ContextFlow {
  const t = flow.steps.reduce((f, s) => inheritAfter(f, s.id), flow);
  const placeholders = t.steps.filter((s) => {
    if (!s.segment_id || !s.branch_parent_id || !s.branch_option_id) return false;
    const inherited = t.steps.some((x) => x.segment_id === s.segment_id && x.inherited_from_id);
    const untouched = s.title === `${s.segment_label} branch` && s.prompt.startsWith(BRANCH_PLACEHOLDER_PROMPT);
    return inherited && (s.branch_placeholder || untouched);
  });
  if (!placeholders.length) return t;
  const gone = new Set(placeholders.map((s) => s.id));
  // Whatever led to a placeholder now goes to the next step of its branch (a step the owner added after it, else the
  // first copied step), never past the owner's own steps.
  const nextInSegment = (p: FlowStep): string => {
    const at = t.steps.indexOf(p);
    return t.steps.find((x, i) => i > at && x.segment_id === p.segment_id && !gone.has(x.id))?.id
      || t.steps.find((x) => x.segment_id === p.segment_id && x.inherited_from_id)?.id || 'next';
  };
  const to = new Map(placeholders.map((s) => [s.id, nextInSegment(s)]));
  return {
    ...t,
    steps: t.steps.filter((s) => !gone.has(s.id)).map((s) => ({
      ...s,
      next: to.get(s.next) || s.next,
      options: s.options.map((o) => ({ ...o, next: to.get(o.next) || o.next })),
    })),
  };
}

/**
 * The save order (the server checks routes as "a later step"): the main path first, then each segment after the step it
 * branches from. Steps keep their order inside the main path and inside each segment.
 */
export function orderSteps(steps: FlowStep[]): FlowStep[] {
  const out = steps.filter((s) => !s.segment_id);
  const placed = new Set(out.map((s) => s.id));
  const segments: string[] = [];
  for (const s of steps) if (s.segment_id && !segments.includes(s.segment_id)) segments.push(s.segment_id);
  let pending = segments;
  while (pending.length) {
    const next: string[] = [];
    for (const id of pending) {
      const group = steps.filter((s) => s.segment_id === id);
      const parent = group[0].branch_parent_id;
      if (!parent || placed.has(parent) || !steps.some((s) => s.id === parent)) {
        out.push(...group);
        group.forEach((s) => placed.add(s.id));
      } else {
        next.push(id);
      }
    }
    if (next.length === pending.length) { // a parent that never gets placed: keep the rest as they are
      for (const id of next) out.push(...steps.filter((s) => s.segment_id === id));
      break;
    }
    pending = next;
  }
  return out;
}

/** Saving one segment ("Save segment"): its steps must be complete, like the whole flow's. */
export function validateSegment(flow: ContextFlow, segmentId: string, teams: FlowTeam[] | null): string | null {
  const steps = flow.steps.filter((s) => s.segment_id === segmentId);
  if (steps.some(isStepInvalid)) return SEGMENT_STEP_MESSAGE;
  if (teams && teams.length && steps.some((s) => s.type === 'handoff' && s.property_id != null && handoffPropertyName(s, teams) === null)) return SEGMENT_PROPERTY_MESSAGE;
  return null;
}
