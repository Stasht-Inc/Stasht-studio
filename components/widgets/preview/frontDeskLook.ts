// Studio's previews of the Front Desk widget draw it exactly as the live widget does (Chris's 9 Dec 2026 design, plan
// decision 18): the same class names and stylesheet (widgetEmbedCss.ts, scoped to a .fdw wrapper here) and the same
// colour maths. public/widget-core.js ships as plain static JS for customers' sites and is not part of the app
// bundle, so the helpers below mirror it; tests/widget/frontDeskLook.test.mjs checks them against widget-core.js.
import { WIDGET_EMBED_CSS } from './widgetEmbedCss.ts';

// --- Colours (widget-core.js: mixColors, tint, alphaColor, contrastInk, contrastRatio, brandText, brandTokens) -------

export const DEFAULT_BRAND = '#6C60FF';
export const INK = '#14110E';
export const TEXT_CONTRAST_MIN = 4.5;
const HEX = /^#[0-9a-f]{6}$/i;

export function safeBrand(value: string | null | undefined): string {
  return typeof value === 'string' && HEX.test(value.trim()) ? value.trim() : DEFAULT_BRAND;
}

const rgbOf = (hex: string): number[] => {
  const h = safeBrand(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const hexOf = (rgb: number[]): string => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const clamp01 = (n: number): number => (Number.isFinite(Number(n)) ? Math.max(0, Math.min(1, Number(n))) : 0);

/** `a` mixed with `b`, `weight` (0–1) of `a`. Lowercase #rrggbb. */
export function mixColors(a: string, b: string, weight: number): string {
  const w = clamp01(weight);
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return hexOf(x.map((v, i) => v * w + y[i] * (1 - w)));
}

/** The brand mixed into white (0 white, 1 the brand). */
export function tint(hex: string, amount: number): string {
  return mixColors(hex, '#ffffff', amount);
}

/** A hex colour at an alpha, as rgba(). */
export function alphaColor(hex: string, alpha: number): string {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(clamp01(alpha) * 1000) / 1000})`;
}

/** Dark or white ink, whichever reads better on the brand (the live widget's rule). */
export function contrastInk(hex: string): string {
  const [r, g, b] = rgbOf(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111111' : '#ffffff';
}

const channelLum = (v: number): number => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminanceOf = (hex: string): number => {
  const [r, g, b] = rgbOf(hex).map(channelLum);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminanceOf(a), luminanceOf(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** The brand as text / icons / borders on white: itself when it reaches 4.5:1, else darkened toward ink just enough. */
export function brandText(hex: string): string {
  const brand = safeBrand(hex);
  if (contrastRatio(brand, '#ffffff') >= TEXT_CONTRAST_MIN) return brand;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(mixColors(INK, brand, mid), '#ffffff') >= TEXT_CONTRAST_MIN) hi = mid;
    else lo = mid;
  }
  let weight = hi;
  let color = mixColors(INK, brand, weight);
  while (contrastRatio(color, '#ffffff') < TEXT_CONTRAST_MIN && weight < 1) {
    weight = Math.min(1, weight + 0.002);
    color = mixColors(INK, brand, weight);
  }
  return color;
}

export interface BrandTokens {
  brand: string; ink: string; text: string;
  tint8: string; tint12: string; tint13: string; tint22: string; tint24: string; ring: string; headSub: string;
}

/** Every derived colour for one brand colour (Chris's token table), as the live widget computes it. */
export function brandTokens(hex: string | null | undefined): BrandTokens {
  const brand = safeBrand(hex);
  const ink = contrastInk(brand);
  const text = brandText(brand);
  return {
    brand, ink, text,
    tint8: tint(brand, 0.08), tint12: tint(brand, 0.12), tint13: tint(brand, 0.13), tint22: tint(brand, 0.22), tint24: tint(brand, 0.24),
    ring: alphaColor(text, 0.14), headSub: mixColors(ink, brand, 0.88),
  };
}

/** The CSS custom properties the live widget sets on its page (widget-embed.js start()), for a .fdw wrapper. */
export function widgetVars(hex: string | null | undefined): Record<string, string> {
  const t = brandTokens(hex);
  return {
    '--brand': t.brand, '--brand-ink': t.ink, '--brand-text': t.text, '--tint-8': t.tint8, '--tint-12': t.tint12,
    '--tint-13': t.tint13, '--tint-22': t.tint22, '--tint-24': t.tint24, '--ring': t.ring, '--head-sub': t.headSub,
  };
}

// --- Copy and small rules (widget-core.js) ---------------------------------------------------------------------------

export const LAUNCHER_LABEL = 'Ask Front Desk';

// "Front-end launcher" and "Launcher icon" (Chris, 11 Dec 2026; widget-core.js launcherStyleFrom, launcherIconFrom).
export type LauncherStyle = 'circle' | 'tab' | 'bookmark' | 'genie';
export type LauncherIcon = 'support' | 'chat' | 'message';
export const LAUNCHER_STYLES: LauncherStyle[] = ['circle', 'tab', 'bookmark', 'genie'];
export const LAUNCHER_ICONS: LauncherIcon[] = ['support', 'chat', 'message'];
export const LAUNCHER_NAME = 'Front Desk';
export const TAB_INSET = 16;
export const LAUNCHER_ICON_PATHS: Record<LauncherIcon, string[]> = {
  support: ['M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3'],
  chat: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
  message: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M13 8H7', 'M17 12H7'],
};
export function launcherStyleFrom(value: unknown): LauncherStyle {
  return LAUNCHER_STYLES.includes(value as LauncherStyle) ? (value as LauncherStyle) : 'circle';
}
export function launcherIconFrom(value: unknown): LauncherIcon {
  return LAUNCHER_ICONS.includes(value as LauncherIcon) ? (value as LauncherIcon) : 'chat'; // unset: today's chat glyph
}
export const CALLOUT_SUBTEXT = 'Chat with us here.';
export const AI_NOTICE = "You're chatting with our AI assistant. A team member can join at any time.";
export const PRODUCT_CARDS_LABEL = 'From the stock list';
export const PRODUCT_CARDS_MAX = 3; // cards shown at first, and how many more each "Show more" shows (2 Jan 2027)
export const PRODUCT_CARDS_LIMIT = 9;
export const PRODUCT_SHOW_MORE = 'Show more';
export const SHOW_MORE_QUESTION = 'Want me to show more?';
export const CONTACT_CHOICE_LEGEND = 'How should we contact you?';
export const ONLINE_NOW = 'Online now';
export const REPLY_SOON = "We'll reply soon";
export const STACK_PEOPLE_MAX = 4;
export const END_CHAT_QUESTION = 'Would you like to end this chat?';
export const END_CHAT_DETAIL = 'This conversation will be cleared from this browser. You can start a new chat any time.';
export const MESSAGE_PLACEHOLDER = 'I want to know more...';
export const COMPOSER_PLACEHOLDER = 'Type a message…';
export const FLOW_CONTINUE = 'Continue';

/** The country-code picker's choices (widget-core PHONE_COUNTRIES) and where it starts without a better guess. */
export const PHONE_COUNTRIES = [
  { code: 'IN', name: 'India', dialCode: '+91' },
  { code: 'CA', name: 'Canada', dialCode: '+1' },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44' },
  { code: 'CN', name: 'China', dialCode: '+86' },
  { code: 'AU', name: 'Australia', dialCode: '+61' },
  { code: 'FR', name: 'France', dialCode: '+33' },
  { code: 'DE', name: 'Germany', dialCode: '+49' },
  { code: 'JP', name: 'Japan', dialCode: '+81' },
];
export const DEFAULT_DIAL_CODE = '+1';

/** The header's title: the business's name, else the agent's, else "Chat with us" (headerTitle). */
export function headerTitle(businessName: string | null | undefined, agentName: string | null | undefined): string {
  for (const value of [businessName, agentName]) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return 'Chat with us';
}

/** The header's status line (headerStatusText). */
export function headerStatusText(people: number, assistant: boolean, backAt: string | null = null): string {
  const back = typeof backAt === 'string' ? backAt.trim().slice(0, 60) : '';
  if (people === 0 && back) return `Team back at ${back}`;
  return people > 0 || assistant ? ONLINE_NOW : REPLY_SOON;
}

/** The callout's count beside the stack: people only, "3 online"; one person or the assistant alone "Online now". */
export function calloutCountText(people: number, assistant: boolean): string {
  if (people > 1) return `${people} online`;
  return people === 1 || assistant ? ONLINE_NOW : '';
}

/** A product card's second line: "SKU · spec", either alone, or '' (productSpecLine). */
export function productSpecLine(product: { sku?: string | null; spec?: string | null } | null | undefined): string {
  return [product?.sku, product?.spec].filter((v): v is string => typeof v === 'string' && v.trim() !== '').join(' · ');
}

/** How many of a reply's `total` cards show: `shown` (what "Show more" reached), else 3, at most 9 (productCardsShown). */
export function productCardsShown(total: unknown, shown?: unknown): number {
  const n = Number.isInteger(total) && (total as number) > 0 ? Math.min(total as number, PRODUCT_CARDS_LIMIT) : 0;
  const s = Number.isInteger(shown) && (shown as number) > PRODUCT_CARDS_MAX ? (shown as number) : PRODUCT_CARDS_MAX;
  return Math.min(n, s);
}

/** What "Show more" (or a "yes") takes `shown` to (productCardsMore). */
export function productCardsMore(total: unknown, shown?: unknown): number {
  return Math.min(productCardsShown(total, PRODUCT_CARDS_LIMIT), productCardsShown(total, shown) + PRODUCT_CARDS_MAX);
}

const SHOW_MORE_WORDS = new Set([
  'yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'y', 'sure', 'ok', 'okay', 'k', 'please', 'pls', 'plz', 'absolutely', 'definitely',
  'more', 'show', 'me', 'them', 'some', 'the', 'rest', 'see', 'go', 'ahead', 'on', 'do', 'it', 'thanks', 'thank', 'you', 'of', 'course',
]);
const SHOW_MORE_KEY = new Set(['yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'y', 'sure', 'please', 'pls', 'plz', 'absolutely', 'definitely', 'more', 'ahead', 'course']);

/** A short yes to "Want me to show more?" (isShowMoreReply): shown here, never sent to the AI. */
export function isShowMoreReply(text: unknown): boolean {
  const clean = String(text ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  if (!clean || clean.length > 40) return false;
  const words = clean.split(/\s+/);
  return words.length <= 6 && words.every((w) => SHOW_MORE_WORDS.has(w)) && words.some((w) => SHOW_MORE_KEY.has(w));
}

/** The text ends with exactly SHOW_MORE_QUESTION as its own sentence (endsWithShowMoreQuestion): only then is a "yes" "show more". */
export function endsWithShowMoreQuestion(text: unknown): boolean {
  const t = String(text ?? '').trim();
  return t === SHOW_MORE_QUESTION || (t.endsWith(SHOW_MORE_QUESTION) && /[.!?]\s$/.test(t.slice(0, -SHOW_MORE_QUESTION.length).slice(-2)));
}

/** The reply's text without the pages its cards carry, at its very end (bodyWithoutProducts). */
export function bodyWithoutProducts(body: string, products: { url: string }[] | null | undefined): string {
  const text = String(body || '');
  const links = new Set((Array.isArray(products) ? products : []).map((p) => (p && typeof p.url === 'string' ? p.url.trim() : '')).filter(Boolean));
  if (!links.size) return text;
  const words = text.trimEnd().split(/(\s+)/);
  for (let i = words.length - 1; i >= 0 && /^https?:\/\/\S+$/i.test(words[i]); i -= 2) {
    if (links.has(words[i])) words[i] = '';
  }
  return words.join('').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
}

/** White initials on avatar colours; dark only on very pale ones (initialsInk). */
export function initialsInk(hex: string): string {
  const [r, g, b] = rgbOf(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.8 ? '#1f2937' : '#ffffff';
}

// --- The stylesheet, scoped to .fdw ------------------------------------------------------------------------------------

export const WIDGET_SCOPE = 'fdw';
const SCOPE = `.${WIDGET_SCOPE}`;
const KEYFRAMES = ['callout-in', 'tdot'];

/** Splits a selector list at its top-level commas. */
function selectorsOf(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth -= 1;
    else if (c === ',' && depth === 0) {
      out.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out.filter(Boolean);
}

// One selector of the live page, for the .fdw wrapper: the page's root and body become the wrapper; the frame's own
// layout (#root, html.narrow for phones, html.host-shade when the host page draws the shadows) has no place here.
function scopeSelector(sel: string): string | null {
  if (sel === ':root' || sel === 'body') return SCOPE;
  if (sel === 'html' || sel === '#root' || sel.startsWith('#root') || sel.startsWith('.host-shade') || sel.startsWith('.narrow')) return null;
  if (sel === '*') return `${SCOPE}, ${SCOPE} *`;
  return `${SCOPE} ${sel}`;
}

function renameKeyframes(body: string): string {
  return KEYFRAMES.reduce((text, name) => text.replace(new RegExp(`\\b(animation:\\s*)${name}\\b`, 'g'), `$1fdw-${name}`), body);
}

/** Every rule of the live widget's stylesheet scoped to .fdw (its @keyframes renamed fdw-*, comments dropped). */
export function scopeWidgetCss(css: string): string {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open === -1) break;
    const head = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (j < text.length && depth > 0) {
      if (text[j] === '{') depth += 1;
      else if (text[j] === '}') depth -= 1;
      j += 1;
    }
    const body = text.slice(open + 1, j - 1);
    if (head.startsWith('@keyframes')) {
      const name = head.slice('@keyframes'.length).trim();
      out.push(`@keyframes ${KEYFRAMES.includes(name) ? `fdw-${name}` : name} {${body}}`);
    } else if (head.startsWith('@media')) {
      out.push(`${head} {\n${scopeWidgetCss(body)}\n}`);
    } else {
      const selectors = selectorsOf(head).map(scopeSelector).filter((s): s is string => s !== null);
      if (selectors.length) out.push(`${selectors.join(', ')} { ${renameKeyframes(body.trim())} }`);
    }
    i = j;
  }
  return out.join('\n');
}

// What a preview needs beyond the live page: the wrapper starts its own box (Studio's page styles stop at it), the
// panel never overflows the space Studio gives it and shrinks with it (the homepage preview's corner slot), the static
// setup preview's read-only boxes don't look editable, and the test chat's preview-only "That's how it works!" state
// (an unsaved widget) uses the end-of-chat card's type and colours.
const PREVIEW_CSS = `
${SCOPE} { box-sizing: border-box; text-align: left; letter-spacing: normal; }
${SCOPE} .panel, ${SCOPE} .callout { max-width: 100%; }
${SCOPE}.fdw-slot { display: flex; flex-direction: column; min-height: 0; max-height: 100%; max-width: 100%; }
${SCOPE}.fdw-slot > .panel { min-height: 0; }
${SCOPE} input[readonly], ${SCOPE} textarea[readonly] { cursor: default; }
${SCOPE} .attach[aria-disabled="true"], ${SCOPE} .clip[aria-disabled="true"] { cursor: default; }
${SCOPE} .done-state { align-items: center; gap: 10px; padding: 28px 20px; text-align: center; }
${SCOPE} .done-icon { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%;
  background: var(--tint-8); color: var(--brand-text); }
${SCOPE} .done-icon svg { width: 22px; height: 22px; }
${SCOPE} .done-state h3 { margin: 0; color: var(--ink); font: 700 16px/1.3 var(--display); letter-spacing: -.01em; }
${SCOPE} .done-state p { margin: 0 0 6px; color: var(--quiet); font-size: 13px; line-height: 1.45; }
${SCOPE} .done-state .keep { width: auto; height: 40px; padding: 0 22px; font-size: 14px; }
`;

/** The preview stylesheet: the live widget's, scoped, then the preview's own few rules. */
export const FRONT_DESK_PREVIEW_CSS = `${scopeWidgetCss(WIDGET_EMBED_CSS)}\n${PREVIEW_CSS}`;

/** Chris's type, as the live widget loads it inside its frame (Archivo 600/700, Source Sans 3 400/500/600). */
export const WIDGET_FONTS_URL = 'https://fonts.googleapis.com/css2?family=Archivo:wght@600;700&family=Source+Sans+3:wght@400;500;600&display=swap';

/**
 * "Initiate chat response" (Chris, 12 Dec 2026), as widget-core greetingShownOn(): may the greeting card pop up on its
 * own on this page? 'all', 'home' (/, /index.html, /index.htm, /index.php, any case) or 'off'; unset = 'home' (Chris,
 * 12 Dec 2026).
 */
export function greetingShownOn(path: string, setting: string | undefined | null): boolean {
  if (setting === 'off') return false;
  if (setting === 'all') return true;
  const p = (path || '').trim().replace(/\/+$/, '');
  return /^(?:\/(?:index\.(?:html?|php))?)?$/i.test(p);
}
