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
  // Front Desk context flows (Dec 2026)
  flowSending: null, // { key, optionIds }: a tapped answer on its way to /flow-answer (key: core.flowStepKey)
  flowTicks: {}, // flowStepKey → the option ids ticked on an open checklist, kept across redraws
  flowDone: new Set(), // flowStepKeys a 409 said are no longer the current question
  // Page-triggered flows (Chris, 7 Dec 2026)
  hostPath: params.get('path') || '', // the host page's path (location.pathname), updated on SPA navigation
  pageCalloutId: null, // the page flow whose pop-up has popped on this page (it replaces the greeting card)
  // The page flow being answered in the panel before the chat starts: { flow, answers, messages, waitingId, details,
  // ticks, text, nextId }. Kept while the panel is closed and reopened on the same page.
  flowSession: null,
};

// Page flows dismissed this visit when sessionStorage is blocked.
const dismissedFlows = new Set();

// The page flow answered in the panel, while the form is up and the host page is still one of that flow's pages (null
// otherwise, and always with a cached older widget-core.js): a submission never carries a flow from another page.
const activeSession = () => {
  const s = state.phase === 'form' && !state.token ? state.flowSession : null;
  if (!s || typeof core.pageFlowFor !== 'function') return null;
  return core.pageFlowFor(state.hostPath, state.config)?.id === s.flow.id ? s : null;
};

// The shown fields, in order (set once the config loads). A page flow makes the message optional (Ask first) or hides
// it (Ask after answers).
const fields = () => {
  const all = formFieldsFrom(state.config);
  const s = activeSession();
  return s && typeof core.pageFlowFormFields === 'function' ? core.pageFlowFormFields(all, s.flow.askDetails) : all;
};
// The fields the visitor fills in: with the Mobile phone / Email choice, only the chosen one of the two.
const activeFields = () => fieldsForMethod(fields(), state.contactMethod);

function readDismissed() {
  try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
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

// Lucide-style stroke icons, built with createElementNS (never innerHTML).
function icon(paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })) svg.setAttribute(k, v);
  for (const d of paths) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
const chatIcon = () => icon(['M7.9 20A9 9 0 1 0 4 16.1L2 22Z']);
const closeIcon = () => icon(['M18 6 6 18', 'm6 6 12 12']);
const clipIcon = () => icon(['m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48']);
const sendIcon = () => icon([
  'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z',
  'm21.854 2.147-10.94 10.939',
]);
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
const HIT_PARTS = [['.panel', 18], ['.callout', 16], ['#w-launcher', 31]];

// The visible parts' rects in iframe coordinates: the loader clips the iframe to them so the
// transparent rest of it lets clicks through to the customer's page (wdy2xh1tjc).
function hitRects() {
  const rects = [];
  for (const [selector, radius] of HIT_PARTS) {
    const el = root.querySelector(selector);
    if (!el) continue;
    const box = el.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) rects.push(hitRectFor(box, radius));
  }
  return rects.slice(0, HIT_RECTS_MAX);
}

function reportSize() {
  // Hidden on this page of the host site ("Hide on these pages" / SPA navigation): a resize would show the frame.
  if (!hostShown) return;
  const rect = root.getBoundingClientRect();
  const width = Math.ceil(rect.width);
  const height = Math.ceil(rect.height);
  const position = clampPosition(state.config?.theme?.bubble_position);
  const hit = hitRects();
  const key = JSON.stringify([width, height, position, hit]);
  if (key === lastReport) return;
  lastReport = key;
  tell('resize', { width, height, position, hit });
}

// The chat log sticks to the newest message unless the visitor scrolled up to read.
let stick = true;

function render() {
  const active = document.activeElement;
  const caret = active && active.id === 'c-input' ? [active.selectionStart, active.selectionEnd] : null;
  const oldLog = document.getElementById('c-log');
  const oldTop = oldLog ? oldLog.scrollTop : 0;

  root.replaceChildren(state.open ? panel() : closed());

  const log = document.getElementById('c-log');
  if (log) log.scrollTop = stick ? log.scrollHeight : oldTop;
  growInput();
  if (caret) {
    const input = document.getElementById('c-input');
    if (input) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(caret[0], caret[1]);
    }
  }
  reportSize();
}

// New messages while the chat is open: redraw only the log, so a half-typed message (and the
// keyboard on phones) is never disturbed.
function refreshChat() {
  const log = document.getElementById('c-log');
  if (!state.open || state.phase !== 'chat' || !log) {
    render();
    return;
  }
  log.replaceChildren(...logRows());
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
  focusId(field ? `f-${field.key}` : 'f-send');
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

function openPanel() {
  state.open = true;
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
  // Keyboard users land in the form (or the typing box); a mouse click leaves it unfocused, as in the design.
  if (usingKeyboard) focusId(state.phase === 'form' ? firstFieldId() : 'c-input');
}

function closePanel() {
  state.open = false;
  if (state.ended) forgetChat(); // the next open is a fresh start, never the old thread
  render();
  schedulePoll(); // closed: every 15 s for up to an hour after the last message
  if (usingKeyboard) focusId('w-launcher');
}

// The header's ✕ (and Escape): with a conversation, ask first; otherwise just close.
function askToClose() {
  const confirmable = core.shouldConfirmEnd
    ? core.shouldConfirmEnd(state)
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
  Object.assign(state, {
    token: null, messages: [], submittedId: null, phase: 'form', draft: '', files: [], chatError: '', chatSending: false,
    unread: false, pending: null, provisional: false, autoReplyOff: false, confirmEnd: false, lastActivity: 0, ended: false,
    sending: false, errors: {}, visitorName: '', values: { name: '', mobile: '', email: '', company: '', message: '' },
    flowSending: null, flowTicks: {}, flowDone: new Set(),
  });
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
  state.calloutDismissed = true;
  try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode: dismiss for this page only */ }
  render();
  if (usingKeyboard) focusId('w-launcher');
}

// One online team member: photo (or initials on their colour) with a green dot.
function face(member) {
  let inner;
  if (member.avatarUrl) {
    inner = h('img', { src: member.avatarUrl, alt: '' });
  } else {
    inner = h('span', { class: 'ini' }, member.initials);
    inner.style.background = member.color;
    inner.style.color = initialsInk(member.color);
  }
  return h('span', { class: 'face' }, inner, h('span', { class: 'dot' }));
}

// The AI assistant in a face stack: its picture (the agent picture), else the chat icon on the brand colour.
function assistantInner(assistant) {
  return assistant.avatarUrl ? h('img', { src: assistant.avatarUrl, alt: '' }) : h('span', { class: 'icon' }, chatIcon());
}

// Who the stacks show (wdy2xh2upu): the rep handling the chat in front, the online team, the assistant
// last. Null with a widget-core.js older than these helpers (cached separately): the old look then.
function stackFor(maxPeople) {
  if (typeof core.teamStack !== 'function') return null;
  const team = teamOnlineFrom(state.config);
  const assistant = core.assistantFrom(state.config);
  const faces = core.teamStack({ team, handler: core.handlingRep(state.messages), assistant, max: maxPeople });
  return { team, assistant, faces };
}

// The front face sits on top: each face is drawn over the next one.
const stacked = (el, index, count) => {
  el.style.zIndex = String(count - index);
  return el;
};

function closed() {
  const cfg = state.config;
  const title = cfg.callout_text || DEFAULT_CALLOUT;
  const team = teamOnlineFrom(cfg);
  const left = clampPosition(cfg.theme?.bubble_position) === 'bottom-left';
  const stack = stackFor(core.STACK_PEOPLE_MAX);
  const faces = stack
    ? stack.faces.map((f, i, all) => stacked(f.person ? face(f.person) : h('span', { class: 'face ai' }, assistantInner(f.assistant), h('span', { class: 'dot' })), i, all.length))
    : team.map(face);
  const countText = stack ? core.teaserOnlineText(team, stack.assistant) : onlineCountText(team);

  const flow = popupFlow();
  const pop = flow && state.pageCalloutId === flow.id ? core.pageFlowCallout(flow, {
    fallback: title, session: state.flowSession?.flow.id === flow.id ? state.flowSession : null,
  }) : null;
  const greeting = !pop && state.calloutShown && !state.calloutDismissed && !pageFlowHidesGreeting();
  const callout = pop ? pageCallout(flow, pop, faces, countText) : greeting && h('div', { class: state.calloutPop ? 'callout pop' : 'callout' },
    h('button', { class: 'callout-body', type: 'button', onclick: openPanel },
      faces.length > 0 && h('span', { class: 'team' },
        h('span', { class: 'faces', 'aria-hidden': 'true' }, faces),
        countText && h('span', { class: 'count' }, countText)),
      h('span', { class: 'title' }, title),
      h('span', { class: 'sub' }, CALLOUT_SUBTEXT)),
    h('button', { class: 'dismiss', type: 'button', 'aria-label': 'Dismiss', onclick: dismissCallout }, '×'));

  return h('div', { class: left ? 'closed left' : 'closed' },
    callout,
    h('button', {
      id: 'w-launcher', class: 'launcher', type: 'button', onclick: openFromLauncher,
      'aria-label': state.unread ? `${title} (new message)` : title,
    }, chatIcon(), state.unread && h('span', { class: 'unread', 'aria-hidden': 'true' })));
}

// A page flow's pop-up (Chris, 7 Dec 2026): the greeting card's look with the flow's first question as its title and,
// for a radio / buttons question, its answers as chips; a chip opens the panel with that answer given. × hides this
// flow's pop-up for the visit.
function pageCallout(flow, pop, faces, countText) {
  const radio = pop.step.type === 'radio';
  return h('div', { class: state.calloutPop ? 'callout pop' : 'callout', 'data-page-flow': String(flow.id) },
    h('button', { class: 'callout-body', type: 'button', onclick: () => openForPageFlow(flow) },
      faces.length > 0 && h('span', { class: 'team' },
        h('span', { class: 'faces', 'aria-hidden': 'true' }, faces),
        countText && h('span', { class: 'count' }, countText)),
      h('span', { class: 'title clamp' }, pop.title),
      pop.greeting && h('span', { class: 'sub' }, CALLOUT_SUBTEXT)),
    pop.chips.length > 0 && h('div', { class: 'flow pchips', role: 'group', 'aria-label': pop.title },
      pop.chips.map((o) => h('button', {
        class: radio ? 'fchip radio' : 'fchip', type: 'button', 'aria-pressed': 'false', onclick: () => openForPageFlow(flow, o.id),
      }, radio && h('span', { class: 'fdot' }), h('span', {}, o.label)))),
    h('button', { class: 'dismiss', type: 'button', 'aria-label': 'Dismiss', onclick: (ev) => dismissPageFlow(ev, flow.id) }, '×'));
}

// The agent's picture: their uploaded avatar, else the chat icon.
function agentPicture(className) {
  const logo = safeHttpsUrl(state.config.theme?.logo_url);
  return logo ? h('img', { src: logo, alt: '' }) : h('span', { class: className }, chatIcon());
}

function panel() {
  const inChat = state.phase === 'chat';
  const s = activeSession();
  // Ask after answers: the flow's questions first; the form once a step needs the server (pageFlowNeedsDetails).
  const local = !inChat && s && s.flow.askDetails === 'after' && !s.details;
  return h('div', { class: inChat ? 'panel chat' : 'panel', role: 'dialog', 'aria-labelledby': 'w-title' },
    head(), inChat ? [chatLog(), composer()] : local ? pageFlowBody(s) : form(), poweredBy(), state.confirmEnd && endConfirm());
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

// Chris's header (wdy2xh2upu): the online team's faces stacked, each with a green dot, the assistant's
// last; then the business's name and "Online now". Nobody online and no assistant: the agent picture
// and "We'll reply soon", as before. An older cached widget-core.js keeps the old header.
function head() {
  const cfg = state.config;
  const close = h('button', { class: 'iconbtn close', type: 'button', 'aria-label': 'Close', onclick: askToClose }, closeIcon());
  const stack = stackFor(core.stackPeopleMax?.(panelWidth(Number(params.get('vw')))));

  if (!stack) {
    const online = teamOnlineFrom(cfg).length > 0;
    return h('div', { class: 'head' },
      h('span', { class: 'hav' }, agentPicture('icon'), online && h('span', { class: 'dot' })),
      h('div', { class: 'who' },
        h('h2', { id: 'w-title' }, cfg.agent_name || 'Chat with us'),
        h('p', {}, online ? [h('span', { class: 'on' }), 'Online now'] : "We'll reply soon")),
      close);
  }

  const status = core.headerStatusText(stack.team, stack.assistant, cfg.team_back_at);
  const faces = stack.faces.length > 0
    ? h('span', { class: 'hfaces', 'aria-hidden': 'true' }, stack.faces.map((f, i, all) => stacked(
      h('span', { class: f.assistant ? 'hface ai' : 'hface' }, f.assistant ? assistantInner(f.assistant) : personInner(f.person), h('span', { class: 'dot' })),
      i, all.length)))
    : h('span', { class: 'hav' }, agentPicture('icon'));
  return h('div', { class: 'head' },
    faces,
    h('div', { class: 'who' },
      h('h2', { id: 'w-title' }, core.headerTitle(cfg)),
      h('p', {}, status === core.ONLINE_NOW ? [h('span', { class: 'on' }), status] : status)),
    close);
}

// A person's photo, else their initials on their colour.
function personInner(person) {
  if (person.avatarUrl) return h('img', { src: person.avatarUrl, alt: '' });
  const el = h('span', { class: 'ini' }, person.initials);
  el.style.background = person.color;
  el.style.color = initialsInk(person.color);
  return el;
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

// The intro sits beside the avatar's top; replies sit on its baseline (as in the design).
function botRow(text, time, align = 'bottom') {
  return h('div', { class: align === 'top' ? 'row bot top' : 'row bot' },
    h('span', { class: 'mini' }, agentPicture('')),
    h('div', { class: 'stack' }, h('div', { class: 'bubble' }, richText(text)), time && h('span', { class: 'time' }, time)));
}

// Per-field input attributes; which fields appear, their labels and required-ness come from the config.
const INPUTS = {
  name: { autocomplete: 'name' },
  mobile: { type: 'tel', autocomplete: 'tel' },
  email: { type: 'email', autocomplete: 'email', inputmode: 'email' },
  company: { autocomplete: 'organization' },
};

const canSend = () => !state.sending && activeFields().every((f) => !f.required || String(state.values[f.key] || '').trim() !== '');

// Mobile phone / Email radios (both shown in the settings). Switching keeps what was typed in each;
// only the chosen one is sent. Native radios: arrow keys move between them, Tab leaves the group.
function contactChoice(all) {
  const pick = (method) => () => {
    if (state.contactMethod === method) return;
    state.contactMethod = method;
    const { mobile, email, ...rest } = state.errors;
    state.errors = rest;
    render();
    focusId(`f-via-${method}`);
  };
  return h('fieldset', { class: 'choice' },
    h('legend', { class: 'sr' }, CONTACT_CHOICE_LEGEND),
    CONTACT_METHODS.map((method) => {
      const field = all.find((f) => f.key === method);
      return h('label', { class: 'opt' },
        h('input', { type: 'radio', id: `f-via-${method}`, name: 'contact_via', value: method, checked: state.contactMethod === method, onchange: pick(method) }),
        h('span', {}, contactMethodLabel(field)));
    }));
}

function form() {
  const v = state.values;
  const e = state.errors;
  const all = fields();
  const choice = hasContactChoice(all);
  const shown = fieldsForMethod(all, state.contactMethod);
  const send = h('button', { id: 'f-send', class: 'send', type: 'submit', disabled: !canSend() }, state.sending ? 'Sending…' : 'Send Message');
  const bind = (key) => (ev) => {
    state.values[key] = ev.target.value;
    send.disabled = !canSend();
  };

  const controls = shown.map((f) => {
    const id = `f-${f.key}`;
    const common = {
      id, name: f.key, required: f.required, placeholder: placeholderFor(f),
      'aria-label': f.required ? f.label : `${f.label} (optional)`, 'aria-invalid': e[f.key] ? 'true' : false, oninput: bind(f.key),
    };
    let control;
    if (f.key === 'message') control = h('textarea', { ...common, maxlength: MESSAGE_MAX }, v.message);
    else if (f.key === 'mobile' && state.mobileCode) control = phoneRow(common, send);
    else control = h('input', { ...common, ...INPUTS[f.key], value: v[f.key] });
    return [
      choice && f.key === state.contactMethod && contactChoice(all),
      control, e[f.key] && h('span', { class: 'err', role: 'alert' }, e[f.key]),
    ];
  });

  return h('div', { class: 'body' },
    formIntro(),
    h('form', { novalidate: true, onsubmit: submit },
      controls,
      h('p', { class: 'legal' }, consentText(state.config.business_name, activeFields().some((f) => f.key === 'mobile') ? 'sms' : 'email')),
      e.form && h('div', { class: 'err', role: 'alert' }, e.form),
      send));
}

// The rows above the form: the welcome; with a page flow, its first question and the chip tapped in the pop-up (Ask
// first), or the conversation so far and "Almost done. How can we reach you?" (Ask after answers).
function formIntro() {
  const s = activeSession();
  const welcome = state.config.welcome_subtext || DEFAULT_WELCOME;
  if (!s) return botRow(welcome, null, 'top');
  // A flow that opens with an AI step (or an empty prompt) has no opening line to show: the widget's welcome then.
  const opening = (typeof core.pageFlowTitle === 'function' ? core.pageFlowTitle(s.flow) : '') || welcome;
  if (s.flow.askDetails === 'after') {
    // Nothing to answer first (the flow opens with an AI step): this form has no message box, so not the welcome's
    // "Enter your question below…".
    if (!s.messages.length) return botRow('How can we reach you?', null, 'top');
    return [s.messages.map(localRow), botRow(core.PAGE_FLOW_DETAILS_PROMPT || 'Almost done. How can we reach you?', null)];
  }
  return [botRow(opening, null, 'top'), s.messages.map(localRow)];
}

// A flag from widget-core's PHONE_FLAGS (Studio's CountrySelect flags), built with createElementNS; null without one.
function flagSvg(country) {
  const spec = country && core.PHONE_FLAGS ? core.PHONE_FLAGS[country.code] : null;
  if (!spec) return null;
  const [width, height, ...parts] = spec;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, val] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}`, fill: 'none', 'aria-hidden': 'true' })) {
    svg.setAttribute(k, String(val));
  }
  for (const [tag, attrs] of parts) {
    const el = document.createElementNS(ns, tag);
    for (const [k, val] of Object.entries(attrs)) el.setAttribute(k, String(val));
    svg.append(el);
  }
  return svg;
}

// Mobile Number as Studio's phone fields have it (Chris, 28 Nov 2026): the country code (flag + dial code,
// starting on where the visitor seems to be) beside the number. A full "+44 …" typed or pasted into the
// number moves its code to the picker; /submit gets E.164.
function phoneRow(common, send) {
  const flag = h('span', { class: 'flag', 'aria-hidden': 'true' }, flagSvg(core.phoneCountryFor(state.mobileCode)));
  const showFlag = () => {
    const svg = flagSvg(core.phoneCountryFor(state.mobileCode));
    if (svg) flag.replaceChildren(svg);
    else flag.replaceChildren();
  };
  const select = h('select', {
    id: 'f-mobile-cc', name: 'mobile_country', 'aria-label': 'Country code', autocomplete: 'tel-country-code',
    onchange: (ev) => {
      state.mobileCode = ev.target.value;
      showFlag();
    },
  }, core.PHONE_COUNTRIES.map((c) => h('option', { value: c.dialCode, selected: c.dialCode === state.mobileCode }, c.dialCode)));
  const input = h('input', {
    ...common, type: 'tel', inputmode: 'tel', autocomplete: 'tel-national', maxlength: 20, value: state.values.mobile,
    oninput: (ev) => {
      const next = core.splitTypedPhone(state.mobileCode, ev.target.value);
      if (next.countryCode !== state.mobileCode) {
        state.mobileCode = next.countryCode;
        select.value = next.countryCode;
        ev.target.value = next.number;
        showFlag();
      }
      state.values.mobile = next.number;
      send.disabled = !canSend();
    },
  });
  return h('div', { class: 'phone' }, h('span', { class: 'cc' }, flag, select), input);
}

function clock(date) {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// --- Chat view -------------------------------------------------------------------------------

function chatLog() {
  return h('div', { id: 'c-log', class: 'body log', 'aria-live': 'polite', onscroll: onLogScroll }, logRows());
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
    rows.push(messageRow(m));
    if (m.id === anchor) rows.push(botRow(autoReplyText(state.visitorName), m.sentAt ? clock(m.sentAt) : null));
  }
  if (state.pending) rows.push(pendingRow(state.pending));
  if (state.typing) rows.push(typingRow());
  return rows;
}

function messageRow(m, choices = flowChoices) {
  const time = m.sentAt ? clock(m.sentAt) : '';

  if (m.from === 'visitor') {
    return h('div', { class: 'row me' },
      h('div', { class: 'stack' },
        m.body.trim() !== '' && h('div', { class: 'bubble' }, richText(m.body)),
        m.attachments.length > 0 && h('div', { class: 'atts' }, m.attachments.map(attachmentView)),
        time && h('span', { class: 'time' }, time)),
      h('span', { class: 'mini', 'aria-hidden': 'true' }, state.visitorName ? initialsFrom(state.visitorName) : userIcon()));
  }

  // The AI's fallback notice ("… will reply shortly / when we open …") looks like the embed's own automatic reply.
  if (m.autoReply) return botRow(m.body, time || null);

  // Team: the rep's first name and photo (or initials on their colour). Messages without a Stasht
  // sender (the AI assistant) use the widget's agent picture and name; AI replies carry an "AI" tag
  // and, when the AI shared vehicles, a campaign card under the text (which then drops the raw link);
  // products it found are one card each, and the text drops their pages too (wdy2xh2kp0).
  const who = m.sender ? m.sender.name : (state.config.agent_name || '');
  // An older cached widget-core.js gives no `products`: the pages then stay in the text as links.
  const products = Array.isArray(m.products) && typeof core.bodyWithoutProducts === 'function' ? m.products : [];
  let text = m.campaign ? bodyWithoutLink(m.body, m.campaign.linkText) : m.body;
  if (products.length > 0) text = core.bodyWithoutProducts(text, products);
  const meta = [who, m.isAi && h('span', { class: 'ai-tag' }, 'AI'), (who || m.isAi) && time && ' · ', time].filter(Boolean);
  return h('div', { class: 'row bot' },
    m.sender ? personMini(m.sender) : h('span', { class: 'mini' }, agentPicture('')),
    h('div', { class: 'stack' },
      text.trim() !== '' && h('div', { class: 'bubble' }, richText(text)),
      m.flowStep && choices(m),
      m.campaign && campaignCard(m.campaign),
      products.length > 0 && h('div', { class: 'camps' }, products.map(productCard)),
      m.attachments.length > 0 && h('div', { class: 'atts' }, m.attachments.map(attachmentView)),
      meta.length > 0 && h('span', { class: 'time' }, meta)));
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

// The AI disclosure before each run of AI replies (spec part 2 §3). Drawn here, never stored.
function aiNoticeRow() {
  return h('div', { class: 'sys', role: 'note' }, AI_NOTICE);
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
function campaignCard(c) {
  const products = c.kind === 'products';
  return h('a', { class: 'camp', href: c.url, target: '_blank', rel: 'noopener noreferrer' },
    products ? productThumb(c.image) : h('span', { class: 'camp-icon', 'aria-hidden': 'true' }, carIcon()),
    h('span', { class: 'camp-text' },
      h('span', { class: 'camp-title' }, c.title),
      h('span', { class: 'camp-cta' }, products ? campaignCardText(c.products, 'products') : campaignCardText(c.vehicles))),
    h('span', { class: 'camp-go', 'aria-hidden': 'true' }, chevronIcon()));
}

// One product the AI found (wdy2xh2kp0): the campaign card's look, with its photo, its title and "View
// product", opening its page on the business's website. On the site the widget is running on, that
// page replaces the visitor's (and the chat opens again there), so they stay on the website; any other
// site opens in a new tab. Same rule as links in the text (linkTarget).
function productCard(p) {
  const how = linkTarget(p.url, HOST_PAGE);
  return h('a', { class: 'camp', href: p.url, ...how, onclick: how.target === '_top' ? rememberReopen : undefined },
    productThumb(p.image),
    h('span', { class: 'camp-text' },
      h('span', { class: 'camp-title' }, p.title),
      h('span', { class: 'camp-cta' }, core.PRODUCT_CARD_TEXT)),
    h('span', { class: 'camp-go', 'aria-hidden': 'true' }, chevronIcon()));
}

// The product photo on a products card; the bag icon when there is none or it doesn't load.
function productThumb(image) {
  const box = h('span', { class: 'camp-icon camp-photo', 'aria-hidden': 'true' });
  if (!image) {
    box.append(bagIcon());
    return box;
  }
  box.append(h('img', {
    src: image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer',
    onerror: () => { box.classList.remove('has-img'); box.replaceChildren(bagIcon()); },
  }));
  box.classList.add('has-img');
  return box;
}

// The visitor's message on its way: shown at once (the AI answers inside the request).
function pendingRow(p) {
  const files = p.files.map((item) => (item.previewUrl
    ? h('span', { class: 'att-img' }, h('img', { src: item.previewUrl, alt: item.file.name }))
    : h('span', { class: 'att-file' }, h('span', { class: 'ficon' }, fileIcon()), h('span', { class: 'fname' }, item.file.name))));
  return h('div', { class: 'row me pending' },
    h('div', { class: 'stack' },
      p.text && h('div', { class: 'bubble' }, richText(p.text)),
      files.length > 0 && h('div', { class: 'atts' }, files),
      h('span', { class: 'time' }, 'Sending…')),
    h('span', { class: 'mini', 'aria-hidden': 'true' }, state.visitorName ? initialsFrom(state.visitorName) : userIcon()));
}

// "typing…" while the reply is written.
function typingRow() {
  const who = state.config.agent_name || 'The team';
  return h('div', { class: 'row bot' },
    h('span', { class: 'mini' }, agentPicture('')),
    h('div', { class: 'stack' },
      h('div', { class: 'bubble typing', role: 'status', 'aria-label': `${who} is typing` },
        h('span', { class: 'tdot' }), h('span', { class: 'tdot' }), h('span', { class: 'tdot' }))));
}

function personMini(person) {
  if (person.avatarUrl) return h('span', { class: 'mini' }, h('img', { src: person.avatarUrl, alt: '' }));
  const el = h('span', { class: 'mini ini' }, person.initials);
  el.style.background = person.color;
  el.style.color = initialsInk(person.color);
  return el;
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

function composer() {
  if (state.ended) return endedBar();
  return h('div', { class: 'composer' },
    state.files.length > 0 && h('div', { class: 'queue' }, state.files.map(chip)),
    h('div', { class: 'bar' },
      h('button', {
        id: 'c-attach', class: 'clip', type: 'button', 'aria-label': 'Attach a photo or PDF', disabled: state.chatSending || state.provisional,
        onclick: () => document.getElementById('c-file')?.click(),
      }, clipIcon()),
      h('input', { id: 'c-file', type: 'file', accept: CHAT_FILE_TYPES.join(','), multiple: true, hidden: true, onchange: onFilesPicked }),
      h('textarea', {
        id: 'c-input', rows: 1, maxlength: CHAT_MESSAGE_MAX, placeholder: 'Type a message…', 'aria-label': 'Message',
        disabled: state.provisional, oninput: onDraftInput, onkeydown: onDraftKey,
      }, state.draft),
      h('button', { id: 'c-send', class: 'sendbtn', type: 'button', 'aria-label': 'Send', disabled: !canSendChat(), onclick: sendChat }, sendIcon())),
    state.chatError && h('div', { class: 'err', role: 'alert' }, state.chatError));
}

function chip(item, index) {
  const isImage = item.file.type.startsWith('image/');
  return h('div', { class: 'chip' },
    isImage && item.previewUrl ? h('img', { src: item.previewUrl, alt: '' }) : h('span', { class: 'ficon' }, fileIcon()),
    h('span', { class: 'cname' }, item.file.name),
    h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${item.file.name}`, onclick: () => removeFile(index) }, '×'));
}

const canSendChat = () => !state.chatSending && !state.provisional && chatSendProblem(state.draft, state.files.length) === null;

function growInput() {
  const input = document.getElementById('c-input');
  if (!input) return;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 128)}px`;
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

function pageFlowDismissed(id) {
  if (dismissedFlows.has(id)) return true;
  try { return sessionStorage.getItem(core.pageFlowDismissKey(widgetId, id)) === '1'; } catch { return false; }
}

// The page flow for the host page now: none during a chat (a chat in progress always wins), or once dismissed.
function popupFlow() {
  if (typeof core.pageFlowFor !== 'function' || !state.config || state.phase === 'chat' || state.token) return null;
  const flow = core.pageFlowFor(state.hostPath, state.config);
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

// The launcher: on a page-flow page (not dismissed, no chat), the panel opens for that flow; otherwise as before.
function openFromLauncher() {
  const flow = popupFlow();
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

function startSession(flow) {
  if (state.flowSession?.flow.id === flow.id) return;
  state.flowSession = { flow, answers: [], messages: [], waitingId: null, details: false, ticks: [], text: '', nextId: -1000 };
  if (flow.askDetails === 'after') advanceSession(flow.steps[0].id);
}

// Ask after answers: the pop-up's chip answers the first question (if it is still the one waiting). Ask first: the
// chip is sent with the form as the first answer, shown under the question meanwhile.
function chipAnswer(flow, optionId) {
  const s = state.flowSession;
  const first = flow.steps[0];
  if (flow.askDetails === 'after') {
    if (s.waitingId === first.id) answerSession(first, [optionId]);
    return;
  }
  if (s.answers.length) return;
  s.answers = [core.pageFlowAnswer(first, [optionId])];
  s.messages = [core.pageFlowAnswerMessage(first, [optionId], '', s.nextId--)];
}

// From `stepId` on: message steps show and move on, a question waits; an AI step, a handoff or the end brings the form.
function advanceSession(stepId) {
  const s = state.flowSession;
  const walk = core.pageFlowWalk(s.flow.steps, stepId);
  for (const step of walk.shown) s.messages.push(core.pageFlowStepMessage(step, s.nextId--, s.flow.id));
  s.waitingId = walk.waiting ? walk.waiting.id : null;
  s.details = walk.details;
  s.ticks = [];
}

// The visitor answers the waiting question here (tap, checklist Continue, or typed for a text step). Routing as the
// server will replay it (flowRouteFor + flowNextStepId mirror FlowRunner).
function answerSession(step, optionIds = [], text = '') {
  const s = state.flowSession;
  if (!s || s.waitingId !== step.id) return;
  s.answers.push(core.pageFlowAnswer(step, optionIds, text));
  s.messages.push(core.pageFlowAnswerMessage(step, optionIds, text, s.nextId--));
  advanceSession(core.flowNextStepId(s.flow.steps, step.id, core.flowRouteFor(step, optionIds)));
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
  const waiting = s.flow.steps.find((x) => x.id === s.waitingId);
  if (waiting?.type === 'text') {
    focusId('p-input');
    return;
  }
  const group = [...document.querySelectorAll('[data-flow-step]')].pop();
  group?.querySelector('button:not([disabled]), input:not([disabled])')?.focus({ preventScroll: true });
}

function scrollPanelToEnd() {
  const el = root.querySelector('.panel');
  if (el) el.scrollTop = el.scrollHeight;
}

// A local message's row: the chat's own bubbles; a question's chips answer it here (no request yet).
function localRow(m) {
  return messageRow(m, localChoices);
}

function localChoices(m) {
  const s = state.flowSession;
  if (!s || typeof core.flowStepView !== 'function') return null;
  const stepId = m.flowStep.stepId;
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

// Ask after answers, before the form: the conversation so far and, for a text question, a typing box to answer it.
function pageFlowBody(s) {
  const waiting = s.flow.steps.find((x) => x.id === s.waitingId);
  return [
    h('div', { class: 'body', 'aria-live': 'polite' }, s.messages.map(localRow)),
    waiting?.type === 'text' && pageFlowTextBar(s, waiting),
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
  const send = h('button', { id: 'p-send', class: 'sendbtn', type: 'button', 'aria-label': 'Send', disabled: !s.text.trim(), onclick: sendText }, sendIcon());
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

// /submit's page-flow keys (flow_id, flow_answers, page_path), or none.
function pageFlowFields() {
  const s = activeSession();
  if (!s || typeof core.pageFlowSubmitFields !== 'function') return {};
  return core.pageFlowSubmitFields({ flowId: s.flow.id, answers: s.answers, path: state.hostPath });
}

// The pop-up for the page's flow, CALLOUT_DELAY_MS after the page (or an SPA navigation to it). Leaving the page puts
// the greeting card back.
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
  const delay = typeof core.CALLOUT_DELAY_MS === 'number' ? core.CALLOUT_DELAY_MS : 5000;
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
  if (s && !state.sending && core.pageFlowFor(state.hostPath, state.config)?.id !== s.flow.id) {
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
const chatHeaders = (open = state.open) => ({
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
  state.token = data.conversation_token;
  state.phase = 'chat';
  state.messages = mergeMessages([], [ownMessage, ...replies]);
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
      flowSending: null, flowTicks: {}, flowDone: new Set(),
    });
    render();
    focusId('c-new');
    return;
  }
  if (state.draft.trim()) state.values.message = state.draft.trim().slice(0, MESSAGE_MAX);
  state.files.forEach(releaseFile);
  Object.assign(state, {
    token: null, messages: [], submittedId: null, phase: 'form', draft: '', files: [], chatError: '', chatSending: false, unread: false,
    pending: null, provisional: false, autoReplyOff: false, confirmEnd: false, ended: false,
    flowSending: null, flowTicks: {}, flowDone: new Set(),
  });
  render();
}

async function sendChat() {
  if (state.chatSending || state.flowSending || state.provisional || state.phase !== 'chat') return;
  const problem = chatSendProblem(state.draft, state.files.length);
  if (problem) {
    state.chatError = problem;
    render();
    return;
  }

  const body = new FormData();
  const text = state.draft.trim();
  if (text) body.append('body', text);
  for (const item of state.files) body.append('files[]', item.file, item.file.name);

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
      if (sent) focusId('c-input');
      if (sent) focusNewFlowStep(incoming);
      schedulePoll();
    }
  }
}

// --- Context flows (Dec 2026) ------------------------------------------------------------------

// A chip tapped (or a checklist's Continue): POST /flow-answer with the chat token, like a send. The answer and
// the scripted (or AI) replies after it come back together; a poll may bring the same ids, and mergeMessages
// keeps one copy of each. 409: it's no longer the current question (answered in another tab, or the flow
// moved on), so it locks here and a check fetches whatever came after.
async function sendFlowAnswer(step, optionIds) {
  if (typeof core.flowAnswerUrl !== 'function') return;
  if (state.flowSending || state.chatSending || state.provisional || state.phase !== 'chat' || !state.token) return;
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
    } else if (!res.ok || !json?.data?.message) {
      state.chatError = 'Something went wrong. Please try again.';
    } else {
      incoming = [json.data.message, ...(Array.isArray(json.data.replies) ? json.data.replies : [])];
      state.messages = mergeMessages(state.messages, incoming.map(chatMessageFrom).filter(Boolean));
      delete state.flowTicks[key];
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

// A new question arrived in answer to the visitor (their form, a send, a tap): its first chip takes the focus.
// Only for messages in that response, never for history or a background check, and never away from a
// half-typed message. True when it moved the focus.
function focusNewFlowStep(incoming) {
  if (typeof core.activeFlowStep !== 'function' || !state.open || state.phase !== 'chat') return false;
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
      if (!state.sending) return;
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
      const added = applyIncoming(json?.data?.messages);
      if (!added || json?.data?.has_more !== true) return;
    }
  } catch {
    pollFailures += 1;
  } finally {
    polling = false;
    schedulePoll();
  }
}

// Messages from a check: new team messages while the panel is closed light the unread dot.
function applyIncoming(list) {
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
    refreshChat();
  } else {
    if (fresh.some((m) => m.from === 'team' && !m.event)) state.unread = true;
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

  state.sending = true;
  // If /submit takes more than a moment (with the AI on, its first reply is written inside it),
  // the panel becomes the chat with this message and a "typing…" bubble (startTyping).
  state.visitorName = v.name.trim();
  // Only a message box the visitor can see counts: an Ask after answers form has none, and an old draft typed in the
  // normal form must never show as sent. A page flow sent without a message shows what the server writes for it.
  const flowPath = activeSession() ? state.hostPath : null;
  const typed = shown.some((f) => f.key === 'message') ? v.message.trim() : '';
  const shownText = typed || (flowPath !== null && typeof core.pageFlowStartedText === 'function' ? core.pageFlowStartedText(flowPath) : '');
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
  }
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
  hostShown = shownOnPath(params.get('path'));
  if (!hostShown) return tell('hide', { soft: true });
  await start();
}

// "Hide on these pages" is newer than this file's named imports: read through `core` (a cached older
// widget-core.js lacks it, and then only the home page / shown_paths rule applies, as before).
function shownOnPath(path) {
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

// Everything after the config and the page check: runs once, on the first page the widget shows on.
async function start() {
  if (started) return;
  started = true;

  const style = document.documentElement.style;
  style.setProperty('--brand', safeColor(state.config.theme?.primary_color));
  style.setProperty('--brand-ink', contrastInk(state.config.theme?.primary_color));
  style.setProperty('--panel-w', `${panelWidth(Number(params.get('vw')))}px`);
  style.setProperty('--panel-max-h', `${panelMaxHeight(Number(params.get('vh')))}px`);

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
          || next.assistant_online !== state.config.assistant_online);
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
