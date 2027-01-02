// public/widget-embed.js
// Layout follows Chris's ContactWidget frames: a callout card with who's online above a round
// launcher; an open panel with the agent header, an intro bubble and the form. After sending, the
// panel becomes a live chat with the team (spec 2026-09-29): the whole conversation, a typing box
// with a paperclip, replies picked up by polling, an unread dot on the closed launcher, and
// returning visitors (same browser, 30 days) straight back into their chat instead of the form.
// With the AI on, the AI assistant answers in the same chat right away, at any hour (spec 2026-09-29
// part 2, amended 2026-10-03): the visitor's message shows at once with a "typing…" bubble, then the
// AI notice, replies tagged "AI" and a card for the vehicles it shares; when it can't answer, its
// fallback notice looks like the auto-reply. When a rep takes over, "{name} has joined the
// conversation" shows before their message. Products the AI finds show as one card each, opening the
// product's page on the business's website (wdy2xh2kp0). The teaser and the header stack the online
// team's faces with the assistant's last, behind them; a rep's "Take over" in Studio shows as "{name} has
// joined the conversation" and puts them in front (wdy2xh2upu).
//
// The look is Chris's Front Desk design (9 Dec 2026; the Floor Company demo is one saved configuration of it): a square
// launcher that grows into "Ask Front Desk", a callout card with the business mark / people / AI stack, a 360 px panel
// with a brand header, the intake form (Phone / Email as a segmented control, a paperclip beside Send message) and a
// thread of bubbles with product cards as rows. Every colour comes from the brand colour (brandTokens), every string and
// field from the saved widget; behaviour is unchanged. Helpers newer than the named imports go through `core.`.
import {
  safeColor, safeHttpsUrl, contrastInk, hostOrigin, clampPosition, panelWidth, panelMaxHeight, MESSAGE_MAX,
  configUrl, ROOT_PAD, formFieldsFrom, validateValues, consentText, placeholderFor, autoReplyText, initialsFrom,
  teamOnlineFrom, onlineCountText, initialsInk, DEFAULT_CALLOUT, CALLOUT_SUBTEXT, DEFAULT_WELCOME,
  CHAT_MESSAGE_MAX, CHAT_FILE_TYPES, readChatToken, writeChatToken, clearChatToken, messagesUrl, chatMessageFrom,
  mergeMessages, lastMessageId, acceptChatFiles, chatSendProblem, nextPollDelay, backoffDelay, hasUnreadTeamMessage,
  autoReplyAnchor, firstServerError, chatOpenHeaderValue, CHAT_MAX_FILES,
  TYPING_DELAY_MS, AI_NOTICE, aiNoticeBefore, campaignCardText, bodyWithoutLink, joinedText, repJoinedBefore,
  POWERED_BY_URL, STASHT_MARK_VIEWBOX, STASHT_MARK_PATH, linkParts, linkTarget, shouldReopenChat,
  hitRectFor, HIT_RECTS_MAX, pathShown,
  hasContactChoice, contactMethodLabel, fieldsForMethod, submissionValues, DEFAULT_CONTACT_METHOD, CONTACT_METHODS,
  CONTACT_CHOICE_LEGEND,
} from './widget-core.js';
// Helpers newer than this file's named imports (product cards, wdy2xh2kp0) are read from the namespace:
// a cached older widget-core.js lacks them, and a missing named import would stop the whole embed.
import * as core from './widget-core.js';

const params = new URLSearchParams(location.search);
const widgetId = params.get('w') || '';
const API = `${location.origin}/api/react`;
const root = document.getElementById('root');
root.style.padding = `${ROOT_PAD.top}px ${ROOT_PAD.x}px ${ROOT_PAD.bottom}px`;
// A loader since Chris's Front Desk design puts the frame at the viewport's corner and says so: the embed then pads
// itself to the design's insets (widgetLayout). An older loader keeps the frame 16 px in: the previous padding.
const EDGE = params.get('edge') === '1';
// A loader since 9 Dec 2026 draws the widget's shadows on the host page (?shade=1, only where it can clip): the frame is
// then clipped tight to the visible parts and this page draws no shadows of its own (html.host-shade). Through `core`:
// a cached older widget-core.js lacks the helpers, and the frame keeps its own shadows and padding as before.
const HOST_SHADE = params.get('shade') === '1' && typeof core.shadeRectFor === 'function' && !!core.SHADE_HIT_PAD;
if (HOST_SHADE) document.documentElement.classList.add('host-shade');
const HOST_VW = Number(params.get('vw'));
const HOST_VH = Number(params.get('vh'));
// Ask us… (Chris, 9 Dec 2026). Through `core` with typeof guards: a cached older widget-core.js lacks the helpers, and
// then every ask is ignored. A Stasht page (?surface=storeel, a published campaign) shows the widget whatever its page
// lists say. ?ask=<itemId> came from a link (a newsletter's product card): only the id is known.
const ASK_READY = typeof core.askProductFrom === 'function' && typeof core.askOpener === 'function';
const PAGE_SURFACE = ASK_READY ? core.askSurfaceFrom(params.get('surface')) : null;
const PAGE_ASK = ASK_READY ? core.askProductFrom({ id: params.get('ask'), name: '' }) : null;
const PAGE_ASK_SURFACE = PAGE_ASK ? (core.askSurfaceFrom(params.get('ask_src')) || 'site') : null;
// Ask us… as a conversation (Chris, 12 Dec 2026). A cached older widget-core.js lacks the helpers: a tap then opens the
// intake form with the opener written in, as before.
const ASK_CONVO_READY = typeof core.inThreadChoice === 'function' && typeof core.askReplyUrl === 'function'
  && typeof core.askIntentSubmitFields === 'function' && typeof core.askCardsFrom === 'function' && typeof core.askFormFields === 'function';

const DISMISS_KEY = `stasht-widget-callout-dismissed:${widgetId}`;
// Set just before a chat link takes the visitor to another page of the same site, so the chat panel
// opens again there (sessionStorage: this tab only, and partitioned per top-level site).
const REOPEN_KEY = `stasht-widget-reopen:${widgetId}`;
// The customer's page the widget runs on: links to that site open in place (target _top).
const HOST_PAGE = hostOrigin({ hostParam: params.get('host'), referrer: document.referrer });

// The conversation token lives in this iframe's own localStorage (Studio's origin, never the
// customer's site). Browsers that block storage in iframes still get the chat for this page view;
// it just isn't remembered.
const chatStore = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})() || { getItem: () => null, setItem() {}, removeItem() {} };

// Front Desk engagement numbers (Chris, 31 Dec 2026): at most one anonymous 'open' and one 'chat' beacon a page view (the
// server counts a visitor once a day per kind, and whoever chatted as opened too). 'open': the visitor opened the chat
// (launcher, greeting card, a page flow's pop-up, Ask us…); 'chat': they sent a message or tapped a flow choice. The id is
// random, kept in this iframe's localStorage (a new one per page view when storage is blocked). Through `core` with
// typeof guards: a cached older widget-core.js lacks the helpers, and then nothing is sent. Never on a page marked as a
// Studio preview (Studio's own previews and test chat are React and never load this file). Best effort, never in the way.
const ENGAGEMENT_ON = typeof core.engagementBody === 'function' && typeof core.engagementToSend === 'function'
  && typeof core.anonVisitorId === 'function' && typeof core.engagementUrl === 'function'
  && typeof core.engagementCounted === 'function' && core.engagementCounted({ surface: PAGE_SURFACE });
const engagementSent = new Set();
let anonVisitor = null;

function randomBytes16() {
  try {
    return crypto.getRandomValues(new Uint8Array(16));
  } catch {
    return null; // no Web Crypto: no id, nothing sent
  }
}

function engaged(kind) {
  if (!ENGAGEMENT_ON) return;
  for (const k of core.engagementToSend(engagementSent, kind)) {
    anonVisitor = anonVisitor || core.anonVisitorId(chatStore, randomBytes16);
    const body = core.engagementBody(k, anonVisitor, HOST_PAGE);
    if (!body) return;
    fetch(core.engagementUrl(API, widgetId), {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => { /* offline: not counted */ });
  }
}

const state = {
  config: null,
  open: false,
  phase: 'form', // 'form' | 'chat'
  sending: false,
  errors: {},
  values: { name: '', mobile: '', email: '', company: '', message: '' },
  contactMethod: DEFAULT_CONTACT_METHOD, // 'mobile' | 'email': which one the visitor fills in when the form offers both
  // The Mobile Number's country code (Chris, 28 Nov 2026), starting on where the visitor seems to be. Null with a
  // cached older widget-core.js: the single Mobile Number box then, as before.
  mobileCode: typeof core.detectDialCode === 'function' ? core.detectDialCode(core.browserLocation()) : null,
  calloutDismissed: readDismissed(),
  calloutShown: false, // the greeting card waits CALLOUT_DELAY_MS after the widget starts (Chris, 6 Dec 2026)
  calloutPop: false, // true only for the render that first shows it, so the pop-in plays once
  // Live chat
  token: null,
  messages: [], // chatMessageFrom() shapes, oldest first
  submittedId: null, // the form message sent in this page view: the automatic reply follows it
  visitorName: '',
  draft: '',
  files: [], // [{ file, previewUrl }]
  // Files picked with the intake form's paperclip (Chris's Front Desk design): sent as the first chat message once
  // /submit has made the conversation (decision 6).
  intakeFiles: [], // [{ file, previewUrl }]
  intakeError: '',
  tall: false, // a reply carried product cards: the thread stays at its taller height for the rest of the page view
  // "Show more" (Chris, 2 Jan 2027): how many of a reply's cards show, by cardsKey(message); 3 until "Show more" / "yes".
  productsShown: new Map(),
  cardsFocus: null, // { key, index }: the card "Show more" moves the focus to, for one render
  chatError: '',
  chatSending: false,
  unread: false,
  lastActivity: 0, // ms of the last message either way; closed-panel checks stop an hour after it
  // Widget AI (spec part 2)
  pending: null, // { text, files }: the visitor's message on its way, shown at once
  typing: false, // the "typing…" bubble while a send takes more than a moment
  provisional: false, // the form's first message shown as the chat before /submit answers
  autoReplyOff: false, // /submit came back with replies (the AI or its notice): no static auto-reply
  confirmEnd: false, // ✕ with a conversation: "Would you like to end this chat?" shows over the panel
  ended: false, // the chat ended (inactivity, Chris 11 Nov 2026) while open: "This chat has ended." + Start a new one
  // A no-form conversation's hand-over (Chris, 30 Dec 2026): the server said details_needed, so the hand-over's form
  // (core.flowPricingFormFor('rep')) shows in the chat for /chat/details. Null otherwise.
  detailsForm: null,
  // Front Desk context flows (Dec 2026)
  flowSending: null, // { key, optionIds }: a tapped answer on its way to /flow-answer (key: core.flowStepKey)
  flowTicks: {}, // flowStepKey → the option ids ticked on an open checklist, kept across redraws
  flowForms: {}, // flowStepKey → a quote form's { values, files, errors } (2 Jan 2027), kept across redraws
  flowDone: new Set(), // flowStepKeys a 409 said are no longer the current question
  // Page-triggered flows (Chris, 7 Dec 2026)
  hostPath: params.get('path') || '', // the host page's path (location.pathname), updated on SPA navigation
  pageCalloutId: null, // the page flow whose pop-up has popped on this page (it replaces the greeting card)
  // The page flow being answered in the panel before the chat starts: { flow, answers, messages, waitingId, details,
  // ticks, text, nextId }. Kept while the panel is closed and reopened on the same page.
  flowSession: null,
  // Ask us… (Chris, 9 Dec 2026): the product the visitor tapped, sent with /submit and the next chat message (E) so the
  // lead records which product started it; and an opener to send after /submit when the form has no message box.
  ask: null, // { productId, surface }
  askOpener: '',
  // Ask us… as a conversation (Chris, 12 Dec 2026): the anonymous exchange after a tap with no chat running (askStart).
  // For this page view only: nothing is stored before the inline form's /submit, so a reload starts fresh.
  // { product: {id, name}, surface, cards, turns, nextId, form, replying, typing, error, gen } or null.
  askConvo: null,
  // The AI can't answer this conversation (its daily limit, Chris 17 Dec 2026): its dot shows red. From chat responses.
  chatAiOffline: false,
};

// The Ask us… conversation while it is still anonymous (no chat yet), else null.
const askNow = () => (state.phase === 'form' && !state.token ? state.askConvo : null);
// Its inline form (askFormFor) while it is open, else null; or the inline form of a pricing flow's chat (flowChatNow).
const askFormNow = () => askNow()?.form || flowChatNow()?.form || chatDetailsFormNow() || null;
// A no-form conversation's hand-over (details_needed, Chris 30 Dec 2026): the hand-over's form in the live chat, open, else null.
const chatDetailsFormNow = () => (state.phase === 'chat' && state.token && !state.ended ? state.detailsForm : null);

// Page flows dismissed this visit when sessionStorage is blocked.
const dismissedFlows = new Set();

// The page flow answered in the panel, while the form is up and the host page is still one of that flow's pages (null
// otherwise, and always with a cached older widget-core.js): a submission never carries a flow from another page.
const activeSession = () => {
  const s = state.phase === 'form' && !state.token ? state.flowSession : null;
  if (!s || typeof core.pageFlowFor !== 'function') return null;
  return sessionFlowOnPage(s)?.id === s.flow.id ? s : null;
};

// An "Only for pricing" page flow (Chris, 28 Dec 2026) whose walk reached its AI step: the anonymous chat there, in Ask
// us…'s shape ({ turns, nextId, form, replying, typing, error, gen }), else null. Nothing is stored before /submit.
const flowChatNow = () => activeSession()?.chat || null;

// The shown fields, in order (set once the config loads). A page flow makes the message optional (Ask first) or hides
// it (Ask after answers).
const fields = () => {
  const all = formFieldsFrom(state.config);
  // The Ask us… form inside the thread: the widget's own fields, the message box with the kind's placeholder.
  const askForm = askFormNow();
  if (askForm) {
    // In the live chat the details go onto the conversation's lead (/chat/details): the contact fields, no message box.
    if (askForm === chatDetailsFormNow() && typeof core.chatDetailsFields === 'function') return core.chatDetailsFields(all);
    return core.askFormFields(all, askForm);
  }
  const s = activeSession();
  return s && typeof core.pageFlowFormFields === 'function' ? core.pageFlowFormFields(all, s.flow.askDetails) : all;
};
// The fields the visitor fills in: with the Mobile phone / Email choice, only the chosen one of the two.
const activeFields = () => fieldsForMethod(fields(), state.contactMethod);

// The greeting card is off once dismissed (×) or once the chat was opened this session, and in every browser session
// after the visitor's first (core.greetingFirstSession, Chris 17 Dec 2026). A cached older widget-core.js: as before.
function readDismissed() {
  try {
    if (sessionStorage.getItem(DISMISS_KEY) === '1') return true;
  } catch { /* storage blocked: as a first visit */ }
  if (typeof core.greetingFirstSession !== 'function') return false;
  let session = null;
  try { session = window.sessionStorage; } catch { /* blocked */ }
  return !core.greetingFirstSession(widgetId, chatStore, session);
}

function rememberCalloutDismissed() {
  state.calloutDismissed = true;
  try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode: dismiss for this page only */ }
}

function tell(type, extra = {}) {
  window.parent.postMessage({ source: 'stasht-widget', id: widgetId, type, ...extra }, '*');
}

// Tiny DOM builder. Everything is created with textContent/attributes — never innerHTML —
// so widget-owner-supplied copy (and chat messages) can never inject markup into a visitor's page.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

// Message text with its https:// links clickable (wdy2xh1tdp): text nodes and <a>s, never innerHTML.
// A link to the site the widget is on replaces that page and the chat carries on there; any other
// link opens in a new tab.
function richText(text) {
  return linkParts(text).map((part) => {
    if (!part.href) return part.text;
    const how = linkTarget(part.href, HOST_PAGE);
    return h('a', {
      href: part.href, ...how,
      onclick: how.target === '_top' ? rememberReopen : undefined,
    }, part.text);
  });
}

function rememberReopen() {
  try { sessionStorage.setItem(REOPEN_KEY, String(Date.now())); } catch { /* storage blocked: the chat stays closed on the next page */ }
}

// Stroke icons, built with createElementNS (never innerHTML). The glyphs are the Front Desk design's.
function icon(paths, strokeWidth = '2') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': strokeWidth,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })) svg.setAttribute(k, v);
  for (const d of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
const chatIcon = () => icon(['M21 11.5a8.4 8.4 0 0 1-9 8.4 9 9 0 0 1-3.9-.9L3 20.5l1.6-4.8A8.4 8.4 0 0 1 3.6 11 8.4 8.4 0 0 1 12 3h.5a8.4 8.4 0 0 1 8.5 8z']);
const closeIcon = () => icon(['M6 6l12 12M18 6L6 18'], '2.4');
const clipIcon = () => icon(['M21.4 11.1l-8.8 8.8a5.5 5.5 0 0 1-7.8-7.8l8.9-8.8a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.8a1.8 1.8 0 0 1-2.6-2.6l8.2-8.1'], '1.9');
const sendIcon = () => icon(['M4 12h15M13 6l6 6-6 6'], '2.2');
const phoneIcon = () => icon(['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z'], '1.9');
const mailIcon = () => icon(['M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M3.3 6.2L12 12.6l8.7-6.4'], '1.9');
const fileIcon = () => icon(['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 'M14 2v4a2 2 0 0 0 2 2h4', 'M16 13H8', 'M16 17H8', 'M10 9H8']);
const userIcon = () => icon(['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0']);
const carIcon = () => icon([
  'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2',
  'M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M9 17h6', 'M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
]);
const bagIcon = () => icon(['M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z', 'M3 6h18', 'M16 10a4 4 0 0 1-8 0']);
const chevronIcon = () => icon(['m9 18 6-6-6-6']);

// Measured synchronously: the iframe starts hidden/0x0 and browsers may defer
// requestAnimationFrame there, which would mean the first resize is never sent.
let lastReport = '';
// Whether the widget shows on the host page now, and whether it has started (start()) yet.
let hostShown = true;
let started = false;

// The visible parts and their corner radii (as in widget-embed.html). Everything else that shows
// (the dismiss ×, the callout's pointer, the unread dot, focus rings) sits inside one of these
// once HIT_PAD is added.
// Chris's softer panel and callout shadows reach further than HIT_PAD: their own pads keep the clip from drawing a
// hard line through them (the frame's edge, 28 px out, stops the sides anyway). The launcher uses HIT_PAD.
const HIT_PARTS = [
  ['.panel', 16, { top: 8, x: 28, bottom: 28 }],
  ['.callout', 18, { top: 8, x: 28, bottom: 48 }],
  ['#w-launcher', 18],
];
// With the shadows on the host page (HOST_SHADE) only focus rings, hover lifts and the callout's tail need room.
const SHADE_PARTS = HOST_SHADE ? [
  ['.panel', 16, core.SHADE_HIT_PAD, 'panel'],
  ['.callout', 18, core.SHADE_CALLOUT_HIT_PAD || core.SHADE_HIT_PAD, 'callout'],
  ['#w-launcher', 18, core.SHADE_HIT_PAD, 'launcher'],
] : null;

// The launcher grows into an "Ask Front Desk" pill on hover / keyboard focus (and while the callout is hovered or
// focused). Its hit rect covers the full pill from the moment that starts, so the loader's clip never cuts the label;
// it shrinks back once the label has slid in again (.launch-label's 280 ms).
let launcherWide = false;
let launcherWideTimer = null;
// Whether the pill is (growing) open right now: its shadow on the host page follows this at once (shadeRects).
let launcherPill = false;
const LAUNCHER_NARROW_AFTER_MS = 320;
// The pill beyond the label: 16 px padding each side, the 25 px glyph and the 9 px gap (widget-embed.html .launcher).
const LAUNCHER_PILL_EXTRA = 16 * 2 + 25 + 9;

function setLauncherWide(on) {
  clearTimeout(launcherWideTimer);
  launcherWideTimer = null;
  const pillChanged = launcherPill !== on;
  launcherPill = on;
  if (on) {
    if (!launcherWide) {
      launcherWide = true;
      reportSize();
    } else if (pillChanged && HOST_SHADE) reportSize();
    return;
  }
  if (pillChanged && HOST_SHADE) reportSize(); // the shadow narrows with the pill; the clip waits for the label
  launcherWideTimer = setTimeout(() => {
    launcherWideTimer = null;
    launcherWide = false;
    reportSize();
  }, LAUNCHER_NARROW_AFTER_MS);
}

// The launcher's box, as the full pill while it is (or is about to be) wide: it grows towards the page's middle.
function launcherBox(el) {
  const box = el.getBoundingClientRect();
  const label = el.querySelector('.launch-label');
  if (!launcherWide || !label) return box;
  const width = Math.max(box.width, LAUNCHER_PILL_EXTRA + label.scrollWidth);
  const left = isLeft() ? box.left : box.right - width;
  return { left, top: box.top, width, height: box.height };
}

// The visible parts' rects in iframe coordinates: the loader clips the iframe to them so the
// transparent rest of it lets clicks through to the customer's page (wdy2xh1tjc).
function hitRects() {
  const rects = [];
  for (const [selector, radius, pad] of SHADE_PARTS || HIT_PARTS) {
    const el = root.querySelector(selector);
    if (!el) continue;
    // The callout's resting place, not its entrance's (it starts 10 px lower and 3% smaller): the clip never cuts it.
    const box = selector === '#w-launcher' ? launcherBox(el) : layoutBox(el);
    // The Tab and the Side bookmark sit on the page's edge with square corners there: a square clip (a rounded one,
    // cut by the frame's edge, would round those corners off).
    const r = selector === '#w-launcher' && launcherStyle() !== 'circle' ? 0 : radius;
    if (box.width > 0 && box.height > 0) rects.push(pad ? hitRectFor(box, r, pad) : hitRectFor(box, r));
  }
  return rects.slice(0, HIT_RECTS_MAX);
}

// A part's layout box in this frame's viewport, without CSS transforms: the callout's entrance (lift + scale) and its
// hover lift move only the card, so its shadow is drawn where the card comes to rest.
function layoutBox(el) {
  let left = 0;
  let top = 0;
  for (let node = el; node; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left: left - window.scrollX, top: top - window.scrollY, width: el.offsetWidth, height: el.offsetHeight };
}

// The launcher's shadow box: the full pill while it is open (or opening), else the square, so the shadow on the host
// page grows and shrinks with it (the loader eases it at the label's pace). It grows towards the page's middle.
function launcherShadeBox(el) {
  const box = layoutBox(el);
  if (launcherStyle() !== 'circle') return box; // the Tab and the Side bookmark never grow
  const label = el.querySelector('.launch-label');
  const square = parseFloat(getComputedStyle(el).minWidth) || 58;
  const width = launcherPill && label ? Math.max(square, LAUNCHER_PILL_EXTRA + label.scrollWidth) : square;
  const left = isLeft() ? box.left : box.left + box.width - width;
  return { left, top: box.top, width, height: box.height };
}

// The shadows the loader draws on the host page (HOST_SHADE): one rect per visible part, by kind; `pop` while the
// callout plays its entrance, so its shadow fades in with it.
function shadeRects() {
  if (!SHADE_PARTS) return null;
  const out = [];
  for (const [selector, radius, , kind] of SHADE_PARTS) {
    const el = root.querySelector(selector);
    if (!el) continue;
    const box = kind === 'launcher' ? launcherShadeBox(el) : layoutBox(el);
    if (!(box.width > 0 && box.height > 0)) continue;
    const rect = core.shadeRectFor(box, radius, kind);
    if (kind === 'callout' && el.classList.contains('pop') && state.calloutPop) rect.pop = true;
    out.push(rect);
  }
  return out;
}

const isLeft = () => clampPosition(state.config?.theme?.bubble_position) === 'bottom-left';

// "Front-end launcher" and "Launcher icon" (Chris, 11 Dec 2026). Through `core`: a cached older widget-core.js lacks
// the helpers, and the widget then shows the circle with its icon as before.
const launcherStyle = () => (typeof core.launcherStyleFrom === 'function' ? core.launcherStyleFrom(state.config?.theme?.launcher_style) : 'circle');
const launcherIcon = () => (typeof core.launcherIconPaths === 'function' ? icon(core.launcherIconPaths(state.config?.theme?.launcher_icon)) : chatIcon());

// The Side bookmark sits halfway down the page (frameBottom in widget-core.js): the distance from the frame's bottom
// to its centre, sent with every resize. null for every other style and while the panel is open.
function frameAnchor(rootRect) {
  if (state.open || launcherStyle() !== 'bookmark') return null;
  const el = root.querySelector('#w-launcher');
  if (!el) return null;
  const box = layoutBox(el);
  return { mid: Math.max(0, Math.round(rootRect.height - (box.top - rootRect.top) - box.height / 2)) };
}

// The geometry for the host viewport (widgetLayout in widget-core.js): #root's padding, the panel's width and max
// height, the thread's tall height, and html.narrow below 620 px. A cached older widget-core.js lacks widgetLayout:
// the previous padding and sizes then, as set in start().
function applyLayout() {
  if (typeof core.widgetLayout !== 'function') return null;
  const l = core.widgetLayout({ vw: HOST_VW, vh: HOST_VH, edge: EDGE, open: state.open, launcher: launcherStyle() });
  root.style.padding = `${l.pad.top}px ${l.pad.x}px ${l.pad.bottom}px`;
  const style = document.documentElement.style;
  style.setProperty('--panel-w', `${l.panelW}px`);
  style.setProperty('--panel-max-h', `${l.panelMaxH}px`);
  style.setProperty('--thread-tall', `${l.threadTall}px`);
  document.documentElement.classList.toggle('narrow', l.narrow);
  return l;
}

function reportSize() {
  // Hidden on this page of the host site ("Hide on these pages" / SPA navigation): a resize would show the frame.
  if (!hostShown) return;
  // Genie (Chris, 12 Dec 2026): closed, nothing shows; the frame stays (hidden, zero-sized) so Ask us… can open it.
  if (launcherStyle() === 'genie' && !state.open) {
    if (lastReport !== 'genie') { lastReport = 'genie'; tell('hide', { soft: true }); }
    return;
  }
  const rect = root.getBoundingClientRect();
  const width = Math.ceil(rect.width);
  const height = Math.ceil(rect.height);
  const position = clampPosition(state.config?.theme?.bubble_position);
  const hit = hitRects();
  const shade = shadeRects();
  const anchor = frameAnchor(rect);
  const key = JSON.stringify([width, height, position, hit, shade, anchor]);
  if (key === lastReport) return;
  lastReport = key;
  const size = shade ? { width, height, position, hit, shade } : { width, height, position, hit };
  tell('resize', anchor ? { ...size, anchor } : size);
}

// The chat log sticks to the newest message unless the visitor scrolled up to read.
let stick = true;

function render() {
  const active = document.activeElement;
  const caret = active && active.id === 'c-input' ? [active.selectionStart, active.selectionEnd] : null;
  // An Ask us… intent pill keeps the keyboard focus across a redraw (a team refresh, a reply) while it is still open.
  const keepFocus = active && /^ask-intent-/.test(active.id || '') ? active.id : null;
  const formFocus = keepFormFocus(active); // a quote form's field keeps the focus and caret (2 Jan 2027)
  const oldLog = document.getElementById('c-log');
  const oldTop = oldLog ? oldLog.scrollTop : 0;
  const formTop = root.querySelector('.panel .scroll')?.scrollTop || 0; // a redraw of the form keeps its place

  if (state.open) { // no launcher while the panel shows: it comes back narrow
    clearTimeout(launcherWideTimer);
    launcherWideTimer = null;
    launcherWide = false;
  }
  applyLayout();
  root.replaceChildren(state.open ? panel() : closed());

  const log = document.getElementById('c-log');
  if (log) log.scrollTop = stick ? log.scrollHeight : oldTop;
  const scroller = root.querySelector('.panel .scroll');
  if (scroller && formTop) scroller.scrollTop = formTop;
  growInput();
  if (caret) {
    const input = document.getElementById('c-input');
    if (input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(caret[0], caret[1]);
    }
  }
  if (keepFocus) document.getElementById(keepFocus)?.focus({ preventScroll: true });
  formFocus();
  reportSize();
}

// A quote form's control (#ff-…) focused before a redraw: focused again after it, with its caret where the field has one.
function keepFormFocus(active) {
  const id = active && /^ff-/.test(active.id || '') ? active.id : null;
  if (!id) return () => {};
  let caret = null;
  try { caret = typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null; } catch { caret = null; }
  return () => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    el.focus({ preventScroll: true });
    if (caret) try { el.setSelectionRange(caret[0], caret[1]); } catch { /* email/date boxes have no caret */ }
  };
}

// New messages while the chat is open: redraw only the log, so a half-typed message (and the
// keyboard on phones) is never disturbed.
function refreshChat() {
  const log = document.getElementById('c-log');
  if (!state.open || state.phase !== 'chat' || !log) {
    render();
    return;
  }
  const formFocus = keepFormFocus(document.activeElement);
  log.replaceChildren(...logRows());
  formFocus();
  log.classList.toggle('tall', threadTall()); // grows (300 ms) the first time a reply brings product cards
  if (stick) log.scrollTop = log.scrollHeight;
  // Who is in front can change with the new messages (a rep took over, or handed back).
  document.querySelector('.panel > .head')?.replaceWith(head());
  reportSize();
}

function focusId(id) {
  document.getElementById(id)?.focus({ preventScroll: true });
}

function focusFirstError() {
  const field = activeFields().find((f) => state.errors[f.key]);
  const id = field ? `f-${field.key}` : 'f-send';
  focusId(id);
  revealInForm(document.getElementById(id));
}

// Scrolls the form (not the host page) so the field is in view.
function revealInForm(el) {
  const box = el?.closest('.scroll');
  if (!box) return;
  const r = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (r.top < b.top) box.scrollTop -= b.top - r.top + 12;
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 12;
}

function firstFieldId() {
  const first = fields()[0];
  return first ? `f-${first.key}` : 'f-send';
}

// Return focus to the launcher only for keyboard users — after a mouse click it would
// otherwise show the focus ring around the closed button.
let usingKeyboard = false;
document.addEventListener('keydown', () => { usingKeyboard = true; }, true);
document.addEventListener('pointerdown', () => { usingKeyboard = false; }, true);

// Kiosk reset (12 Dec 2026, staging test K-04): on a shared screen ("End the chat after" 2 or 5 minutes) the widget
// clears itself once nobody has touched it for that long, so the next customer never sees the last one's chat or
// half-filled form. A chat is ended exactly like "End chat" (the team sees it end); the flow question card comes back.
let lastTouch = Date.now();
for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, () => { lastTouch = Date.now(); }, true);
setInterval(() => {
  if (typeof core.sharedScreenIdle !== 'function' || !state.config) return;
  if (!core.sharedScreenIdle({ config: state.config, lastTouchAt: lastTouch, lastActivityAt: state.lastActivity })) return;
  const typed = Object.values(state.values || {}).some((v) => typeof v === 'string' && v.trim() !== '');
  if (!state.token && !state.open && !typed && state.messages.length === 0 && !state.askConvo && !state.flowSession?.chat) return;
  lastTouch = Date.now();
  if (state.token) { endChat(); return; }
  forgetChat();
  state.open = false;
  render();
}, 15000);

// `how.auto`: opened for the visitor (a reply with the Genie style), not by them: not an 'open' for the numbers. Also an
// onclick handler (the greeting card), so `how` may be the click event.
function openPanel(how) {
  state.open = true;
  if (how?.auto !== true) engaged('open');
  // Opened once, the visitor knows the chat is there: the greeting card doesn't pop up again (Chris, 17 Dec 2026).
  rememberCalloutDismissed();
  refreshConfig();
  // Quiet past the widget's timeout (Chris 11 Nov 2026): the server has ended it (or will on the next check), so
  // the visitor gets a fresh start instead of the old thread. An ended chat left showing also starts fresh.
  if (state.phase === 'chat' && (state.ended || chatExpired())) forgetChat();
  if (state.phase === 'chat') {
    state.unread = false;
    stick = true;
    markSeen();
  }
  render();
  if (state.phase === 'chat') schedulePoll(true);
  // Keyboard users land in the form (or the typing box); a mouse click leaves it unfocused, as in the design. An Ask us…
  // conversation reopens at its typing box, or at its form when that is open (a pricing flow's chat too).
  if (usingKeyboard) focusId(state.phase === 'form' && ((!askNow() && !flowChatNow()) || askFormNow()) ? firstFieldId() : 'c-input');
}

function closePanel() {
  state.open = false;
  // Ask us… is for this opening only: a later launcher conversation isn't attributed to the product.
  state.ask = null;
  state.askOpener = '';
  if (state.ended) forgetChat(); // the next open is a fresh start, never the old thread
  render();
  schedulePoll(); // closed: every 15 s for up to an hour after the last message
  if (usingKeyboard) focusId('w-launcher');
}

// The header's ✕ (and Escape): with a conversation, ask first; otherwise just close.
function askToClose() {
  const confirmable = core.shouldConfirmEnd
    ? core.shouldConfirmEnd({ ...state, askTurns: askNow()?.turns?.length || flowChatNow()?.turns?.length || 0 })
    : state.phase === 'chat' && !!state.token && !state.provisional;
  if (!confirmable) {
    closePanel();
    return;
  }
  state.confirmEnd = true;
  render();
  focusId('end-no');
}

// "Keep chatting": close the panel as before; the conversation stays (unread dot, checks for replies).
function keepChatting() {
  state.confirmEnd = false;
  closePanel();
}

// "End chat": tell the server (best effort: an older API without /end just answers 404, and the
// browser forgets the chat either way), then forget it here and close. The next open is a fresh form.
function endChat() {
  const token = state.token;
  if (token) {
    const url = core.endChatUrl ? core.endChatUrl(API, widgetId) : `${API}/widgets/${encodeURIComponent(widgetId)}/end`;
    fetch(url, {
      method: 'POST', keepalive: true, headers: { Accept: 'application/json', 'X-Widget-Chat-Token': token },
    }).catch(() => { /* offline: the token still ages out after 30 days */ });
  }
  forgetChat();
  state.open = false;
  render();
  if (usingKeyboard) focusId('w-launcher');
}

// Back to a fresh start: no token in this browser, no messages, an empty form.
function forgetChat() {
  clearChatToken(chatStore, widgetId);
  clearTimeout(pollTimer);
  pollTimer = null;
  stopTyping();
  state.files.forEach(releaseFile);
  state.pending?.files?.forEach(releaseFile);
  state.intakeFiles.forEach(releaseFile);
  Object.assign(state, {
    token: null, messages: [], submittedId: null, phase: 'form', draft: '', files: [], chatError: '', chatSending: false, detailsForm: null,
    unread: false, pending: null, provisional: false, autoReplyOff: false, confirmEnd: false, lastActivity: 0, ended: false,
    sending: false, errors: {}, visitorName: '', values: { name: '', mobile: '', email: '', company: '', message: '' },
    flowSending: null, flowTicks: {}, flowDone: new Set(), flowForms: {}, intakeFiles: [], intakeError: '', ask: null, askOpener: '',
    askConvo: null, chatAiOffline: false,
  });
  // A pricing flow's anonymous chat ends with it ("End chat", a kiosk reset), as an Ask us… conversation does: the next
  // open starts the flow again.
  if (state.flowSession?.chat) state.flowSession = null;
  // Chris, 11 Dec 2026: after a chat the card fell back to "Hi there!": this page's flow question pops up again.
  if (started) schedulePageCallout();
}

// The stored conversation has been quiet longer than this widget's inactivity timeout.
function chatExpired() {
  if (!state.token || state.provisional || typeof core.chatIdleExpired !== 'function') return false;
  return core.chatIdleExpired({ lastActivityAt: state.lastActivity, timeoutMs: core.chatTimeoutMs(state.config) });
}

// Another tab of this browser ended the chat (or found it gone): this tab starts fresh too.
window.addEventListener('storage', (ev) => {
  const forgotten = core.chatForgottenElsewhere
    ? core.chatForgottenElsewhere(ev, widgetId)
    : ev.key === `stasht-widget-chat:${widgetId}` && ev.newValue === null;
  if (!forgotten || !state.token) return;
  forgetChat();
  render();
});

function dismissCallout(ev) {
  ev.stopPropagation();
  rememberCalloutDismissed();
  render();
  if (usingKeyboard) focusId('w-launcher');
}

// --- The avatar stack (Chris's Front Desk design, plan decision 11) -------------------------------------------------
// The business mark first (a rounded square: the widget's picture, else the chat glyph), then the people online
// (circles with a presence dot), then the AI assistant (the chat glyph on the brand tint, with a dot), each drawn over
// the next and ringed in what sits behind it. Docked left, the order mirrors (widget-embed.html .left .stack).

// Who the stacks show (wdy2xh2upu): the rep handling the chat in front, the online team, the assistant last. With a
// widget-core.js older than these helpers (cached separately): the online team, no assistant.
// The AI's face may be offline (Chris 17 Dec 2026): shown with a red dot, but `assistant` (what the counts and "Online
// now" read) is the online one only. A widget-core.js older than assistantFace: assistantFrom (offline = hidden).
function stackFor(maxPeople) {
  const team = teamOnlineFrom(state.config);
  if (typeof core.teamStack !== 'function') return { team, assistant: null, faces: team.map((person) => ({ person })) };
  const face = typeof core.assistantFace === 'function'
    ? core.assistantFace(state.config, state.chatAiOffline)
    : core.assistantFrom(state.config);
  const faces = core.teamStack({ team, handler: core.handlingRep(state.messages), assistant: face, max: maxPeople });
  return { team, assistant: face && !face.offline ? face : null, faces };
}

// The AI is off for this widget (not merely offline): nothing is signed by the agent then (Deepak 16 Dec 2026).
function aiOff() {
  return state.config.assistant_online === false && state.config.assistant_offline !== true;
}

// A chat response's word on whether the AI can answer this conversation (assistant_offline); redraws when it changed.
// Through `core`: an older cached widget-core.js lacks the helper and the dot then follows the config only.
function applyChatPresence(data) {
  const offline = typeof core.chatAssistantOffline === 'function' ? core.chatAssistantOffline(data) : null;
  if (offline === null || offline === state.chatAiOffline) return false;
  state.chatAiOffline = offline;
  return true;
}

// A chat response's details_needed (a no-form conversation reached a hand-over): opens the hand-over's form in the chat
// (once), or folds it away when the details are in (another tab sent them). True when that changed what shows.
function applyDetailsNeeded(data) {
  const needed = typeof core.detailsNeededFrom === 'function' ? core.detailsNeededFrom(data) : null;
  if (needed === true && !state.detailsForm) {
    state.detailsForm = core.flowPricingFormFor('rep', { question: '' });
    state.errors = {};
    stick = true;
    // A keyboard user: the focus goes into the form once it is drawn (every caller redraws right after), so it's announced.
    if (usingKeyboard) {
      setTimeout(() => {
        if (chatDetailsFormNow()) focusId(fields().some((f) => f.key === 'name') ? 'f-name' : firstFieldId());
      }, 0);
    }
    return true;
  }
  if (needed === false && state.detailsForm && !state.sending) {
    state.detailsForm = null;
    state.errors = {};
    return true;
  }
  return false;
}

// The header's title: the business's name, else the agent's, else "Chat with us".
function businessName() {
  const cfg = state.config;
  return typeof core.headerTitle === 'function' ? core.headerTitle(cfg) : (cfg.agent_name || 'Chat with us');
}

// The square tile (Chris 15 Dec 2026): the Stasht account's avatar (config.business_logo: the property's image, else the
// owner's photo), else the chat glyph. Never the agent photo: that is the AI's round face.
function markDisc() {
  const logo = safeHttpsUrl(state.config.business_logo);
  return h('span', { class: 'disc mark', role: 'img', 'aria-label': businessName() }, logo ? h('img', { src: logo, alt: '' }) : chatIcon());
}

// A person's photo, else their initials on their colour.
function personInner(person) {
  if (person.avatarUrl) return h('img', { src: person.avatarUrl, alt: '' });
  const el = h('span', { class: 'ini' }, person.initials);
  el.style.background = person.color;
  el.style.color = initialsInk(person.color);
  return el;
}

// Chris, 15 Dec 2026 ("it's backwards, and there is an extra avatar at the end"): the square account avatar first, then
// the people online, then the AI's round face, which is the agent photo (else the chat glyph). A person whose photo is
// the account's avatar is the business itself (the owner) and is left out; one whose photo is the agent photo shows
// initials. The same picture never shows twice.
function stackRow(stack) {
  const mark = safeHttpsUrl(state.config.business_logo);
  const agent = safeHttpsUrl(state.config.theme?.logo_url);
  const faces = (stack ? stack.faces : []).filter((f) => !(f.person && mark && f.person.avatarUrl === mark));
  const person = (p) => (agent && stack?.assistant && p.avatarUrl === agent ? { ...p, avatarUrl: null } : p);
  const aiName = state.config.agent_name || 'AI assistant';
  const discs = [markDisc(), ...faces.map((f) => (f.person
    ? h('span', { class: 'disc', role: 'img', 'aria-label': `${f.person.name}, online` }, personInner(person(f.person)), h('span', { class: 'dot' }))
    : h('span', { class: agent ? 'disc ai has-img' : 'disc ai', role: 'img', 'aria-label': f.assistant.offline ? `${aiName} is offline` : `${aiName}, always on` },
      agent ? h('img', { src: agent, alt: '' }) : chatIcon(), h('span', { class: f.assistant.offline ? 'dot off' : 'dot' }))))];
  // The front disc sits on top: each is drawn over the next one, which keeps every presence dot in view.
  discs.forEach((el, i) => { el.style.zIndex = String(discs.length - i); });
  return h('span', { class: 'stack' }, discs);
}

// The callout's count beside the stack: people only ("3 online"; one person or the assistant alone, "Online now").
function calloutCount(stack) {
  if (typeof core.calloutCountText === 'function') return core.calloutCountText(stack.team, stack.assistant);
  if (typeof core.teaserOnlineText === 'function') return core.teaserOnlineText(stack.team, stack.assistant);
  return stack.team.length ? onlineCountText(stack.team) : '';
}

// --- Closed: the callout card above the launcher ---------------------------------------------------------------------

function closed() {
  const cfg = state.config;
  // Genie: no launcher, no greeting, no page-flow pop-up; Ask us… opens the panel (reportSize hides the frame).
  if (launcherStyle() === 'genie') return h('div', { class: 'closed genie' });
  // No greeting of the owner's own: this page's flow question rather than the default (Chris, 11 Dec 2026), also while a
  // chat is under way (its pop-up, with the answers, only shows with no chat).
  const pageFlow = typeof core.pageFlowFor === 'function' && typeof core.pageFlowTitle === 'function'
    ? core.pageFlowFor(state.hostPath, cfg) : null;
  const title = cfg.callout_text || (pageFlow && core.pageFlowTitle(pageFlow)) || DEFAULT_CALLOUT;
  const flow = popupFlow();
  const pop = flow && state.pageCalloutId === flow.id ? core.pageFlowCallout(flow, {
    fallback: title, session: state.flowSession?.flow.id === flow.id ? state.flowSession : null,
  }) : null;
  const style = launcherStyle();
  // The greeting card belongs to the Floating circle ("Callout with a round button"); a page flow's pop-up shows with
  // every style, above the Tab or the Side bookmark.
  // "Initiate chat response" (Chris, 12 Dec 2026) can keep it to the home page, or off.
  const greetingHere = typeof core.greetingShownOn === 'function' ? core.greetingShownOn(state.hostPath, cfg) : true;
  const greeting = style === 'circle' && greetingHere && !pop && state.calloutShown && !state.calloutDismissed && !pageFlowHidesGreeting();
  const callout = pop ? pageCallout(flow, pop) : greeting && calloutCard({
    label: title, onOpen: openPanel, onDismiss: dismissCallout,
    content: [h('div', { class: 'ctitle' }, title), h('div', { class: 'csub' }, CALLOUT_SUBTEXT)],
  });
  const cls = ['closed', isLeft() && 'left', style !== 'circle' && style].filter(Boolean).join(' ');
  return h('div', { class: cls }, callout, style === 'circle' ? launcher(title) : edgeLauncher(style, title));
}

// The Tab (on the page's bottom edge) and the Side bookmark (on its side edge): the icon and "Front Desk", always shown.
// Same id, opening and accessible name as the circle's launcher.
function edgeLauncher(style, title) {
  const name = typeof core.LAUNCHER_NAME === 'string' ? core.LAUNCHER_NAME : 'Front Desk';
  const glyph = style === 'bookmark' ? h('span', { class: 'mark-icon' }, launcherIcon()) : launcherIcon();
  return h('button', {
    id: 'w-launcher', class: style === 'tab' ? 'tab-launcher' : 'mark-launcher', type: 'button', onclick: openFromLauncher,
    'aria-label': state.unread ? `${title} (new message)` : title,
  }, glyph, h('span', { class: 'edge-label', 'aria-hidden': 'true' }, name),
  state.unread && h('span', { class: 'unread', 'aria-hidden': 'true' }));
}

// The square launcher; on hover or keyboard focus it grows into a pill reading "Ask Front Desk" (the icon stays put).
// Its accessible name stays the callout's title, as before.
function launcher(title) {
  const label = typeof core.LAUNCHER_LABEL === 'string' ? core.LAUNCHER_LABEL : 'Ask Front Desk';
  return h('button', {
    id: 'w-launcher', class: 'launcher', type: 'button', onclick: openFromLauncher,
    'aria-label': state.unread ? `${title} (new message)` : title,
    onpointerenter: () => setLauncherWide(true),
    onpointerleave: () => setLauncherWide(false),
    onfocus: () => { if (usingKeyboard) setLauncherWide(true); },
    onblur: () => setLauncherWide(false),
  }, launcherIcon(), h('span', { class: 'launch-label', 'aria-hidden': 'true' }, label),
  state.unread && h('span', { class: 'unread', 'aria-hidden': 'true' }));
}

// The callout card (Chris's design): the stack, the count and × on top, then its text. The whole card opens the chat:
// a transparent button over it (focusable and announced), with the × and any answers above it. Hovering or focusing it
// grows the launcher too, so the pair read as one control.
function calloutCard({ label, onOpen, onDismiss, content, chips = null, flowId = null }) {
  const stack = stackFor(core.STACK_PEOPLE_MAX || 4);
  const count = calloutCount(stack);
  return h('div', {
    class: state.calloutPop ? 'callout pop' : 'callout', 'data-page-flow': flowId === null ? undefined : String(flowId),
    onpointerenter: () => setLauncherWide(true), onpointerleave: () => setLauncherWide(false),
    onfocusin: () => setLauncherWide(true), onfocusout: () => setLauncherWide(false),
    onanimationend: reportSize, // the entrance moved it: the loader's clip follows where it ended up
  },
  h('button', { class: 'callout-hit', type: 'button', 'aria-label': label, onclick: onOpen }),
  h('div', { class: 'ctop' },
    stackRow(stack),
    count && h('span', { class: 'count' }, h('span', { class: 'cdot', 'aria-hidden': 'true' }), count),
    h('button', { class: 'dismiss', type: 'button', 'aria-label': 'Dismiss', onclick: onDismiss }, closeIcon())),
  content, chips);
}

// A page flow's pop-up (Chris, 7 Dec 2026; restyled as the callout card, plan decision 17): the flow's first question as
// the headline and, for a radio / buttons question, its answers as chips below; a chip opens the panel with that answer
// given. × hides this flow's pop-up for the visit.
function pageCallout(flow, pop) {
  const radio = pop.step.type === 'radio';
  return calloutCard({
    label: pop.title, onOpen: () => openForPageFlow(flow), onDismiss: (ev) => dismissPageFlow(ev, flow.id), flowId: flow.id,
    content: [h('div', { class: 'ctitle clamp' }, pop.title), pop.greeting && h('div', { class: 'csub' }, CALLOUT_SUBTEXT)],
    chips: pop.chips.length > 0 && h('div', { class: 'flow pchips', role: 'group', 'aria-label': pop.title },
      pop.chips.map((o) => h('button', {
        class: radio ? 'fchip radio' : 'fchip', type: 'button', 'aria-pressed': 'false', onclick: () => openForPageFlow(flow, o.id),
      }, radio && h('span', { class: 'fdot' }), h('span', {}, o.label)))),
  });
}

// --- The open panel ---------------------------------------------------------------------------------------------------

function panel() {
  const inChat = state.phase === 'chat';
  // Ask us… (Chris, 12 Dec 2026): the conversation, with the form inside it only when one is needed.
  const ask = inChat ? null : askNow();
  const s = ask ? null : activeSession();
  // Ask after answers: the flow's questions first; the form once a step needs the server (pageFlowNeedsDetails). Only for
  // pricing: the same, and at its AI step the anonymous chat (flowChatBody) with the form inside it only when needed.
  const local = !inChat && s && asksLater(s.flow) && !s.details;
  const cls = ['panel', (inChat || ask || (local && s.chat)) && 'chat', isLeft() && 'left'].filter(Boolean).join(' ');
  let body;
  if (inChat) body = chatDetailsFormNow() ? [chatLog(), h('div', { class: 'scroll askform' }, form())] : [chatLog(), composer()];
  else if (ask) body = askBody(ask);
  else if (local) body = s.chat ? flowChatBody(s) : pageFlowBody(s);
  else body = h('div', { class: 'scroll' }, form());
  return h('div', { class: cls, role: 'dialog', 'aria-labelledby': 'w-title' }, head(), body, poweredBy(), state.confirmEnd && endConfirm());
}

// ✕ with a conversation (Chris, 10 Nov 2026): "Would you like to end this chat?" over the panel.
function endConfirm() {
  return h('div', { class: 'endask' },
    h('div', { class: 'endcard', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'end-q', 'aria-describedby': 'end-d' },
      h('h3', { id: 'end-q' }, core.END_CHAT_QUESTION || 'Would you like to end this chat?'),
      h('p', { id: 'end-d' }, core.END_CHAT_DETAIL || 'You can start a new chat any time.'),
      h('button', { id: 'end-yes', class: 'send', type: 'button', onclick: endChat }, 'End chat'),
      h('button', { id: 'end-no', class: 'keep', type: 'button', onclick: keepChatting }, 'Keep chatting')));
}

// The panel's width now (the header's stack has room for fewer people on a narrow panel).
function panelWidthNow() {
  if (typeof core.widgetLayout === 'function') return core.widgetLayout({ vw: HOST_VW, vh: HOST_VH, edge: EDGE, open: true }).panelW;
  return panelWidth(HOST_VW);
}

// The header (Chris's design): the stack, the business's name and the live status line (headerStatusText: "Online
// now", "We'll reply soon" or "Team back at …"), and the close button.
function head() {
  const cfg = state.config;
  const close = h('button', { class: 'close', type: 'button', 'aria-label': 'Close chat', onclick: askToClose }, closeIcon());
  const stack = stackFor(typeof core.stackPeopleMax === 'function' ? core.stackPeopleMax(panelWidthNow()) : undefined);
  const status = typeof core.headerStatusText === 'function'
    ? core.headerStatusText(stack.team, stack.assistant, cfg.team_back_at)
    : (stack.team.length > 0 ? 'Online now' : "We'll reply soon");
  return h('div', { class: 'head' },
    stackRow(stack),
    h('div', { class: 'who' }, h('h2', { id: 'w-title' }, businessName()), h('p', {}, status)),
    close);
}

// The Stasht "S", filled in Stasht purple whatever the widget's brand colour is.
function stashtMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', STASHT_MARK_VIEWBOX);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', STASHT_MARK_PATH);
  path.setAttribute('fill', '#6C60FF');
  svg.append(path);
  return svg;
}

function poweredBy() {
  return h('a', { class: 'powered', href: POWERED_BY_URL, target: '_blank', rel: 'noopener' },
    h('span', {}, 'Powered by'), stashtMark(), h('strong', {}, 'Stasht'));
}

// A team bubble in the thread (the automatic reply, the AI's fallback notice): white with the tinted border.
function botRow(text, time) {
  return h('div', { class: 'msg bot' }, h('div', { class: 'bubble' }, richText(text)), time && h('span', { class: 'meta' }, time));
}

// The form's opening line (Chris's design): the chat glyph on the brand tint beside a warm grey bubble.
function promptRow(text) {
  // Chris, 11 Dec 2026: "this is the ai icon that you choose": the agent's picture when one is set, else the chat glyph.
  const avatar = safeHttpsUrl(state.config?.theme?.logo_url);
  return h('div', { class: 'prompt' }, h('span', { class: avatar ? 'pdisc has-img' : 'pdisc', 'aria-hidden': 'true' },
    avatar ? h('img', { src: avatar, alt: '' }) : chatIcon()), h('p', {}, richText(text)));
}

// --- The intake form -------------------------------------------------------------------------------------------------

// Per-field input attributes; which fields appear, their labels and required-ness come from the config.
const INPUTS = {
  name: { autocomplete: 'name' },
  mobile: { type: 'tel', autocomplete: 'tel', inputmode: 'tel' },
  email: { type: 'email', autocomplete: 'email', inputmode: 'email' },
  company: { autocomplete: 'organization' },
};

// Typing in a field that has an error clears it there and then (Chris): the message leaves the page and the
// accessibility tree, the red border goes. No redraw, so the caret and the phone keyboard stay put.
function clearFieldError(key) {
  const { [key]: _cleared, ...rest } = state.errors;
  state.errors = rest;
  document.getElementById(`f-${key}-err`)?.remove();
  const input = document.getElementById(`f-${key}`);
  if (input) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    input.classList.remove('is-err');
    input.closest('.phonebox')?.classList.remove('is-err');
  }
  reportSize();
}

const bind = (key) => (ev) => {
  state.values[key] = ev.target.value;
  if (state.errors[key]) clearFieldError(key);
};

// Phone / Email (both shown in the settings, Chris 2026-10-06): two real radios drawn as Chris's segmented control.
// Switching clears what was typed (a half-entered number must never end up in the email box), swaps the contact box
// and moves the focus into it (plan decision 15). Only the chosen one is sent. Arrow keys move between the radios.
function contactChoice(all) {
  const pick = (method) => () => {
    if (state.contactMethod === method) return;
    state.contactMethod = method;
    const { mobile, email, ...rest } = state.errors;
    state.errors = rest;
    state.values.mobile = '';
    state.values.email = '';
    render();
    focusId(`f-${method}`);
  };
  return h('div', { class: 'seg' },
    CONTACT_METHODS.map((method) => {
      const field = all.find((f) => f.key === method);
      return h('label', {},
        h('input', { type: 'radio', id: `f-via-${method}`, name: 'contact_via', value: method, checked: state.contactMethod === method, onchange: pick(method) }),
        h('span', {}, method === 'mobile' ? phoneIcon() : mailIcon(), contactMethodLabel(field)));
    }));
}

// One field: a visually hidden label (the placeholder is not the label), the box, and its error under it, tied by
// aria-describedby.
function fieldControl(f) {
  const id = `f-${f.key}`;
  const error = state.errors[f.key];
  const labelText = f.required ? f.label : `${f.label} (optional)`;
  const common = {
    id, name: f.key, required: f.required, placeholder: f.placeholder || placeholderFor(f),
    'aria-invalid': error ? 'true' : false, 'aria-describedby': error ? `${id}-err` : false, oninput: bind(f.key),
  };
  if (f.key === 'mobile' && state.mobileCode) return phoneRow(common, labelText, Boolean(error));
  // Name carries the opening highlight (the .cue rule: only while no field has the focus and it is empty).
  const cls = `${error ? 'field is-err' : 'field'}${f.key === 'name' ? ' cue' : ''}`;
  const label = h('label', { class: 'sr', for: id }, labelText);
  if (f.key === 'message') return [label, h('textarea', { ...common, class: cls, rows: 4, maxlength: MESSAGE_MAX }, state.values.message)];
  return [label, h('input', { ...common, ...INPUTS[f.key], class: cls, value: state.values[f.key] })];
}

function form() {
  const e = state.errors;
  const all = fields();
  const choice = hasContactChoice(all);
  const shown = fieldsForMethod(all, state.contactMethod);
  // Attach on the form (decision 6), through `core`: a cached older widget-core.js has no queue helper, and no paperclip.
  const canAttach = typeof core.queueIntakeFiles === 'function' && !chatDetailsFormNow();
  const controls = shown.map((f) => {
    const error = e[f.key] && h('p', { class: 'err', id: `f-${f.key}-err` }, e[f.key]);
    if (choice && f.key === state.contactMethod) {
      return h('fieldset', { class: 'contact' }, h('legend', { class: 'sr' }, CONTACT_CHOICE_LEGEND), contactChoice(all), fieldControl(f), error);
    }
    return [fieldControl(f), error];
  });

  // Validation runs on submit (Chris): the button stays enabled so the messages can show.
  // Inside an Ask us… conversation the AI's lead-in (the quote or hand-over wording) already says what the form is for:
  // no welcome bubble there (the form sits in the thread). Everywhere else, as before.
  return h('form', { class: 'intake', novalidate: true, onsubmit: submit },
    !askFormNow() && h('div', { class: 'intro' }, formIntro()),
    controls,
    h('p', { class: 'legal' }, consentText(state.config.business_name, activeFields().some((f) => f.key === 'mobile') ? 'sms' : 'email')),
    canAttach && state.intakeFiles.length > 0 && h('div', { class: 'queue' }, state.intakeFiles.map((item, i) => chip(item, () => removeIntakeFile(i)))),
    canAttach && state.intakeError && h('p', { class: 'err', role: 'alert' }, state.intakeError),
    e.form && h('p', { class: 'err', role: 'alert' }, e.form),
    h('div', { class: 'actions' },
      canAttach && h('button', {
        id: 'f-attach', class: 'attach', type: 'button', 'aria-label': 'Attach a photo or PDF', disabled: state.sending,
        onclick: () => document.getElementById('f-file')?.click(),
      }, clipIcon()),
      canAttach && h('input', { id: 'f-file', type: 'file', accept: CHAT_FILE_TYPES.join(','), multiple: true, hidden: true, onchange: onIntakeFilesPicked }),
      h('button', { id: 'f-send', class: 'send', type: 'submit', disabled: state.sending }, state.sending ? 'Sending…' : (askFormNow()?.button || 'Send message'))));
}

// Files picked with the form's paperclip: the chat's limits (3 files, 5 MB, photos and PDFs), shown as removable chips;
// they go out with the visitor's first chat message once /submit has made the conversation (sendIntakeFiles).
function onIntakeFilesPicked(ev) {
  const picked = Array.from(ev.target.files || []);
  ev.target.value = ''; // picking the same file again still fires change
  const { queued, error } = core.queueIntakeFiles(state.intakeFiles.map((item) => item.file), picked);
  state.intakeFiles = state.intakeFiles.concat(queued.slice(state.intakeFiles.length).map((file) => ({
    file, previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
  })));
  state.intakeError = error || '';
  render();
  focusId('f-attach');
}

function removeIntakeFile(index) {
  releaseFile(state.intakeFiles[index]);
  state.intakeFiles = state.intakeFiles.filter((_, i) => i !== index);
  state.intakeError = '';
  render();
  focusId('f-attach');
}

// The rows above the form: the welcome; with a page flow, its first question and the chip tapped in the pop-up (Ask
// first), or the conversation so far and "Almost done. How can we reach you?" (Ask after answers).
function formIntro() {
  const s = activeSession();
  const welcome = state.config.welcome_subtext || DEFAULT_WELCOME;
  if (!s) return promptRow(welcome);
  // A flow that opens with an AI step (or an empty prompt) has no opening line to show: the widget's welcome then.
  const opening = (typeof core.pageFlowTitle === 'function' ? core.pageFlowTitle(s.flow) : '') || welcome;
  // Only for pricing whose walk reached a handoff or the end: the form exactly as Ask after answers'.
  if (asksLater(s.flow)) {
    // Nothing to answer first (the flow opens with an AI step): this form has no message box, so not the welcome's
    // "Enter your question below…".
    if (!s.messages.length) return promptRow('How can we reach you?');
    return [h('div', { class: 'thread-rows' }, s.messages.map(localRow)), promptRow(core.PAGE_FLOW_DETAILS_PROMPT || 'Almost done. How can we reach you?')];
  }
  // Opened from the launcher (no chip tapped in the pop-up): the first question keeps its answers here (Chris, 11 Dec
  // 2026: it showed as plain text, with no Commercial / Residential). Answering is optional, as with the pop-up's chips.
  const first = s.flow.steps[0];
  if (!s.answers.length && first && first.prompt && Array.isArray(core.FLOW_CHOICE_TYPES)
    && core.FLOW_CHOICE_TYPES.includes(first.type) && typeof core.pageFlowStepMessage === 'function') {
    const m = core.pageFlowStepMessage(first, -1, s.flow.id);
    return [promptRow(opening), h('div', { class: 'thread-rows' }, h('div', { class: 'msg bot first-q' }, firstChoices(s, first, m)))];
  }
  return [promptRow(opening), s.messages.length > 0 && h('div', { class: 'thread-rows' }, s.messages.map(localRow))];
}

// Ask first: the first question's answers above the form. A pick is kept with the form (sent with /submit), as a chip
// tapped in the pop-up is.
function firstChoices(s, first, m) {
  if (typeof core.flowStepView !== 'function') return null;
  return core.flowStepView(h, m, {
    answered: false,
    chosen: s.ticks,
    onPick: (ids) => {
      if (!ids.length || s.answers.length) return;
      engaged('chat');
      s.answers = [core.pageFlowAnswer(first, ids)];
      s.messages = [core.pageFlowAnswerMessage(first, ids, '', s.nextId--)];
      s.ticks = [];
      render();
      scrollPanelToEnd();
      if (usingKeyboard) focusId(firstFieldId());
    },
    onToggle: (id, checked) => {
      const rest = s.ticks.filter((x) => x !== id);
      s.ticks = checked ? [...rest, id] : rest;
    },
  });
}

// Mobile number (Chris's design): the country code and the number in one bordered box, the focus ring round both, the
// code starting on where the visitor seems to be (Chris, 28 Nov 2026). A full "+44 …" typed or pasted into the number
// moves its code to the picker; /submit gets E.164.
function phoneRow(common, labelText, invalid) {
  const select = h('select', {
    id: 'f-mobile-cc', class: 'cc', name: 'mobile_country', autocomplete: 'tel-country-code',
    onchange: (ev) => { state.mobileCode = ev.target.value; },
  }, core.PHONE_COUNTRIES.map((c) => h('option', { value: c.dialCode, selected: c.dialCode === state.mobileCode }, `${c.code} ${c.dialCode}`)));
  const input = h('input', {
    ...common, class: 'num', type: 'tel', inputmode: 'tel', autocomplete: 'tel-national', maxlength: 20, value: state.values.mobile,
    oninput: (ev) => {
      const next = core.splitTypedPhone(state.mobileCode, ev.target.value);
      if (next.countryCode !== state.mobileCode) {
        state.mobileCode = next.countryCode;
        select.value = next.countryCode;
        ev.target.value = next.number;
      }
      state.values.mobile = next.number;
      if (state.errors.mobile) clearFieldError('mobile');
    },
  });
  return h('div', { class: invalid ? 'phonebox is-err' : 'phonebox' },
    h('label', { class: 'sr', for: 'f-mobile-cc' }, 'Country code'), select,
    h('label', { class: 'sr', for: 'f-mobile' }, labelText), input);
}

function clock(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// --- Chat view -------------------------------------------------------------------------------
// Chris's design: a thread of bubbles on the thread grey (visitor right on the brand tint, team left in white with a
// tinted border, an "AI" tag under the AI's), 318 px high while it is text only and taller once a reply carries product
// cards; then the composer. Each team bubble keeps its sender's name (or the AI tag) and time beneath it.

// The thread stays tall for the rest of the page view once any reply has carried product cards (plan decision 13).
function threadTall() {
  if (!state.tall && state.messages.some((m) => Array.isArray(m.products) && m.products.length > 0)) state.tall = true;
  return state.tall;
}

function chatLog() {
  const cls = chatDetailsFormNow() ? 'thread log withform' : (threadTall() ? 'thread log tall' : 'thread log');
  return h('div', { id: 'c-log', class: cls, 'aria-live': 'polite', onscroll: onLogScroll }, logRows());
}

function onLogScroll(ev) {
  const el = ev.currentTarget;
  stick = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
}

function logRows() {
  const anchor = autoReplyAnchor(state.messages, state.submittedId, state.autoReplyOff);
  const notices = aiNoticeBefore(state.messages);
  const joined = repJoinedBefore(state.messages);
  const rows = [];
  for (const m of state.messages) {
    if (notices.has(m.id)) rows.push(aiNoticeRow());
    if (joined.has(m.id)) rows.push(joinedRow(m.sender.name));
    // Reassigned away from them (10 Nov 2026): "{name} has left the chat".
    if (m.event === 'left' && m.sender) rows.push(leftRow(m.sender.name));
    // A "Take over" is only its joined line; a hand back shows nothing (wdy2xh2upu).
    if (m.event) continue;
    // A page flow sent with no message typed: the server's "Started from /" placeholder is a note, not the visitor's
    // words. A cached older widget-core.js lacks the helper: the bubble shows as before.
    const started = m.from === 'visitor' && m.attachments.length === 0 && typeof core.flowStartedNote === 'function' ? core.flowStartedNote(m.body) : null;
    if (started) {
      rows.push(h('div', { class: 'sys joined', role: 'note' }, started));
      continue;
    }
    rows.push(messageRow(m));
    if (m.id === anchor) rows.push(botRow(autoReplyText(state.visitorName, state.config && state.config.team_online, state.config && state.config.team_back_at), m.sentAt ? clock(m.sentAt) : null));
  }
  if (state.pending) rows.push(pendingRow(state.pending));
  if (state.typing) rows.push(typingRow());
  return rows;
}

function messageRow(m, choices = flowChoices) {
  const time = m.sentAt ? clock(m.sentAt) : '';

  if (m.from === 'visitor') {
    return h('div', { class: 'msg me' },
      m.body.trim() !== '' && h('div', { class: 'bubble' }, richText(m.body)),
      m.attachments.length > 0 && h('div', { class: 'atts' }, m.attachments.map(attachmentView)),
      time && h('span', { class: 'meta' }, time));
  }

  // The AI's fallback notice ("… will reply shortly / when we open …") looks like the embed's own automatic reply.
  if (m.autoReply) return botRow(m.body, time || null);

  // Team: the rep's first name under the bubble; the AI's replies carry the "AI" tag instead and, when the AI shared
  // vehicles, a campaign card under the text (which then drops the raw link); products it found are rows under "From
  // the stock list", and the text drops their pages too (wdy2xh2kp0). A message with cards spans the thread's width.
  // A team message with no named sender (a page flow's question): the agent's name while the AI answers this widget,
  // else the business's (Deepak 16 Dec 2026: with the AI off, "Chip" must not sign anything).
  const unsigned = aiOff() ? businessName() : (state.config.agent_name || '');
  const who = m.sender ? m.sender.name : (m.isAi ? '' : unsigned);
  // An older cached widget-core.js gives no `products`: the pages then stay in the text as links.
  const products = Array.isArray(m.products) && typeof core.bodyWithoutProducts === 'function' ? m.products : [];
  let text = m.campaign ? bodyWithoutLink(m.body, m.campaign.linkText) : m.body;
  if (products.length > 0) text = core.bodyWithoutProducts(text, products);
  // A cached older core (no PRODUCT_CARDS_LIMIT) keeps only 3 of a reply's up to 9 cards: the AI's reply then drops every
  // page at its end itself, so none of the others is left as a link under the cards (2 Jan 2027).
  if (m.isAi && products.length > 0 && typeof core.PRODUCT_CARDS_LIMIT !== 'number') text = withoutTrailingLinks(text);
  // A rep's products / vehicles sent from Studio (FD-44): their link lines go too. A cached older widget-core.js lacks
  // the helper (and sends a rep no products): the text is then tidied as above.
  if (!m.isAi && (products.length > 0 || m.campaign) && typeof core.repBodyWithoutCards === 'function') {
    text = core.repBodyWithoutCards(m.body, products, m.campaign);
  }
  const wholeSet = !m.isAi && typeof core.repShowsWholeSet === 'function' && core.repShowsWholeSet(products, m.campaign);
  const meta = [
    m.isAi && h('span', { class: 'ai-tag' }, 'AI'),
    !m.isAi && who && h('span', { class: 'who-name' }, who),
    time && (m.isAi || who) && h('span', { 'aria-hidden': 'true' }, '·'),
    time && h('span', {}, time),
  ].filter(Boolean);
  // The agent's picture beside every AI reply when one is set (staging test 12 Dec, Chris's point 2: "this is the ai
  // icon that you choose"), like the opening question. No picture: the replies look as before.
  const avatar = m.isAi ? safeHttpsUrl(state.config?.theme?.logo_url) : null;
  // An Ask us… turn (Chris, 12 Dec 2026): the intent pills inside the message, above its tag; the chosen product's cards.
  const askCards = m.askTurn && Array.isArray(m.askTurn.cards) ? m.askTurn.cards : [];
  const cls = `${products.length > 0 || askCards.length > 0 ? 'msg bot wide' : 'msg bot'}${avatar ? ' has-av' : ''}`;
  return h('div', { class: cls },
    avatar && h('span', { class: 'mav', 'aria-hidden': 'true' }, h('img', { src: avatar, alt: '' })),
    text.trim() !== '' && h('div', { class: 'bubble' }, richText(text)),
    m.flowStep && choices(m),
    m.askTurn?.choice && askChoiceView(m.askTurn),
    // A rep's 4+ products (FD-44): the first products' cards, then the campaign card for the whole set ("View all 6").
    m.campaign && !wholeSet && h('div', { class: 'camps' }, campaignCard(m.campaign)),
    products.length > 0 && productCards(products, cardsKey(m)),
    wholeSet && h('div', { class: 'camps' }, campaignCard(m.campaign, core.repWholeSetText(m.campaign.products))),
    askCards.length > 0 && askCardList(askCards, m.askTurn),
    m.attachments.length > 0 && h('div', { class: 'atts' }, m.attachments.map(attachmentView)),
    meta.length > 0 && h('span', { class: 'meta' }, meta));
}

// A Front Desk context flow's question (Dec 2026): its answers as chips (radio: with a circle; buttons: plain
// pills) or a checklist with Continue, under the bubble. Answered ones stay, disabled, with the visitor's
// answer highlighted. A text question has none: the typing box answers it. Through `core`, guarded: an older
// cached widget-core.js has no flowStep on any message, so this never runs there.
function flowChoices(m) {
  if (typeof core.flowStepView !== 'function') return null;
  const index = state.messages.indexOf(m);
  const step = m.flowStep;
  const answered = core.flowStepAnswered(state.messages, index, state.flowDone);
  const key = core.flowStepKey(step);
  // A quote form (2 Jan 2027): its card until the visitor's answer arrives (an older core: a text question, as before).
  if (step.type === 'text' && step.fields?.length) {
    if (typeof core.flowFormView !== 'function') return null;
    const form = state.flowForms[key] || (state.flowForms[key] = { values: {}, files: {}, errors: {} });
    return core.flowFormView(h, m, {
      ...form, answered: answered || state.ended, sending: state.flowSending?.key === key, icons: FORM_ICONS,
      onInput: (id, value) => { form.values[id] = value; },
      onPickFiles: (id, list) => {
        if (!formHelpersReady()) return;
        const r = core.flowFormFilesAccept(form.files, id, list);
        form.files = r.files;
        form.errors = { ...form.errors, [id]: r.error || '' };
        refreshChat();
        focusId(`ff-${step.stepId}-${id}`);
      },
      onRemoveFile: (id, i) => {
        form.files = { ...form.files, [id]: (form.files[id] || []).filter((_, j) => j !== i) };
        refreshChat();
        focusId(`ff-${step.stepId}-${id}`);
      },
      onSend: () => sendFlowForm(step),
    });
  }
  const ticks = state.flowTicks[key] || [];
  return core.flowStepView(h, m, {
    // After "This chat has ended." the token is gone and a tap would be dropped: open chips render disabled too.
    answered: answered || state.ended,
    chosen: answered ? core.flowChosenIds(state.messages, index) : ticks,
    sending: state.flowSending?.key === key ? state.flowSending.optionIds : null,
    onPick: (ids) => sendFlowAnswer(step, ids),
    onToggle: (id, checked) => {
      const rest = (state.flowTicks[key] || []).filter((x) => x !== id);
      state.flowTicks[key] = checked ? [...rest, id] : rest;
    },
  });
}

// A quote form's helpers (2 Jan 2027), through `core` only: a cached older widget-core.js has none of them, and then a
// form step reads as a text question and nothing here runs.
function formHelpersReady() {
  return typeof core.flowFormView === 'function' && typeof core.flowFormErrors === 'function' && typeof core.flowFormRequest === 'function'
    && typeof core.flowFormFilesAccept === 'function' && typeof core.flowFilesRequest === 'function' && typeof core.flowFilesUrl === 'function';
}

// The quote form's file chips draw the chat's own icons (core has none).
const FORM_ICONS = { file: fileIcon, close: closeIcon };

// The AI disclosure before each run of AI replies (spec part 2 §3), as Chris's brand-tint bar. Drawn here, never stored.
function aiNoticeRow() {
  return h('p', { class: 'sys', role: 'note' }, AI_NOTICE);
}

// A rep taking over from the AI (Chris, 2026-10-03). Drawn here, never stored.
function joinedRow(name) {
  return h('div', { class: 'sys joined', role: 'note' }, joinedText(name));
}

// A rep the lead was reassigned away from (10 Nov 2026). leftText through `core`: a cached older widget-core.js lacks it.
function leftRow(name) {
  const text = typeof core.leftText === 'function' ? core.leftText(name) : `${String(name || '').trim() || 'A team member'} has left the chat`;
  return h('div', { class: 'sys joined left', role: 'note' }, text);
}

// The vehicles the AI shared: a card under its reply, opening the campaign in a new tab. Products
// (wdy2xh2ecy) use the same card with the first product's photo (a bag icon without one) and "View 3 products".
function campaignCard(c, cta = null) {
  const products = c.kind === 'products';
  return h('a', { class: 'camp', href: c.url, target: '_blank', rel: 'noopener noreferrer' },
    products ? productThumb(c.image) : h('span', { class: 'thumb', 'aria-hidden': 'true' }, carIcon()),
    h('span', { class: 'pc-main' },
      h('span', { class: 'pc-name' }, c.title),
      h('span', { class: 'camp-cta' }, cta || (products ? campaignCardText(c.products, 'products') : campaignCardText(c.vehicles)))),
    h('span', { class: 'camp-go', 'aria-hidden': 'true' }, chevronIcon()));
}

// The products the AI found (wdy2xh2kp0; rows since Chris's design, plan decision 10): "From the stock list", then one
// row each with the photo, the name, "SKU · spec" and the price when the API sends them. The whole row is the link to
// the product's page on the business's website. On the site the widget is running on, that page replaces the
// visitor's (and the chat opens again there); any other site opens in a new tab. Same rule as links in the text.
//
// Up to 9 since 2 Jan 2027 (Chris): 3 show, then "Show more" under them shows the next 3, and goes once all show. A
// cached older core has no productCardsShown: it sends at most 3, all shown, no link.
function productCards(products, key) {
  const shown = typeof core.productCardsShown === 'function' ? core.productCardsShown(products.length, state.productsShown.get(key)) : products.length;
  const focus = state.cardsFocus && state.cardsFocus.key === key ? state.cardsFocus.index : -1;
  return h('div', { class: 'cards' },
    h('span', { class: 'cards-label' }, typeof core.PRODUCT_CARDS_LABEL === 'string' ? core.PRODUCT_CARDS_LABEL : 'From the stock list'),
    products.slice(0, shown).map((p, i) => productCard(p, i === focus ? 'c-pc-new' : null)),
    shown < products.length && h('button', { class: 'cards-more', type: 'button', onclick: () => showMoreCards(key, products.length, true) }, core.PRODUCT_SHOW_MORE));
}

// Which reply a count in state.productsShown belongs to: a chat message by its id; an anonymous chat's turn (Ask us…, a
// pricing flow) by the turn itself, as its ids start again with each conversation.
function cardsKey(m) {
  return m.askTurn || `m${m.id}`;
}

// The next 3 cards of a reply. From the link: the first new card takes the focus (the link may be gone).
function showMoreCards(key, total, fromLink) {
  const before = core.productCardsShown(total, state.productsShown.get(key));
  state.productsShown.set(key, core.productCardsMore(total, state.productsShown.get(key)));
  state.cardsFocus = fromLink ? { key, index: before } : null;
  render();
  if (fromLink) focusId('c-pc-new');
  state.cardsFocus = null;
}

// A short "yes" / "show more" typed while the thread's last message is a reply with hidden cards (its "Want me to show
// more?"): the next 3 show here and nothing is sent: no message, no AI call, no credit. The "yes" isn't drawn (a bubble
// only this browser would have). true when it was taken; false: send as usual. A cached older core: always false.
function showMoreOnYes(messages, text) {
  if (typeof core.isShowMoreReply !== 'function' || typeof core.showMoreTarget !== 'function' || !core.isShowMoreReply(text)) return false;
  const target = core.showMoreTarget(messages, (m) => state.productsShown.get(cardsKey(m)));
  if (!target) return false;
  state.draft = '';
  stick = true;
  showMoreCards(cardsKey(target), target.products.length, false);
  return true;
}

// An AI reply's text without the pages at its very end (the server's card pages), for a cached older core only.
function withoutTrailingLinks(text) {
  const words = String(text || '').trimEnd().split(/(\s+)/);
  for (let i = words.length - 1; i >= 0 && /^https?:\/\/\S+$/i.test(words[i]); i -= 2) words[i] = '';
  return words.join('').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
}

function productCard(p, id = null) {
  const how = linkTarget(p.url, HOST_PAGE);
  const spec = typeof core.productSpecLine === 'function' ? core.productSpecLine(p) : '';
  const price = typeof p.price === 'string' ? p.price : '';
  return h('a', { class: 'pc', id, href: p.url, ...how, onclick: how.target === '_top' ? rememberReopen : undefined },
    productThumb(p.image),
    h('span', { class: 'pc-main' },
      h('span', { class: 'pc-name' }, p.title),
      spec && h('span', { class: 'pc-spec' }, spec)),
    price && h('span', { class: 'pc-price' }, price));
}

// The product photo on a card; the bag icon on the brand tint when there is none or it doesn't load.
function productThumb(image) {
  const box = h('span', { class: 'thumb', 'aria-hidden': 'true' });
  if (!image) {
    box.append(bagIcon());
    return box;
  }
  box.append(h('img', {
    src: image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
    onerror: () => { box.replaceChildren(bagIcon()); },
  }));
  return box;
}

// The visitor's message on its way: shown at once (the AI answers inside the request).
function pendingRow(p) {
  const started = p.files.length === 0 && typeof core.flowStartedNote === 'function' ? core.flowStartedNote(p.text) : null;
  if (started) return h('div', { class: 'sys joined', role: 'note' }, started);
  const files = p.files.map((item) => (item.previewUrl
    ? h('span', { class: 'att-img' }, h('img', { src: item.previewUrl, alt: item.file.name }))
    : h('span', { class: 'att-file' }, h('span', { class: 'ficon' }, fileIcon()), h('span', { class: 'fname' }, item.file.name))));
  return h('div', { class: 'msg me pending' },
    p.text && h('div', { class: 'bubble' }, richText(p.text)),
    files.length > 0 && h('div', { class: 'atts' }, files),
    h('span', { class: 'meta' }, 'Sending…'));
}

// "typing…" while the reply is written.
function typingRow() {
  const who = aiOff() ? businessName() : (state.config.agent_name || 'The team');
  return h('div', { class: 'msg bot' },
    h('div', { class: 'bubble typing', role: 'status', 'aria-label': `${who} is typing` },
      h('span', { class: 'tdot' }), h('span', { class: 'tdot' }), h('span', { class: 'tdot' })));
}

// Photos show inline (tap opens full size in a new tab); PDFs are a file chip linking to the file.
function attachmentView(a) {
  if (a.isImage) {
    return h('a', { class: 'att-img', href: a.url, target: '_blank', rel: 'noopener noreferrer', title: a.filename },
      h('img', { src: a.url, alt: a.filename, onload: keepAtBottom }));
  }
  return h('a', { class: 'att-file', href: a.url, target: '_blank', rel: 'noopener noreferrer' },
    h('span', { class: 'ficon' }, fileIcon()), h('span', { class: 'fname' }, a.filename));
}

// Photos load after the log is drawn; keep the newest message in view as they do.
function keepAtBottom() {
  const log = document.getElementById('c-log');
  if (log && stick) log.scrollTop = log.scrollHeight;
}

// "This chat has ended." + "Start a new one" in place of the typing box (Chris 11 Nov 2026).
function endedBar() {
  return h('div', { class: 'composer ended', role: 'status' },
    h('p', { class: 'endedtext' }, core.CHAT_ENDED_TEXT || 'This chat has ended.'),
    h('button', { id: 'c-new', class: 'send', type: 'button', onclick: startNewChat }, core.START_NEW_CHAT || 'Start a new one'));
}

// A fresh form, keeping whatever the visitor had typed as its message.
function startNewChat() {
  const draft = state.draft.trim();
  forgetChat();
  if (draft) state.values.message = draft.slice(0, MESSAGE_MAX);
  render();
  focusId(firstFieldId());
}

// The composer (Chris's design): a borderless box and the 32 px brand send button; Enter sends. The paperclip and
// the queued files stay from the chat as it was.
function composer() {
  if (state.ended) return endedBar();
  return h('div', { class: 'composer' },
    state.files.length > 0 && h('div', { class: 'queue' }, state.files.map((item, i) => chip(item, () => removeFile(i)))),
    h('div', { class: 'bar' },
      h('button', {
        id: 'c-attach', class: 'clip', type: 'button', 'aria-label': 'Attach a photo or PDF', disabled: state.chatSending || state.provisional,
        onclick: () => document.getElementById('c-file')?.click(),
      }, clipIcon()),
      h('input', { id: 'c-file', type: 'file', accept: CHAT_FILE_TYPES.join(','), multiple: true, hidden: true, onchange: onFilesPicked }),
      h('label', { class: 'sr', for: 'c-input' }, 'Type a message'),
      h('textarea', {
        id: 'c-input', rows: 1, maxlength: CHAT_MESSAGE_MAX, placeholder: 'Type a message…',
        disabled: state.provisional, oninput: onDraftInput, onkeydown: onDraftKey,
      }, state.draft),
      h('button', { id: 'c-send', class: 'sendbtn', type: 'button', 'aria-label': 'Send message', disabled: !canSendChat(), onclick: sendChat }, sendIcon())),
    state.chatError && h('div', { class: 'err', role: 'alert' }, state.chatError));
}

// A queued file (the composer's, or the intake form's): its photo or a file icon, its name and × (onRemove).
function chip(item, onRemove) {
  const isImage = item.file.type.startsWith('image/');
  return h('div', { class: 'chip' },
    isImage && item.previewUrl ? h('img', { src: item.previewUrl, alt: '' }) : h('span', { class: 'ficon' }, fileIcon()),
    h('span', { class: 'cname' }, item.file.name),
    h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${item.file.name}`, onclick: onRemove }, closeIcon()));
}

const canSendChat = () => !state.chatSending && !state.provisional && chatSendProblem(state.draft, state.files.length) === null;

function growInput() {
  const input = document.getElementById('c-input');
  if (!input) return;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 141)}px`;
}

function onDraftInput(ev) {
  state.draft = ev.target.value;
  growInput();
  const send = document.getElementById('c-send');
  if (send) send.disabled = !canSendChat();
  if (state.chatError) {
    state.chatError = '';
    document.querySelector('.composer .err')?.remove();
    reportSize();
  }
}

function onDraftKey(ev) {
  // Enter sends; Shift+Enter starts a new line; an IME composition is left alone.
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    sendChat();
  }
}

function onFilesPicked(ev) {
  const { accepted, error } = acceptChatFiles(state.files.length, Array.from(ev.target.files || []));
  state.files = state.files.concat(accepted.map((file) => ({
    file,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
  })));
  state.chatError = error || '';
  ev.target.value = ''; // picking the same file again still fires change
  render();
}

function releaseFile(item) {
  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
}

function removeFile(index) {
  releaseFile(state.files[index]);
  state.files = state.files.filter((_, i) => i !== index);
  state.chatError = '';
  render();
  focusId('c-attach');
}

// --- Page-triggered flows (Chris, 7 Dec 2026) ---------------------------------------------------------
// On a page listed in a flow's "Pages", the greeting card pops up with the flow's first question. Everything here goes
// through `core.` with typeof guards (popupFlow() is null with a cached older widget-core.js), and a widget whose config
// has no page_flows never gets past popupFlow(): it behaves exactly as before.

// The flow that may run on this page for a session's starting point (Chris, 29 Dec 2026): an Ask us flow for a session an
// Ask us… tap started (s.ask), else the launcher's page flow. A cached older widget-core.js has no askFlowFor: none.
function sessionFlowOnPage(s) {
  if (s.link) return typeof core.linkFlowFor === 'function' ? core.linkFlowFor(s.link.handle, state.config) : null;
  if (s.ask) return typeof core.askFlowFor === 'function' ? core.askFlowFor(state.hostPath, state.config) : null;
  return core.pageFlowFor(state.hostPath, state.config);
}

function pageFlowDismissed(id) {
  if (dismissedFlows.has(id)) return true;
  try { return sessionStorage.getItem(core.pageFlowDismissKey(widgetId, id)) === '1'; } catch { return false; }
}

// The page flow for the host page now: none during a chat (a chat in progress always wins), an Ask us flow or a website
// button's flow.
function pageFlowNow() {
  if (typeof core.pageFlowFor !== 'function' || !state.config || state.phase === 'chat' || state.token || state.askConvo || state.flowSession?.ask || state.flowSession?.link) return null;
  return core.pageFlowFor(state.hostPath, state.config) || null;
}

// Its pop-up: none once dismissed (× hides the pop-up for the visit).
function popupFlow() {
  const flow = pageFlowNow();
  return flow && !pageFlowDismissed(flow.id) ? flow : null;
}

// × on this page's flow pop-up hides the greeting card on its pages too, for the rest of the visit (reloads included).
function pageFlowHidesGreeting() {
  if (typeof core.pageFlowFor !== 'function' || !state.config) return false;
  const flow = core.pageFlowFor(state.hostPath, state.config);
  return Boolean(flow && pageFlowDismissed(flow.id));
}

function dismissPageFlow(ev, id) {
  ev.stopPropagation();
  dismissedFlows.add(id);
  try { sessionStorage.setItem(core.pageFlowDismissKey(widgetId, id), '1'); } catch { /* private mode: this page view only */ }
  state.pageCalloutId = null;
  if (state.flowSession?.flow.id === id && !state.open) state.flowSession = null;
  render();
  if (usingKeyboard) focusId('w-launcher');
}

// The launcher: on a page-flow page (no chat), the panel opens for that flow, also after its pop-up was dismissed (×
// only hides the pop-up: Chris, 31 Dec 2026, the chat icon must still show the flow's question, never the plain form).
function openFromLauncher() {
  const flow = pageFlowNow();
  if (flow) openForPageFlow(flow);
  else openPanel();
}

// Opens the panel for a page flow, with the chip tapped in the pop-up (if any) as the first question's answer.
function openForPageFlow(flow, optionId = null) {
  if (state.phase === 'form' && !state.token && typeof core.pageFlowWalk === 'function') {
    startSession(flow);
    if (optionId) chipAnswer(flow, optionId);
  }
  openPanel();
  if (state.flowSession) scrollPanelToEnd();
}

// Ids for a flow's rows (and a chat's turns) carried into the live chat as shown, when the server's copies aren't in the
// response: below the session's local ids (nextId -1000 / the chat's -100000), never a real server id (those are > 0).
const FLOW_SHOWN_ID_BASE = -200000;

function startSession(flow) {
  if (state.flowSession?.flow.id === flow.id) return;
  state.flowSession = { flow, answers: [], messages: [], waitingId: null, details: false, ticks: [], text: '', nextId: -1000 };
  if (asksLater(flow)) advanceSession(flow.steps[0].id);
}

// An Ask us… tap with an Ask us flow on this page (Chris, 29 Dec 2026): that flow runs as a page flow does, with the tapped
// product (`ask`), which goes with /submit and …/flow/reply so the flow's AI step knows it. The walk-first modes (Ask
// after answers, Only for pricing, 'never'): the visitor's opener, then the questions. Ask first: the form, the opener in
// its message box.
let askFlowOpener = ''; // the opener an Ask first tap last wrote into the message box (askFlowMessage)
function startAskSession(flow, ask) {
  state.flowSession = { flow, answers: [], messages: [], waitingId: null, details: false, ticks: [], text: '', nextId: -1000, ask };
  const s = state.flowSession;
  const walkFirst = asksLater(flow);
  if (walkFirst) {
    if (ask.opener) s.messages.push(core.askFlowOpenerMessage(ask.opener, s.nextId--));
    advanceSession(flow.steps[0].id);
  } else {
    // A message the visitor already typed stays (an empty box, or an earlier tap's opener, gets this opener).
    const opener = (ask.opener || '').slice(0, MESSAGE_MAX);
    const next = typeof core.askFlowMessage === 'function'
      ? core.askFlowMessage(state.values.message, opener, askFlowOpener) : opener;
    if (next !== state.values.message) {
      state.values.message = next;
      if (state.errors.message) clearFieldError('message');
    }
    askFlowOpener = next === opener ? opener : '';
  }
  stick = true;
  if (state.open) render();
  else openPanel();
  scrollPanelToEnd();
  if (!walkFirst) focusId(firstFieldId());
}

// Ask after answers (and Only for pricing): the pop-up's chip answers the first question (if it is still the one
// waiting). Ask first: the chip is sent with the form as the first answer, shown under the question meanwhile.
function chipAnswer(flow, optionId) {
  engaged('chat'); // a flow choice tapped in the pop-up
  const s = state.flowSession;
  const first = flow.steps[0];
  if (asksLater(flow)) {
    if (s.waitingId === first.id) answerSession(first, [optionId]);
    return;
  }
  if (s.answers.length) return;
  s.answers = [core.pageFlowAnswer(first, [optionId])];
  s.messages = [core.pageFlowAnswerMessage(first, [optionId], '', s.nextId--)];
}

// From `stepId` on: message steps show and move on, a question waits; an AI step, a handoff, the end or the Contact
// details marker brings the form. Only for pricing: an AI step opens the chat instead (no form). `walked` = an already
// computed walk (pageFlowAfterAnswer).
function advanceSession(stepId, walked = null) {
  const s = state.flowSession;
  const walk = walked || core.pageFlowWalk(s.flow.steps, stepId, walkOptions(s.flow));
  for (const step of walk.shown) {
    const m = core.pageFlowStepMessage(step, s.nextId--, s.flow.id, s.ask?.name || null);
    // A Product card (Ask us flows, 2 Jan 2027): the tapped product and its variants, chosen by a tap (askPickCard). No
    // cards (an unknown product, an older core): its message alone, or nothing at all.
    if (m.flowProduct) {
      const cards = Array.isArray(s.ask?.cards) ? s.ask.cards : [];
      if (!cards.length && !m.body.trim()) continue;
      if (cards.length) {
        m.askTurn = { cards, surface: s.ask.surface, flowProduct: true, chosenId: s.ask.productId };
        state.tall = true;
      }
    }
    s.messages.push(m);
  }
  s.waitingId = walk.waiting ? walk.waiting.id : null;
  s.details = walk.details;
  s.ticks = [];
  if (walk.ai && !s.chat) {
    // startPending: a 'never' flow whose …/flow/start failed (500, offline): every later typed message tries again.
    s.chat = { turns: [], nextId: -100000, form: null, replying: false, typing: false, error: '', gen: 0, seed: null, startPending: false };
    stick = true;
    flowChatStart(s);
  }
  if (walk.question && !s.chat) {
    // A Visitor question (Chris, 31 Dec 2026): its message is above (shown, with Continue); the typing box asks. The first
    // typed question starts the conversation (…/flow/start), no AI call before it.
    s.chat = { turns: [], nextId: -100000, form: null, replying: false, typing: false, error: '', gen: 0, seed: null, startPending: false, question: walk.question };
    stick = true;
  }
}

// The flow's questions are asked here first (Ask after answers, Only for pricing, 'never'); a cached older core: as before.
function asksLater(flow) {
  if (typeof core.pageFlowAsksLater === 'function') return core.pageFlowAsksLater(flow);
  return flow.askDetails === 'after' || flow.askDetails === 'pricing';
}

// pageFlowWalk's options for this flow: Only for pricing and 'never' (no contact form, Chris 29 Dec 2026) chat at their
// AI step and ask at a Visitor question (31 Dec 2026) (needs the pricing helpers: a cached older widget-core.js never says 'pricing' or 'never', so this is never
// asked of it); 'never' also shows no form at the end.
function walkOptions(flow) {
  const chats = (flow.askDetails === 'pricing' || flow.askDetails === 'never') && typeof core.flowReplyUrl === 'function';
  return { chatAtAi: chats, noForm: flow.askDetails === 'never' };
}

// The visitor answers the waiting question here (tap, checklist Continue, or typed for a text step). Routing as the
// server will replay it (flowRouteFor + flowNextStepId mirror FlowRunner).
function answerSession(step, optionIds = [], text = '', form = null) {
  const s = state.flowSession;
  if (!s || s.waitingId !== step.id) return;
  engaged('chat');
  // form: a quote form's { values, fileNames } (2 Jan 2027; an older core ignores the extra argument).
  s.answers.push(core.pageFlowAnswer(step, optionIds, text, form));
  s.messages.push(core.pageFlowAnswerMessage(step, optionIds, text, s.nextId--, form));
  // The Contact details node right after this step (details_after): the form now (an older core: the plain walk).
  if (typeof core.pageFlowAfterAnswer === 'function') advanceSession(null, core.pageFlowAfterAnswer(s.flow.steps, step, optionIds, walkOptions(s.flow)));
  else advanceSession(core.flowNextStepId(s.flow.steps, step.id, core.flowRouteFor(step, optionIds)));
}

// Continue on a Visitor question before any question was asked (no conversation yet): the walk goes on here, the Continue
// kept as the step's flow answer, so /submit, …/flow/reply and …/flow/start replay past it.
function continueSession(stepId) {
  const s = state.flowSession;
  const step = s?.flow.steps.find((x) => x.id === stepId);
  if (!s || !step || s.chat?.question?.id !== stepId || s.chat.replying) return;
  engaged('chat');
  s.answers.push(core.pageFlowAnswer(step));
  // An Ask us flow's questions (asked with no lead): they stay in the thread and go with the handoff's form as ask_turns.
  if (s.ask && s.chat?.turns?.length) {
    s.askTurns = [...(s.askTurns || []), ...s.chat.turns];
    for (const t of s.chat.turns) s.messages.push({ ...askMessage(t), id: s.nextId-- });
  }
  s.chat = null;
  advanceSession(null, core.pageFlowAfterAnswer(s.flow.steps, step, [], walkOptions(s.flow)));
  afterLocalAnswer();
}

// After a local answer: redraw, keep the newest row in view, and move the focus to what comes next.
function afterLocalAnswer() {
  render();
  scrollPanelToEnd();
  const s = state.flowSession;
  if (!s) return;
  if (s.details) {
    if (usingKeyboard) focusId(firstFieldId());
    return;
  }
  // Only for pricing at its AI step: the typing box (as Ask us…'s General question).
  if (s.chat) {
    focusId('c-input');
    return;
  }
  const waiting = s.flow.steps.find((x) => x.id === s.waitingId);
  if (waiting?.type === 'text' && isLocalForm(waiting)) {
    focusId(`ff-${waiting.id}-${waiting.fields[0].id}`); // a quote form: its first field
    return;
  }
  if (waiting?.type === 'text') {
    focusId('p-input');
    return;
  }
  const group = [...document.querySelectorAll('[data-flow-step]')].pop();
  group?.querySelector('button:not([disabled]), input:not([disabled])')?.focus({ preventScroll: true });
}

// The newest row in view: the form's scroller (Ask first) or the local thread (Ask after answers).
function scrollPanelToEnd() {
  for (const el of root.querySelectorAll('.panel .scroll, .panel .thread')) el.scrollTop = el.scrollHeight;
}

// A local message's row: the chat's own bubbles; a question's chips answer it here (no request yet).
function localRow(m) {
  return messageRow(m, localChoices);
}

function localChoices(m) {
  const s = state.flowSession;
  if (!s || typeof core.flowStepView !== 'function') return null;
  const stepId = m.flowStep.stepId;
  // A Visitor question before any lead: Continue walks on here (continueSession); it locks while a question is out.
  if (m.flowStep.type === 'visitor_question') {
    const open = s.chat?.question?.id === stepId;
    return core.flowStepView(h, m, { answered: !open, sending: open && s.chat.replying ? [] : null, onPick: () => continueSession(stepId) });
  }
  // A quote form (2 Jan 2027): filled in here; Send keeps it as the step's flow answer (its files wait for the lead).
  if (m.flowStep.type === 'text' && m.flowStep.fields?.length && typeof core.flowFormView === 'function') return localForm(s, m);
  const open = s.waitingId === stepId && !s.details;
  const given = s.answers.find((a) => a.step_id === stepId);
  return core.flowStepView(h, m, {
    answered: !open,
    chosen: open ? s.ticks : (given?.option_ids || []),
    onPick: (ids) => {
      const step = s.flow.steps.find((x) => x.id === stepId);
      if (!step) return;
      answerSession(step, ids);
      afterLocalAnswer();
    },
    onToggle: (id, checked) => {
      const rest = s.ticks.filter((x) => x !== id);
      s.ticks = checked ? [...rest, id] : rest;
    },
  });
}

// A page flow's step is a quote form this widget-core can draw (an older core: a text question with the typing box).
function isLocalForm(step) {
  return step?.type === 'text' && Array.isArray(step.fields) && step.fields.length > 0 && typeof core.flowFormView === 'function';
}

// The walk's quote form (pre-lead): checked here; Send records it as the step's answer with its picked file names, and
// keeps the files in s.formFiles until /submit or …/flow/start has made the conversation (sendFlowFormFiles).
function localForm(s, m) {
  const stepId = m.flowStep.stepId;
  const open = s.waitingId === stepId && !s.details;
  const form = s.form && s.form.stepId === stepId ? s.form : (s.form = { stepId, values: {}, files: {}, errors: {} });
  const redraw = (id) => { render(); focusId(`ff-${stepId}-${id}`); };
  return core.flowFormView(h, m, {
    ...form, answered: !open, icons: FORM_ICONS,
    onInput: (id, value) => { form.values[id] = value; },
    onPickFiles: (id, list) => {
      if (!formHelpersReady()) return;
      const r = core.flowFormFilesAccept(form.files, id, list);
      form.files = r.files;
      form.errors = { ...form.errors, [id]: r.error || '' };
      redraw(id);
    },
    onRemoveFile: (id, i) => {
      form.files = { ...form.files, [id]: (form.files[id] || []).filter((_, j) => j !== i) };
      redraw(id);
    },
    onSend: () => {
      const step = s.flow.steps.find((x) => x.id === stepId);
      if (!step || s.waitingId !== stepId || !formHelpersReady()) return;
      form.errors = core.flowFormErrors(step.fields, form.values, form.files);
      if (Object.values(form.errors).some(Boolean)) {
        render();
        focusFirstFormError(stepId, step.fields, form.errors);
        return;
      }
      const fileNames = Object.fromEntries(Object.entries(form.files).map(([k, list]) => [k, (list || []).map((f) => f.name)]));
      const items = Object.entries(form.files).flatMap(([fieldId, list]) => (list || []).map((file) => ({ fieldId, file })));
      if (items.length) (s.formFiles || (s.formFiles = [])).push({ stepId, items });
      s.form = null;
      answerSession(step, [], '', { values: { ...form.values }, fileNames });
      afterLocalAnswer();
    },
  });
}

// Ask after answers, before the form: the conversation so far and, for a text question, a typing box to answer it (a
// quote form is answered in its own card).
function pageFlowBody(s) {
  const waiting = s.flow.steps.find((x) => x.id === s.waitingId);
  return [
    h('div', { class: state.tall ? 'thread tall' : 'thread', 'aria-live': 'polite' }, s.messages.map(localRow)),
    waiting?.type === 'text' && !isLocalForm(waiting) && pageFlowTextBar(s, waiting),
  ];
}

function pageFlowTextBar(s, step) {
  const sendText = () => {
    const text = s.text.trim();
    if (!text) return;
    s.text = '';
    answerSession(step, [], text);
    afterLocalAnswer();
  };
  const send = h('button', { id: 'p-send', class: 'sendbtn', type: 'button', 'aria-label': 'Send message', disabled: !s.text.trim(), onclick: sendText }, sendIcon());
  const input = h('textarea', {
    id: 'p-input', rows: 1, maxlength: 1000, placeholder: 'Type a message…', 'aria-label': step.prompt,
    oninput: (ev) => { s.text = ev.target.value; send.disabled = !s.text.trim(); },
    onkeydown: (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        sendText();
      }
    },
  }, s.text);
  return h('div', { class: 'composer' }, h('div', { class: 'bar' }, input, send));
}

// Only for pricing at its AI step (Chris, 28 Dec 2026): the flow's questions and answers, then the anonymous chat drawn as
// Ask us…'s (askBody): the AI notice before the assistant's first reply, its product cards, "typing…", and the form
// inside the thread once the visitor asks for pricing or the AI hands over, else the typing box. A flow that opens with
// its AI step has nothing above the chat: the widget's welcome then, as the form's opening line would be.
function flowChatBody(s) {
  const c = s.chat;
  const rows = s.messages.length ? s.messages.map(localRow) : [promptRow(state.config.welcome_subtext || DEFAULT_WELCOME)];
  const msgs = c.turns.map(askMessage);
  const notices = aiNoticeBefore(msgs);
  for (const m of msgs) {
    if (notices.has(m.id)) rows.push(aiNoticeRow());
    rows.push(messageRow(m));
  }
  if (c.typing) rows.push(typingRow());
  const cls = ['thread', 'log', c.form ? 'withform' : state.tall && 'tall'].filter(Boolean).join(' ');
  return [
    h('div', { id: 'c-log', class: cls, 'aria-live': 'polite', onscroll: onLogScroll }, rows),
    c.form ? h('div', { class: 'scroll askform' }, form()) : askComposer(c, flowChatSend),
  ];
}

// The walk reached the AI step after answers (28 Dec 2026: not a silent wait): …/flow/reply answers the visitor's last
// flow answer at once (flowReplySeed), "typing…" meanwhile. The AI step opening the flow: nothing to answer yet, the chat
// waits for the visitor to type.
function flowChatStart(s) {
  const c = s.chat;
  c.seed = s.ask && typeof core.askFlowSeed === 'function'
    ? core.askFlowSeed(s.flow.steps, s.answers, s.ask.opener)
    : (typeof core.flowReplySeed === 'function' ? core.flowReplySeed(s.flow.steps, s.answers) : null);
  if (!c.seed) return;
  // A choice (e.g. "Explore products"): ask what they're after, no AI call (Chris, 29 Dec 2026).
  const opener = typeof core.flowChatOpener === 'function' ? core.flowChatOpener(s.flow.steps, s.answers) : null;
  if (opener) {
    askPush(c, 'ai', opener);
    return;
  }
  c.replying = true;
  c.typing = true;
  flowChatReply(s, c, { turn: null, text: c.seed.body });
}

// A message typed in a pricing flow's chat: …/flow/reply answers it (an AI bubble, product cards too), or says the visitor
// asked for pricing (the pricing lead-in and Ask us…'s Quotation form, "Pricing request.") or that a person should answer
// (Ask us…'s hand-over lead-in and form, the question pre-filled). Nothing is stored before the form's /submit.
async function flowChatSend() {
  const s = activeSession();
  const c = s?.chat;
  if (!c || c.replying || c.form) return;
  const text = state.draft.trim();
  const problem = chatSendProblem(text, 0);
  if (problem) {
    c.error = problem;
    render();
    return;
  }
  // "yes" to "Want me to show more?": the next cards, here (nothing sent to …/flow/reply).
  if (showMoreOnYes(c.turns.map(askMessage), text)) return;
  engaged('chat');
  // A flow without a contact form (Chris, 30 Dec 2026): the visitor's first typed message starts the conversation.
  // Until it has started: a failed …/flow/start (c.startPending) leaves the conversation to the next typed message.
  // An Ask us flow never starts one on a question (Deepak, 2 Jan 2027): …/flow/reply answers with no lead, as Ask us…'s
  // own; the lead comes with the rep or quote form.
  const starts = !s.ask && typeof core.flowStartsConversation === 'function' && typeof core.flowStartUrl === 'function'
    && (c.startPending === true || core.flowStartsConversation(s.flow, c));
  state.draft = '';
  const turn = askPush(c, 'visitor', text);
  c.replying = true;
  c.error = '';
  stick = true;
  render();
  if (starts) await flowStartConversation(s, c, { turn, text });
  else await flowChatReply(s, c, { turn, text });
}

// Too many messages: a typed one goes back into the typing box, before anything typed meanwhile (as Ask us…).
function flowChatBusy(c, turn, text) {
  if (turn) {
    c.turns = c.turns.filter((t) => t !== turn);
    state.draft = [text, state.draft.trim()].filter(Boolean).join('\n');
  }
  c.error = "You're sending messages quickly. Please wait a moment and try again.";
  render();
}

// …/flow/start: the conversation (and its lead) opens at the visitor's first typed message, and the widget becomes its
// live chat, the flow's rows and the opener (data.earlier) above the message. Failing: …/flow/reply answers as before.
async function flowStartConversation(s, c, { turn, text }) {
  const typingTimer = setTimeout(() => {
    if (s.chat !== c || !c.replying) return;
    c.typing = true;
    render();
  }, TYPING_DELAY_MS);
  let status = 0;
  let json = null;
  try {
    // c.turns only, never the seed: the server replays the flow's last answer from flow_answers already (as /submit).
    const body = core.flowStartBody({ flowId: s.flow.id, answers: s.answers, turns: c.turns, path: state.hostPath, hostOrigin: HOST_PAGE, ask: s.ask || null });
    if (body) {
      const res = await fetch(core.flowStartUrl(API, widgetId), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
      });
      status = res.status;
      json = await res.json().catch(() => null);
    }
  } catch { status = 0; /* offline: …/flow/reply's answer (or a person), below */ }
  clearTimeout(typingTimer);
  if (state.flowSession !== s || s.chat !== c) return; // dropped meanwhile (another page, kiosk reset, end)
  const outcome = core.flowStartOutcome(status, json);
  if (outcome.kind === 'failed') {
    if (c.question) {
      // No …/flow/reply for a Visitor question: the question goes back into the typing box to try again.
      c.replying = false;
      c.typing = false;
      c.turns = c.turns.filter((t) => t !== turn);
      state.draft = [text, state.draft.trim()].filter(Boolean).join('\n');
      c.error = 'Something went wrong. Please try again.';
      render();
      return;
    }
    // Still answered (…/flow/reply), nothing lost; the conversation isn't started yet, so the visitor's next typed
    // message tries …/flow/start again with all the turns so far.
    c.startPending = true;
    await flowChatReply(s, c, { turn, text });
    return;
  }
  c.replying = false;
  c.typing = false;
  if (outcome.kind === 'busy') {
    flowChatBusy(c, turn, text);
    return;
  }
  const data = outcome.data;
  // An older API without `earlier`: what is on screen stays on top (ids below the server's; a reload shows its copies).
  const shown = Array.isArray(data.earlier) && data.earlier.length ? []
    : [...s.messages.map((m, i) => ({ ...m, id: FLOW_SHOWN_ID_BASE + i })), ...c.turns.filter((t) => t !== turn).map(askMessage)];
  const formFiles = s.formFiles || [];
  state.flowSession = null; // the server's conversation carries on in the chat
  state.pageCalloutId = null;
  startChat(data, text);
  if (shown.length) state.messages = mergeMessages(shown, state.messages);
  render();
  if (usingKeyboard) focusId('c-input');
  sendFlowFormFiles(formFiles); // a walk's quote form files, now the conversation exists (2 Jan 2027)
}

// …/flow/reply for the chat's turns (the seed first when there is one) and what its answer means. `turn` = the visitor's
// turn just typed (null for the seed), `text` = what a hand-over form is pre-filled with.
async function flowChatReply(s, c, { turn, text }) {
  const typingTimer = c.typing ? null : setTimeout(() => {
    if (s.chat !== c || !c.replying) return;
    c.typing = true;
    render();
  }, TYPING_DELAY_MS);
  let status = 0;
  let json = null;
  try {
    const turns = c.seed ? [c.seed, ...c.turns] : c.turns;
    const body = core.flowReplyBody({ flowId: s.flow.id, answers: s.answers, turns, path: state.hostPath, hostOrigin: HOST_PAGE, ask: s.ask || null });
    if (body) {
      const res = await fetch(core.flowReplyUrl(API, widgetId), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
      });
      status = res.status;
      json = await res.json().catch(() => null);
    }
  } catch { status = 0; /* offline: a person, as for any reply it can't give */ }
  clearTimeout(typingTimer);
  if (state.flowSession !== s || s.chat !== c) return; // dropped meanwhile (another page, kiosk reset, end)
  c.replying = false;
  c.typing = false;
  const outcome = core.flowReplyOutcome(status, json);
  if (outcome.kind === 'busy') {
    flowChatBusy(c, turn, text);
    return;
  }
  if (outcome.kind === 'answer') {
    askPush(c, 'ai', outcome.reply, outcome.products.length ? { products: outcome.products } : {});
    if (outcome.products.length) state.tall = true;
    stick = true;
    render();
    return;
  }
  if (outcome.kind === 'quote') {
    askPush(c, 'ai', core.FLOW_PRICING_LEAD);
    askOpenForm(c, core.flowPricingFormFor('quote'));
    return;
  }
  askPush(c, 'ai', core.askHandoverText(outcome.teamClosed));
  askOpenForm(c, core.flowPricingFormFor('rep', { question: text }));
}

// /submit's page-flow keys (flow_id, flow_answers, page_path), or none.
function pageFlowFields() {
  const s = activeSession();
  if (!s || typeof core.pageFlowSubmitFields !== 'function') return {};
  const fields = core.pageFlowSubmitFields({ flowId: s.flow.id, answers: s.answers, path: state.hostPath, ask: s.ask || null });
  // An Ask us flow's questions asked before "Send to a rep" (2 Jan 2027): on the lead with the handoff's form.
  return s.ask && s.askTurns?.length && typeof core.askTurnsFrom === 'function'
    ? { ...fields, ask_turns: core.askTurnsFrom(s.askTurns, core.ASK_TURNS_MAX) } : fields;
}

// The pop-up for the page's flow, PAGE_FLOW_POPUP_DELAY_MS (5 s) after the page (or an SPA navigation to it). Leaving
// the page puts the greeting card back.
let pageCalloutTimer = null;

function schedulePageCallout() {
  clearTimeout(pageCalloutTimer);
  pageCalloutTimer = null;
  const flow = popupFlow();
  if (flow && state.pageCalloutId === flow.id) return;
  if (state.pageCalloutId !== null) {
    state.pageCalloutId = null;
    render();
  }
  if (!flow) return;
  // 5 s, the greeting card's delay (Chris, 9 Dec 2026): the greeting's timer (scheduleCallout) fires first and stands
  // aside for this one, so it never flashes before it. A cached older widget-core.js: the greeting's delay, as before.
  const delay = typeof core.PAGE_FLOW_POPUP_DELAY_MS === 'number' ? core.PAGE_FLOW_POPUP_DELAY_MS
    : (typeof core.CALLOUT_DELAY_MS === 'number' ? core.CALLOUT_DELAY_MS : 5000);
  pageCalloutTimer = setTimeout(() => {
    pageCalloutTimer = null;
    const now = popupFlow();
    if (!now || now.id !== flow.id) return;
    state.pageCalloutId = flow.id;
    if (state.open) return; // it shows (without the pop-in) when the panel closes
    state.calloutPop = true;
    render();
    state.calloutPop = false;
  }, delay);
}

// A new host-page path (SPA navigation): a page flow's conversation not yet sent stays only on its own pages. Leaving
// them drops it, open panel or not (the panel then shows the normal form), so /submit never carries it elsewhere.
function onPageFlowPath() {
  const s = state.flowSession;
  if (s && !state.sending && sessionFlowOnPage(s)?.id !== s.flow.id) {
    state.flowSession = null;
    state.errors = {};
    if (state.open) render();
  }
  // The greeting card follows the page: hidden on a dismissed flow's pages, back on the others.
  if (!state.open && state.calloutShown) render();
  schedulePageCallout();
}

// --- Chat state and the server ---------------------------------------------------------------

// `open` defaults to the panel's actual state (for GETs); a POST always passes `true` — the
// visitor is typing in the panel by definition, whether or not `state.open` has been set yet.
// A GET counts as "panel open" only while the tab is in front (core.panelInView, Chris 17 Dec 2026); a cached older
// widget-core.js lacks it and keeps the old rule.
const panelOpenNow = () => (typeof core.panelInView === 'function' ? core.panelInView(state.open, document.visibilityState) : state.open);
const chatHeaders = (open = panelOpenNow()) => ({
  Accept: 'application/json', 'X-Widget-Chat-Token': state.token, 'X-Widget-Chat-Open': chatOpenHeaderValue(open),
});

// A synthetic id for the visitor's own message when /submit's response can't be shown as-is (an
// older API during a deploy, or any malformed reply): never a real server id (those are positive
// integers), so it can't collide, and it's dropped as soon as a real copy of the message arrives.
const PLACEHOLDER_VISITOR_ID = -1;

// Remembers the conversation in this browser, and when the visitor last looked at it.
function markSeen() {
  if (state.token) writeChatToken(chatStore, widgetId, state.token);
}

// After the form: the chat starts from the visitor's own message (and any instant replies). If
// the server's copy of the visitor's own message isn't usable, show what they typed locally
// anyway — landing in an empty chat with no acknowledgement of what they just sent would be worse.
function startChat(data, sentText = '') {
  const ownMessage = chatMessageFrom(data.message) || {
    id: PLACEHOLDER_VISITOR_ID,
    from: 'visitor',
    body: sentText,
    sentAt: new Date(),
    attachments: [],
    sender: null,
  };
  const replies = (Array.isArray(data.replies) ? data.replies : []).map(chatMessageFrom).filter(Boolean);
  // …/flow/start: the flow's rows and the chat before the visitor's message, oldest first (/submit has none).
  const earlier = (Array.isArray(data.earlier) ? data.earlier : []).map(chatMessageFrom).filter(Boolean);
  state.token = data.conversation_token;
  state.phase = 'chat';
  state.detailsForm = null;
  applyChatPresence(data);
  applyDetailsNeeded(data);
  state.messages = mergeMessages([], [...earlier, ownMessage, ...replies]);
  state.submittedId = ownMessage.id;
  // The server answered at once (the AI, or its fallback notice): no static auto-reply.
  state.autoReplyOff = replies.length > 0;
  state.lastActivity = Date.now();
  stick = true;
  markSeen();
  schedulePoll();
}

// The server no longer knows this conversation (older than 30 days, a newer form submission took
// over, or the widget was switched off): forget it and show the form, keeping any draft.
function conversationGone() {
  clearChatToken(chatStore, widgetId);
  clearTimeout(pollTimer);
  pollTimer = null;
  stopTyping();
  // Open in front of the visitor (Chris 11 Nov 2026): say so under the thread, with a button for a new chat. The
  // token is gone already, so nothing more is fetched or sent; closing or "Start a new one" gives the fresh form.
  const outcome = core.goneOutcome
    ? core.goneOutcome({ open: state.open, phase: state.phase, messageCount: state.messages.length })
    : 'fresh';
  if (outcome === 'ended') {
    Object.assign(state, {
      token: null, ended: true, chatSending: false, chatError: '', pending: null, confirmEnd: false, unread: false,
      flowSending: null, flowTicks: {}, flowDone: new Set(), flowForms: {},
    });
    render();
    focusId('c-new');
    return;
  }
  if (state.draft.trim()) state.values.message = state.draft.trim().slice(0, MESSAGE_MAX);
  state.files.forEach(releaseFile);
  Object.assign(state, {
    token: null, messages: [], submittedId: null, phase: 'form', draft: '', files: [], chatError: '', chatSending: false, detailsForm: null, unread: false,
    pending: null, provisional: false, autoReplyOff: false, confirmEnd: false, ended: false,
    flowSending: null, flowTicks: {}, flowDone: new Set(), flowForms: {}, chatAiOffline: false,
  });
  render();
}

// `quiet`: sent by the widget itself (files attached on the form), so the focus stays where it is.
async function sendChat(options) {
  const quiet = options?.quiet === true;
  if (state.chatSending || state.flowSending || state.provisional || state.phase !== 'chat') return;
  const problem = chatSendProblem(state.draft, state.files.length);
  if (problem) {
    state.chatError = problem;
    render();
    return;
  }
  // "yes" to "Want me to show more?": the next cards, here (no message, no AI call).
  if (!quiet && state.files.length === 0 && showMoreOnYes(state.messages, state.draft)) return;
  // Quiet sends are the intake form's files (its /submit counted) and an Ask us… opener (the tap: an 'open').
  if (!quiet) engaged('chat');

  const body = new FormData();
  const text = state.draft.trim();
  if (text) body.append('body', text);
  for (const item of state.files) body.append('files[]', item.file, item.file.name);
  // An Ask us… opener carries its product (E); taken once, so the visitor's own next message doesn't.
  const askFields = options?.ask && typeof core.askSendFields === 'function' ? core.askSendFields(options.ask) : {};
  for (const [k, v] of Object.entries(askFields)) body.append(k, String(v));

  // Shown at once: with the AI on, its reply is written inside this request (a few seconds).
  state.pending = { text, files: state.files };
  state.draft = '';
  state.files = [];
  state.chatSending = true;
  state.chatError = '';
  stick = true;
  render();
  startTyping();
  let sent = false;
  let incoming = [];
  try {
    const sentToken = state.token;
    const res = await fetch(messagesUrl(API, widgetId), { method: 'POST', headers: chatHeaders(true), body });
    if (state.token !== sentToken) return; // the visitor ended the chat meanwhile: nothing to show
    if (res.status === 404) {
      restorePending();
      conversationGone();
      return;
    }
    const json = await res.json().catch(() => null);
    if (res.status === 422) {
      state.chatError = firstServerError(json, 'Please check your message and try again.');
    } else if (res.status === 429) {
      state.chatError = "You're sending messages quickly. Please wait a moment and try again.";
    } else if (!res.ok || !json?.data?.message) {
      state.chatError = 'Something went wrong. Please try again.';
    } else {
      applyChatPresence(json.data);
      applyDetailsNeeded(json.data);
      incoming = [json.data.message, ...(Array.isArray(json.data.replies) ? json.data.replies : [])];
      state.messages = mergeMessages(state.messages, incoming.map(chatMessageFrom).filter(Boolean));
      state.pending.files.forEach(releaseFile);
      state.pending = null;
      state.lastActivity = Date.now();
      stick = true;
      markSeen();
      sent = true;
    }
  } catch {
    state.chatError = 'Could not reach the server. Check your connection and try again.';
  } finally {
    stopTyping();
    restorePending(); // nothing went out: the text and files go back into the typing box
    state.chatSending = false;
    if (state.phase === 'chat') {
      render();
      if (sent && (!quiet || usingKeyboard)) focusId('c-input');
      if (sent) focusNewFlowStep(incoming);
      schedulePoll();
    }
  }
}

// --- Context flows (Dec 2026) ------------------------------------------------------------------

// A chip tapped (or a checklist's Continue): POST /flow-answer with the chat token, like a send. The answer and
// the scripted (or AI) replies after it come back together; a poll may bring the same ids, and mergeMessages
// keeps one copy of each. 409: it's no longer the current question (answered in another tab, or the flow
// moved on), so it locks here and a check fetches whatever came after. A Visitor question's Continue posts no option
// ids; its answer has no message.
async function sendFlowAnswer(step, optionIds) {
  if (typeof core.flowAnswerUrl !== 'function') return;
  if (state.flowSending || state.chatSending || state.provisional || state.phase !== 'chat' || !state.token) return;
  engaged('chat');
  const key = core.flowStepKey(step);
  state.flowSending = { key, optionIds };
  state.chatError = '';
  stick = true;
  refreshChat();
  startTyping();
  let incoming = [];
  let conflict = false;
  try {
    const sentToken = state.token;
    const res = await fetch(core.flowAnswerUrl(API, widgetId),
      core.flowAnswerRequest(chatHeaders(true), { runId: step.runId, stepId: step.stepId, optionIds }));
    if (state.token !== sentToken) return; // the visitor ended the chat meanwhile
    if (res.status === 404) {
      state.flowSending = null;
      conversationGone();
      return;
    }
    const json = await res.json().catch(() => null);
    if (res.status === 409) {
      state.flowDone.add(key);
      conflict = true;
    } else if (res.status === 422) {
      state.chatError = firstServerError(json, 'Something went wrong. Please try again.');
    } else if (res.status === 429) {
      state.chatError = "You're sending messages quickly. Please wait a moment and try again.";
    } else if (!res.ok || (!json?.data?.message && step.type !== 'visitor_question')) {
      state.chatError = 'Something went wrong. Please try again.';
    } else {
      applyChatPresence(json.data);
      applyDetailsNeeded(json.data);
      // A Visitor question's Continue has no message of the visitor's (null): only the flow's next bubbles.
      incoming = [json.data.message, ...(Array.isArray(json.data.replies) ? json.data.replies : [])].filter(Boolean);
      state.messages = mergeMessages(state.messages, incoming.map(chatMessageFrom).filter(Boolean));
      delete state.flowTicks[key];
      if (step.type === 'visitor_question') state.flowDone.add(key); // its button goes at once
      state.lastActivity = Date.now();
      stick = true;
      markSeen();
    }
  } catch {
    state.chatError = 'Could not reach the server. Check your connection and try again.';
  } finally {
    stopTyping();
    state.flowSending = null;
    if (state.phase === 'chat') {
      render();
      if (!focusNewFlowStep(incoming) && usingKeyboard) focusId('c-input');
      schedulePoll(conflict);
    }
  }
}

// Send on a quote form in the live chat (2 Jan 2027): checked here first (errors under the fields, no request), then one
// /flow-answer, JSON or multipart with its files. 422: the server's errors under the fields; the rest as sendFlowAnswer.
async function sendFlowForm(step) {
  if (typeof core.flowAnswerUrl !== 'function' || !formHelpersReady()) return;
  if (state.flowSending || state.chatSending || state.provisional || state.phase !== 'chat' || !state.token) return;
  const key = core.flowStepKey(step);
  const form = state.flowForms[key];
  if (!form) return;
  form.errors = core.flowFormErrors(step.fields, form.values, form.files);
  if (Object.values(form.errors).some(Boolean)) {
    refreshChat();
    focusFirstFormError(step.stepId, step.fields, form.errors);
    return;
  }
  engaged('chat');
  state.flowSending = { key, optionIds: [] };
  state.chatError = '';
  stick = true;
  refreshChat();
  startTyping();
  let incoming = [];
  let conflict = false;
  let invalid = false;
  try {
    const sentToken = state.token;
    const res = await fetch(core.flowAnswerUrl(API, widgetId),
      core.flowFormRequest(chatHeaders(true), { runId: step.runId, stepId: step.stepId, fields: step.fields, values: form.values, files: form.files }));
    if (state.token !== sentToken) return; // the visitor ended the chat meanwhile
    if (res.status === 404) {
      state.flowSending = null;
      conversationGone();
      return;
    }
    const json = await res.json().catch(() => null);
    if (res.status === 409) {
      state.flowDone.add(key);
      conflict = true;
    } else if (res.status === 422) {
      form.errors = typeof core.flowFormServerErrors === 'function' ? core.flowFormServerErrors(json, step.fields) : {};
      if (!Object.values(form.errors).some(Boolean)) form.errors = { '': firstServerError(json, 'Something went wrong. Please try again.') };
      invalid = true;
    } else if (res.status === 429) {
      state.chatError = "You're sending messages quickly. Please wait a moment and try again.";
    } else if (!res.ok || !json?.data?.message) {
      state.chatError = 'Something went wrong. Please try again.';
    } else {
      applyChatPresence(json.data);
      applyDetailsNeeded(json.data);
      incoming = [json.data.message, ...(Array.isArray(json.data.replies) ? json.data.replies : [])].filter(Boolean);
      state.messages = mergeMessages(state.messages, incoming.map(chatMessageFrom).filter(Boolean));
      delete state.flowForms[key];
      state.lastActivity = Date.now();
      stick = true;
      markSeen();
    }
  } catch {
    state.chatError = 'Could not reach the server. Check your connection and try again.';
  } finally {
    stopTyping();
    state.flowSending = null;
    if (state.phase === 'chat') {
      render();
      if (invalid) focusFirstFormError(step.stepId, step.fields, form.errors);
      else if (!focusNewFlowStep(incoming) && usingKeyboard) focusId('c-input');
      schedulePoll(conflict);
    }
  }
}

// The first quote form control with an error takes the focus ('' = the whole form: its first field).
function focusFirstFormError(stepId, fields, errors) {
  const bad = (fields || []).find((f) => errors?.[f.id]) || (errors?.[''] ? (fields || [])[0] : null);
  if (!bad) return;
  const el = document.getElementById(`ff-${stepId}-${bad.id}`);
  el?.focus({ preventScroll: true });
  el?.scrollIntoView?.({ block: 'nearest' });
}

// A new question arrived in answer to the visitor (their form, a send, a tap): its first chip takes the focus.
// Only for messages in that response, never for history or a background check, and never away from a
// half-typed message. True when it moved the focus.
function focusNewFlowStep(incoming) {
  if (typeof core.activeFlowStep !== 'function' || !state.open || state.phase !== 'chat') return false;
  // A quote form (2 Jan 2027): the focus moves to its first field.
  const newest = [...state.messages].reverse().find((x) => x.flowStep);
  if (newest?.flowStep.type === 'text' && newest.flowStep.fields?.length && typeof core.flowFormView === 'function'
    && incoming.some((raw) => raw && raw.id === newest.id)) {
    if (document.activeElement?.id === 'c-input' && state.draft.trim() !== '') return false;
    const el = document.getElementById(`ff-${newest.flowStep.stepId}-${newest.flowStep.fields[0].id}`);
    if (!el) return false;
    el.focus({ preventScroll: true });
    return true;
  }
  const m = core.activeFlowStep(state.messages, state.flowDone);
  if (!m || !incoming.some((raw) => raw && raw.id === m.id)) return false;
  if (document.activeElement?.id === 'c-input' && state.draft.trim() !== '') return false;
  const group = [...document.querySelectorAll('[data-flow-step]')].find((el) => el.getAttribute('data-flow-step') === core.flowStepKey(m.flowStep));
  const first = group?.querySelector('button:not([disabled]), input:not([disabled])');
  if (!first) return false;
  first.focus({ preventScroll: true });
  return true;
}

// A send that didn't go out: its text and files go back into the typing box, before anything
// typed meanwhile.
function restorePending() {
  const p = state.pending;
  if (!p) return;
  state.pending = null;
  state.draft = [p.text, state.draft.trim()].filter(Boolean).join('\n');
  state.files = p.files.concat(state.files).slice(0, CHAT_MAX_FILES);
}

// "typing…" once a send takes longer than TYPING_DELAY_MS. For the form's first message the panel
// also turns into the chat right away (with that message) instead of waiting on "Sending…".
let typingTimer = null;

function startTyping() {
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    typingTimer = null;
    if (state.phase === 'form') {
      // An Ask us… form (or a pricing flow's chat form): its conversation stays until /submit answers.
      if (!state.sending || state.askConvo || flowChatNow()) return;
      state.phase = 'chat';
      state.provisional = true;
      state.typing = true;
      stick = true;
      render();
      return;
    }
    state.typing = true;
    stick = true;
    refreshChat();
  }, TYPING_DELAY_MS);
}

function stopTyping() {
  clearTimeout(typingTimer);
  typingTimer = null;
  state.typing = false;
}

// Checking for replies (spec §2): every 3 s open; every 15 s closed for up to 60 min after the
// last message; then nothing until the visitor opens the widget again. One timer at a time.
let pollTimer = null;
let pollFailures = 0;
let polling = false;

function schedulePoll(immediately = false) {
  clearTimeout(pollTimer);
  pollTimer = null;
  if (state.phase !== 'chat' || !state.token) return;
  if (immediately) {
    poll();
    return;
  }
  const base = nextPollDelay({ open: state.open, lastActivityAt: state.lastActivity, now: Date.now() });
  if (base === null) return; // an hour quiet with the panel closed: wait until the visitor opens it
  pollTimer = setTimeout(poll, backoffDelay(base, pollFailures));
}

async function poll() {
  // While a send is out, its response brings the new messages (and the AI's reply); sendChat reschedules.
  if (polling || state.chatSending || state.flowSending || state.phase !== 'chat' || !state.token) return;
  polling = true;
  try {
    for (;;) {
      const polledToken = state.token;
      const res = await fetch(messagesUrl(API, widgetId, lastMessageId(state.messages)), { headers: chatHeaders() });
      if (state.token !== polledToken) return; // ended meanwhile
      if (res.status === 404) {
        conversationGone();
        return;
      }
      if (!res.ok) {
        pollFailures += 1; // 429 or a server hiccup: back off and try again later
        return;
      }
      const json = await res.json();
      pollFailures = 0;
      const presence = applyChatPresence(json?.data);
      const details = applyDetailsNeeded(json?.data);
      const added = applyIncoming(json?.data?.messages, details);
      if ((presence || details) && !added) render(); // only the AI's dot (a new day, a hand-back) or the details form changed
      if (!added || json?.data?.has_more !== true) return;
    }
  } catch {
    pollFailures += 1;
  } finally {
    polling = false;
    schedulePoll();
  }
}

// Messages from a check: new team messages while the panel is closed light the unread dot. `redraw`: the whole panel
// changed too (the details form opened or closed), not only the log.
function applyIncoming(list, redraw = false) {
  const known = new Set(state.messages.map((m) => m.id));
  const fresh = (Array.isArray(list) ? list : []).map(chatMessageFrom).filter((m) => m && !known.has(m.id));
  if (!fresh.length) return false;
  // The visitor's own message finally came back from the server (see startChat): drop the local
  // placeholder so it isn't shown twice, and point the automatic reply at the real message instead.
  const realOwn = fresh.find((m) => m.from === 'visitor');
  if (realOwn && state.messages.some((m) => m.id === PLACEHOLDER_VISITOR_ID)) {
    state.messages = state.messages.filter((m) => m.id !== PLACEHOLDER_VISITOR_ID);
    if (state.submittedId === PLACEHOLDER_VISITOR_ID) state.submittedId = realOwn.id;
  }
  state.messages = mergeMessages(state.messages, fresh);
  state.lastActivity = Date.now();
  if (state.open) {
    markSeen();
    if (redraw) render();
    else refreshChat();
  } else {
    if (fresh.some((m) => m.from === 'team' && !m.event)) {
      // Genie has no launcher to carry the unread dot: a reply from the team opens the chat.
      if (launcherStyle() === 'genie') { openPanel({ auto: true }); return true; }
      state.unread = true;
    }
    render();
  }
  return true;
}

// A returning visitor goes straight back into their conversation (no form) when this browser
// still holds a token younger than 30 days and the server still knows it.
async function resumeChat() {
  const saved = readChatToken(chatStore, widgetId);
  if (!saved) return;
  state.token = saved.token;
  state.phase = 'chat';
  try {
    for (;;) {
      const res = await fetch(messagesUrl(API, widgetId, lastMessageId(state.messages)), { headers: chatHeaders() });
      if (res.status === 404) {
        clearChatToken(chatStore, widgetId);
        Object.assign(state, { token: null, phase: 'form', messages: [] });
        return;
      }
      if (!res.ok) break; // keep the chat: polling fills it in
      const json = await res.json();
      applyChatPresence(json?.data);
      applyDetailsNeeded(json?.data);
      const page = (Array.isArray(json?.data?.messages) ? json.data.messages : []).map(chatMessageFrom).filter(Boolean);
      state.messages = mergeMessages(state.messages, page);
      if (!page.length || json?.data?.has_more !== true) break;
    }
  } catch {
    // offline for now: polling retries once the panel is open
  }
  const newest = state.messages[state.messages.length - 1];
  state.lastActivity = newest?.sentAt ? newest.sentAt.getTime() : saved.updatedAt;
  state.unread = hasUnreadTeamMessage(state.messages, saved.updatedAt);
}

// --- The form --------------------------------------------------------------------------------

async function submit(ev) {
  ev.preventDefault();
  if (state.sending) return;

  const v = state.values;
  const all = fields();
  const shown = fieldsForMethod(all, state.contactMethod);
  // With the country-code picker the mobile box holds the number after the code (checked and sent as E.164).
  const phone = { mobileCode: state.mobileCode || undefined };
  const errors = validateValues(shown, v, phone);
  state.errors = errors;
  if (Object.keys(errors).length) {
    render();
    focusFirstError();
    return;
  }
  engaged('chat'); // the form sent: the visitor's first message (or their details)
  if (chatDetailsFormNow()) {
    await submitChatDetails(all, v, phone);
    return;
  }

  state.sending = true;
  // If /submit takes more than a moment (with the AI on, its first reply is written inside it),
  // the panel becomes the chat with this message and a "typing…" bubble (startTyping).
  state.visitorName = v.name.trim();
  // Only a message box the visitor can see counts: an Ask after answers form has none, and an old draft typed in the
  // normal form must never show as sent. A page flow sent without a message shows what the server writes for it.
  const flowSession = activeSession();
  const flowPath = flowSession ? state.hostPath : null;
  // A walk's quote form files (2 Jan 2027): sent on the replayed answer once /submit has made the conversation.
  const formFiles = flowSession?.formFiles || [];
  // The Ask us… form inside the thread (Chris, 12 Dec 2026): /submit carries the product, the intent and the turns.
  const askConvo = askNow();
  const askForm = askConvo?.form || null;
  // Only for pricing (Chris, 28 Dec 2026): the chat's form carries ask_intent + ask_turns with the flow's answers.
  const flowChat = askForm ? null : flowChatNow();
  const flowForm = flowChat?.form || null;
  const flowAsked = flowForm ? activeSession().messages : []; // the flow's questions and answers shown above the chat
  const typed = shown.some((f) => f.key === 'message') ? v.message.trim() : '';
  const startedText = flowSession?.ask && typeof core.askFlowStartedText === 'function' ? core.askFlowStartedText(flowSession.ask.name) : '';
  const shownText = typed || startedText || (flowPath !== null && typeof core.pageFlowStartedText === 'function' ? core.pageFlowStartedText(flowPath) : '');
  state.pending = { text: shownText, files: [] };
  render();
  startTyping();
  let focusTarget = null; // 'errors' | 'send' | 'chat'
  try {
    const res = await fetch(`${API}/widgets/${encodeURIComponent(widgetId)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        ...submissionValues(all, v, state.contactMethod, phone),
        host_origin: HOST_PAGE,
        ...pageFlowFields(),
        ...(flowForm ? core.flowAskSubmitFields({ intent: flowForm.intent, turns: flowChat.turns }) : {}),
        ...(askForm ? core.askIntentSubmitFields({
          productId: askConvo.product.id, surface: askConvo.surface, intent: askForm.intent, turns: askConvo.turns,
        }) : {}),
        ...(!askForm && state.ask && typeof core.askSubmitFields === 'function'
          ? core.askSubmitFields(state.ask, { hasMessage: shown.some((f) => f.key === 'message'), message: v.message })
          : {}),
      }),
    });

    if (res.status === 404) {
      tell('hide'); // widget was paused or removed
    } else if (res.status === 422) {
      const body = (await res.json().catch(() => null)) || {};
      state.errors = Object.fromEntries(
        Object.entries(body.errors || {}).map(([k, msgs]) => [k, Array.isArray(msgs) ? msgs[0] : String(msgs)]),
      );
      if (!shown.some((f) => state.errors[f.key])) {
        state.errors = { form: 'Please check your details and try again.' };
      }
      focusTarget = 'errors';
    } else if (res.status === 429) {
      state.errors = { form: 'Too many attempts. Please wait a minute and try again.' };
      focusTarget = 'send';
    } else if (!res.ok) {
      state.errors = { form: 'Something went wrong. Please try again.' };
      focusTarget = 'send';
    } else {
      const body = (await res.json().catch(() => null)) || {};
      if (!body.data?.conversation_token) {
        state.errors = { form: 'Something went wrong. Please try again.' };
        focusTarget = 'send';
      } else {
        state.errors = {};
        state.visitorName = v.name.trim();
        const sentText = shownText;
        state.values.message = '';
        state.flowSession = null; // sent: the server's flow carries on in the chat
        state.pageCalloutId = null;
        startChat(body.data, sentText);
        // Ask us…: the form folds away and this is the normal chat now, the conversation so far above the form's message
        // and the server's confirmation (the server saved the same turns; a reload shows its copies).
        if (askForm && state.askConvo === askConvo) {
          // A hand-over's question shows once, as the form's message, in its place: the turns before it here; the AI's
          // hand-over after it came back in `replies` (the server saves them in that order too).
          const shownTurns = typeof core.askSplitAtRepeatedQuestion === 'function' ? core.askSplitAtRepeatedQuestion(askConvo.turns, sentText).before : askConvo.turns;
          state.messages = mergeMessages(shownTurns.map(askMessage), state.messages);
          state.askConvo = null;
        }
        // A pricing flow's chat form: the same (its turns above the form's message, the confirmation in `replies`). The
        // server saved the flow's replayed questions and answers before the turns too, so `replies` doesn't carry them:
        // the ones shown here stay on top, in order (ids below the turns'; a reload shows the server's copies).
        if (flowForm) {
          const shownTurns = typeof core.askSplitAtRepeatedQuestion === 'function' ? core.askSplitAtRepeatedQuestion(flowChat.turns, sentText).before : flowChat.turns;
          const asked = flowAsked.map((m, i) => ({ ...m, id: FLOW_SHOWN_ID_BASE + i }));
          state.messages = mergeMessages([...asked, ...shownTurns.map(askMessage)], state.messages);
        }
        focusTarget = 'chat';
      }
    }
  } catch {
    state.errors = { form: 'Could not reach the server. Check your connection and try again.' };
    focusTarget = 'send';
  } finally {
    stopTyping();
    state.pending = null;
    if (state.provisional) {
      state.provisional = false;
      if (!state.token) state.phase = 'form'; // it didn't go through: back to the form, with its errors
    }
    state.sending = false;
    render();
    if (focusTarget === 'errors') focusFirstError();
    else if (focusTarget === 'send') focusId('f-send');
    else if (focusTarget === 'chat' && usingKeyboard) focusId('c-input');
    if (focusTarget === 'chat' && state.messages.some((m) => m.flowStep)) focusNewFlowStep(state.messages);
    if (focusTarget === 'chat') {
      sendIntakeFiles();
      sendHeldOpener();
      sendFlowFormFiles(formFiles);
    }
  }
}

// The details form in a no-form conversation's chat (details_needed): POST …/chat/details onto the same lead. 422 shows
// the field errors as the main form's; 200 folds the form away and shows the server's confirmation.
async function submitChatDetails(all, v, phone) {
  const sentToken = state.token;
  state.sending = true;
  render();
  let focusTarget = 'send'; // 'errors' | 'send' | 'chat'
  try {
    const res = await fetch(core.chatDetailsUrl(API, widgetId), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(core.chatDetailsBody({ token: sentToken, fields: submissionValues(all, v, state.contactMethod, phone) })),
    });
    if (state.token !== sentToken) return; // ended meanwhile
    const body = (await res.json().catch(() => null)) || {};
    if (res.status === 404) {
      state.sending = false;
      conversationGone();
      return;
    }
    if (res.status === 422) {
      state.errors = Object.fromEntries(
        Object.entries(body.errors || {}).map(([k, msgs]) => [k, Array.isArray(msgs) ? msgs[0] : String(msgs)]),
      );
      if (!all.some((f) => state.errors[f.key])) state.errors = { form: 'Please check your details and try again.' };
      focusTarget = 'errors';
    } else if (res.status === 429) {
      state.errors = { form: 'Too many attempts. Please wait a minute and try again.' };
    } else if (!res.ok || !body.data) {
      state.errors = { form: 'Something went wrong. Please try again.' };
    } else {
      state.errors = {};
      state.detailsForm = null;
      if (v.name.trim()) state.visitorName = v.name.trim();
      // Their "Left their details" line, then the hand-over form's confirmation (replies); none when nothing new was saved.
      const incoming = [body.data.message, ...(Array.isArray(body.data.replies) ? body.data.replies : [])].map(chatMessageFrom).filter(Boolean);
      if (incoming.length) state.messages = mergeMessages(state.messages, incoming);
      state.lastActivity = Date.now();
      stick = true;
      markSeen();
      focusTarget = 'chat';
    }
  } catch {
    state.errors = { form: 'Could not reach the server. Check your connection and try again.' };
  } finally {
    state.sending = false;
  }
  if (state.phase !== 'chat') return;
  render();
  if (focusTarget === 'errors') focusFirstError();
  else if (focusTarget === 'send') focusId('f-send');
  else if (usingKeyboard) focusId('c-input');
  schedulePoll();
}

// --- Ask us… on product cards (Chris, 9 Dec 2026; plan decision 7) ---------------------------------------------------
// The loader posts { type: 'ask', product: { id, name }, surface } when a product card's button is tapped; a link's
// ?ask=<itemId> does the same once the widget starts. Nothing happens unless the live config has `ask` (Storefront
// ready and the merchant turned it on). Asks that arrive before the config are held until it loads.
const askWaiting = [];
let askConfigLoaded = false;

let askHistory = [];

window.addEventListener('message', (event) => {
  // Only the page the widget was loaded on (its loader), never another frame posting into it.
  if (!ASK_READY || event.source !== window.parent || !HOST_PAGE || event.origin !== HOST_PAGE) return;
  const msg = event.data;
  if (!msg || msg.source !== 'stasht-widget-host' || msg.id !== widgetId || msg.type !== 'ask') return;
  const product = core.askProductFrom(msg.product);
  if (!product) return;
  // The same product again within 3 s is a repeat; at most 5 asks a minute.
  if (typeof core.askThrottle === 'function') {
    const t = core.askThrottle(askHistory, product.id);
    askHistory = t.history;
    if (!t.allow) return;
  }
  // The page's name is never used: the server's lookup names it (and says it can be asked about).
  queueAsk({ product: { id: product.id, name: '' }, surface: core.askSurfaceFrom(msg.surface) || PAGE_SURFACE || 'site' });
});

function queueAsk(item) {
  if (!askConfigLoaded) {
    askWaiting.push(item);
    if (askWaiting.length > 5) askWaiting.shift();
    return;
  }
  runAsk(item);
}

// The config has loaded (init): hold or drop what came before it.
function releaseAsks() {
  askConfigLoaded = true;
  const waiting = askWaiting.splice(0);
  if (PAGE_ASK) waiting.unshift({ product: PAGE_ASK, surface: PAGE_ASK_SURFACE });
  waiting.forEach(runAsk);
}

let askChain = Promise.resolve();
// One at a time, in order: a second product waits for the first exchange to go out.
function runAsk(item) {
  askChain = askChain.then(() => performAsk(item)).catch(() => {});
}

async function performAsk({ product, surface }) {
  if (!state.config || typeof core.askConfigFrom !== 'function' || !core.askConfigFrom(state.config)) return;
  // Always the server's lookup: its name, and whether it can be asked about at all (404: unknown, retired, or not
  // a browsable website import).
  let name = '';
  let cards = []; // the product's card and its family's variants, chosen first (askCardsFrom)
  try {
    const res = await fetch(core.askProductUrl(API, widgetId, product.id), { headers: { Accept: 'application/json' } });
    const body = res.ok ? await res.json().catch(() => null) : null;
    name = core.askProductNameFrom(body);
    if (ASK_CONVO_READY) cards = core.askCardsFrom(body);
  } catch { name = ''; }
  const opener = core.askOpener(name);
  // Unknown product on a page the widget doesn't show on: nothing at all. Elsewhere it just opens (no opener).
  if (!opener && !hostShown) return;
  // A tap shows the widget on any page (it was asked for), and starts it if this page hadn't.
  if (!hostShown) {
    hostShown = true;
    lastReport = '';
  }
  await start();
  if (opener) sendAskEvent('tap', surface, [product.id]);
  // A form on its way to /submit (or a chat message going out) decides first: then this tap knows whether a
  // conversation is running.
  for (let i = 0; i < 60 && (state.sending || state.provisional); i++) {
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }

  // A page flow's pop-up waiting on this page is dismissed (this visit only), and its form gives way to the normal one.
  clearTimeout(pageCalloutTimer);
  pageCalloutTimer = null;
  if (state.pageCalloutId !== null) dismissedFlows.add(state.pageCalloutId);
  state.pageCalloutId = null;
  // Ask us again on the SAME product while its Ask us flow is still waiting (closed, then reopened: genie has no
  // launcher, so this is the normal way back): just open it, answers and typed text kept. Another product restarts.
  if (state.phase === 'form' && !state.token && state.flowSession?.ask
    && String(state.flowSession.ask.productId) === String(product.id) && typeof core.askFlowFor === 'function') {
    const same = core.askFlowFor(state.hostPath, state.config);
    if (same && same.id === state.flowSession.flow.id) {
      if (!state.open) openPanel();
      scrollPanelToEnd();
      return;
    }
  }
  if (state.phase === 'form' && !state.token && state.flowSession) {
    if (!state.flowSession.ask) dismissedFlows.add(state.flowSession.flow.id);
    state.flowSession = null;
    state.errors = {};
  }

  if (state.phase === 'chat' && (state.ended || chatExpired())) forgetChat();
  const action = core.askAction({ opener, phase: state.phase, token: state.token, ended: state.ended });
  if (action === 'open') {
    if (!state.open) openPanel();
    return;
  }
  const ask = { productId: product.id, surface, opener };
  if (action === 'chat') {
    if (!state.open) openPanel();
    await sendOpener(opener, ask);
    return;
  }
  // An Ask us flow for this page (Chris, 29 Dec 2026, "From: Ask us button"): it runs instead of Ask us…'s own
  // conversation, with the tapped product. None (or a cached older widget-core.js): the conversation below, as before.
  const askFlow = typeof core.askFlowFor === 'function' && typeof core.pageFlowWalk === 'function'
    ? core.askFlowFor(state.hostPath, state.config) : null;
  if (askFlow) {
    state.ask = null;
    state.askOpener = '';
    state.askConvo = null;
    // cards: the product and its family variants, for the flow's Product card step (2 Jan 2027).
    startAskSession(askFlow, { productId: product.id, name, surface, opener, cards });
    return;
  }
  // No conversation running (Chris, 12 Dec 2026): the conversation opens, not the form; the form comes only for a quote
  // or a hand-over. A cached older widget-core.js: the form with the opener, below.
  if (ASK_CONVO_READY) {
    state.ask = null;
    state.askOpener = '';
    askStart({ productId: product.id, name, surface, cards });
    return;
  }
  // No conversation yet: the intake form with the opener written in (editable), the focus on its first field. A form
  // without a message box sends the opener as the first chat message after /submit (sendHeldOpener). A message the
  // visitor typed themselves is kept as it is, and nothing is attributed to the product.
  const hasMessage = fields().some((f) => f.key === 'message');
  const typed = state.values.message.trim();
  if (hasMessage && typed && typed !== state.ask?.opener) {
    state.ask = null;
    state.askOpener = '';
  } else if (hasMessage) {
    state.ask = ask;
    state.values.message = opener.slice(0, MESSAGE_MAX);
    state.askOpener = '';
    if (state.errors.message) clearFieldError('message');
  } else {
    state.ask = ask;
    state.askOpener = opener;
  }
  if (state.open) render();
  else openPanel();
  focusId(firstFieldId());
  revealInForm(document.getElementById(firstFieldId()));
}

// The opener into a running chat as the visitor's message (the assistant answers it). The visitor's half-typed draft
// and files stay in the typing box. While another message is on its way, it waits its turn.
async function sendOpener(opener, ask) {
  for (let i = 0; i < 60 && (state.chatSending || state.flowSending || state.provisional); i++) {
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }
  if (state.phase !== 'chat' || !state.token) return;
  const keepDraft = state.draft;
  const keepFiles = state.files;
  state.draft = opener.slice(0, CHAT_MESSAGE_MAX);
  state.files = [];
  const sending = sendChat({ quiet: true, ask });
  if (state.draft === '') state.draft = keepDraft; // sendChat took the opener: the visitor's draft comes back
  if (state.files.length === 0) state.files = keepFiles;
  render();
  await sending;
}

// After /submit made the conversation: the opener held for a form with no message box goes out as the first message.
function sendHeldOpener() {
  const opener = state.askOpener;
  const ask = state.ask;
  state.askOpener = '';
  state.ask = null; // /submit carried the product: the lead has it
  if (opener && ask && state.phase === 'chat' && state.token) sendOpener(opener, ask);
}

// --- Website button or link flows (Chris, 31 Dec 2026, Paneless Glass: "Get a Quote") ------------------------------
// The loader catches a click on a link ending #stasht-<handle> (or any element with data-stasht-flow="<handle>"), or a
// page opened with that hash, and posts { type: 'flow', handle }. That link flow (config.link_flows) starts at once, on
// any page and with the launcher hidden too, and runs as a page flow does (its steps, ask_details, AI step, hand-off):
// /submit carries its flow_id. An unknown handle does nothing. Clicks before the config are held until it loads, and the
// loader is told the handles (tellLinkFlows) so every other link on the page works as usual.
const linkFlowWaiting = [];
let linkFlowsLoaded = false;

window.addEventListener('message', (event) => {
  // Only the page the widget was loaded on (its loader), never another frame posting into it.
  if (event.source !== window.parent || !HOST_PAGE || event.origin !== HOST_PAGE) return;
  const msg = event.data;
  if (!msg || msg.source !== 'stasht-widget-host' || msg.id !== widgetId || msg.type !== 'flow') return;
  const handle = typeof core.flowHandleFrom === 'function' ? core.flowHandleFrom(msg.handle) : null;
  if (!handle) return;
  if (!linkFlowsLoaded) {
    if (!linkFlowWaiting.includes(handle)) linkFlowWaiting.push(handle);
    if (linkFlowWaiting.length > 5) linkFlowWaiting.shift();
    return;
  }
  runLinkFlow(handle);
});

// The config has loaded (init): tell the loader the handles, then run the clicks that came before it.
function releaseLinkFlows() {
  linkFlowsLoaded = true;
  tellLinkFlows();
  linkFlowWaiting.splice(0).forEach(runLinkFlow);
}

function tellLinkFlows() {
  if (typeof core.linkFlowHandles === 'function' && state.config) tell('link-flows', { handles: core.linkFlowHandles(state.config) });
}

// One at a time, in the same queue as Ask us… taps.
function runLinkFlow(handle) {
  askChain = askChain.then(() => performLinkFlow(handle)).catch(() => {});
}

async function performLinkFlow(handle) {
  const flow = state.config && typeof core.linkFlowFor === 'function' && typeof core.pageFlowWalk === 'function'
    ? core.linkFlowFor(handle, state.config) : null;
  if (!flow) return;
  // A click shows the widget on any page (it was asked for), and starts it if this page hadn't.
  if (!hostShown) {
    hostShown = true;
    lastReport = '';
  }
  await start();
  // A form on its way to /submit (or a chat message going out) decides first.
  for (let i = 0; i < 60 && (state.sending || state.provisional); i++) {
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }
  if (state.phase === 'chat' && (state.ended || chatExpired())) forgetChat();
  // A conversation already running wins (as a page flow's pop-up never interrupts one): the button opens it.
  if (state.phase === 'chat' || state.token) {
    if (!state.open) openPanel();
    return;
  }
  // The same flow still waiting (closed, then the button again): just open it, answers and typed text kept.
  const s = state.flowSession;
  if (s?.link && s.flow.id === flow.id) {
    if (!state.open) openPanel();
    scrollPanelToEnd();
    return;
  }
  // A page flow's pop-up waiting on this page gives way, for this visit, as on an Ask us… tap.
  clearTimeout(pageCalloutTimer);
  pageCalloutTimer = null;
  if (state.pageCalloutId !== null) dismissedFlows.add(state.pageCalloutId);
  state.pageCalloutId = null;
  if (s && !s.ask && !s.link) dismissedFlows.add(s.flow.id);
  state.flowSession = null;
  state.errors = {};
  state.ask = null;
  state.askOpener = '';
  state.askConvo = null;
  startLinkSession(flow);
}

// As openForPageFlow(): Ask first opens on the form (the flow's first question above it), the walk-first modes on the
// questions.
function startLinkSession(flow) {
  state.flowSession = { flow, answers: [], messages: [], waitingId: null, details: false, ticks: [], text: '', nextId: -1000, link: { handle: flow.handle } };
  const walkFirst = asksLater(flow);
  if (walkFirst) advanceSession(flow.steps[0].id);
  stick = true;
  if (state.open) render();
  else openPanel();
  scrollPanelToEnd();
  if (!walkFirst) focusId(firstFieldId());
}

// --- Ask us… as a conversation (Chris, 12 Dec 2026: "Front Desk — conversation flow update"; the demo's askAbout,
// askIntent, generalPath, quotePath, repPath, answerGeneral, collectDetails) --------------------------------------------
// The visitor's opener, then "What are you inquiring about?" with General question / Quotation as pills inside that AI
// message. General question: the chosen product's card(s) and free chat, each message answered by …/ask/reply or handed
// over. Quotation or a hand-over: the intake form inside the thread. Nothing is sent to the team before that form's
// /submit (which carries ask_intent and the turns); then this becomes the normal chat. Not stored: a reload starts fresh.

// A tap with no chat running. A tap while one of these is under way carries on in the same thread, as in the demo (an
// open form folds away; its typed details stay in the fields for when it opens again).
function askStart({ productId, name, surface, cards }) {
  let c = state.askConvo;
  if (!c) {
    c = { product: null, surface, cards: [], turns: [], nextId: -100000, form: null, replying: false, typing: false, error: '', gen: 0 };
    state.askConvo = c;
  }
  c.gen += 1; // the earlier tap's pending steps stand down
  c.product = { id: productId, name };
  c.surface = surface;
  c.cards = cards;
  c.form = null;
  c.error = '';
  for (const t of c.turns) if (t.choice && !t.choice.chosen) t.choice.locked = true; // an earlier question left unanswered
  askPush(c, 'visitor', core.askOpener(name));
  stick = true;
  if (state.open) render();
  else openPanel();
  askLater(c, core.ASK_OPEN_DELAY_MS, () => {
    const turn = askPush(c, 'ai', core.ASK_INTENT_QUESTION);
    turn.choice = { name: `ask-intent-${-turn.id}`, chosen: null, locked: false };
    render();
    if (usingKeyboard) focusId(`${turn.choice.name}-${core.ASK_INTENTS[0].id}`);
  });
}

// A turn in the thread, shown as the chat's own bubbles (askMessage). Negative ids: never a server id, and they sort
// before the conversation's real messages once /submit has made it.
function askPush(c, from, body, extra = {}) {
  const turn = { id: c.nextId++, from, body, sentAt: new Date(), ...extra };
  c.turns.push(turn);
  return turn;
}

// After `ms`, unless the conversation was cleared or a newer tap took over meanwhile.
function askLater(c, ms, fn) {
  const gen = c.gen;
  setTimeout(() => { if (state.askConvo === c && c.gen === gen) fn(); }, ms);
}

// A turn as a chat message for messageRow (it keeps the turn for its pills and cards).
function askMessage(t) {
  // With the AI off (Chris 17 Dec 2026: "Even with Chip off. He is still active on Ask Us?") the scripted turns are the
  // business's: no AI notice, no agent picture, no AI tag; signed with the business name (messageRow's unsigned).
  const team = t.from === 'ai';
  const ai = team && !(state.config && aiOff());
  // A pricing flow's AI answers carry the products …/flow/reply found (productsFrom shapes); Ask us… turns have none.
  return {
    id: t.id, from: team ? 'team' : 'visitor', body: t.body, sentAt: t.sentAt, attachments: [], sender: null, isAi: ai,
    autoReply: false, campaign: null, products: team && Array.isArray(t.products) ? t.products : [], event: null, askTurn: t,
  };
}

// The pills inside the AI's question (widget-core inThreadChoice). Choosing acts at once: both lock, the choice is
// echoed as the visitor's message, and its branch runs ASK_STEP_DELAY_MS later.
function askChoiceView(turn) {
  const ch = turn.choice;
  return core.inThreadChoice(h, {
    name: ch.name, legend: core.ASK_INTENT_LEGEND, options: core.ASK_INTENTS, chosen: ch.chosen,
    disabled: ch.locked || !askNow(), onChange: (id) => askChooseIntent(turn, id),
  });
}

function askChooseIntent(turn, intentId) {
  const c = askNow();
  if (!c || turn.choice.chosen || turn.choice.locked) return;
  const intent = core.ASK_INTENTS.find((i) => i.id === intentId);
  if (!intent) return;
  engaged('chat');
  turn.choice.chosen = intent.id;
  askPush(c, 'visitor', intent.label);
  stick = true;
  render();
  askLater(c, core.ASK_STEP_DELAY_MS, () => (intent.id === 'quote' ? askQuote(c) : askGeneral(c)));
}

// General question: the chosen product's card (its variants too, chosen first, and how many forms) and the open question.
function askGeneral(c) {
  askPush(c, 'ai', core.askGeneralText(c.product.name, c.cards.length), { cards: c.cards, surface: c.surface });
  if (c.cards.length) state.tall = true;
  stick = true;
  render();
  focusId('c-input');
}

// Quotation: the quote lead-in, then the form inside the thread.
function askQuote(c) {
  askPush(c, 'ai', core.ASK_QUOTE_LEAD);
  askOpenForm(c, core.askFormFor('quote', { name: c.product.name }));
}

// The existing intake form, inside the thread between it and the composer (which hides): the message pre-filled, its
// placeholder and the button the kind's, the focus on Name.
function askOpenForm(c, form) {
  c.form = form;
  state.values.message = form.prefill;
  state.errors = {};
  stick = true;
  render();
  focusId(fields().some((f) => f.key === 'name') ? 'f-name' : firstFieldId());
}

// A card in the thread chooses that product: later answers, a hand-over and a quote are about it.
function askChooseCard(c, card) {
  c.product = { id: card.id, name: card.title };
  c.form = null; // a form open for the earlier product folds away
  askPush(c, 'visitor', core.askChoiceEcho(card.title));
  stick = true;
  render();
  askLater(c, core.ASK_STEP_DELAY_MS, () => {
    askPush(c, 'ai', core.askChoiceReply(card.title));
    render();
    focusId('c-input');
  });
}

// A typed message: answered about the chosen product, or handed to a representative (the form, the question pre-filled).
async function askSend() {
  const c = askNow();
  if (!c || c.replying || c.form) return;
  const text = state.draft.trim();
  const problem = chatSendProblem(text, 0);
  if (problem) {
    c.error = problem;
    render();
    return;
  }
  engaged('chat');
  state.draft = '';
  const turn = askPush(c, 'visitor', text);
  const gen = c.gen;
  c.replying = true;
  c.error = '';
  stick = true;
  render();
  const typingTimer = setTimeout(() => {
    if (state.askConvo !== c || !c.replying) return;
    c.typing = true;
    render();
  }, TYPING_DELAY_MS);
  let status = 0;
  let json = null;
  try {
    const body = core.askReplyBody({ productId: c.product.id, turns: c.turns, hostOrigin: HOST_PAGE });
    if (body) {
      const res = await fetch(core.askReplyUrl(API, widgetId), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body),
      });
      status = res.status;
      json = await res.json().catch(() => null);
    }
  } catch { status = 0; /* offline: a person, as for any reply it can't give */ }
  clearTimeout(typingTimer);
  if (state.askConvo !== c) return; // cleared meanwhile (kiosk reset, end)
  c.replying = false;
  c.typing = false;
  const outcome = core.askReplyOutcome(status, json);
  if (outcome.kind === 'busy') {
    // Too many messages: it goes back into the typing box, before anything typed meanwhile.
    c.turns = c.turns.filter((t) => t !== turn);
    state.draft = [text, state.draft.trim()].filter(Boolean).join('\n');
    c.error = "You're sending messages quickly. Please wait a moment and try again.";
    render();
    return;
  }
  if (outcome.kind === 'answer') {
    askPush(c, 'ai', outcome.reply);
    stick = true;
    render();
    return;
  }
  if (c.gen !== gen) { render(); return; } // a newer tap's question is up now: no form for this one
  askPush(c, 'ai', core.askHandoverText(outcome.teamClosed));
  askOpenForm(c, core.askFormFor('rep', { name: c.product.name, question: text }));
}

// The conversation so far (the chat's own bubbles, the AI notice before the assistant's first reply), then the form
// when one is open, else the typing box.
function askBody(c) {
  const msgs = c.turns.map(askMessage);
  const notices = aiNoticeBefore(msgs);
  const rows = [];
  for (const m of msgs) {
    if (notices.has(m.id)) rows.push(aiNoticeRow());
    rows.push(messageRow(m));
  }
  if (c.typing) rows.push(typingRow());
  const cls = ['thread', 'log', c.form ? 'withform' : state.tall && 'tall'].filter(Boolean).join(' ');
  return [
    h('div', { id: 'c-log', class: cls, 'aria-live': 'polite', onscroll: onLogScroll }, rows),
    c.form ? h('div', { class: 'scroll askform' }, form()) : askComposer(c),
  ];
}

// The typing box (the chat's, without the paperclip: files go with the form, once there is a conversation). `onSend`:
// askSend, or flowChatSend for a pricing flow's chat.
function askComposer(c, onSend = askSend) {
  const canSend = () => !c.replying && chatSendProblem(state.draft, 0) === null;
  const send = h('button', { id: 'c-send', class: 'sendbtn', type: 'button', 'aria-label': 'Send message', disabled: !canSend(), onclick: onSend }, sendIcon());
  return h('div', { class: 'composer' },
    h('div', { class: 'bar' },
      h('label', { class: 'sr', for: 'c-input' }, 'Type a message'),
      h('textarea', {
        id: 'c-input', rows: 1, maxlength: CHAT_MESSAGE_MAX, placeholder: 'Type a message…',
        oninput: (ev) => {
          state.draft = ev.target.value;
          growInput();
          send.disabled = !canSend();
          if (c.error) {
            c.error = '';
            document.querySelector('.composer .err')?.remove();
            reportSize();
          }
        },
        onkeydown: (ev) => {
          if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
            ev.preventDefault();
            onSend();
          }
        },
      }, state.draft),
      send),
    c.error && h('div', { class: 'err', role: 'alert' }, c.error));
}

// The cards under General question: each a button choosing that product, with a small View link to its page when it has
// one (on the widget's own site the page replaces the visitor's and the chat opens again there, as for links).
function askCardList(cards, turn) {
  return h('div', { class: 'cards' },
    h('span', { class: 'cards-label' }, typeof core.PRODUCT_CARDS_LABEL === 'string' ? core.PRODUCT_CARDS_LABEL : 'From the stock list'),
    cards.map((p) => askCard(p, turn)));
}

function askCard(p, turn) {
  const spec = core.productSpecLine(p);
  const how = p.url ? linkTarget(p.url, HOST_PAGE) : null;
  return h('div', { class: 'pc pick' },
    h('button', {
      class: 'pc-choose', type: 'button', disabled: state.ended, onclick: () => askPickCard(p, turn),
      // A flow's Product card: which card is the product now.
      ...(turn?.flowProduct ? { 'aria-pressed': String(String(turn.chosenId) === String(p.id)) } : {}),
    },
      productThumb(p.image),
      h('span', { class: 'pc-main' }, h('span', { class: 'pc-name' }, p.title), spec && h('span', { class: 'pc-spec' }, spec)),
      p.price && h('span', { class: 'pc-price' }, p.price)),
    how && h('a', {
      class: 'pc-view', href: p.url, ...how, 'aria-label': `${core.ASK_CARD_VIEW} ${p.title}`,
      onclick: how.target === '_top' ? rememberReopen : undefined,
    }, core.ASK_CARD_VIEW));
}

// Before the form went out: choose the product here. In the chat it became (the cards stay in its thread): the same as an
// Ask us… tap with a chat running, the opener goes into the chat with that product.
function askPickCard(p, turn) {
  engaged('chat');
  // An Ask us flow's Product card (2 Jan 2027), before the conversation exists: the tapped card is the product now (its
  // AI answers and /submit are about it).
  const fs = state.flowSession;
  if (turn?.flowProduct && fs?.ask && state.phase === 'form' && !state.token) {
    fs.ask = { ...fs.ask, productId: p.id, name: p.title };
    turn.chosenId = p.id;
    render();
    return;
  }
  const c = askNow();
  if (c) {
    askChooseCard(c, p);
    return;
  }
  if (state.phase !== 'chat' || !state.token || state.ended) return;
  const opener = core.askOpener(p.title);
  if (opener) sendOpener(opener, { productId: p.id, surface: turn?.surface || 'site', opener });
}

// G: card views and taps (best effort, never in the way).
function sendAskEvent(event, surface, ids) {
  if (typeof core.askEventBody !== 'function') return;
  const body = core.askEventBody(event, surface, ids);
  if (!body) return;
  fetch(core.askEventsUrl(API, widgetId), {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => { /* offline: not counted */ });
}

// A quote form answered before the lead existed kept its files here (2 Jan 2027); now the conversation exists they go on
// the replayed answer (…/flow-files). Busy (503) or offline: tried again after 2 s, 5 s and 10 s; 409 = already sent.
// Anything else (or the tries used up): the files go into the typing box with the chat's error, to send as a message.
async function sendFlowFormFiles(queued) {
  if (!queued?.length || !formHelpersReady() || typeof core.flowFilesOutcome !== 'function' || !state.token) return;
  const token = state.token;
  for (const { stepId, items } of queued) {
    for (let attempt = 0; ; attempt += 1) {
      let status = 0;
      let json = null;
      try {
        const res = await fetch(core.flowFilesUrl(API, widgetId), core.flowFilesRequest(chatHeaders(true), { stepId, items }));
        status = res.status;
        json = await res.json().catch(() => null);
      } catch { status = 0; /* offline */ }
      if (state.token !== token) return; // the chat ended meanwhile
      const outcome = core.flowFilesOutcome(status, attempt);
      if (outcome === 'done') {
        const message = json?.data?.message ? chatMessageFrom(json.data.message) : null;
        if (message) {
          state.messages = mergeMessages(state.messages, [message]);
          refreshChat();
        }
        break;
      }
      if (outcome === 'failed') {
        const back = core.flowFilesBack(items, state.files.length);
        state.files = state.files.concat(back.map((file) => ({
          file, previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
        })));
        state.chatError = core.FLOW_FILES_FAILED;
        render();
        break;
      }
      await new Promise((done) => setTimeout(done, core.FLOW_FILES_RETRY_MS[attempt]));
    }
  }
}

// Files attached on the intake form (plan decision 6) go out as the visitor's first chat message, through the chat's
// own upload (sendChat), right after /submit made the conversation. If that fails, the chat's own error shows and the
// files wait in the typing box (restorePending); the lead exists either way.
function sendIntakeFiles() {
  const toSend = typeof core.intakeFilesToSend === 'function' ? core.intakeFilesToSend(state.intakeFiles, state.token) : null;
  if (!toSend) return;
  state.intakeFiles.slice(toSend.length).forEach(releaseFile);
  state.intakeFiles = [];
  state.intakeError = '';
  state.files = toSend.concat(state.files).slice(0, CHAT_MAX_FILES);
  sendChat({ quiet: true });
}

document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || !state.open) return;
  if (state.confirmEnd) {
    state.confirmEnd = false; // Escape on the question: back to the chat
    render();
    focusId('c-input');
    return;
  }
  askToClose();
});

async function init() {
  if (!/^w_[a-z0-9]{10}$/.test(widgetId)) return tell('hide');

  try {
    const url = configUrl(API, widgetId, HOST_PAGE);
    const load = () => fetch(url, { headers: { Accept: 'application/json' } });
    // widget-embed.html already asked for the config while this file downloaded (9 Dec 2026). Through `core`: a
    // cached older widget-core.js lacks the helper, and then the request starts here as before.
    const early = typeof core.earlyConfigResponse === 'function' ? core.earlyConfigResponse(window.__stashtWidgetConfig, url) : null;
    const res = early ? await early.catch(load) : await load();
    if (!res.ok) return tell('hide');
    const body = await res.json();
    if (!body || !body.data) return tell('hide');
    state.config = body.data;
  } catch {
    return tell('hide');
  }

  // Home page plus "Also show on these pages" (owner decision 2026-10-15), minus "Hide on these pages"
  // (Chris 11 Nov 2026): the loader passes the host page's path; anywhere else the loader hides the
  // frame. The frame is still hidden and zero-sized here, so nothing flashes. An API that predates
  // shown_paths sends none: home page only. Single-page sites: the loader reports each new path
  // (onHostPath), and the widget starts, hides or shows again to match. 'soft' keeps the frame for
  // that; an older loader ignores it and removes the frame, as before.
  window.addEventListener('message', onHostPath);
  // Asks held until the config came (Ask us…) run next, on a page the widget shows on or not: a tap shows it anyway.
  setTimeout(releaseAsks, 0);
  setTimeout(releaseLinkFlows, 0);
  hostShown = shownOnPath(params.get('path'));
  if (!hostShown) return tell('hide', { soft: true });
  await start();
}

// "Hide on these pages" is newer than this file's named imports: read through `core` (a cached older
// widget-core.js lacks it, and then only the home page / shown_paths rule applies, as before).
function shownOnPath(path) {
  if (PAGE_SURFACE) return true; // a Stasht page (a published campaign) asked for the widget
  return typeof core.widgetShownOn === 'function'
    ? core.widgetShownOn(path, state.config)
    : pathShown(path, state.config.shown_paths);
}

// The loader's report of a new host-page path (history.pushState / popstate on a single-page site).
function onHostPath(event) {
  if (event.source !== window.parent) return;
  const msg = event.data;
  if (!msg || msg.source !== 'stasht-widget-host' || msg.id !== widgetId || msg.type !== 'path') return;
  if (typeof msg.path !== 'string' || !state.config) return;
  state.hostPath = msg.path;
  const shown = shownOnPath(msg.path);
  if (shown === hostShown) {
    if (started) onPageFlowPath();
    return;
  }
  hostShown = shown;
  if (!shown) {
    tell('hide', { soft: true });
    if (started) onPageFlowPath();
  } else if (!started) {
    start();
  } else {
    onPageFlowPath();
    lastReport = '';
    reportSize();
  }
}

// The brand colours and panel size from the config (at start, and again when a fresh config changes them).
function applyTheme() {
  const style = document.documentElement.style;
  style.setProperty('--brand', safeColor(state.config.theme?.primary_color));
  style.setProperty('--brand-ink', contrastInk(state.config.theme?.primary_color));
  style.setProperty('--panel-w', `${panelWidth(Number(params.get('vw')))}px`);
  style.setProperty('--panel-max-h', `${panelMaxHeight(Number(params.get('vh')))}px`);
  // Every derived colour from the brand colour (Chris's token table), and the brand as text on white (darkened when a
  // pale brand would not read). A cached older widget-core.js lacks brandTokens: the page's color-mix() fallbacks then.
  if (typeof core.brandTokens === 'function') {
    const t = core.brandTokens(state.config.theme?.primary_color);
    for (const [name, value] of [['--tint-8', t.tint8], ['--tint-12', t.tint12], ['--tint-13', t.tint13], ['--tint-22', t.tint22],
      ['--tint-24', t.tint24], ['--ring', t.ring], ['--head-sub', t.headSub], ['--brand-text', t.text]]) {
      if (value) style.setProperty(name, value);
    }
  }
}

// A fresh config (Chris, 11 Dec 2026: flow edits only showed after a reload): fetched again when the chat opens and when
// the tab comes back into view, at most every CONFIG_REFRESH_MIN_MS. A changed flow replaces one the visitor hasn't
// answered yet; answers already given keep their flow until the form goes out.
const CONFIG_REFRESH_MIN_MS = 10000;
let configCheckedAt = Date.now();
let configRefreshing = null;

function refreshConfig() {
  if (!started || configRefreshing || Date.now() - configCheckedAt < CONFIG_REFRESH_MIN_MS) return configRefreshing;
  configCheckedAt = Date.now();
  configRefreshing = (async () => {
    try {
      const res = await fetch(configUrl(API, widgetId, HOST_PAGE), { headers: { Accept: 'application/json' } });
      const body = res.ok ? await res.json().catch(() => null) : null;
      if (body && body.data) applyFreshConfig(body.data);
    } catch { /* offline: keep the config we have */ }
    configRefreshing = null;
  })();
  return configRefreshing;
}

function applyFreshConfig(next) {
  if (!state.config || JSON.stringify(next) === JSON.stringify(state.config)) return;
  state.config = next;
  applyTheme();
  tellLinkFlows();
  const s = state.flowSession;
  if (s && typeof core.pageFlowFor === 'function') {
    // An Ask us session is checked against the Ask us flows (it never turns into a launcher session): kept while its
    // flow is still this page's, else dropped.
    const now = sessionFlowOnPage(s);
    if (s.ask || s.link) {
      if (now?.id !== s.flow.id) state.flowSession = null;
      schedulePageCallout();
      render();
      return;
    }
    // A pricing flow's chat with messages in it is kept like answers are (its AI step may be the flow's first step).
    const unanswered = s.answers.length === 0 && !s.details && !(s.chat && s.chat.turns.length);
    if (!now) state.flowSession = null;
    else if (unanswered && JSON.stringify(now) !== JSON.stringify(s.flow)) {
      state.flowSession = null;
      startSession(now);
    }
  }
  schedulePageCallout();
  render();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    refreshConfig();
    // Back in front with the chat open: the replies on screen are now seen (they weren't while the tab was hidden).
    if (state.open && state.token) schedulePoll(true);
  }
});

// Everything after the config and the page check: runs once, on the first page the widget shows on.
// The same run for every caller (an Ask us… tap can arrive while it is still under way).
let startRun = null;
function start() {
  if (!startRun) startRun = startOnce();
  return startRun;
}

async function startOnce() {
  started = true;

  applyTheme();

  await resumeChat();

  // The visitor followed a chat link to this page of the same site: the chat carries on, open.
  let reopen = null;
  try {
    reopen = sessionStorage.getItem(REOPEN_KEY);
    sessionStorage.removeItem(REOPEN_KEY);
  } catch { /* storage blocked */ }
  if (state.phase === 'chat' && shouldReopenChat(reopen)) {
    state.open = true;
    state.unread = false;
    stick = true;
    markSeen();
  }

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(reportSize).observe(root);
  render();
  schedulePoll();
  scheduleTeamRefresh();
  scheduleCallout();
  schedulePageCallout();
}

// The greeting card pops up a moment after the page loads (Chris, 6 Dec 2026). A cached older widget-core.js has no
// delay constant: 5 seconds then too. Nothing to show when the chat is already open or the card was dismissed.
function scheduleCallout() {
  const delay = typeof core.CALLOUT_DELAY_MS === 'number' ? core.CALLOUT_DELAY_MS : 5000;
  setTimeout(() => {
    state.calloutShown = true;
    // A page flow's pop-up takes this page's card (schedulePageCallout, same delay): no greeting flash before it.
    if (state.open || state.calloutDismissed || popupFlow() || pageFlowHidesGreeting()) return;
    state.calloutPop = true;
    render();
    state.calloutPop = false; // later renders (team refresh, new messages) must not replay the pop-in
  }, delay);
}

// Who's online, refreshed while the page is visible (10 Nov 2026: someone who signs out drops off promptly). Through
// `core`: a cached older widget-core.js lacks these helpers, and the faces then stay as loaded.
function scheduleTeamRefresh() {
  if (typeof core.teamUrl !== 'function' || typeof core.withTeamOnline !== 'function') return;
  setTimeout(async () => {
    if (document.visibilityState === 'visible') {
      try {
        const res = await fetch(core.teamUrl(API, widgetId), { headers: { Accept: 'application/json' } });
        const body = res.ok ? await res.json() : null;
        const next = core.withTeamOnline(state.config, body?.data);
        const changed = next !== state.config && (JSON.stringify(next.team_online) !== JSON.stringify(state.config.team_online)
          || next.assistant_online !== state.config.assistant_online || next.assistant_offline !== state.config.assistant_offline);
        if (changed) {
          state.config = next;
          render();
        }
      } catch { /* offline: keep the faces we have */ }
    }
    scheduleTeamRefresh();
  }, core.TEAM_REFRESH_MS || 20000);
}

init();
