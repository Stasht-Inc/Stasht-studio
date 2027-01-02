// public/widget-core.js
// Pure helpers for the embed page. No DOM, no network — unit-tested with `npm run test:widget`.

export const MESSAGE_MAX = 320;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

// Stasht purple, as in Chris's ContactWidget design, when a widget has no brand colour set.
export const DEFAULT_BRAND = '#6C60FF';

export function safeColor(value, fallback = DEFAULT_BRAND) {
  return typeof value === 'string' && HEX_COLOR.test(value.trim()) ? value.trim() : fallback;
}

export function safeHttpsUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Black or white text, whichever reads better on the given hex background. */
export function contrastInk(hex) {
  const h = safeColor(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '#111111' : '#ffffff';
}

// --- Brand tints (Chris's Front Desk design, 9 Dec 2026) ----------------------------------------------
// One brand colour drives the whole widget: every coloured surface is the brand mixed into white at render time
// (tint), so bubbles and discs stay in key with whatever colour the builder's picker holds. The embed reads these
// through `import * as core` (a cached older widget-core.js lacks them; the CSS then falls back to color-mix).

const rgbOf = (hex) => {
  const h = safeColor(hex).slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const clamp01 = (n) => (Number.isFinite(Number(n)) ? Math.max(0, Math.min(1, Number(n))) : 0);

/** `a` mixed with `b`, `weight` (0–1) of `a`: mix('#000000', '#ffffff', 0.25) is a light grey. Lowercase #rrggbb. */
export function mixColors(a, b, weight) {
  const w = clamp01(weight);
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return hexOf(x.map((v, i) => v * w + y[i] * (1 - w)));
}

/** The brand mixed into white: tint('#1F5742', 0.13) is the visitor bubble's #e2e9e6. `amount` 0–1 (0 white, 1 the brand). */
export function tint(hex, amount) {
  return mixColors(hex, '#ffffff', amount);
}

/** A hex colour at an alpha, as rgba() (the focus ring: the brand at 14%). */
export function alphaColor(hex, alpha) {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.round(clamp01(alpha) * 1000) / 1000})`;
}

// WCAG 2 relative luminance and contrast ratio (1–21).
const channelLum = (v) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminanceOf = (hex) => {
  const [r, g, b] = rgbOf(hex).map(channelLum);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a, b) {
  const [x, y] = [luminanceOf(a), luminanceOf(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// Ink (Chris's token table): body text, and what a pale brand is darkened toward for text on white.
export const INK = '#14110E';
// WCAG AA for normal text.
export const TEXT_CONTRAST_MIN = 4.5;

/**
 * The brand as a foreground on white (the callout's count, the AI tag, the selected Phone / Email label, glyphs on
 * tints, chips, card hover borders, focus borders): the brand itself when it already reaches 4.5:1 against white,
 * else the brand mixed toward ink just enough to reach it. A pale brand (#F5E663) would otherwise vanish on the white
 * panel; solid brand fills keep the brand with contrastInk on them.
 */
export function brandText(hex) {
  const brand = safeColor(hex);
  if (contrastRatio(brand, '#ffffff') >= TEXT_CONTRAST_MIN) return brand;
  // The least ink that passes: halve the interval, then step past any rounding of the channels.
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

/**
 * Every derived colour of the widget for one brand colour (Chris's token table): tints at 8% (prompt and AI discs,
 * disclosure bar), 12% / 22% (stack discs), 13% (visitor bubble), 24% (AI bubble border), the brand as text on white
 * (brandText: darkened only when too pale to read), the focus ring (that text colour at 14%), the ink on the brand
 * (contrastInk: dark on pale brands) and the header's status line (that ink at 88% over the brand).
 */
export function brandTokens(hex) {
  const brand = safeColor(hex);
  const ink = contrastInk(brand);
  const text = brandText(brand);
  return {
    brand,
    ink,
    text,
    tint8: tint(brand, 0.08),
    tint12: tint(brand, 0.12),
    tint13: tint(brand, 0.13),
    tint22: tint(brand, 0.22),
    tint24: tint(brand, 0.24),
    ring: alphaColor(text, 0.14),
    headSub: mixColors(ink, brand, 0.88),
  };
}

/** Best guess at the customer's page origin, sent to the API as host_origin. */
export function hostOrigin({ hostParam, referrer }) {
  for (const candidate of [hostParam, referrer]) {
    try {
      if (candidate) return new URL(candidate).origin;
    } catch {
      // try the next candidate
    }
  }
  return '';
}

/** Config URL for the embed page. `host` (the customer page origin) lets the server show owners where the widget is installed. */
export function configUrl(api, widgetId, host) {
  const base = `${api}/widget-embed/${encodeURIComponent(widgetId)}/config`;
  return host ? `${base}?host=${encodeURIComponent(host)}` : base;
}

/**
 * The config request widget-embed.html started while the scripts downloaded (9 Dec 2026: the bubble waited for four
 * files in a row and then this request). Used only when it asked for exactly this URL; otherwise null (fetch again).
 */
export function earlyConfigResponse(early, url) {
  if (!early || typeof early !== 'object' || early.url !== url || !early.response || typeof early.response.then !== 'function') return null;
  return early.response;
}

/**
 * Who's online only (GET /widget-embed/{id}/team), refreshed every TEAM_REFRESH_MS while the page is visible so a
 * team member who signs out drops off the faces promptly (Chris, 10 Nov 2026).
 */
export function teamUrl(api, widgetId) {
  return `${api}/widget-embed/${encodeURIComponent(widgetId)}/team`;
}
export const TEAM_REFRESH_MS = 20000;

/** The config with a fresh who's-online answer applied (anything malformed leaves it unchanged). */
export function withTeamOnline(config, data) {
  if (!config || !data || !Array.isArray(data.team_online)) return config;
  return {
    ...config, team_online: data.team_online, assistant_online: data.assistant_online === true,
    assistant_offline: data.assistant_offline === true, team_back_at: data.team_back_at ?? null,
  };
}

/** Same rule as the server's PhoneCanonicalizer::toE164 — early feedback only, the server is authoritative. */
export function isPlausiblePhone(raw) {
  const value = String(raw || '').trim();
  const digits = value.replace(/\D+/g, '');
  if (value.startsWith('+')) return digits.length >= 8 && digits.length <= 15;
  if (digits.length === 10) return true;
  return digits.length === 11 && digits[0] === '1';
}

export function clampPosition(value) {
  return value === 'bottom-left' ? 'bottom-left' : 'bottom-right';
}

/**
 * Transparent space around the launcher/panel inside the iframe, so their shadows fade out before
 * the iframe edge instead of being cut into a hard grey box. Bottom is largest: shadows fall down.
 */
export const ROOT_PAD = { top: 13, x: 18, bottom: 26 };

const PANEL_MAX_W = 396; // Chris's Front Desk design, 9 Dec 2026 (was 420 since 2026-09-28)

/** Panel width that fits the host page's viewport (passed in by the loader as ?vw=). */
export function panelWidth(viewportWidth) {
  const vw = Number(viewportWidth);
  if (!Number.isFinite(vw) || vw <= 0) return PANEL_MAX_W;
  // The loader caps the iframe at vw - 32; the panel plus its side padding has to fit in that.
  return Math.max(240, Math.min(PANEL_MAX_W, Math.floor(vw) - 32 - ROOT_PAD.x * 2));
}

/** Max panel height so the panel scrolls inside the iframe instead of being clipped on short host viewports. */
export function panelMaxHeight(viewportHeight) {
  const vh = Number(viewportHeight);
  const cap = !Number.isFinite(vh) || vh <= 0 ? 792 : Math.min(792, Math.floor(vh) - 32);
  // The loader caps the iframe at min(792, vh - 32); #root adds the top and bottom padding.
  return Math.max(200, cap - ROOT_PAD.top - ROOT_PAD.bottom);
}

// --- Where the widget sits (Chris's Front Desk design, 9 Dec 2026) ------------------------------------------------
// 28 px from the corner on desktop. Below 620 px the panel spans the viewport inset 12 px and the launcher sits 16 px
// from the edges. A loader since this design puts the frame at the viewport's corner (?edge=1) and the embed pads to
// those insets; an older loader (frame 16 px in, 480 x 720 at most) gets the layout above (ROOT_PAD, panelWidth).
// FRAME_MAX_W / FRAME_MAX_H are the new loader's caps (copied there; tests/widget/widget-layout.test.mjs checks).

export const NARROW_VW = 620;
export const WIDGET_INSET = 31;
export const NARROW_LAUNCHER_INSET = 18;
export const NARROW_PANEL_INSET = 13;
export const FRAME_MAX_W = 704;
export const FRAME_MAX_H = 880;
// Shadow room above the widget (its shadows fall down).
const EDGE_TOP_PAD = 13;
// The thread (Chris): 318 px while it is text only; once a reply carries product cards, min(560, viewport - 215).
export const THREAD_H = 350;
const THREAD_TALL_MAX = 616;
const THREAD_TALL_ROOM = 237;

/** A phone-width host page (below 620 px). Unknown width: desktop. */
export function isNarrow(viewportWidth) {
  const vw = Number(viewportWidth);
  return Number.isFinite(vw) && vw > 0 && vw < NARROW_VW;
}

/**
 * The embed's geometry for the host viewport (?vw, ?vh from the loader): `pad` around the visible parts (#root's
 * padding, which is also the gap to the viewport's edges with an edge loader), the panel's width and max height, and
 * the thread's tall height. `edge`: the loader put the frame at the corner (?edge=1); `open`: the panel is showing.
 * `launcher` (Chris, 11 Dec 2026): closed, the Tab sits on the bottom edge TAB_INSET px in from the corner and the Side
 * bookmark on the side edge (the loader puts it halfway down: frameBottom); open, every style gets the panel as before.
 */
export function widgetLayout({ vw, vh, edge = false, open = false, launcher = 'circle' } = {}) {
  const narrow = isNarrow(vw);
  const height = Number(vh);
  const knownH = Number.isFinite(height) && height > 0 ? Math.floor(height) : 0;
  const tallFor = knownH ? Math.min(THREAD_TALL_MAX, knownH - THREAD_TALL_ROOM) : THREAD_TALL_MAX;
  const threadTall = Math.max(THREAD_H, tallFor);
  if (!edge) {
    return { narrow, edge: false, pad: { ...ROOT_PAD }, panelW: panelWidth(vw), panelMaxH: panelMaxHeight(vh), threadTall };
  }
  const inset = narrow ? (open ? NARROW_PANEL_INSET : NARROW_LAUNCHER_INSET) : WIDGET_INSET;
  const style = open ? 'circle' : launcherStyleFrom(launcher);
  const pad = style === 'tab' ? { top: EDGE_TOP_PAD, x: TAB_INSET, bottom: 0 }
    : style === 'bookmark' ? { top: EDGE_TOP_PAD, x: 0, bottom: EDGE_TOP_PAD }
      : { top: EDGE_TOP_PAD, x: inset, bottom: inset };
  const width = Number(vw);
  const panelW = narrow ? Math.max(240, Math.floor(width) - NARROW_PANEL_INSET * 2) : PANEL_MAX_W;
  const capH = Math.min(FRAME_MAX_H, knownH || FRAME_MAX_H);
  const panelMaxH = Math.max(200, capH - pad.top - pad.bottom);
  return { narrow, edge: true, pad, panelW, panelMaxH, threadTall };
}

// --- Form fields -----------------------------------------------------------------------------
// The server sends the shown fields (in order) as config.form_fields; see WidgetFormFields.php.

const FIELD_KEYS = ['name', 'mobile', 'email', 'company', 'message'];
const DEFAULT_LABELS = { name: 'Name', mobile: 'Mobile Number', email: 'Email', company: 'Company Name', message: 'Message' };

/** The original form, used when the API predates configurable fields. */
export const DEFAULT_FORM_FIELDS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'mobile', label: 'Mobile Number', required: true },
  { key: 'company', label: 'Company Name', required: false },
  { key: 'message', label: 'Message', required: true },
];

export function formFieldsFrom(config) {
  const list = Array.isArray(config?.form_fields)
    ? config.form_fields.filter((f) => f && FIELD_KEYS.includes(f.key))
    : [];
  if (!list.length) return DEFAULT_FORM_FIELDS;
  return list.map((f) => ({ key: f.key, label: String(f.label || DEFAULT_LABELS[f.key]), required: Boolean(f.required) }));
}

export function fieldLabel(field) {
  return field.required ? field.label : `${field.label} (optional)`;
}

/** Early feedback only; the server's `email` rule decides. */
export function isPlausibleEmail(raw) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw || '').trim());
}

// Chris's validation table (Front Desk design, 9 Dec 2026). A number too short for its country (the per-country rule
// below, not Chris's North-America 10-digit floor) is BAD_MOBILE.
export const VALIDATION_MESSAGES = {
  name: 'Enter your name',
  mobile: 'Enter a mobile number we can reply to',
  email: 'Enter an email address we can reply to',
  company: 'Enter your company name',
  message: 'Enter your question',
};
export const BAD_MOBILE = 'Enter a valid mobile number';
export const BAD_EMAIL = 'That email address doesn’t look right';

/**
 * Errors keyed by field for the shown fields only. With `mobileCode` (the country-code picker) the mobile
 * box holds the number after that code, checked as Studio's split phone fields are (isPlausibleSplitPhone).
 */
export function validateValues(fields, values, { mobileCode } = {}) {
  const errors = {};
  for (const field of fields) {
    const value = String(values[field.key] || '').trim();
    const phoneOk = (v) => {
      if (!mobileCode) return isPlausiblePhone(v);
      const split = splitTypedPhone(mobileCode, v);
      return isPlausibleSplitPhone(split.countryCode, split.number);
    };
    if (!value) {
      if (field.required) errors[field.key] = VALIDATION_MESSAGES[field.key];
    } else if (field.key === 'mobile' && !phoneOk(value)) {
      errors.mobile = BAD_MOBILE;
    } else if (field.key === 'email' && !isPlausibleEmail(value)) {
      errors.email = BAD_EMAIL;
    }
  }
  return errors;
}

// --- Mobile phone or Email (Chris, 2026-10-06) ------------------------------------------------
// When the widget shows both mobile and email, the visitor picks one with radio buttons ("Mobile
// phone" by default) and fills in only that one, which is then required whatever its own setting.
// Derived from form_fields, so the config needs no new flag (WidgetFormFields::isContactChoice).

export const CONTACT_METHODS = ['mobile', 'email'];
export const DEFAULT_CONTACT_METHOD = 'mobile';
export const CONTACT_CHOICE_LEGEND = 'How should we contact you?';

export function hasContactChoice(fields) {
  return CONTACT_METHODS.every((key) => fields.some((f) => f.key === key));
}

/** The radio's text: "Phone" / "Email" (Chris 12 Dec 2026), or the owner's own label when they renamed the field. */
export function contactMethodLabel(field) {
  if (field.key === 'mobile' && field.label === DEFAULT_LABELS.mobile) return 'Phone';
  return field.label;
}

/**
 * The fields actually filled in: with the choice, only the chosen contact field (required) stays;
 * otherwise the fields as configured.
 */
export function fieldsForMethod(fields, method) {
  if (!hasContactChoice(fields)) return fields;
  const chosen = CONTACT_METHODS.includes(method) ? method : DEFAULT_CONTACT_METHOD;
  return fields
    .filter((f) => !CONTACT_METHODS.includes(f.key) || f.key === chosen)
    .map((f) => (f.key === chosen ? { ...f, required: true } : f));
}

/**
 * What /submit receives: the filled-in fields only (the unchosen contact value is left out). With `mobileCode`
 * (the country-code picker) the mobile number goes as E.164, e.g. "+14165550123".
 */
export function submissionValues(fields, values, method, { mobileCode } = {}) {
  return Object.fromEntries(fieldsForMethod(fields, method).map((f) => {
    const value = String(values[f.key] || '').trim();
    if (f.key !== 'mobile' || !mobileCode || !value) return [f.key, value];
    const split = splitTypedPhone(mobileCode, value);
    return [f.key, phoneE164(split.countryCode, split.number)];
  }));
}

// --- Mobile number: country code + number (Chris, 28 Nov 2026) ------------------------------------
// "why is phone number not showing country dropdown ... it should know where you live based off location."
// The same picker as Studio's phone fields (components/CountrySelect.tsx: these countries, in this order,
// the dial code as the option and the flag beside it) and the same rules (utils/phoneUtils.ts); the
// tests check both copies match. The visitor's country is guessed in the browser (timezone first, then
// the browser language's region; nothing is sent anywhere for it), else +1. /submit gets E.164
// ("+14165550123"), which the server's PhoneCanonicalizer::toE164 keeps as is.
//
// The embed reaches these through `import * as core` (see the cache note above PRODUCT_CARDS_MAX): with a
// cached older widget-core.js the form keeps its single Mobile Number box.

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

/** North America: Studio's phone fields start on it too. */
export const DEFAULT_DIAL_CODE = '+1';

const DIAL_CODES = PHONE_COUNTRIES.map((c) => c.dialCode);
const TRUNK_ZERO_DIAL_CODES = DIAL_CODES.filter((code) => code !== '+1');

// The flags Studio draws (CountrySelect's FlagSVG), as SVG element specs: [width, height, [tag, attributes]...].
export const PHONE_FLAGS = {
  IN: [20, 15, ['rect', { width: 20, height: 5, fill: '#FF9933' }], ['rect', { y: 5, width: 20, height: 5, fill: '#FFFFFF' }],
    ['rect', { y: 10, width: 20, height: 5, fill: '#138808' }], ['circle', { cx: 10, cy: 7.5, r: 2, fill: '#000080', stroke: '#000080', 'stroke-width': 0.3 }]],
  CA: [24, 18, ['rect', { width: 24, height: 18, fill: '#FFFFFF', stroke: '#D3D3D3', 'stroke-width': 0.5 }], ['rect', { width: 6, height: 18, fill: '#FF0000' }],
    ['rect', { x: 18, width: 6, height: 18, fill: '#FF0000' }], ['path', { d: 'M12 5L11.2 7.5L9 8L11.2 8.5L12 11L12.8 8.5L15 8L12.8 7.5L12 5Z', fill: '#FF0000' }],
    ['rect', { x: 10.5, y: 8, width: 3, height: 3, fill: '#FF0000' }]],
  GB: [20, 15, ['rect', { width: 20, height: 15, fill: '#012169' }], ['path', { d: 'M0 0L20 15M20 0L0 15', stroke: '#FFFFFF', 'stroke-width': 3 }],
    ['path', { d: 'M0 0L20 15M20 0L0 15', stroke: '#C8102E', 'stroke-width': 2 }], ['path', { d: 'M10 0V15M0 7.5H20', stroke: '#FFFFFF', 'stroke-width': 5 }],
    ['path', { d: 'M10 0V15M0 7.5H20', stroke: '#C8102E', 'stroke-width': 3 }]],
  CN: [20, 15, ['rect', { width: 20, height: 15, fill: '#DE2910' }],
    ['path', { d: 'M3 3L3.5 4.5L2 4.5L3.5 5.5L3 7L4.5 6L6 7L5.5 5.5L7 4.5L5.5 4.5L3 3Z', fill: '#FFDE00' }]],
  AU: [20, 15, ['rect', { width: 20, height: 15, fill: '#012169' }],
    ['path', { d: 'M15 9L15.3 10L16 9.5L15.5 10.3L16.2 11L15.3 10.7L15 11.5L14.7 10.7L13.8 11L14.5 10.3L14 9.5L14.7 10L15 9Z', fill: '#FFFFFF' }]],
  FR: [20, 15, ['rect', { width: 6.67, height: 15, fill: '#002395' }], ['rect', { x: 6.67, width: 6.67, height: 15, fill: '#FFFFFF' }],
    ['rect', { x: 13.33, width: 6.67, height: 15, fill: '#ED2939' }]],
  DE: [20, 15, ['rect', { width: 20, height: 5, fill: '#000000' }], ['rect', { y: 5, width: 20, height: 5, fill: '#DD0000' }],
    ['rect', { y: 10, width: 20, height: 5, fill: '#FFCE00' }]],
  JP: [20, 15, ['rect', { width: 20, height: 15, fill: '#FFFFFF' }], ['circle', { cx: 10, cy: 7.5, r: 4, fill: '#BC002D' }]],
};

/** The picker's entry for a dial code (+1 is Canada's, as in Studio); the first entry for anything else, like Studio. */
export function phoneCountryFor(dialCode) {
  return PHONE_COUNTRIES.find((c) => c.dialCode === dialCode) || PHONE_COUNTRIES[0];
}

const COUNTRY_DIAL = { IN: '+91', CA: '+1', US: '+1', GB: '+44', CN: '+86', AU: '+61', FR: '+33', DE: '+49', JP: '+81' };

/** The dial code the picker offers for a country (ISO 3166 alpha-2), or null. The US is +1 too. */
export function dialCodeForCountry(iso) {
  return COUNTRY_DIAL[String(iso || '').toUpperCase()] || null;
}

// IANA timezones of the countries the picker offers (with the older names browsers may still report).
const ZONES = {
  US: ['America/New_York', 'America/Detroit', 'America/Kentucky/Louisville', 'America/Kentucky/Monticello', 'America/Indiana/Indianapolis',
    'America/Indiana/Vincennes', 'America/Indiana/Winamac', 'America/Indiana/Marengo', 'America/Indiana/Petersburg', 'America/Indiana/Vevay',
    'America/Chicago', 'America/Indiana/Tell_City', 'America/Indiana/Knox', 'America/Menominee', 'America/North_Dakota/Center',
    'America/North_Dakota/New_Salem', 'America/North_Dakota/Beulah', 'America/Denver', 'America/Boise', 'America/Phoenix', 'America/Los_Angeles',
    'America/Anchorage', 'America/Juneau', 'America/Sitka', 'America/Metlakatla', 'America/Yakutat', 'America/Nome', 'America/Adak',
    'Pacific/Honolulu', 'America/Puerto_Rico', 'America/Indianapolis', 'America/Fort_Wayne', 'America/Louisville', 'America/Knox_IN',
    'America/Shiprock', 'America/Atka', 'Navajo', 'EST5EDT', 'CST6CDT', 'MST7MDT', 'PST8PDT'],
  CA: ['America/St_Johns', 'America/Halifax', 'America/Glace_Bay', 'America/Moncton', 'America/Goose_Bay', 'America/Toronto', 'America/Iqaluit',
    'America/Winnipeg', 'America/Resolute', 'America/Rankin_Inlet', 'America/Regina', 'America/Swift_Current', 'America/Edmonton',
    'America/Cambridge_Bay', 'America/Inuvik', 'America/Dawson_Creek', 'America/Fort_Nelson', 'America/Whitehorse', 'America/Dawson',
    'America/Vancouver', 'America/Atikokan', 'America/Blanc-Sablon', 'America/Creston', 'America/Montreal', 'America/Nipigon',
    'America/Thunder_Bay', 'America/Rainy_River', 'America/Pangnirtung', 'America/Yellowknife'],
  IN: ['Asia/Kolkata', 'Asia/Calcutta'],
  GB: ['Europe/London', 'Europe/Belfast', 'Europe/Jersey', 'Europe/Guernsey', 'Europe/Isle_of_Man', 'GB', 'GB-Eire'],
  CN: ['Asia/Shanghai', 'Asia/Urumqi', 'Asia/Chongqing', 'Asia/Chungking', 'Asia/Harbin', 'Asia/Kashgar', 'PRC'],
  FR: ['Europe/Paris'],
  DE: ['Europe/Berlin', 'Europe/Busingen'],
  JP: ['Asia/Tokyo', 'Japan'],
};
const ZONE_COUNTRY = new Map(Object.entries(ZONES).flatMap(([iso, zones]) => zones.map((z) => [z.toLowerCase(), iso])));

/** The country of an IANA timezone among those the picker offers ("America/Toronto" → "CA"), else null. */
export function countryFromTimeZone(timeZone) {
  const tz = String(timeZone || '').trim().toLowerCase();
  if (!tz) return null;
  if (ZONE_COUNTRY.has(tz)) return ZONE_COUNTRY.get(tz);
  if (tz.startsWith('us/')) return 'US';
  if (tz.startsWith('canada/')) return 'CA';
  if (tz.startsWith('australia/')) return 'AU';
  return null;
}

/** The first browser language whose region the picker offers ("en-CA" → "CA"), else null. */
export function countryFromLanguages(languages) {
  for (const tag of Array.isArray(languages) ? languages : [languages]) {
    const match = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})(?:-|$)/i.exec(String(tag || '').trim());
    if (match && dialCodeForCountry(match[1])) return match[1].toUpperCase();
  }
  return null;
}

/**
 * The dial code to start the picker on, from where the visitor seems to be: their timezone (where they are)
 * first, then their browser language's region, else +1 (North America).
 */
export function detectDialCode({ timeZone, languages } = {}) {
  const iso = countryFromTimeZone(timeZone) || countryFromLanguages(languages);
  return dialCodeForCountry(iso) || DEFAULT_DIAL_CODE;
}

/** The browser's own signals for detectDialCode (never throws). */
export function browserLocation(nav = globalThis.navigator) {
  let timeZone = '';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch { /* no Intl: languages only */ }
  const languages = nav && Array.isArray(nav.languages) && nav.languages.length ? [...nav.languages] : [nav?.language].filter(Boolean);
  return { timeZone, languages };
}

/** utils/phoneUtils.ts parsePhonePrefill: a supported code + the rest, or a generic one after an explicit "+". */
function parsePhone(raw) {
  const cleaned = String(raw || '').trim().replace(/[\s()\-.]/g, '');
  if (!cleaned) return { countryCode: null, number: '' };
  const withPlus = cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
  const matched = DIAL_CODES.find((code) => withPlus.startsWith(code));
  if (matched) return { countryCode: matched, number: withPlus.slice(matched.length) };
  if (cleaned.startsWith('+')) {
    const m = cleaned.match(/^(\+\d{1,3})(\d+)$/);
    if (m) return { countryCode: m[1], number: m[2] };
  }
  return { countryCode: null, number: cleaned.replace(/^\+/, '') };
}

/**
 * utils/phoneUtils.ts splitTypedPhone: a full international number typed or pasted into the number box
 * ("+44 7911 123456") moves its code to the picker. Anything else is returned unchanged.
 */
export function splitTypedPhone(dialCode, typed) {
  if (!String(typed || '').trim().startsWith('+')) return { countryCode: dialCode, number: typed };
  const parsed = parsePhone(typed);
  if (parsed.countryCode && DIAL_CODES.includes(parsed.countryCode) && parsed.number) {
    return { countryCode: parsed.countryCode, number: parsed.number };
  }
  return { countryCode: dialCode, number: typed };
}

/**
 * utils/phoneUtils.ts toE164: "+" and digits only, or '' with no digits. A number still starting with "+" is
 * already international; a typed leading 1 (+1) or trunk 0 (other codes) is dropped so it isn't doubled.
 */
export function phoneE164(dialCode, national) {
  const raw = String(national || '').trim();
  if (raw.startsWith('+')) {
    const intl = raw.replace(/\D/g, '');
    return intl ? `+${intl}` : '';
  }
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (dialCode === '+1' && digits.length === 11 && digits[0] === '1') {
    digits = digits.slice(1);
  } else if (TRUNK_ZERO_DIAL_CODES.includes(dialCode) && digits.length > 1 && digits[0] === '0') {
    digits = digits.slice(1);
  }
  return `+${String(dialCode).replace(/\D/g, '')}${digits}`;
}

/** utils/phoneUtils.ts isPlausibleSplitPhone: +1 needs 10 digits after the code, others 7+, 15 digits at most. */
export function isPlausibleSplitPhone(dialCode, national) {
  const e164 = phoneE164(dialCode, national);
  if (!e164) return false;
  const total = e164.length - 1;
  if (total > 15) return false;
  if (String(national || '').trim().startsWith('+')) return total >= 8;
  const nationalDigits = total - String(dialCode).replace(/\D/g, '').length;
  return dialCode === '+1' ? nationalDigits === 10 : nationalDigits >= 7;
}

// Copy from Chris's ContactWidget design.
export const DEFAULT_CALLOUT = 'Hi there! Have a question?';
export const CALLOUT_SUBTEXT = 'Chat with us here.';
// Chris, 6 Dec 2026: the greeting card must not be there the moment the page loads. It pops up a few seconds later, so
// it reads as a new message; the launcher button shows straight away. 5 s since Chris's 9 Dec request (production,
// d7513fe6), for the greeting and a page flow's pop-up alike: the Front Desk design's 3.5 s was only a design guess.
// Equal delays also mean the greeting never flashes before a page flow's pop-up takes its place.
export const CALLOUT_DELAY_MS = 5000;
export const PAGE_FLOW_POPUP_DELAY_MS = CALLOUT_DELAY_MS;
// The launcher's label when it grows into a pill on hover or keyboard focus (Chris's Front Desk design).
export const LAUNCHER_LABEL = 'Ask Front Desk';

// --- Front-end launcher (Chris, 11 Dec 2026) ---------------------------------------------------------------------
// How Front Desk shows before a visitor opens it (theme.launcher_style): the callout card above the round button
// (circle, the default and the look before this), a compact tab on the page's bottom edge, or a bookmark on the page's
// side edge, about halfway down. Every style opens the same panel. theme.launcher_icon picks the icon on all three.

// 'genie' (Chris, 12 Dec 2026): no launcher at all; the panel only opens when a visitor taps Ask us… (a dealer who keeps
// their own chat service). Closed, nothing of the widget shows.
export const LAUNCHER_STYLES = ['circle', 'tab', 'bookmark', 'genie'];
export const LAUNCHER_ICONS = ['support', 'chat', 'message'];
// The words on the Tab and the Side bookmark.
export const LAUNCHER_NAME = 'Front Desk';
// The Tab sits this far in from the page's corner (Chris's prototype: 14 px at its 0.875 scale).
export const TAB_INSET = 16;

/** The saved launcher style; anything else (absent, an older API) is the circle. */
export function launcherStyleFrom(value) {
  return LAUNCHER_STYLES.indexOf(value) !== -1 ? value : 'circle';
}

/** The saved launcher icon; anything else is the support headset. */
export function launcherIconFrom(value) {
  // Unset: today's chat glyph, so live widgets don't change on deploy (new widgets are saved with 'support').
  return LAUNCHER_ICONS.indexOf(value) !== -1 ? value : 'chat';
}

/** The icons' strokes (24 x 24, lucide's Headphones, MessageCircle and MessageSquareText). */
export const LAUNCHER_ICON_PATHS = {
  support: ['M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3'],
  chat: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
  message: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M13 8H7', 'M17 12H7'],
};

/** The strokes of the saved icon. */
export function launcherIconPaths(value) {
  return LAUNCHER_ICON_PATHS[launcherIconFrom(value)];
}

/**
 * Where the loader puts the frame's bottom edge (a CSS length for `bottom`). The Side bookmark asks to sit at the
 * viewport's middle: `anchor.mid` is the distance from the frame's bottom to the bookmark's centre, so the bookmark's
 * centre lands halfway down whatever else (a page flow's card) the frame holds above it; the frame never rises past
 * the viewport's top. Anything else (no anchor, an older embed): the viewport's bottom, as before.
 */
// <frame-anchor> Copied verbatim into widget-loader.js (tests/widget/widget-launcher.test.mjs checks they match).
export function frameBottom(anchor, frameH) {
  if (!anchor || typeof anchor !== 'object') return '0';
  var mid = anchor.mid, h = frameH;
  if (typeof mid !== 'number' || !isFinite(mid) || typeof h !== 'number' || !isFinite(h) || h <= 0 || mid < 0 || mid > h) return '0';
  var px = function (n) { return String(Math.round(n)) + 'px'; };
  return 'max(0px, min(calc(50% - ' + px(mid) + '), calc(100% - ' + px(h) + ')))';
}
// </frame-anchor>

export const DEFAULT_WELCOME = 'Enter your question below and a representative will get right back to you.';
const MESSAGE_PLACEHOLDER = 'I want to know more...';

/**
 * Consent line under the form (wording approved by Chris, 2026-10-06), naming the business. `channel`
 * is how replies will reach the visitor: 'sms' while a mobile number is asked for, else 'email'.
 */
export function consentText(businessName, channel = 'sms') {
  const who = String(businessName || '').trim() || 'us';
  return channel === 'email'
    ? `By submitting, you agree to receive emails from ${who} about your inquiry.`
    : `By submitting, you agree to receive text messages from ${who} about your inquiry. Msg & data rates may apply. Msg frequency varies. Reply STOP to opt out, HELP for help.`;
}

/** Inputs carry their label as the placeholder ("Name *", "Business (optional)"), as in the design. */
export function placeholderFor(field) {
  if (field.key === 'message' && field.label === DEFAULT_LABELS.message) {
    // A page flow's form (pageFlowFormFields) says the box is optional, like the other optional fields.
    return field.optionalHint && !field.required ? `${MESSAGE_PLACEHOLDER} (optional)` : MESSAGE_PLACEHOLDER;
  }
  return field.required ? `${field.label} *` : `${field.label} (optional)`;
}

/**
 * The instant reply shown under the visitor's message once it's sent. Honest about who is there (review, 2 Jan 2027):
 * "shortly" only with someone from the team online (team: the widget's team_online); closed with a known opening (backAt:
 * team_back_at, "9:00 AM EST tomorrow") says when; otherwise "as soon as we can".
 */
export function autoReplyText(name, team = null, backAt = null) {
  const first = String(name || '').trim().split(/\s+/)[0];
  const back = typeof backAt === 'string' ? backAt.trim().slice(0, 60) : '';
  const when = Array.isArray(team) && team.length > 0 ? 'shortly' : back ? `when we're back at ${back}` : 'as soon as we can';
  return `Hi${first ? ` ${first}` : ''}! Thanks for reaching out. We've got your message and will reply ${when}.`;
}

/** "Christian Beckermann" -> "CB". */
export function initialsFrom(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

/**
 * A team member as the server shows them on customers' websites (WidgetTeam::publicPerson):
 * first name, an https photo, up to two initials and a colour. Null when there's no name.
 */
export function publicPersonFrom(m) {
  if (!m || typeof m.name !== 'string' || m.name.trim() === '') return null;
  const name = m.name.trim();
  return {
    name,
    avatarUrl: safeHttpsUrl(m.avatar_url),
    initials: String(m.initials || name[0] || '?').slice(0, 2).toUpperCase(),
    color: safeColor(m.color, '#6C60FF'),
  };
}

// Who's online (config.team_online): up to four team members, first name + an
// https photo or initials on a colour. Anything unexpected is dropped or defaulted.
export function teamOnlineFrom(config) {
  const list = Array.isArray(config?.team_online) ? config.team_online : [];
  return list.map(publicPersonFrom).filter(Boolean).slice(0, 4);
}

/** "4 online". */
export function onlineCountText(team) {
  return `${(team || []).length} online`;
}

/** White initials on avatar colours, as in the design; dark only on very pale colours. */
export function initialsInk(hex) {
  const h = safeColor(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.8 ? '#1f2937' : '#ffffff';
}

// --- Live chat (spec 2026-09-29, part 1) -----------------------------------------------------
// The server's limits (WidgetChatMessages / WidgetChatAttachments), checked here for early
// feedback only. The server is authoritative.

export const CHAT_MESSAGE_MAX = 1000;
export const CHAT_MAX_FILES = 3;
export const CHAT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const CHAT_FILE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'];
export const CHAT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const POLL_OPEN_MS = 3000;
export const POLL_CLOSED_MS = 15000;
export const POLL_CLOSED_WINDOW_MS = 60 * 60 * 1000;
const POLL_MAX_BACKOFF_MS = 60000;

/** Where the embed remembers the conversation, per widget (the iframe's own localStorage). */
export function chatStorageKey(widgetId) {
  return `stasht-widget-chat:${widgetId}`;
}

/** The saved {token, updatedAt}, or null when missing, malformed or 30+ days old (then it's removed). */
export function readChatToken(storage, widgetId, now = Date.now()) {
  let raw = null;
  try {
    raw = storage.getItem(chatStorageKey(widgetId));
  } catch {
    return null;
  }
  if (raw === null || raw === undefined) return null;
  let saved = null;
  try {
    saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  const ok = saved && typeof saved.token === 'string' && saved.token !== '' && saved.token.length <= 64
    && Number.isFinite(saved.updatedAt) && now - saved.updatedAt < CHAT_TOKEN_TTL_MS;
  if (ok) return { token: saved.token, updatedAt: saved.updatedAt };
  clearChatToken(storage, widgetId);
  return null;
}

/** Saves the token with `now` as updatedAt (also "when the visitor last looked"). False when storage is blocked. */
export function writeChatToken(storage, widgetId, token, now = Date.now()) {
  try {
    storage.setItem(chatStorageKey(widgetId), JSON.stringify({ token, updatedAt: now }));
    return true;
  } catch {
    return false;
  }
}

export function clearChatToken(storage, widgetId) {
  try {
    storage.removeItem(chatStorageKey(widgetId));
  } catch {
    // storage blocked: nothing was saved
  }
}

/** GET (history; `after` pages it) and POST (send) URL for the chat. */
export function messagesUrl(api, widgetId, afterId = 0) {
  const base = `${api}/widgets/${encodeURIComponent(widgetId)}/messages`;
  return afterId > 0 ? `${base}?after=${afterId}` : base;
}

/** POST: the visitor ended the chat (✕ → "End chat", Chris 10 Nov 2026). The server stops the token. */
export function endChatUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/end`;
}

/** ✕ asks "Would you like to end this chat?" only once there is a conversation; before that it just closes. */
export function shouldConfirmEnd({ phase, token, provisional = false, askTurns = 0 } = {}) {
  // An Ask us… conversation (Chris, 16 Dec 2026): the visitor is talking with the AI before any form, so there is no
  // token yet, but closing it is still ending a chat.
  if (phase !== 'chat' && !token && askTurns > 0) return true;
  return phase === 'chat' && typeof token === 'string' && token !== '' && !provisional;
}

/**
 * A `storage` event from another tab of this browser saying the conversation was forgotten there
 * (ended, or the server no longer knows it): this tab drops its copy of the chat too.
 */
export function chatForgottenElsewhere(ev, widgetId) {
  return !!ev && ev.key === chatStorageKey(widgetId) && ev.newValue === null;
}

// --- Idle chats end (Chris, 11 Nov 2026) -----------------------------------------------------
// After the widget's timeout with no message either way, the server ends the chat (its token stops
// working). The embed then never shows that old thread again: a closed panel opens on a fresh start,
// and an open one says "This chat has ended." with a button to start a new one.

export const CHAT_TIMEOUT_DEFAULT_MINUTES = 30;
// 2 and 5 minutes (12 Dec 2026, staging test K-04): shared screens such as the Royal Wood store kiosks.
export const CHAT_TIMEOUT_OPTIONS = [2, 5, 15, 30, 60, 240, 1440];
/** A timeout this short means a shared screen: the widget also clears itself once nobody has touched it. */
export const SHARED_SCREEN_MAX_MINUTES = 5;
export const CHAT_ENDED_TEXT = 'This chat has ended.';
export const START_NEW_CHAT = 'Start a new one';

/** The widget's inactivity timeout in ms (config.chat_timeout_minutes; an older API sends none: 30 minutes). */
export function chatTimeoutMs(config) {
  const minutes = Number(config?.chat_timeout_minutes);
  return (CHAT_TIMEOUT_OPTIONS.includes(minutes) ? minutes : CHAT_TIMEOUT_DEFAULT_MINUTES) * 60 * 1000;
}

/**
 * Kiosk reset (12 Dec 2026, staging test K-04): with "End the chat after" 2 or 5 minutes, true once nobody has touched
 * the widget and no message has come or gone for that long, chat open or closed, half-filled form included. The next
 * person at the screen then never sees the last one's chat. Longer timeouts: never (a home visitor keeps their chat).
 */
export function sharedScreenIdle({ config, lastTouchAt = 0, lastActivityAt = 0, now = Date.now() } = {}) {
  const minutes = Number(config?.chat_timeout_minutes);
  if (!CHAT_TIMEOUT_OPTIONS.includes(minutes) || minutes > SHARED_SCREEN_MAX_MINUTES) return false;
  const last = Math.max(Number(lastTouchAt) || 0, Number(lastActivityAt) || 0);
  return last > 0 && now - last > minutes * 60 * 1000;
}

/** True once the conversation has been quiet for longer than the timeout (no activity known: not expired). */
export function chatIdleExpired({ lastActivityAt, timeoutMs, now = Date.now() } = {}) {
  return Number(lastActivityAt) > 0 && Number(timeoutMs) > 0 && now - lastActivityAt > timeoutMs;
}

/**
 * The server no longer knows the conversation (ended for inactivity, ended elsewhere, too old, a newer form).
 * With the chat open in front of the visitor: 'ended' (the line + "Start a new one"); otherwise 'fresh'
 * (straight back to the form, so the old thread is never shown again).
 */
export function goneOutcome({ open, phase, messageCount = 0 } = {}) {
  return open && phase === 'chat' && messageCount > 0 ? 'ended' : 'fresh';
}

export const END_CHAT_QUESTION = 'Would you like to end this chat?';
export const END_CHAT_DETAIL = 'This conversation will be cleared from this browser. You can start a new chat any time.';

/**
 * The X-Widget-Chat-Open header value: '1' while the panel is open, '0' while closed. Lets the
 * server tell a GET made with the panel actually visible (part 2 marks outbound messages seen
 * only then) apart from background polling while closed. A POST always means the visitor is
 * typing in the panel, so callers building POST headers should pass `true` regardless of
 * `state.open`, but this helper only turns a boolean into the header's string value.
 */
export function chatOpenHeaderValue(open) {
  return open ? '1' : '0';
}

/**
 * Is the open panel actually in front of the visitor? Only then does a GET count as them seeing the team's replies
 * (Chris 17 Dec 2026: a chat left open in a background tab marked a reply seen, so its email copy never went). A tab
 * the browser reports as hidden (another tab in front, window minimised) doesn't count; an unknown state does, as before.
 */
export function panelInView(open, visibilityState) {
  return !!open && visibilityState !== 'hidden';
}

/**
 * A message from the API in a safe, render-ready shape, or null when it can't be shown.
 * Only https attachment links survive; senders only on team messages.
 */
export function chatMessageFrom(raw) {
  if (!raw || !Number.isInteger(raw.id) || raw.id <= 0) return null;
  if (raw.from !== 'visitor' && raw.from !== 'team') return null;
  const attachments = (Array.isArray(raw.attachments) ? raw.attachments : [])
    .map((a) => ({
      url: safeHttpsUrl(a?.url),
      filename: String(a?.filename || 'file'),
      isImage: /^image\//i.test(String(a?.content_type || '')),
    }))
    .filter((a) => a.url);
  const body = typeof raw.body === 'string' ? raw.body : '';
  // A rep's "Take over" / "Hand back" (wdy2xh2upu) is an event with an empty body, kept for the log.
  const event = raw.from === 'team' && TAKEOVER_EVENTS.includes(raw.event) ? raw.event : null;
  if (body.trim() === '' && attachments.length === 0 && !event) return null;
  const sentAt = raw.sent_at ? new Date(raw.sent_at) : null;
  const fromTeam = raw.from === 'team';
  const isAi = fromTeam && raw.is_ai === true;
  // A Front Desk context flow's scripted question (Dec 2026): its choices. The key is only there on such a
  // question, so every other message is exactly the shape it always was.
  const flowStep = fromTeam ? flowStepFrom(raw.flow_step) : null;
  return {
    id: raw.id,
    from: raw.from,
    body,
    sentAt: sentAt && !Number.isNaN(sentAt.getTime()) ? sentAt : null,
    attachments,
    sender: fromTeam ? publicPersonFrom(raw.sender) : null,
    // Widget AI (spec part 2 §3): an AI reply, its fallback notice, and the vehicles or products it shared.
    isAi,
    autoReply: isAi && raw.auto_reply === true,
    campaign: fromTeam ? campaignFrom(raw.campaign) : null,
    // One card per product, each opening its page on the business's website (wdy2xh2kp0). FD-44: a rep's message has
    // them too when the rep sent products from Studio ("+ Campaign"); repBodyWithoutCards() then tidies its text.
    products: fromTeam ? productsFrom(raw.products) : [],
    // 'takeover' | 'handback' | null (wdy2xh2upu): drawn as a line (or nothing), never as a bubble.
    event,
    ...(flowStep ? { flowStep } : {}),
  };
}

/** Messages by id, oldest first, one copy each (a later copy of an id replaces the earlier one). */
export function mergeMessages(current, incoming) {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) if (m) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export function lastMessageId(messages) {
  return messages.reduce((max, m) => Math.max(max, m.id), 0);
}

/**
 * Which picked files may join the queue: at most 3 per message, JPG/PNG/GIF/WebP/PDF, 5 MB each.
 * Returns the accepted files and the first problem to show under the typing box (or null).
 */
export function acceptChatFiles(queuedCount, picked) {
  const accepted = [];
  let error = null;
  for (const file of picked) {
    if (!CHAT_FILE_TYPES.includes(String(file.type || '').toLowerCase())) {
      error = error || 'You can attach JPG, PNG, GIF or WebP photos and PDF files.';
    } else if (file.size > CHAT_MAX_FILE_BYTES) {
      error = error || `${file.name} is over 5 MB.`;
    } else if (queuedCount + accepted.length >= CHAT_MAX_FILES) {
      error = error || 'You can attach up to 3 files per message.';
    } else {
      accepted.push(file);
    }
  }
  return { accepted, error };
}

/**
 * Files picked on the intake form's paperclip (Chris's Front Desk design, 9 Dec 2026): the chat's own limits
 * (acceptChatFiles), added to those already queued. They go out as the visitor's first chat message once /submit
 * has made the conversation. Returns the new queue and the first problem to show (or null).
 */
export function queueIntakeFiles(queued, picked) {
  const list = Array.isArray(queued) ? queued : [];
  const { accepted, error } = acceptChatFiles(list.length, Array.from(picked || []));
  return { queued: list.concat(accepted), error };
}

/** The queued intake files to send after /submit: null when there are none or no conversation came back. */
export function intakeFilesToSend(queued, token) {
  const list = Array.isArray(queued) ? queued.slice(0, CHAT_MAX_FILES) : [];
  return list.length > 0 && typeof token === 'string' && token !== '' ? list : null;
}

/** Why the message can't be sent yet, or null. Characters are counted like the server (not UTF-16 units). */
export function chatSendProblem(text, fileCount) {
  const body = String(text || '').trim();
  if (body === '' && !fileCount) return 'Type a message or attach a file.';
  if ([...body].length > CHAT_MESSAGE_MAX) return 'Messages can be up to 1,000 characters.';
  return null;
}

/**
 * When to check for replies next (spec §2): every 3 s while the panel is open; every 15 s while it's
 * closed, for up to 60 min after the last message; then null (stop until the visitor opens it).
 */
export function nextPollDelay({ open, lastActivityAt, now = Date.now() }) {
  if (open) return POLL_OPEN_MS;
  return now - lastActivityAt < POLL_CLOSED_WINDOW_MS ? POLL_CLOSED_MS : null;
}

/** After failed checks (429, server errors, offline), wait twice as long each time, up to a minute. */
export function backoffDelay(baseMs, failures) {
  if (!failures) return baseMs;
  return Math.min(POLL_MAX_BACKOFF_MS, baseMs * 2 ** Math.min(failures, 6));
}

/** A team message newer than when the visitor last looked (the launcher's unread dot on return). Events aren't messages. */
export function hasUnreadTeamMessage(messages, seenAt) {
  return messages.some((m) => m.from === 'team' && !m.event && m.sentAt instanceof Date && m.sentAt.getTime() > seenAt);
}

/**
 * The embed's automatic reply isn't stored, so it's drawn after a message: the one just sent from
 * the form, else the conversation's first message when the visitor sent it (a returning visitor).
 * With the AI on, the server answers at once instead (an AI reply or its fallback notice): then there
 * is none — `off` when /submit returned replies, and whenever the next message is the AI's, so a
 * reloaded history looks the same.
 */
export function autoReplyAnchor(messages, submittedId = null, off = false) {
  if (off) return null;
  let anchor = null;
  if (submittedId && messages.some((m) => m.id === submittedId)) anchor = submittedId;
  else if (messages[0] && messages[0].from === 'visitor') anchor = messages[0].id;
  if (anchor === null) return null;
  const next = messages[messages.findIndex((m) => m.id === anchor) + 1];
  return next && next.from === 'team' && next.isAi ? null : anchor;
}

/** The first validation message from a 422 body (Laravel's {errors: {field: [msg]}}), else the fallback. */
export function firstServerError(body, fallback) {
  const errors = body && typeof body.errors === 'object' && body.errors ? body.errors : {};
  for (const messages of Object.values(errors)) {
    const first = Array.isArray(messages) ? messages[0] : messages;
    if (typeof first === 'string' && first.trim() !== '') return first;
  }
  return fallback;
}

// --- Widget AI (spec 2026-09-29 part 2 §3; always on since 2026-10-03) --------------------------

/** "typing…" shows (and the form's message becomes the chat) once a send has taken this long. */
export const TYPING_DELAY_MS = 600;

/** An AI reply more than 12 h after the previous one starts a new run, with the notice again. */
export const AI_RUN_GAP_MS = 12 * 60 * 60 * 1000;

export const AI_NOTICE = "You're chatting with our AI assistant. A team member can join at any time.";

// "Powered by Stasht" at the foot of the open panel (Chris, 2026-10-02: brand awareness). The link is
// tagged so stasht.com can count visits from widgets.
export const POWERED_BY_URL = 'https://stasht.com/?utm_source=contact-widget&utm_medium=referral&utm_campaign=powered-by';
export const STASHT_MARK_VIEWBOX = '0 0 78.99 52.48';
export const STASHT_MARK_PATH = 'M75.57,52.48h3.42c-5.63-1.56-12.32-2.8-19.72-3.6.58-1.96.88-4.15.88-6.55,0-3.19-.46-5.9-1.37-8.12-.91-2.23-2.34-4.16-4.28-5.81-1.94-1.65-4.89-3.33-8.83-5.05-5.31-2.21-8.52-3.67-9.63-4.39-1.11-.72-1.67-1.58-1.67-2.6,0-1.65,1.59-2.47,4.78-2.47,1.82,0,4.18.43,7.07,1.29,2.89.86,5.62,1.9,8.21,3.13l5.27-13.25c-3.52-1.65-6.91-2.9-10.17-3.76-3.27-.86-6.76-1.29-10.47-1.29-7.4,0-13.12,1.54-17.17,4.63-4.05,3.08-6.07,7.4-6.07,12.94,0,4.38,1.03,8,3.09,10.86,2.06,2.86,5.67,5.41,10.85,7.65,5.67,2.38,9.1,3.99,10.27,4.81,1.18.82,1.77,1.76,1.77,2.81,0,2.04-2.11,3.05-6.32,3.05-2.82,0-6.03-.45-9.63-1.37-3.6-.91-6.91-2.07-9.93-3.47v7.43c-5.9.78-11.27,1.85-15.91,3.14h1.99c10.72-1.33,23.32-2.1,36.79-2.1s26.06.77,36.79,2.1Z';

/**
 * The AI's campaign link card, or null: an https link and a title (vehicles 0 when unknown).
 * A Website Catalogue card (kind "products", wdy2xh2ecy) has its item count and the first product's
 * photo (https only, else null) instead of a vehicle count.
 */
export function campaignFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const url = safeHttpsUrl(raw.url);
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!url || !title) return null;
  const linkText = String(raw.url).trim();
  if (raw.kind === 'products') {
    const products = Number.isInteger(raw.products) && raw.products > 0 ? raw.products : 0;
    return { title, url, linkText, kind: 'products', products, image: safeHttpsUrl(raw.image) };
  }
  const vehicles = Number.isInteger(raw.vehicles) && raw.vehicles > 0 ? raw.vehicles : 0;
  return { title, url, linkText, vehicles };
}

/**
 * "View 6 vehicles" / "View 1 vehicle" (no count: "View vehicles"); with kind "products",
 * "View 3 products" / "View 1 product" / "View products". One export for both, so a cached older
 * widget-core.js next to a newer widget-embed.js never misses an import (both cache for 5 minutes).
 */
export function campaignCardText(count, kind) {
  const [one, many] = kind === 'products' ? ['product', 'products'] : ['vehicle', 'vehicles'];
  if (!count) return `View ${many}`;
  return `View ${count} ${count === 1 ? one : many}`;
}

/** The reply's text without the campaign link: the card under it carries the link. */
export function bodyWithoutLink(body, linkText) {
  const text = String(body || '');
  if (!linkText) return text;
  return text.split(linkText).join('').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
}

// --- Product cards (ClickUp wdy2xh2kp0) -----------------------------------------------------------
// Chris, 2026-10-22: "show each individually, and keep them in the website. Stasht is a separate
// function." The AI's products are no longer a Stasht campaign: each is a card (the campaign card's
// look, its photo, its title and "View product") opening that product's own page on the business's
// website. The server ends the reply with those pages, one per card (WidgetAiReplyWriter::finish()),
// and sends the cards as `products`; the bubble hides the pages the cards carry.
//
// The embed reaches these through `import * as core` (never a named import): widget-core.js and
// widget-embed.js cache separately for 5 minutes, and a named import missing from an older cached core
// would stop the whole embed from loading. With an older core, messages simply have no `products`.

// Three cards under a reply at first (Chris's Front Desk design, 9 Dec 2026; four before), each a row with the
// product's SKU · spec and price when the API sends them, under "From the stock list". Since 2 Jan 2027 a reply carries
// up to PRODUCT_CARDS_LIMIT (9): "Show more" under the cards shows the next PRODUCT_CARDS_MAX, and goes once all show.
// An older cached core keeps 3 (the embed then hides the rest of the reply's trailing pages itself).
export const PRODUCT_CARDS_MAX = 3;
export const PRODUCT_CARDS_LIMIT = 9;
export const PRODUCT_SHOW_MORE = 'Show more';
// The question the web API ends such a reply with (WidgetAiReplyWriter::SHOW_MORE_QUESTION); only after it is a "yes"
// taken as "show more" (review 2 Jan 2027: after any other question the "yes" is for the AI).
export const SHOW_MORE_QUESTION = 'Want me to show more?';
export const PRODUCT_CARD_TEXT = 'View product';
export const PRODUCT_CARDS_LABEL = 'From the stock list';
const PRODUCT_SKU_MAX = 40;
const PRODUCT_SPEC_MAX = 80;
const PRODUCT_PRICE_MAX = 24;

/** An optional short text from the API (sku, spec, price): trimmed, one line, cut to `max`; null when absent. */
function shortText(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return [...text].length > max ? `${[...text].slice(0, max - 1).join('')}…` : text;
}

/** A product card's second line: "SKU · spec", either alone, or '' with neither. */
export function productSpecLine(product) {
  return [product?.sku, product?.spec].filter((v) => typeof v === 'string' && v.trim() !== '').join(' · ');
}

/**
 * An http(s) link for a product card, or null. Unlike safeHttpsUrl, http: is allowed: the card opens the
 * business's own website, which the chat doesn't control, and some small shops still serve plain http
 * (the server checks the page belongs to the business's own catalogue). Never one with a user name or
 * password in it.
 */
export function safeWebUrl(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * The AI's product cards, or []: at most 9 { title, url, linkText, image, sku, spec, price }, one per page. url is
 * an http(s) link (safeWebUrl), title a trimmed non-empty string, image an https photo or null (the bag icon then);
 * linkText is the page exactly as the reply's text spells it, for bodyWithoutProducts(). sku, spec and price (a
 * display string such as "$148") are optional, newer keys: short one-line text, or null when the API sends none.
 */
export function productsFrom(raw) {
  if (!Array.isArray(raw)) return [];
  const cards = [];
  for (const p of raw) {
    if (cards.length === PRODUCT_CARDS_LIMIT) break;
    if (!p || typeof p !== 'object') continue;
    const url = safeWebUrl(p.url);
    const title = typeof p.title === 'string' ? p.title.trim() : '';
    if (!url || !title || cards.some((c) => c.url === url)) continue;
    cards.push({
      title, url, linkText: String(p.url).trim(), image: safeHttpsUrl(p.image),
      sku: shortText(p.sku, PRODUCT_SKU_MAX), spec: shortText(p.spec, PRODUCT_SPEC_MAX), price: shortText(p.price, PRODUCT_PRICE_MAX),
    });
  }
  return cards;
}

/**
 * The reply's text without the pages its product cards carry: the links at the very end of the reply,
 * where the server puts them. A link there that isn't a card stays (as an ordinary link), and so does any
 * link inside the text, even one to the same page.
 */
export function bodyWithoutProducts(body, products) {
  const text = String(body || '');
  const links = new Set((Array.isArray(products) ? products : []).map((p) => p && p.linkText).filter(Boolean));
  if (!links.size) return text;
  const words = text.trimEnd().split(/(\s+)/); // words at even indexes, the spaces between them at odd ones
  for (let i = words.length - 1; i >= 0 && /^https?:\/\/\S+$/i.test(words[i]); i -= 2) {
    if (links.has(words[i])) words[i] = '';
  }
  return words.join('').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
}

// --- "Show more" (Chris, 2 Jan 2027) ---------------------------------------------------------------------------------
// A reply with more than 3 products shows 3 cards and "Show more" under them (the next 3, up to 9); the server ends its
// text with "Want me to show more?". A short "yes" typed while the thread's last message is that reply shows the next
// cards in the widget: nothing is sent, no AI call, no credit, and the "yes" is not drawn (it would be a bubble the
// team never sees, gone on the next reload). Any other message goes to the chat as always.

/** How many of a reply's `total` cards show: `shown` (what "Show more" reached), else 3; never more than there are. */
export function productCardsShown(total, shown) {
  const n = Number.isInteger(total) && total > 0 ? Math.min(total, PRODUCT_CARDS_LIMIT) : 0;
  const s = Number.isInteger(shown) && shown > PRODUCT_CARDS_MAX ? shown : PRODUCT_CARDS_MAX;
  return Math.min(n, s);
}

/** What "Show more" (or a "yes") takes `shown` to: 3 more, up to `total` (at most 9). */
export function productCardsMore(total, shown) {
  return Math.min(productCardsShown(total, PRODUCT_CARDS_LIMIT), productCardsShown(total, shown) + PRODUCT_CARDS_MAX);
}

// The words of a short "yes" / "show more": the message is only these (and punctuation), at most 6 words.
const SHOW_MORE_WORDS = new Set([
  'yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'y', 'sure', 'ok', 'okay', 'k', 'please', 'pls', 'plz', 'absolutely', 'definitely',
  'more', 'show', 'me', 'them', 'some', 'the', 'rest', 'see', 'go', 'ahead', 'on', 'do', 'it', 'thanks', 'thank', 'you', 'of', 'course',
]);
// …and at least one of these, so "ok thanks" or "the rest" alone never counts (it goes to the chat).
const SHOW_MORE_KEY = new Set(['yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'y', 'sure', 'please', 'pls', 'plz', 'absolutely', 'definitely', 'more', 'ahead', 'course']);

/** The visitor's message is a short yes to "Want me to show more?": "yes", "Yes please!", "show more", "sure", "more". */
export function isShowMoreReply(text) {
  const clean = String(text ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  if (!clean || clean.length > 40) return false;
  const words = clean.split(/\s+/);
  return words.length <= 6 && words.every((w) => SHOW_MORE_WORDS.has(w)) && words.some((w) => SHOW_MORE_KEY.has(w));
}

/** The reply's text (without its card pages) ends with exactly SHOW_MORE_QUESTION, as its own last sentence. */
export function endsWithShowMoreQuestion(text) {
  const t = String(text ?? '').trim();
  return t === SHOW_MORE_QUESTION || (t.endsWith(SHOW_MORE_QUESTION) && /[.!?]\s$/.test(t.slice(0, -SHOW_MORE_QUESTION.length).slice(-2)));
}

/**
 * The reply a short "yes" shows more of: the thread's last message, when it is a team reply whose cards are not all
 * showing (`shownOf(message)` = productCardsShown's `shown` for it) and whose text ends with SHOW_MORE_QUESTION; else
 * null. Only that one: after any later message, or another question, the "yes" is for the chat.
 */
export function showMoreTarget(messages, shownOf) {
  const last = Array.isArray(messages) && messages.length ? messages[messages.length - 1] : null;
  if (!last || last.from === 'visitor' || last.event || !Array.isArray(last.products)) return null;
  if (!endsWithShowMoreQuestion(bodyWithoutProducts(last.body, last.products))) return null;
  const shown = productCardsShown(last.products.length, typeof shownOf === 'function' ? shownOf(last) : undefined);
  return shown < productCardsShown(last.products.length, PRODUCT_CARDS_LIMIT) ? last : null;
}

// --- A rep's products and vehicles (FD-44) ----------------------------------------------------------
// Products or vehicles a rep sends into the chat from Studio ("+ Campaign") get the AI's cards too. The rep's message
// keeps its links (an older cached widget, and the text/email copy of an unseen message, still need them), written by
// Studio's composer as: one product → "Here is a product picked for you: {page}"; several → one "{Name}: {page}" line
// each, then "+N more: {campaign link}"; vehicles → "… your criteria: {campaign link}". Where the cards are drawn,
// those links go from the bubble; whatever the rep typed stays.

const REP_LIST_LINE = /^(.+?):[ \t]*(https?:\/\/\S+)$/i;
const REP_MORE_LINE = /^\+\d+ more:[ \t]*(https?:\/\/\S+)$/i;
// The one-product wording ("Here is a product picked for you: {page}"): never a list line, only its page goes.
const REP_INTRO = /picked for you$/i;
const repListLine = (line) => {
  const m = REP_LIST_LINE.exec(line);
  return m && !REP_INTRO.test(m[1].trim()) ? m : null;
};

/**
 * A rep's message text without the links its cards carry (FD-44): a carded product's own "{Name}: {page}" line in a
 * list of two or more, a line that is only a carded page or the campaign link, and the "+N more: {campaign link}" line
 * when the campaign card stands for the whole set. A carded page at the end of any other line (one product: "Here is
 * a product picked for you: {page}") and the campaign link anywhere (as the AI's) are cut from it. A link no card
 * carries stays, as an ordinary link. '' when nothing else is left: the bubble is then just the cards.
 */
/**
 * A rep's 4+ products (coordinator review of FD-44, 14 Dec 2026): the first products' cards AND the campaign card for
 * the whole set ("View all 6"). Then every line of the product list goes from the bubble, carded or not.
 */
export function repShowsWholeSet(products, campaign) {
  return Array.isArray(products) && products.length > 0 && !!campaign && campaign.kind === 'products';
}

/** "View all 6" under a rep's first product cards ("View all" with no count). */
export function repWholeSetText(count) {
  return Number.isInteger(count) && count > 0 ? `View all ${count}` : 'View all';
}

/**
 * The line indexes of every product list ("{Name}: {link}" lines and "+N more: {link}", one after another) that has at
 * least one link `isCarded` accepts: the list the cards stand for.
 */
function repListRuns(lines, isCarded) {
  const drop = new Set();
  let run = [];
  let hit = false;
  const close = () => {
    if (hit) run.forEach((i) => drop.add(i));
    run = [];
    hit = false;
  };
  lines.forEach((raw, i) => {
    const line = raw.trim();
    const m = repListLine(line) || REP_MORE_LINE.exec(line);
    if (!m) return close();
    run.push(i);
    const url = m.length > 2 ? m[2] : m[1];
    if (isCarded(url)) hit = true;
  });
  close();
  return drop;
}

export function repBodyWithoutCards(body, products, campaign) {
  const text = String(body || '');
  const pages = new Set((Array.isArray(products) ? products : []).map((p) => p && p.linkText).filter(Boolean));
  const camp = campaign && typeof campaign.linkText === 'string' && campaign.linkText ? campaign.linkText : null;
  if (!pages.size && !camp) return text;

  const lines = text.split(/\r?\n/);
  const isList = lines.filter((l) => repListLine(l.trim())).length >= 2;
  const whole = repShowsWholeSet(products, campaign);
  const dropped = whole ? repListRuns(lines, (url) => pages.has(url) || url === camp) : new Set();
  const kept = [];
  for (const [i, raw] of lines.entries()) {
    if (dropped.has(i)) continue;
    const line = raw.trim();
    if (pages.has(line) || (camp && line === camp)) continue;
    const more = REP_MORE_LINE.exec(line);
    if (more && camp && more[1] === camp) continue;
    const item = repListLine(line);
    if (item && isList && pages.has(item[2])) continue;
    let rest = raw;
    const words = rest.trimEnd().split(/(\s+)/);
    const last = words[words.length - 1];
    if (words.length > 1 && pages.has(last)) rest = words.slice(0, -2).join('');
    if (camp) rest = rest.split(camp).join('');
    kept.push(rest.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/, ''));
  }
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Where the AI notice goes (spec part 2 §3): before the first AI reply of each run, i.e. an AI reply
 * whose previous team message wasn't an AI reply from the last 12 h. The fallback notice isn't an
 * AI reply, so an AI reply after it starts a new run. Unknown times count as the same run.
 */
export function aiNoticeBefore(messages) {
  const ids = new Set();
  let lastTeam = null;
  for (const m of messages) {
    if (m.from !== 'team') continue;
    if (m.isAi && !m.autoReply) {
      const gap = m.sentAt instanceof Date && lastTeam?.sentAt instanceof Date ? m.sentAt - lastTeam.sentAt : 0;
      const continues = lastTeam && lastTeam.isAi && !lastTeam.autoReply && gap <= AI_RUN_GAP_MS;
      if (!continues) ids.add(m.id);
    }
    lastTeam = m;
  }
  return ids;
}

/** The line drawn when a team member takes over from the AI (Chris, 2026-10-03), accepts the lead or is assigned it. */
export function joinedText(name) {
  return `${String(name || '').trim() || 'A team member'} has joined the chat`;
}

/** The line drawn when the lead is reassigned away from a team member (Chris, 10 Nov 2026: "the previous person LEAVES"). */
export function leftText(name) {
  return `${String(name || '').trim() || 'A team member'} has left the chat`;
}

/**
 * Before which team messages "{name} has joined the conversation" goes: a message from a person (not
 * the AI, with a sender) that takes over from the AI — the first person message after any AI message
 * (a reply or its fallback notice), or the first after 12 h+ since the previous person message in a
 * conversation the AI has touched (the AI is back in charge by then). Never in conversations the AI
 * never touched. Unknown times count as no gap.
 *
 * A "takeover" event (Studio's Take over button, wdy2xh2upu) always gets the line: it is drawn in the
 * event's place, so the rep's own next message doesn't repeat it. A "handback" event is drawn as nothing;
 * the AI's next reply starts a new run, so the next person message joins again.
 */
export function repJoinedBefore(messages) {
  const ids = new Set();
  let aiEver = false;
  let aiSinceRep = false;
  let lastRep = null;
  for (const m of messages) {
    if (m.from !== 'team' || m.event === 'handback') continue;
    // Someone left (the lead was reassigned): whoever comes next joins afresh.
    if (m.event === 'left') {
      lastRep = null;
      continue;
    }
    if (m.isAi) {
      aiEver = true;
      aiSinceRep = true;
      continue;
    }
    if (!m.sender) continue;
    const gap = m.sentAt instanceof Date && lastRep?.sentAt instanceof Date ? m.sentAt - lastRep.sentAt : 0;
    if (m.event === 'takeover' || aiSinceRep || (aiEver && lastRep && gap >= AI_RUN_GAP_MS)) ids.add(m.id);
    aiSinceRep = false;
    lastRep = m;
  }
  return ids;
}

// --- Team + assistant faces, and taking over (ClickUp wdy2xh2upu) --------------------------------
// Chris, 2026-10-29: the teaser and the open chat's header show the online team's faces stacked and
// overlapping, each with a green dot, reps in front, and the AI assistant's face (the agent picture)
// last, behind them. A rep who took over the chat (Studio's "Take over", or simply replying) is in front.
// The embed reads these through `import * as core` (see the cache note above PRODUCT_CARDS_MAX).

/**
 * The events a rep's "Take over" / "Hand back to Chip" leave in the conversation, and since 10 Nov 2026 'left'
 * (the lead was reassigned away from that person; whoever it went to then joins with a 'takeover').
 */
export const TAKEOVER_EVENTS = ['takeover', 'handback', 'left'];

/** Most people in a face stack; the assistant comes on top of these. */
export const STACK_PEOPLE_MAX = 4;

export const ONLINE_NOW = 'Online now';
export const REPLY_SOON = "We'll reply soon";

/**
 * The AI assistant's face when it answers this widget (config.assistant_online): its name (the agent
 * name) and an https picture (theme.logo_url) or null (the chat icon then). Null when the AI is off.
 */
export function assistantFrom(config) {
  if (!config || config.assistant_online !== true) return null;
  return {
    name: String(config.agent_name || '').trim() || 'AI assistant',
    avatarUrl: safeHttpsUrl(config.theme?.logo_url),
  };
}

/**
 * The AI's face for the stacks (Chris 17 Dec 2026: "make sure that the marker is red not green"): assistantFrom()'s, plus
 * `offline` — true when the AI is on but can't answer (config.assistant_offline: the widget-wide daily cap or no credits;
 * or `chatOffline`, this conversation's daily limit from a chat response). Offline it is still shown, with a red dot,
 * and never counted as online. Null when the AI is off (the face is hidden, as before).
 */
export function assistantFace(config, chatOffline = false) {
  if (!config) return null;
  const offline = config.assistant_online === true ? chatOffline === true : config.assistant_offline === true;
  if (config.assistant_online !== true && !offline) return null;
  return {
    name: String(config.agent_name || '').trim() || 'AI assistant',
    avatarUrl: safeHttpsUrl(config.theme?.logo_url),
    offline,
  };
}

/**
 * This conversation's own answer from a chat response (GET/POST messages, /submit, /flow-answer): true while the AI
 * can't answer this chat (data.assistant_offline), false when it can, null when the response doesn't say (older API).
 */
export function chatAssistantOffline(data) {
  if (!data || typeof data.assistant_offline !== 'boolean') return null;
  return data.assistant_offline;
}

/**
 * The person handling the chat now, as their public sender, or null: the latest person event (a reply
 * from a rep, or their "Take over") in the last 12 h, unless an AI message or a "handback" came after it.
 * The server's rule (WidgetChatTakeover::handlerId); unknown times count as recent.
 */
export function handlingRep(messages, now = Date.now()) {
  let handler = null;
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || m.from !== 'team') continue;
    if (m.isAi || m.event === 'handback' || m.event === 'left') handler = null;
    else if (m.sender) handler = m;
  }
  if (!handler) return null;
  if (handler.sentAt instanceof Date && now - handler.sentAt.getTime() >= AI_RUN_GAP_MS) return null;
  return handler.sender;
}

const personKey = (p) => `${p.name}|${p.avatarUrl || ''}|${p.initials}`;

/**
 * The faces to stack, front first: the rep handling the chat, then the online team (each person once),
 * at most `max` people, then the assistant last. Each is { person } or { assistant }.
 * While someone handles the chat only they are shown (+ the assistant when its AI is on): Chris, 10 Nov 2026,
 * "the widget header shows only the current person".
 */
export function teamStack({ team = [], handler = null, assistant = null, max = STACK_PEOPLE_MAX } = {}) {
  const seen = new Set();
  const people = [];
  const candidates = handler && typeof handler.name === 'string' ? [handler] : (Array.isArray(team) ? team : []);
  for (const p of candidates) {
    if (!p || typeof p.name !== 'string' || seen.has(personKey(p))) continue;
    seen.add(personKey(p));
    people.push(p);
  }
  const faces = people.slice(0, Math.max(0, max)).map((person) => ({ person }));
  if (assistant) faces.push({ assistant });
  return faces;
}

/** The header's title: the business's name (Chris: "Stasht Support"), else the agent's, else "Chat with us". */
export function headerTitle(config) {
  for (const value of [config?.business_name, config?.agent_name]) {
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return 'Chat with us';
}

/**
 * "Online now" with anyone online, the assistant included (it always answers); else "We'll reply soon".
 * Outside business hours (config.team_back_at, Chris 11 Nov 2026) with nobody online: "Team back at 7:00 AM EST
 * today" — the same time the assistant gives — so the header never claims the team is in.
 */
export function headerStatusText(team, assistant, backAt = null) {
  const people = (team || []).length > 0;
  const back = typeof backAt === 'string' ? backAt.trim().slice(0, 60) : '';
  if (!people && back) return `Team back at ${back}`;
  return people || assistant ? ONLINE_NOW : REPLY_SOON;
}

/** The teaser's line beside the faces: "2 online" (people only), "Online now" for the assistant alone, else ''. */
export function teaserOnlineText(team, assistant) {
  const people = (team || []).length;
  if (people > 0) return onlineCountText(team);
  return assistant ? ONLINE_NOW : '';
}

/**
 * The callout's count beside the stack (Chris's Front Desk design): people only, "3 online"; one person reads
 * "Online now" (a count of one means little), as does the assistant alone; nobody: ''.
 */
export function calloutCountText(team, assistant) {
  const people = (team || []).length;
  if (people > 1) return onlineCountText(team);
  return people === 1 || assistant ? ONLINE_NOW : '';
}

/** People the header has room for: two on a narrow (phone) panel, else four. */
export function stackPeopleMax(panelW) {
  return Number(panelW) > 0 && Number(panelW) < 360 ? 2 : STACK_PEOPLE_MAX;
}

// --- Links in chat bubbles (ClickUp wdy2xh1tdp) ---------------------------------------------------
// The AI gives the business's own page links ("our hours are at https://…/hours"), so every bubble
// makes https:// URLs clickable. Split here as plain data; the embed builds text nodes and <a>s.

// ONE strict ASCII URL grammar, character for character the same as WidgetAiLinks::URL_GRAMMAR on the
// server (and components/leads/LinkifiedText.tsx), so the server's link guard and the browser always
// read the same URL: it ends at whitespace, quotes, <, >, `, a backslash or anything non-ASCII, and
// its authority is only letters, digits, dots and hyphens (plus a port).
export const URL_GRAMMAR = 'https?://([A-Za-z0-9.\\-]+)(?::[0-9]+)?(?:[/?#][!#-&(-;=?-\\[\\]-_a-z~%]*)?';
// Sentence punctuation after a URL that isn't part of it (same set as WidgetAiLinks::TRAILING).
const URL_TRAILING = /[.,;:!?)]+$/;

/**
 * Text split into plain parts and https links: [{ text }, { text, href }, …]. A link's text is the
 * URL without "https://"; its href is the full URL. Only https: URLs become links, and never one
 * whose authority runs into "\" or "@" or that the browser would read as another host.
 */
export function linkParts(body) {
  const text = String(body ?? '');
  const parts = [];
  const re = new RegExp(URL_GRAMMAR, 'gi');
  let last = 0;
  let match;
  while ((match = re.exec(text)) !== null) {
    const after = text[match.index + match[0].length];
    if (after === '\\' || after === '@') {
      // Browsers would read another host here: the whole run stays plain text.
      const run = /^\S*/.exec(text.slice(match.index))[0];
      re.lastIndex = match.index + Math.max(run.length, 1);
      continue;
    }
    const raw = match[0].replace(URL_TRAILING, '');
    const href = linkHref(raw, match[1]);
    if (!href) continue;
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: raw.replace(/^https:\/\//i, ''), href });
    last = match.index + raw.length;
  }
  if (last < text.length || parts.length === 0) parts.push({ text: text.slice(last) });
  return parts;
}

/** The https URL to link, or null when it isn't https or the browser reads a different host than the text shows. */
function linkHref(raw, literalHost) {
  if (raw.includes('\\') || !/^https:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    // The host capture can swallow a sentence's full stop ("…at https://site.com."): URL_TRAILING already took it
    // off raw, so take it off the compared host too (5 Dec 2026: such links stayed plain text).
    const shown = String(literalHost).toLowerCase().replace(/\.+$/, '');
    if (url.protocol !== 'https:' || url.hostname !== shown) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Lowercase hostname without a leading www. (www.site.com and site.com are one site), or ''. */
export function siteHost(urlOrOrigin) {
  try {
    const host = new URL(String(urlOrOrigin)).hostname.toLowerCase().replace(/\.$/, '');
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return '';
  }
}

/**
 * How a chat link opens. A page on the site the widget is running on replaces that page (target
 * _top: the visitor's site navigates and the chat carries on there); anything else opens a new tab.
 */
export function linkTarget(href, hostPageOrigin) {
  const host = siteHost(href);
  if (host && host === siteHost(hostPageOrigin)) return { target: '_top' };
  return { target: '_blank', rel: 'noopener noreferrer' };
}

/** How long after following a same-site chat link the next page reopens the chat panel. */
export const REOPEN_AFTER_LINK_MS = 60 * 1000;

/** Whether the panel should open by itself: a same-site chat link was followed a moment ago (stored ms). */
export function shouldReopenChat(stored, now = Date.now()) {
  const at = Number(stored);
  return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at <= REOPEN_AFTER_LINK_MS;
}

// --- Click-through around the widget (wdy2xh1tjc) -------------------------------------------
// The iframe is a rectangle, but most of it is transparent: the shadow padding, and when closed
// the empty space beside the launcher under the callout. An iframe takes every click inside its
// rectangle, so the host page's links there went dead. The embed reports the parts that are
// actually visible ("hit rects", in iframe coordinates) and the loader clips the iframe to them
// with clip-path, which also takes the clipped-out area out of hit-testing.
//
// sanitizeHitRects and hitClipPath are copied verbatim into widget-loader.js (a classic script on
// the customer's page, so it can't import this module); the tests check the two copies match.

/**
 * Room kept around each visible part so rounded corners and the near shadow aren't cut. Bottom is largest: shadows
 * fall down. Wider since Chris's Front Desk design (9 Dec 2026): its panel and callout shadows are softer and reach
 * further (0 20px 46px -12px), and a cut there shows as a hard line on the host page.
 */
export const HIT_PAD = { top: 8, x: 18, bottom: 28 };
export const HIT_RECTS_MAX = 6;

/** One visible part's hit rect from its bounding box (iframe coordinates) and corner radius. */
export function hitRectFor(box, radius = 0, pad = HIT_PAD) {
  const x = Math.floor(box.left - pad.x);
  const y = Math.floor(box.top - pad.top);
  const right = Math.ceil(box.left + box.width + pad.x);
  const bottom = Math.ceil(box.top + box.height + pad.bottom);
  return { x, y, w: right - x, h: bottom - y, r: Math.max(0, Math.round(radius + Math.min(pad.x, pad.top))) };
}

/**
 * The embed's hit rects, checked before they shape the iframe on the customer's page: an array of
 * 1..6 { x, y, w, h, r? } plain numbers, clamped to the frame. Anything unexpected returns null,
 * which means "no clip" (the whole iframe stays clickable, as before this fix).
 */
export function sanitizeHitRects(raw, frameW, frameH) {
  var MAX = 6;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX) return null;
  var W = frameW, H = frameH;
  if (typeof W !== 'number' || typeof H !== 'number' || !(W > 0) || !(H > 0) || !isFinite(W) || !isFinite(H)) return null;
  var num = function (n) { return typeof n === 'number' && isFinite(n); };
  var clamp = function (n, max) { return Math.max(0, Math.min(max, n)); };
  var round = function (n) { return Math.round(n * 100) / 100; };
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var r = raw[i];
    if (!r || typeof r !== 'object') return null;
    var rad = r.r === undefined ? 0 : r.r;
    if (!num(r.x) || !num(r.y) || !num(r.w) || !num(r.h) || !num(rad) || r.w < 0 || r.h < 0) return null;
    var x0 = clamp(r.x, W), y0 = clamp(r.y, H), x1 = clamp(r.x + r.w, W), y1 = clamp(r.y + r.h, H);
    if (x1 - x0 < 1 || y1 - y0 < 1) continue; // nothing of it inside the frame
    out.push({
      x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0),
      r: round(Math.max(0, Math.min(rad, (x1 - x0) / 2, (y1 - y0) / 2))),
    });
  }
  return out.length ? out : null;
}

// --- Shadows drawn on the host page (Chris's Front Desk design, 9 Dec 2026) ----------------------------------------
// The design's soft shadows reach up to ~54 px beyond the panel, the callout and the launcher. Inside the clipped frame
// they needed that much room (HIT_PAD and the embed's own pads), and every padded pixel swallowed the host page's
// clicks: up to 48 px around the widget. A loader that says so (?shade=1, only where it can clip) draws those shadows
// on the host page instead, in a layer under the frame that never takes a click; the frame is then clipped to the
// visible parts with only a few pixels for focus rings and the callout's tail (SHADE_HIT_PAD), and the embed draws no
// shadows of its own. SHADE_SHADOWS and sanitizeShadeRects are copied verbatim into widget-loader.js (<host-shade>).

/** Room around a visible part when the host page draws its shadow: focus rings (2 px + 2 px offset) and hover lifts. */
export const SHADE_HIT_PAD = { top: 6, x: 6, bottom: 6 };
/** The callout's: its tail hangs about 10 px below the card. */
export const SHADE_CALLOUT_HIT_PAD = { top: 6, x: 6, bottom: 12 };

/** One visible part's shadow rect (iframe coordinates), its corner radius and kind (SHADE_SHADOWS). */
export function shadeRectFor(box, radius, kind) {
  const round = (n) => Math.round(n * 100) / 100;
  return { x: round(box.left), y: round(box.top), w: round(box.width), h: round(box.height), r: round(radius), k: kind };
}

/**
 * The shadows of widget-embed.html's .panel, .callout and .launcher, by kind. The loader draws only these, picked by
 * kind: the iframe never sends CSS text to the customer's page.
 */
export var SHADE_SHADOWS = {
  panel: '0 22px 51px -12px rgba(20, 17, 14, .34), 0 3px 11px -4px rgba(20, 17, 14, .14)',
  callout: '0 20px 48px -14px rgba(20, 17, 14, .36), 0 2px 9px -4px rgba(20, 17, 14, .12)',
  launcher: '0 13px 29px -8px rgba(20, 17, 14, .45)',
};

/**
 * The embed's shadow rects, checked before the loader draws them on the customer's page: up to 6 { x, y, w, h, r, k }
 * with plain numbers clamped to the frame and k one of SHADE_SHADOWS's kinds; `pop` marks the callout's entrance.
 * Anything unexpected returns [] (no shadows drawn).
 */
export function sanitizeShadeRects(raw, frameW, frameH) {
  var MAX = 6;
  if (!Array.isArray(raw) || raw.length > MAX) return [];
  var W = frameW, H = frameH;
  if (typeof W !== 'number' || typeof H !== 'number' || !(W > 0) || !(H > 0) || !isFinite(W) || !isFinite(H)) return [];
  var num = function (n) { return typeof n === 'number' && isFinite(n); };
  var clamp = function (n, max) { return Math.max(0, Math.min(max, n)); };
  var round = function (n) { return Math.round(n * 100) / 100; };
  var out = [];
  for (var i = 0; i < raw.length; i++) {
    var r = raw[i];
    if (!r || typeof r !== 'object') return [];
    if (!Object.prototype.hasOwnProperty.call(SHADE_SHADOWS, r.k)) return [];
    if (!num(r.x) || !num(r.y) || !num(r.w) || !num(r.h) || !num(r.r) || r.w < 0 || r.h < 0) return [];
    var x0 = clamp(r.x, W), y0 = clamp(r.y, H), x1 = clamp(r.x + r.w, W), y1 = clamp(r.y + r.h, H);
    if (x1 - x0 < 1 || y1 - y0 < 1) continue;
    out.push({
      x: round(x0), y: round(y0), w: round(x1 - x0), h: round(y1 - y0),
      r: round(Math.max(0, Math.min(r.r, (x1 - x0) / 2, (y1 - y0) / 2))), k: r.k, pop: r.pop === true,
    });
  }
  return out;
}

/** CSS clip-path for sanitized hit rects: one clockwise (rounded) rectangle subpath each, so they add up. */
export function hitClipPath(rects) {
  var f = function (n) { return String(Math.round(n * 100) / 100); };
  var d = [];
  for (var i = 0; i < rects.length; i++) {
    var x = rects[i].x, y = rects[i].y, w = rects[i].w, h = rects[i].h, r = rects[i].r || 0;
    if (r > 0) {
      var a = 'A' + f(r) + ' ' + f(r) + ' 0 0 1 ';
      d.push('M' + f(x + r) + ' ' + f(y) + 'H' + f(x + w - r) + a + f(x + w) + ' ' + f(y + r)
        + 'V' + f(y + h - r) + a + f(x + w - r) + ' ' + f(y + h)
        + 'H' + f(x + r) + a + f(x) + ' ' + f(y + h - r)
        + 'V' + f(y + r) + a + f(x + r) + ' ' + f(y) + 'Z');
    } else {
      d.push('M' + f(x) + ' ' + f(y) + 'H' + f(x + w) + 'V' + f(y + h) + 'H' + f(x) + 'Z');
    }
  }
  return "path('" + d.join(' ') + "')";
}

// --- Where the widget shows ------------------------------------------------------------------
// Chris, 2026-10-06: a customer's site template is also used by their admin pages, so the widget
// showed inside their admin; "it should be for front end only".
//
// 1. Admin pages are always skipped. The loader checks this before it injects anything (no frame,
//    no request). ADMIN_PATH_SEGMENTS and isAdminPath are copied verbatim into widget-loader.js
//    between <admin-skip> markers (tests/widget/widget-paths.test.mjs checks they match), so they
//    stay ES5 and DOM-free.
// <admin-skip>
var ADMIN_PATH_SEGMENTS = ['admin', 'wp-admin', 'administrator', 'wp-login.php'];

function isAdminPath(pathname) {
  if (typeof pathname !== 'string') return false;
  var first = pathname.split('/')[1] || '';
  try { first = decodeURIComponent(first); } catch (e) { /* malformed escape: compare as is */ }
  return ADMIN_PATH_SEGMENTS.indexOf(first.toLowerCase()) !== -1;
}
// </admin-skip>
export { ADMIN_PATH_SEGMENTS, isAdminPath };

// 2. Owner decision 2026-10-15 (ClickUp wdy2xh28hp), replacing "Don't show on these pages": a widget
//    shows on its website's home page only, plus the pages in its "Also show on these pages" list
//    (config.shown_paths): "/contact", or "/inventory/*" for a whole section. Rules match the
//    server's WidgetShownPaths and the builder's shownPathFromInput (components/widgets/widgetHelpers.ts).
//    The old config.hidden_paths is ignored.
export const SHOWN_PATHS_MAX = 20;
export const SHOWN_PATH_LENGTH_MAX = 200;

const withoutTrailingSlash = (p) => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);
const escapeRegex = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** The path and, when it differs, its percent-decoded form, each without a trailing slash. */
function pathCandidates(path) {
  const candidates = [withoutTrailingSlash(path)];
  try {
    const decoded = withoutTrailingSlash(decodeURIComponent(path));
    if (decoded !== candidates[0]) candidates.push(decoded);
  } catch { /* malformed escape: raw path only */ }
  return candidates;
}

const HOME_PAGE = /^\/(?:index\.(?:html?|php))?$/i;

/** "/", "/index.html", "/index.htm" or "/index.php" (any case, trailing slash ignored). */
export function isHomePath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false;
  return pathCandidates(path).some((c) => HOME_PAGE.test(c));
}

/** A pattern as a whole-path, case-insensitive regex; null for an entry that can't be a page address. */
function pagePatternRegex(raw) {
  if (typeof raw !== 'string') return null;
  const pattern = withoutTrailingSlash(raw.trim());
  if (!pattern.startsWith('/') || pattern.length > SHOWN_PATH_LENGTH_MAX) return null;
  // "/inventory/*" also covers "/inventory" itself: a section includes its own front page.
  if (pattern.length > 2 && pattern.endsWith('/*')) {
    return new RegExp('^' + pattern.slice(0, -2).split('*').map(escapeRegex).join('.*') + '(?:/.*)?$', 'i');
  }
  // Elsewhere * matches any characters, "/" included.
  return new RegExp('^' + pattern.split('*').map(escapeRegex).join('.*') + '$', 'i');
}

/** True when the path matches one of the patterns: whole path, case-insensitive, trailing slash ignored, raw or decoded. */
export function pathMatchesAny(path, patterns) {
  if (typeof path !== 'string' || !path.startsWith('/') || !Array.isArray(patterns)) return false;
  const candidates = pathCandidates(path);
  return patterns.some((raw) => {
    const re = pagePatternRegex(raw);
    return !!re && candidates.some((c) => re.test(c));
  });
}

/**
 * Should the widget show on the host page whose path (location.pathname) the loader passed as ?path=?
 * - Admin pages: never, even when listed (the loader already skips them; this is the backstop).
 * - The home page: always.
 * - Any other page: only when it matches one of the widget's shown_paths.
 * - No usable path: shown (fail open). Every loader since 2026-10-06 passes ?path=, and
 *   widget-loader.js is served with a 5-minute cache (public/.htaccess), so a request without it can
 *   only come from a loader copy someone saved and hosts themselves. Hiding there would make the
 *   widget vanish everywhere with no way for the owner to tell why; showing keeps the old behaviour.
 */
export function pathShown(path, patterns) {
  if (typeof path !== 'string' || !path.startsWith('/')) return true;
  if (isAdminPath(path)) return false;
  if (isHomePath(path)) return true;
  return pathMatchesAny(path, patterns);
}

// 3. "Hide on these pages" (Chris 11 Nov 2026: no chat on a shop's catalogue page). config.hide_paths
//    uses the same page addresses and matching as shown_paths, and wins over everything: a listed page
//    never shows the widget, even the home page. An API without the setting sends none: nothing hidden.

/**
 * Should the widget show on this host page (location.pathname) with this config? The home page and
 * shown_paths say where it may show (pathShown); hide_paths then removes pages. No usable path: as
 * pathShown (shown). The loader reports SPA navigation, so the embed calls this again on each new path.
 */
/**
 * "Initiate chat response" (Chris, 12 Dec 2026: on the home page, not on interior pages): may the greeting card pop up
 * on its own on this page? config.theme.greeting_pages: 'all', 'home', or 'off'. Unset means 'home' (Chris, 12 Dec 2026:
 * "a reasonable default is the callout on the home page only"); a saved 'all' stays 'all'. The launcher always shows.
 */
export function greetingShownOn(path, config) {
  const setting = config?.theme?.greeting_pages;
  if (setting === 'off') return false;
  if (setting === 'all') return true;
  return isHomePath(path);
}

/**
 * The greeting card pops up by itself only in the visitor's first browser session on the site (Chris, 17 Dec 2026: "It
 * should show up on first browser session. Thats it. then they will know that chat is there"). Both stores are the
 * widget frame's own (Studio's origin, partitioned per top-level site): `local` remembers that a first session happened,
 * `session` (this tab's session) marks the session that was the first, so its reloads and other pages still qualify.
 * A visitor with a saved conversation already knows the chat is there: not a first session. Storage that is missing or
 * throws never stops the widget: it then behaves as a first visit, as before this change. Page flows' pop-ups are not
 * affected (they are the owner's per-page prompts).
 */
export function greetingSeenKey(widgetId) {
  return `stasht-widget-greeting-seen:${widgetId}`;
}

export function greetingSessionKey(widgetId) {
  return `stasht-widget-greeting-session:${widgetId}`;
}

export function greetingFirstSession(widgetId, local, session, now = Date.now()) {
  const read = (store, key) => {
    try { return store ? store.getItem(key) : null; } catch { return null; }
  };
  const write = (store, key, value) => {
    try { store?.setItem(key, value); } catch { /* storage blocked: nothing remembered */ }
  };
  if (read(session, greetingSessionKey(widgetId)) === '1') return true;
  if (read(local, greetingSeenKey(widgetId)) !== null) return false;
  if (read(local, chatStorageKey(widgetId)) !== null) {
    write(local, greetingSeenKey(widgetId), String(now));
    return false;
  }
  write(session, greetingSessionKey(widgetId), '1');
  write(local, greetingSeenKey(widgetId), String(now));
  return true;
}

export function widgetShownOn(path, config) {
  if (!pathShown(path, config?.shown_paths)) return false;
  return !pathMatchesAny(path, config?.hide_paths);
}

// ---- Front Desk context flows (Dec 2026) ---------------------------------------------------------------
// A widget's scripted conversation: its questions arrive as team messages carrying `flow_step`
// ({run_id, step_id, type, options[{id, label}], answered}). Radio and button questions show their answers
// as chips under the bubble, a checkbox question a checklist with "Continue"; tapping posts
// /widgets/{id}/flow-answer. A text question has no chips: the visitor's next typed message is its answer.
// Typing instead of tapping a choice ends the flow on the server (D4), so the typing box always works.
// A Visitor question (Chris, 31 Dec 2026) shows its Continue button; the typing box asks its questions.
//
// The embed reaches all of these through `import * as core` (never a named import), guarded: with an older
// cached widget-core.js, messages have no `flowStep` and the questions read as plain bubbles.

export const FLOW_STEP_TYPES = ['radio', 'buttons', 'checkbox', 'text'];
export const FLOW_CHOICE_TYPES = ['radio', 'buttons', 'checkbox'];
export const FLOW_CONTINUE = 'Continue';
// The Visitor question step (Chris, 31 Dec 2026): the visitor types their own questions (the typing box), the AI answers
// each one, and a Continue button (its own label; none on the last step of its path) moves the flow on.
export const FLOW_QUESTION_TYPE = 'visitor_question';
export const FLOW_DEFAULT_CONTINUE = 'Continue';
// How the server writes a choice answer into the visitor's bubble: the chosen labels, in the step's order.
export const FLOW_ANSWER_JOIN = ', ';

/** A scripted question's choices from the API, or null when it isn't one (or is malformed). */
export function flowStepFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!Number.isInteger(raw.run_id) || raw.run_id <= 0) return null;
  if (typeof raw.step_id !== 'string' || raw.step_id === '') return null;
  if (raw.type === FLOW_QUESTION_TYPE) {
    const label = typeof raw.continue_label === 'string' && raw.continue_label.trim() !== '' ? raw.continue_label.trim() : null;
    return { runId: raw.run_id, stepId: raw.step_id, type: FLOW_QUESTION_TYPE, options: [], continueLabel: label, answered: raw.answered === true };
  }
  if (!FLOW_STEP_TYPES.includes(raw.type)) return null;
  const options = (Array.isArray(raw.options) ? raw.options : [])
    .filter((o) => o && typeof o.id === 'string' && o.id !== '' && typeof o.label === 'string' && o.label.trim() !== '')
    .map((o) => ({ id: o.id, label: o.label }));
  if (FLOW_CHOICE_TYPES.includes(raw.type) && options.length === 0) return null;
  // A quote form (2 Jan 2027): a text question with usable fields keeps them (an older API sends none).
  const fields = raw.type === 'text' ? flowFormFieldsFrom(raw.fields) : null;
  return { runId: raw.run_id, stepId: raw.step_id, type: raw.type, options, answered: raw.answered === true, ...(fields ? { fields } : {}) };
}

/**
 * One question of one run: "{runId}:{stepId}". Step ids come from the flow's snapshot, so the same flow run
 * again (a new chat in the same page view) repeats them; anything the page remembers per question is keyed by this.
 */
export function flowStepKey(step) {
  return `${step.runId}:${step.stepId}`;
}

/** POST: a tapped answer to a scripted question. Built like messagesUrl. */
export function flowAnswerUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/flow-answer`;
}

/** The fetch() options for /flow-answer: the chat headers (token included) plus a JSON body. */
export function flowAnswerRequest(headers, { runId, stepId, optionIds = undefined, text = undefined }) {
  const body = { run_id: runId, step_id: stepId };
  if (Array.isArray(optionIds)) body.option_ids = optionIds;
  if (typeof text === 'string') body.text = text;
  return { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

/** The visitor's first message after messages[index], or null. */
function visitorMessageAfter(messages, index) {
  for (let i = index + 1; i < messages.length; i += 1) {
    if (messages[i].from === 'visitor') return messages[i];
  }
  return null;
}

/**
 * Has the question at messages[index] been answered? The server says so (`answered`), or the visitor has
 * written since (tapped, or typed: D4 ends the flow), or this page marked it (`done`, flowStepKey()s: a 409 said it's no
 * longer the current question). A Visitor question stays open while the visitor asks; it closes once a person is in
 * the chat (their join or reply: the flow stopped on the server) or the run moved on to another of its steps.
 */
export function flowStepAnswered(messages, index, done = null) {
  const step = messages[index]?.flowStep;
  if (!step) return false;
  if (step.answered || (done ? done.has(flowStepKey(step)) : false)) return true;
  if (step.type === FLOW_QUESTION_TYPE) return personOrNextStepAfter(messages, index, step);
  return visitorMessageAfter(messages, index) !== null;
}

/** A person's message or join after messages[index] (never a hand back or a leave), or a later step of the same run. */
function personOrNextStepAfter(messages, index, step) {
  for (let i = index + 1; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.from === 'team' && !m.isAi && m.event !== 'handback' && m.event !== 'left') return true;
    if (m.flowStep && m.flowStep.runId === step.runId && m.flowStep.stepId !== step.stepId) return true;
  }
  return false;
}

/**
 * Which options an answered question's chips show as chosen: matched by label against the visitor's
 * message that follows it, which the server writes as the chosen labels joined with ", " in the step's
 * option order. A radio/buttons answer is one whole label; a checklist answer is the subset of labels (in
 * order) that joins to exactly that text, so labels containing ", " still match. Anything else (the
 * visitor typed instead) highlights nothing.
 */
export function flowChosenIds(messages, index) {
  const step = messages[index]?.flowStep;
  if (!step) return [];
  const answer = visitorMessageAfter(messages, index);
  if (!answer) return [];
  const body = answer.body.trim();
  if (step.type !== 'checkbox') {
    const hit = step.options.find((o) => o.label.trim() === body);
    return hit ? [hit.id] : [];
  }
  const opts = step.options;
  const walk = (from, rest) => {
    for (let i = from; i < opts.length; i += 1) {
      const label = opts[i].label.trim();
      if (rest === label) return [opts[i].id];
      if (rest.startsWith(label + FLOW_ANSWER_JOIN)) {
        const tail = walk(i + 1, rest.slice(label.length + FLOW_ANSWER_JOIN.length));
        if (tail) return [opts[i].id, ...tail];
      }
    }
    return null;
  };
  return walk(0, body) || [];
}

/** The newest choice question still waiting for the visitor, or null. Its first chip takes the focus once. */
export function activeFlowStep(messages, done = null) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const step = messages[i].flowStep;
    if (!step) continue;
    if (!FLOW_CHOICE_TYPES.includes(step.type) || flowStepAnswered(messages, i, done)) return null;
    return messages[i];
  }
  return null;
}

/**
 * The chips (or checklist) under a scripted question, built with the embed's own DOM builder `h` (never
 * innerHTML), or null for a text question. Options:
 * - answered (or the step's own `answered`): render disabled; `chosen` (option ids) shows pressed / ticked.
 * - sending: the ids on their way; every chip is disabled and those show pressed.
 * - onPick(optionIds): a chip tapped, or the checklist's Continue.
 * - onToggle(optionId, checked): a checklist box ticked or unticked (the embed keeps the ticks across redraws,
 *   passing them back as `chosen` while the question is open).
 * The colours are the widget's brand colour (--brand in widget-embed.html).
 */
export function flowStepView(h, message, {
  answered: answeredHere = false, chosen = [], sending = null, onPick = () => {}, onToggle = () => {},
} = {}) {
  const step = message?.flowStep;
  // A Visitor question: only its Continue (the typing box asks the questions); nothing once closed or on the last step.
  if (step?.type === FLOW_QUESTION_TYPE) {
    if (answeredHere || step.answered || !step.continueLabel) return null;
    return h('div', { class: 'flow', 'data-flow-step': flowStepKey(step) },
      h('button', { class: 'send fcontinue', type: 'button', disabled: Array.isArray(sending), onclick: () => onPick([]) }, step.continueLabel));
  }
  if (!step || !FLOW_CHOICE_TYPES.includes(step.type)) return null;
  const answered = answeredHere || step.answered;
  const locked = answered || Array.isArray(sending);
  const on = new Set(Array.isArray(sending) ? sending : chosen);

  if (step.type === 'checkbox') {
    const inputs = [];
    const cont = !answered && h('button', {
      class: 'send fcontinue', type: 'button', disabled: !on.size || locked,
      onclick: () => onPick(inputs.filter((i) => i.checked).map((i) => i.value)),
    }, FLOW_CONTINUE);
    const rows = step.options.map((o) => {
      const input = h('input', {
        type: 'checkbox', value: o.id, checked: on.has(o.id), disabled: locked,
        onchange: () => {
          onToggle(o.id, input.checked);
          if (cont) cont.disabled = !inputs.some((i) => i.checked);
        },
      });
      input.value = o.id;
      inputs.push(input);
      return h('label', { class: 'fbox' }, input, h('span', {}, o.label));
    });
    return h('fieldset', { class: answered ? 'flow fcheck done' : 'flow fcheck', 'data-flow-step': flowStepKey(step) },
      h('legend', { class: 'sr' }, message.body), rows, cont);
  }

  const radio = step.type === 'radio';
  return h('div', { class: answered ? 'flow done' : 'flow', role: 'group', 'aria-label': message.body, 'data-flow-step': flowStepKey(step) },
    step.options.map((o) => h('button', {
      class: radio ? 'fchip radio' : 'fchip', type: 'button', 'aria-pressed': on.has(o.id) ? 'true' : 'false', disabled: locked,
      onclick: () => onPick([o.id]),
    }, radio && h('span', { class: 'fdot' }), h('span', {}, o.label))));
}

// ---- Quote form fields (Chris, 2 Jan 2027) ----------------------------------------------------------------------------
// A text question with `fields` is a form: the visitor fills in every field, then Send posts them at once (live chat:
// /flow-answer; the start-page walk: kept as the step's flow answer, its files uploaded once the lead exists, /flow-files).
// The web API's FlowForm and Studio's flowFields.ts have the same limits and messages. The embed reaches these through
// `core.` with typeof guards: an older widget-core.js shows a form step as a text question.

export const FLOW_FORM_TYPES = ['short_text', 'long_text', 'number', 'email', 'phone', 'date', 'dropdown', 'upload'];
export const FLOW_FORM_VALUE_MAX = { short_text: 200, long_text: 1000, number: 20, email: 200, phone: 40, date: 10, dropdown: 36 };
export const FLOW_FORM_MAX_FIELDS = 12;
export const FLOW_FORM_TEXT_MAX = 4000;
export const FLOW_FORM_SEND = 'Send';
export const FLOW_FORM_MESSAGES = {
  required: 'This field is required.', email: BAD_EMAIL, phone: BAD_MOBILE, number: 'Enter a number.', date: 'Enter a date.',
  choice: 'Choose an option.', tooLong: 'This is too long.', empty: 'Fill in at least one field.', files: 'You can attach up to 3 files per message.',
};
const FORM_ID = /^[A-Za-z0-9-]{1,36}$/;

/**
 * A quote form's email, checked as the server's FILTER_VALIDATE_EMAIL decides the common cases: an ASCII local part
 * (no leading, trailing or doubled dot, at most 64), a domain of labels (letters, digits, inner hyphens, at most 63
 * each) ending in a TLD that isn't all digits. Stricter than the server only for quoted local parts and [IP] domains.
 * The contact form keeps isPlausibleEmail. Studio's flowFields.ts formEmailOk is the same rule.
 */
export function flowFormEmailOk(raw) {
  const v = String(raw ?? '').trim();
  const at = v.lastIndexOf('@');
  if (at < 1 || v.length > 254) return false;
  const local = v.slice(0, at);
  const labels = v.slice(at + 1).split('.');
  if (local.length > 64 || !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local)) return false;
  if (labels.length < 2 || labels.some((l) => !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l))) return false;
  return !/^\d+$/.test(labels[labels.length - 1]);
}

/** A quote form's phone as the server's PhoneCanonicalizer::toE164: its E.164 form, or null when it isn't usable. */
export function flowFormPhoneE164(raw) {
  const v = String(raw ?? '').trim();
  if (v === '') return null;
  const digits = v.replace(/\D+/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits[0] === '1') return `+${digits}`;
  if (v.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  return null;
}

/** A picked file's name as the walk records it: at most 255 characters (the server's cap), its extension kept. */
export function flowFormFileName(name) {
  const n = String(name ?? '').trim();
  if (n.length <= 255) return n;
  const dot = n.lastIndexOf('.');
  const ext = dot > 0 && n.length - dot <= 16 ? n.slice(dot) : '';
  return n.slice(0, 255 - ext.length) + ext;
}

/** A step's fields from the API, checked (bad ones left out), or null when none is usable. */
export function flowFormFieldsFrom(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const f of raw.slice(0, FLOW_FORM_MAX_FIELDS)) {
    if (!f || typeof f.id !== 'string' || !FORM_ID.test(f.id) || typeof f.label !== 'string' || !f.label.trim() || !FLOW_FORM_TYPES.includes(f.type)) continue;
    const field = { id: f.id, label: f.label.trim(), type: f.type, required: f.required === true };
    if (f.type === 'dropdown') {
      field.options = (Array.isArray(f.options) ? f.options : []).filter((o) => o && typeof o.id === 'string' && typeof o.label === 'string' && o.label.trim()).map((o) => ({ id: o.id, label: o.label.trim() }));
      if (!field.options.length) continue;
    }
    out.push(field);
  }
  return out.length ? out : null;
}

const formDate = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; // 2027-02-30 is refused, as the server's
};
// The form's last upload field's id ('' with none): where a whole-form file error shows.
const lastUploadId = (fields) => { const ups = (fields || []).filter((f) => f.type === 'upload'); return ups.length ? ups[ups.length - 1].id : ''; };

/** Errors by field id (the server's FlowForm::resolve rules; '' = nothing filled in). `files`: { fieldId: File[] }. */
export function flowFormErrors(fields, values = {}, files = {}) {
  const errors = {};
  let count = 0;
  let answered = 0;
  for (const f of fields || []) {
    if (f.type === 'upload') {
      const n = (files[f.id] || []).length;
      count += n;
      if (n) answered += 1; else if (f.required) errors[f.id] = FLOW_FORM_MESSAGES.required;
      continue;
    }
    const v = String(values[f.id] ?? '').trim();
    if (!v) { if (f.required) errors[f.id] = FLOW_FORM_MESSAGES.required; continue; }
    answered += 1;
    if (v.length > FLOW_FORM_VALUE_MAX[f.type]) errors[f.id] = FLOW_FORM_MESSAGES.tooLong;
    else if (f.type === 'number' && !/^-?\d+(?:[.,]\d+)?$/.test(v)) errors[f.id] = FLOW_FORM_MESSAGES.number;
    else if (f.type === 'email' && !flowFormEmailOk(v)) errors[f.id] = FLOW_FORM_MESSAGES.email;
    else if (f.type === 'phone' && !flowFormPhoneE164(v)) errors[f.id] = FLOW_FORM_MESSAGES.phone;
    else if (f.type === 'date' && !formDate(v)) errors[f.id] = FLOW_FORM_MESSAGES.date;
    else if (f.type === 'dropdown' && !(f.options || []).some((o) => o.id === v)) errors[f.id] = FLOW_FORM_MESSAGES.choice;
  }
  if (count > CHAT_MAX_FILES) errors[lastUploadId(fields)] = FLOW_FORM_MESSAGES.files;
  if (!answered && !Object.keys(errors).length) errors[''] = FLOW_FORM_MESSAGES.empty;
  return errors;
}

/** "Label: value" lines, as the server writes the visitor's message. */
export function flowFormText(fields, values = {}, fileNames = {}) {
  const lines = [];
  for (const f of fields || []) {
    if (f.type === 'upload') { const n = (fileNames[f.id] || []).length; if (n) lines.push(`${f.label}: ${n === 1 ? '1 file' : `${n} files`}`); continue; }
    const v = String(values[f.id] ?? '').trim();
    if (!v) continue;
    lines.push(`${f.label}: ${f.type === 'dropdown' ? ((f.options || []).find((o) => o.id === v)?.label ?? v) : v}`);
  }
  return lines.join('\n').slice(0, FLOW_FORM_TEXT_MAX);
}

/** The `fields` object for /flow-answer (no upload values) or the walk's flow_answers (uploads as file names). */
export function flowFormPayload(fields, values = {}, fileNames = null) {
  const out = {};
  for (const f of fields || []) {
    if (f.type === 'upload') { const names = fileNames?.[f.id] || []; if (names.length) out[f.id] = names.slice(0, CHAT_MAX_FILES).map(flowFormFileName); continue; }
    const v = String(values[f.id] ?? '').trim();
    if (v) out[f.id] = v.slice(0, FLOW_FORM_VALUE_MAX[f.type]);
  }
  return out;
}

/** Picked files for one upload field, with the chat's limits counted across the whole form. */
export function flowFormFilesAccept(files, fieldId, picked) {
  const all = { ...(files || {}) };
  const queued = Object.values(all).reduce((n, list) => n + (list || []).length, 0);
  const { accepted, error } = acceptChatFiles(queued, Array.from(picked || []));
  all[fieldId] = [...(all[fieldId] || []), ...accepted];
  return { files: all, error };
}

/**
 * A quote form's card in the chat: each field's label (* when required), its control, its error under it, and Send. Null
 * when the message isn't a form question or it is answered. `files`: { fieldId: File[] } (only their names show here).
 * `icons` ({ file, close }) lets the embed draw its own icons; without them the chips use text.
 */
export function flowFormView(h, message, {
  values = {}, errors = {}, files = {}, sending = false, answered = false,
  onInput = () => {}, onPickFiles = () => {}, onRemoveFile = () => {}, onSend = () => {}, icons = {},
} = {}) {
  const step = message?.flowStep;
  if (!step || step.type !== 'text' || !Array.isArray(step.fields) || !step.fields.length) return null;
  if (answered || step.answered) return null;
  const rows = step.fields.map((f) => {
    const id = `ff-${step.stepId}-${f.id}`;
    const error = errors?.[f.id];
    const value = String(values?.[f.id] ?? '');
    const common = {
      id, name: f.id, class: error ? 'field is-err' : 'field', 'aria-required': f.required ? 'true' : false,
      'aria-invalid': error ? 'true' : false, 'aria-describedby': error ? `${id}-err` : false,
      oninput: (ev) => onInput(f.id, ev.target.value),
    };
    let control;
    if (f.type === 'long_text') control = h('textarea', { ...common, rows: 3, maxlength: FLOW_FORM_VALUE_MAX.long_text }, value);
    else if (f.type === 'dropdown') {
      control = h('select', { ...common, onchange: (ev) => onInput(f.id, ev.target.value) },
        h('option', { value: '', selected: value === '' }, 'Choose…'),
        (f.options || []).map((o) => h('option', { value: o.id, selected: value === o.id }, o.label)));
    } else if (f.type === 'upload') {
      const list = (files?.[f.id] || []);
      const picker = h('input', {
        type: 'file', id: `${id}-file`, multiple: true, hidden: true, tabindex: '-1', accept: CHAT_FILE_TYPES.join(','),
        onchange: (ev) => { onPickFiles(f.id, ev.target.files); ev.target.value = ''; },
      });
      control = [
        h('button', {
          id, class: error ? 'attach fadd is-err' : 'attach fadd', type: 'button', 'aria-label': `Add files: ${f.label}`, 'aria-required': f.required ? 'true' : false,
          'aria-invalid': error ? 'true' : false, 'aria-describedby': error ? `${id}-err` : false,
          onclick: () => picker.click?.(),
        }, 'Add files'),
        picker,
        list.length > 0 && h('div', { class: 'queue' }, list.map((file, i) => h('div', { class: 'chip' },
          icons.file && h('span', { class: 'ficon' }, icons.file()),
          h('span', { class: 'cname' }, file.name),
          h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${file.name}`, onclick: () => onRemoveFile(f.id, i) }, icons.close ? icons.close() : '×')))),
      ];
    } else {
      const attrs = {
        short_text: { type: 'text', maxlength: FLOW_FORM_VALUE_MAX.short_text },
        number: { type: 'text', inputmode: 'decimal', maxlength: FLOW_FORM_VALUE_MAX.number },
        email: { type: 'email', autocomplete: 'email', maxlength: FLOW_FORM_VALUE_MAX.email },
        phone: { type: 'tel', autocomplete: 'tel', maxlength: FLOW_FORM_VALUE_MAX.phone },
        date: { type: 'date' },
      }[f.type] || { type: 'text' };
      control = h('input', { ...common, ...attrs, value });
    }
    return h('div', { class: 'frow' },
      h('label', { class: 'flabel', for: id }, f.label, f.required && h('span', { class: 'req', 'aria-hidden': 'true' }, ' *')),
      control,
      error && h('p', { class: 'err', id: `${id}-err` }, error));
  });
  return h('form', { class: 'flow fform', novalidate: true, 'data-flow-step': flowStepKey(step), onsubmit: (ev) => ev.preventDefault() },
    rows,
    errors?.[''] && h('p', { class: 'err', role: 'alert' }, errors['']),
    h('button', { class: 'send', type: 'button', disabled: !!sending, onclick: () => onSend() }, sending ? 'Sending…' : FLOW_FORM_SEND));
}

/** /flow-answer for a form: JSON, or multipart when it has files (the browser sets the boundary: no Content-Type). */
export function flowFormRequest(headers, { runId, stepId, fields, values = {}, files = {} }) {
  const payload = flowFormPayload(fields, values, null);
  const items = Object.entries(files || {}).flatMap(([fieldId, list]) => (list || []).map((file) => ({ fieldId, file })));
  if (!items.length) {
    return { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ run_id: runId, step_id: stepId, fields: payload }) };
  }
  const body = new FormData();
  body.append('run_id', String(runId));
  body.append('step_id', stepId);
  for (const [id, v] of Object.entries(payload)) body.append(`fields[${id}]`, v);
  for (const { fieldId, file } of items.slice(0, CHAT_MAX_FILES)) { body.append('files[]', file); body.append('file_fields[]', fieldId); }
  const { 'Content-Type': _json, ...rest } = headers || {};
  return { method: 'POST', headers: rest, body };
}

export function flowFilesUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/flow-files`;
}

/** POST …/flow-files: a walk's form files, once the conversation exists. */
export function flowFilesRequest(headers, { stepId, items }) {
  const body = new FormData();
  body.append('step_id', stepId);
  for (const { fieldId, file } of (items || []).slice(0, CHAT_MAX_FILES)) { body.append('files[]', file); body.append('file_fields[]', fieldId); }
  const { 'Content-Type': _json, ...rest } = headers || {};
  return { method: 'POST', headers: rest, body };
}

// The walk's files after the lead (…/flow-files): tried again on a 503 (busy, nothing attached) or no network after these
// waits; a 409 means they were already sent. Anything else, or the waits used up, puts them back in the typing box.
export const FLOW_FILES_RETRY_MS = [2000, 5000, 10000];
export const FLOW_FILES_FAILED = "Your files couldn't be sent. Please attach them here.";

/** What to do after a …/flow-files try: 'done', 'retry' or 'failed'. status 0 = no network; attempt counts from 0. */
export function flowFilesOutcome(status, attempt) {
  if ((status >= 200 && status < 300) || status === 409) return 'done';
  if ((status === 503 || status === 0) && attempt < FLOW_FILES_RETRY_MS.length) return 'retry';
  return 'failed';
}

/** Files that couldn't go on the answer, for the typing box: at most 3 with what is already there (`queued` count). */
export function flowFilesBack(items, queued = 0) {
  return (items || []).map((i) => i.file).filter(Boolean).slice(0, Math.max(0, CHAT_MAX_FILES - queued));
}

/** A 422's errors by field id ('' for the whole form; `files` on the form's last upload field). */
export function flowFormServerErrors(json, fields = []) {
  const src = json && typeof json.errors === 'object' && json.errors ? json.errors : {};
  const out = {};
  for (const [key, list] of Object.entries(src)) {
    const text = Array.isArray(list) ? String(list[0] ?? '') : String(list ?? '');
    if (key.startsWith('fields.')) out[key.slice(7)] = text;
    else if (key === 'fields') out[''] = text;
    else if (key === 'files' || key.startsWith('files.')) out[lastUploadId(fields)] = text;
  }
  return out;
}

// ---- Page-triggered context flows (Chris, 7 Dec 2026) ------------------------------------------------------------
// A flow the owner set to start "On specific pages": the config's `page_flows` ({id, pages, ask_details, steps}).
// On a matching page the greeting card pops up with the flow's first question instead. "Ask first": the form opens
// when the visitor taps it, and /submit starts the flow (flow_id, flow_answers, page_path). "Ask after answers": the
// questions are asked here first, locally, and the form comes before the first step that needs the server (an AI step,
// a team handoff, or the end). The server replays the collected answers, so the routing below mirrors FlowRunner
// (resolveAnswer + target) exactly. The embed reaches all of these through `core.` with typeof guards: a cached older
// widget-core.js has none, and the widget then behaves as before (no page pop-ups).

export const PAGE_FLOWS_MAX = 10;
export const PAGE_FLOW_CHIPS_MAX = 4;
export const PAGE_FLOW_ANSWERS_MAX = 25;
export const PAGE_FLOW_DETAILS_PROMPT = 'Almost done. How can we reach you?';
const PAGE_FLOW_STEP_TYPES = ['message', 'radio', 'checkbox', 'buttons', 'text', 'ai', 'visitor_question', 'handoff'];
const PAGE_FLOW_SERVER_TYPES = ['ai', 'handoff'];
// Steps the visitor's details must come before on Ask after answers (a Visitor question needs a conversation to answer in).
const PAGE_FLOW_DETAILS_TYPES = ['ai', 'handoff', 'visitor_question'];

function pageFlowStepFrom(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || raw.id === '') return null;
  if (!PAGE_FLOW_STEP_TYPES.includes(raw.type)) return null;
  const options = (Array.isArray(raw.options) ? raw.options : [])
    .filter((o) => o && typeof o.id === 'string' && o.id !== '' && typeof o.label === 'string' && o.label.trim() !== '')
    .map((o) => ({ id: o.id, label: o.label, next: typeof o.next === 'string' && o.next !== '' ? o.next : 'next' }));
  const step = {
    id: raw.id,
    type: raw.type,
    // An AI step's prompt is the owner's private instruction, and the embed never shows an AI or handoff step's text
    // (the form comes first): ignored here even if an API sends it.
    prompt: typeof raw.prompt === 'string' && !PAGE_FLOW_SERVER_TYPES.includes(raw.type) ? raw.prompt : '',
    next: typeof raw.next === 'string' && raw.next !== '' ? raw.next : 'next',
    options,
  };
  // A Visitor question's button (its prompt is public; its AI instructions never reach the embed).
  if (raw.type === FLOW_QUESTION_TYPE) {
    step.continue_label = typeof raw.continue_label === 'string' && raw.continue_label.trim() !== '' ? raw.continue_label.trim() : FLOW_DEFAULT_CONTINUE;
  }
  // A quote form's fields (2 Jan 2027).
  if (raw.type === 'text') { const fields = flowFormFieldsFrom(raw.fields); if (fields) step.fields = fields; }
  if (typeof raw.segment_id === 'string' && raw.segment_id !== '') step.segment_id = raw.segment_id;
  // The Contact details node sits after this main-path step (Chris, 11 Dec 2026): the form comes once it's answered.
  else if (raw.details_after === true) step.details_after = true;
  return step;
}

/**
 * The config's page flows, checked: each {id, pages, askDetails: 'first' | 'after' | 'pricing' | 'never', steps}. [] for
 * an older API. 'pricing' ("Only for pricing", Chris 28 Dec 2026): asked as 'after', but an AI step is a free chat with
 * no form; the form comes when the visitor asks for pricing, the AI hands over, or the walk reaches a handoff or the end.
 * 'never' (the Contact details card removed, Chris 29 Dec 2026): the same chat, but a pricing ask gets an AI answer; the
 * form only comes when the AI hands over or before a handoff, never at the end.
 */
export function pageFlowsFrom(config) {
  const list = Array.isArray(config?.page_flows) ? config.page_flows : [];
  const flows = [];
  for (const raw of list) {
    if (!raw || !Number.isInteger(raw.id) || raw.id <= 0) continue;
    const pages = (Array.isArray(raw.pages) ? raw.pages : []).filter((p) => typeof p === 'string' && p.trim() !== '');
    const steps = (Array.isArray(raw.steps) ? raw.steps : []).map(pageFlowStepFrom).filter(Boolean);
    // A Visitor question with nothing after it on its path shows no Continue (the chat stays open).
    for (const s of steps) if (s.type === FLOW_QUESTION_TYPE) s.last = flowNextStepId(steps, s.id, s.next) === null;
    // A choice question without answers can't be shown: such a flow is left out rather than half-asked.
    if (!pages.length || !steps.length || steps.some((s) => FLOW_CHOICE_TYPES.includes(s.type) && !s.options.length)) continue;
    const askDetails = ['after', 'pricing', 'never'].includes(raw.ask_details) ? raw.ask_details : 'first';
    // Ask first has no Contact details marker, Only for pricing never asks mid-flow and 'never' has no card: an older or
    // crafted config's marker is dropped.
    if (askDetails !== 'after') for (const s of steps) delete s.details_after;
    flows.push({ id: raw.id, pages, askDetails, steps });
    if (flows.length >= PAGE_FLOWS_MAX) break;
  }
  return flows;
}

/**
 * A flow's pages match this host-page path: pathMatchesAny, and a flow on the home page runs on every address of it
 * ("/", "/index.html", …: isHomePath; bug pass 29 Dec 2026, the loader passes location.pathname as it is).
 */
export function flowPagesMatch(path, pages) {
  return pathMatchesAny(path, pages) || homePageAlias(path, pages);
}

function homePageAlias(path, pages) {
  return isHomePath(path) && Array.isArray(pages) && pages.some((p) => typeof p === 'string' && isHomePath(p.trim()));
}

// The first flow whose pages match `path` exactly (pathMatchesAny), else the first by the home-page alias only: a flow on
// "/index.html" wins on /index.html over an earlier one on "/" (final review S4, as before the alias).
function firstPageMatch(flows, path, pagesOf) {
  return flows.find((f) => pathMatchesAny(path, pagesOf(f))) || flows.find((f) => homePageAlias(path, pagesOf(f))) || null;
}

/** The first page flow whose pages match this host-page path (flowPagesMatch; an exact match first), or null. */
export function pageFlowFor(path, config) {
  return firstPageMatch(pageFlowsFrom(config), path, (f) => f.pages);
}

// ---- Ask us flows (Chris, 29 Dec 2026: "From: Ask us button") ------------------------------------------------------
// The config's `ask_flows` (same shape as page_flows, present only while Ask us… is on): flows only an Ask us… tap
// starts, on their pages ('/*' = all pages). The launcher, the pop-up and a message never start them, and an Ask us…
// tap never starts a launcher flow. With none for the page, Ask us…'s own conversation runs as before.
export const ALL_PAGES = '/*';

export function askFlowsFrom(config) {
  return pageFlowsFrom({ page_flows: Array.isArray(config?.ask_flows) ? config.ask_flows : [] });
}

/** The page's Ask us flow: the first whose own pages match, else the first set to all pages; or null. */
export function askFlowFor(path, config) {
  const flows = askFlowsFrom(config);
  return firstPageMatch(flows, path, (f) => f.pages.filter((p) => p.trim() !== ALL_PAGES))
    || flows.find((f) => f.pages.some((p) => p.trim() === ALL_PAGES) && pathMatchesAny(path, [ALL_PAGES]))
    || null;
}

/** The visitor's opener ("I want to know more about …") as the first local bubble of an Ask us flow (negative id). */
export function askFlowOpenerMessage(opener, id) {
  return {
    id, from: 'visitor', body: typeof opener === 'string' ? opener : '', sentAt: null, attachments: [], sender: null,
    isAi: false, autoReply: false, campaign: null, products: [], event: null,
  };
}

/**
 * Ask first (an Ask us flow): the form's message box after a tap. The opener goes in only when the box is empty or still
 * holds the opener an earlier tap put there; a message the visitor typed is kept (final review S5, as the older form path).
 */
export function askFlowMessage(typed, opener, lastOpener) {
  const now = typeof typed === 'string' ? typed.trim() : '';
  const last = typeof lastOpener === 'string' ? lastOpener.trim() : '';
  return !now || (last !== '' && now === last) ? (typeof opener === 'string' ? opener : '') : typed;
}

/** An Ask us flow's form sent with no message: the web API stores this (WidgetSubmissionController::ASK_FLOW_BODY). */
export function askFlowStartedText(name) {
  const clean = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  return clean ? `Asked about ${clean}` : '';
}

/** …/flow/reply's first visitor turn for an Ask us flow: the last flow answer (flowReplySeed), else the opener. */
export function askFlowSeed(steps, answers, opener) {
  const seed = flowReplySeed(steps, answers);
  if (seed) return seed;
  const text = typeof opener === 'string' ? opener.trim() : '';
  return text ? { from: 'visitor', body: text } : null;
}

// ---- Website button or link flows (Chris, 31 Dec 2026, Paneless Glass: "Get a Quote") -------------------------------
// The config's `link_flows` ({id, handle, ask_details, steps}, present only when the widget has one): a button or link on
// the customer's site opens Front Desk on one of them, on every page the widget is installed on, also with the launcher
// hidden. A link ending #stasht-<handle> on this page, or data-stasht-flow="<handle>" on any element. The loader catches
// the click on the host page and posts { type: 'flow', handle }; the launcher, the pop-up, Ask us and a message never
// start these flows.
//
// FLOW_LINK_HASH … flowHandleFromLink are copied verbatim into widget-loader.js between <flow-links> markers
// (tests/widget/flow-links.test.mjs checks they match), so they stay ES5 and DOM-free.
// <flow-links>
var FLOW_LINK_HASH = '#stasht-';
var FLOW_LINK_ATTR = 'data-stasht-flow';
var FLOW_HANDLE_MAX = 40;
var FLOW_HANDLES_MAX = 10;

// A flow's short name as the web API stores it (WidgetContextFlow::LINK_HANDLE_PATTERN): trimmed and lowercased,
// letters, digits and dashes, no dash at either end, at most 40. Anything else: null.
function flowHandleFrom(value) {
  if (typeof value !== 'string') return null;
  var handle = value.replace(/^\s+|\s+$/g, '').toLowerCase();
  if (handle.length > FLOW_HANDLE_MAX || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(handle)) return null;
  return handle;
}

// "#stasht-quote" (any case, escaped or not) → "quote"; any other hash → null.
function flowHandleFromHash(hash) {
  if (typeof hash !== 'string' || hash.length <= FLOW_LINK_HASH.length) return null;
  var raw = hash;
  try { raw = decodeURIComponent(hash); } catch (e) { /* malformed escape: as is */ }
  if (raw.slice(0, FLOW_LINK_HASH.length).toLowerCase() !== FLOW_LINK_HASH) return null;
  return flowHandleFrom(raw.slice(FLOW_LINK_HASH.length));
}

// A link (its resolved address, a.href) opens a flow here when it is this page's own address with #stasht-<handle>:
// the handle. A link to another page is followed instead, and that page opens the flow when it loads.
function flowHandleFromLink(href, here) {
  if (typeof href !== 'string' || typeof here !== 'string') return null;
  var at = href.indexOf('#');
  if (at === -1) return null;
  var handle = flowHandleFromHash(href.slice(at));
  if (!handle) return null;
  var hereAt = here.indexOf('#');
  return href.slice(0, at) === (hereAt === -1 ? here : here.slice(0, hereAt)) ? handle : null;
}

// The embed's list of the widget's handles ({ type: 'link-flows', handles }), checked; null when it isn't a list.
function flowHandlesFrom(raw) {
  if (!Array.isArray(raw)) return null;
  var out = [];
  for (var i = 0; i < raw.length && out.length < FLOW_HANDLES_MAX; i++) {
    var handle = flowHandleFrom(raw[i]);
    if (handle && out.indexOf(handle) === -1) out.push(handle);
  }
  return out;
}
// </flow-links>
export { FLOW_LINK_HASH, FLOW_LINK_ATTR, FLOW_HANDLE_MAX, FLOW_HANDLES_MAX, flowHandleFrom, flowHandleFromHash, flowHandleFromLink, flowHandlesFrom };

/**
 * The config's link flows, checked as page flows are (pageFlowsFrom): each {id, handle, pages: [], askDetails, steps}.
 * A bad or repeated handle is left out. [] for an older API or a widget with none.
 */
export function linkFlowsFrom(config) {
  const list = Array.isArray(config?.link_flows) ? config.link_flows : [];
  const flows = [];
  for (const raw of list) {
    const handle = flowHandleFrom(raw?.handle);
    if (!handle || flows.some((f) => f.handle === handle)) continue;
    // The same checks as a page flow's (steps, choices, ask_details), on every page.
    const [flow] = pageFlowsFrom({ page_flows: [{ ...raw, pages: [ALL_PAGES] }] });
    if (!flow) continue;
    flows.push({ ...flow, pages: [], handle });
    if (flows.length >= PAGE_FLOWS_MAX) break;
  }
  return flows;
}

/** The link flow with this handle (any page), or null. */
export function linkFlowFor(handle, config) {
  const want = flowHandleFrom(handle);
  return want ? linkFlowsFrom(config).find((f) => f.handle === want) || null : null;
}

/** The handles the loader may open (its click catcher lets every other link and button work as usual). */
export function linkFlowHandles(config) {
  return linkFlowsFrom(config).map((f) => f.handle);
}

/**
 * Where a route from step `fromId` leads, exactly as FlowRunner::target(): 'end' (or an unknown step) → null; 'next' →
 * the next step with the same segment_id (main-path steps skip branch steps; a branch ends after its own last step); a
 * step id → that step if it comes later, else null.
 */
export function flowNextStepId(steps, fromId, route) {
  const list = Array.isArray(steps) ? steps : [];
  const from = list.findIndex((s) => s?.id === fromId);
  if (from === -1 || route === 'end') return null;
  if (route === 'next') {
    const segment = list[from].segment_id ?? null;
    for (let i = from + 1; i < list.length; i += 1) {
      if ((list[i].segment_id ?? null) === segment) return list[i].id ?? null;
    }
    return null;
  }
  const to = list.findIndex((s) => s?.id === route);
  return to !== -1 && to > from ? route : null;
}

/**
 * The route an answer takes, as FlowRunner::resolveAnswer(): radio / buttons follow the chosen option's route, and an
 * option left at 'next' follows the step's own; checkbox, text and message steps follow the step.
 */
export function flowRouteFor(step, optionIds = []) {
  const stepRoute = typeof step?.next === 'string' && step.next !== '' ? step.next : 'next';
  if (step?.type === 'radio' || step?.type === 'buttons') {
    const chosen = (step.options || []).find((o) => o.id === (Array.isArray(optionIds) ? optionIds[0] : undefined));
    const optionRoute = chosen && typeof chosen.next === 'string' && chosen.next !== '' ? chosen.next : 'next';
    if (optionRoute !== 'next') return optionRoute;
  }
  return stepRoute;
}

/** True when the visitor's details are needed before this step: an AI step, a Visitor question, a team handoff, or the end (no step). */
export function pageFlowNeedsDetails(step) {
  return !step || PAGE_FLOW_DETAILS_TYPES.includes(step.type);
}

/**
 * "Ask after answers", from step `startId` on: the steps shown (message steps show and move on; a question shows and
 * waits), the question waiting for the visitor (or null), and whether the contact form comes next (`details`). A message
 * step carrying the Contact details marker (details_after) shows, then the form comes. `chatAtAi` ("Only for pricing"):
 * an AI step brings no form; the walk stops there with `ai` = that step (the visitor chats; /flow/reply answers).
 * `noForm` ('never', no contact form): the end brings no form either (`done`: nothing more to show); only a handoff does.
 * `question` (with `chatAtAi`: Only for pricing and 'never'): a Visitor question the visitor asks at, shown with no form;
 * the first typed question starts the conversation (…/flow/start).
 */
export function pageFlowWalk(steps, startId, { chatAtAi = false, noForm = false } = {}) {
  const list = Array.isArray(steps) ? steps : [];
  const shown = [];
  let id = startId;
  for (let guard = 0; guard <= list.length; guard += 1) {
    const step = id == null ? null : list.find((s) => s.id === id) || null;
    if (chatAtAi && step && step.type === 'ai') return { shown, waiting: null, details: false, ai: step };
    // A Visitor question (Chris, 31 Dec 2026): Only for pricing and 'never' ask it here (no form; the first question starts
    // the conversation through …/flow/start); Ask after answers brings the form before it (pageFlowNeedsDetails).
    if (chatAtAi && step && step.type === FLOW_QUESTION_TYPE) return { shown: [...shown, step], waiting: null, details: false, question: step };
    if (noForm && !step) return { shown, waiting: null, details: false, done: true };
    if (pageFlowNeedsDetails(step)) return { shown, waiting: null, details: true };
    shown.push(step);
    if (FLOW_STEP_TYPES.includes(step.type)) return { shown, waiting: step, details: false };
    if (step.details_after === true) return { shown, waiting: null, details: true };
    id = flowNextStepId(list, step.id, flowRouteFor(step));
  }
  return noForm ? { shown, waiting: null, details: false, done: true } : { shown, waiting: null, details: true };
}

/**
 * After the visitor answered `step` locally: the walk from where the answer leads, or, when the Contact details node
 * sits right after that step (details_after), straight to the form (the server replays the answers, then goes on).
 * `options` is pageFlowWalk's ({ chatAtAi } for Only for pricing, also { noForm } for 'never').
 */
export function pageFlowAfterAnswer(steps, step, optionIds = [], options = {}) {
  if (step?.details_after === true) return { shown: [], waiting: null, details: true };
  return pageFlowWalk(steps, flowNextStepId(steps, step?.id, flowRouteFor(step, optionIds)), options);
}

/** True for a flow asked as 'after' (its questions here first): Ask after answers, Only for pricing and 'never'. */
export function pageFlowAsksLater(flow) {
  return flow?.askDetails === 'after' || flow?.askDetails === 'pricing' || flow?.askDetails === 'never';
}

/** The visitor's answer as the server writes it: the chosen labels (in the step's order, joined ", ") or the text. */
export function pageFlowAnswerText(step, optionIds = [], text = '', form = null) {
  // A quote form (2 Jan 2027): form = { values, fileNames }; "Label: value" lines as the server writes them.
  if (step?.type === 'text' && step.fields?.length && form) return flowFormText(step.fields, form.values, form.fileNames);
  if (step?.type === 'text') return String(text || '').trim();
  const ids = new Set(Array.isArray(optionIds) ? optionIds : []);
  return (step?.options || []).filter((o) => ids.has(o.id)).map((o) => o.label).join(FLOW_ANSWER_JOIN);
}

/** One collected answer for /submit's flow_answers: {step_id, option_ids} or {step_id, text}. */
export function pageFlowAnswer(step, optionIds = [], text = '', form = null) {
  if (step?.type === FLOW_QUESTION_TYPE) return { step_id: step.id, option_ids: [] }; // Continue
  // A quote form: {step_id, fields}; an upload field's value is its picked file names (the files follow the lead).
  if (step?.type === 'text' && step.fields?.length && form) return { step_id: step.id, fields: flowFormPayload(step.fields, form.values, form.fileNames) };
  if (step?.type === 'text') return { step_id: step.id, text: String(text || '').trim().slice(0, 1000) };
  return { step_id: step.id, option_ids: (Array.isArray(optionIds) ? optionIds : []).slice(0, 8) };
}

/**
 * A step shown locally, in chatMessageFrom()'s shape so the chat's bubbles and chips draw it. `id` is negative (never
 * a server id); a question carries `flowStep` with runId 'page-{flowId}' (so flowStepKey()s never meet a real run's).
 */
export function pageFlowStepMessage(step, id, flowId) {
  const message = {
    id, from: 'team', body: step.prompt, sentAt: null, attachments: [], sender: null,
    isAi: false, autoReply: false, campaign: null, products: [], event: null,
  };
  if (FLOW_STEP_TYPES.includes(step.type)) {
    message.flowStep = {
      runId: `page-${flowId}`, stepId: step.id, type: step.type,
      options: step.options.map((o) => ({ id: o.id, label: o.label })), answered: false,
      ...(step.type === 'text' && step.fields?.length ? { fields: step.fields } : {}),
    };
  }
  if (step.type === FLOW_QUESTION_TYPE) {
    message.flowStep = {
      runId: `page-${flowId}`, stepId: step.id, type: FLOW_QUESTION_TYPE, options: [],
      continueLabel: step.last ? null : (step.continue_label || FLOW_DEFAULT_CONTINUE), answered: false,
    };
  }
  return message;
}

/** The visitor's local answer bubble, in chatMessageFrom()'s shape (negative id). */
export function pageFlowAnswerMessage(step, optionIds, text, id, form = null) {
  return {
    id, from: 'visitor', body: pageFlowAnswerText(step, optionIds, text, form), sentAt: null, attachments: [], sender: null,
    isAi: false, autoReply: false, campaign: null, products: [], event: null,
  };
}

/** The text a step may show a visitor: its prompt, but never an AI or handoff step's (''). */
function pageFlowShownPrompt(step) {
  if (!step || PAGE_FLOW_SERVER_TYPES.includes(step.type)) return '';
  return typeof step.prompt === 'string' ? step.prompt.trim() : '';
}

/**
 * The flow's opening line (the pop-up's title, the Ask first form's welcome row): the first step's prompt, or '' when
 * it has none to show (an AI or handoff step first, or an empty prompt). The caller then uses the widget's greeting.
 */
export function pageFlowTitle(flow) {
  return pageFlowShownPrompt(flow?.steps?.[0]);
}

/**
 * The pop-up for a page flow: its first question as the title and, for radio / buttons, up to 4 answers as chips.
 * `fallback` is the widget's greeting, used when the flow has no opening line (`greeting: true` then). `session` is the
 * visitor's unsent conversation for this flow ({answers, waitingId, details}): once answers were given the pop-up
 * resumes it, with no chips (a chip would answer the first question again); Ask after answers shows the question
 * waiting now, or "Almost done…" before the form.
 */
export function pageFlowCallout(flow, { fallback = '', session = null } = {}) {
  const first = flow?.steps?.[0];
  if (!first) return null;
  const opening = pageFlowTitle(flow);
  const resumed = Boolean(session && Array.isArray(session.answers) && session.answers.length);
  let title = opening;
  if (resumed && pageFlowAsksLater(flow)) {
    const waiting = flow.steps.find((x) => x.id === session.waitingId);
    title = session.details ? PAGE_FLOW_DETAILS_PROMPT : pageFlowShownPrompt(waiting) || opening;
  }
  const chips = !resumed && opening && (first.type === 'radio' || first.type === 'buttons')
    ? first.options.slice(0, PAGE_FLOW_CHIPS_MAX) : [];
  return { title: title || fallback, step: first, chips, greeting: !title };
}

/** The visitor's side of a page-flow form sent with no message, as the server writes it ("Started from /financing"). */
export function pageFlowStartedText(path) {
  return typeof path === 'string' && path.startsWith('/') ? `Started from ${path.slice(0, SHOWN_PATH_LENGTH_MAX)}` : 'Started from your website';
}

/**
 * The page a page-flow chat started on, when a visitor message is only the server's placeholder for "no message typed"
 * ("Started from /", "Started from your website"): '/' or the path, '' for "your website", else null (a real message).
 * Shown as a small note, never as words the visitor wrote (Deepak 16 Dec 2026, staging test).
 */
export function flowStartedPage(body) {
  if (typeof body !== 'string') return null;
  const text = body.trim();
  if (text === 'Started from your website') return '';
  const m = /^Started from (\/\S{0,200})$/.exec(text);
  return m ? m[1] : null;
}

/** The note for a placeholder (flowStartedPage): "Chat started on the home page" / "…on /financing" / "…on your website". */
export function flowStartedNote(body) {
  const page = flowStartedPage(body);
  if (page === null) return null;
  if (page === '') return 'Chat started on your website';
  return page === '/' ? 'Chat started on the home page' : `Chat started on ${page}`;
}

/** /submit's extra keys for a page flow: flow_id, flow_answers (max 25) and page_path (max 200 characters). */
export function pageFlowSubmitFields({ flowId, answers = [], path = '', ask = null } = {}) {
  const fields = { flow_id: flowId, flow_answers: (Array.isArray(answers) ? answers : []).slice(0, PAGE_FLOW_ANSWERS_MAX) };
  if (typeof path === 'string' && path.startsWith('/')) fields.page_path = path.slice(0, SHOWN_PATH_LENGTH_MAX);
  // An Ask us flow (29 Dec 2026): the tapped product, as Ask us…'s own /submit sends it.
  return ask ? { ...fields, ...askSendFields(ask) } : fields;
}

/** sessionStorage key: this page flow's pop-up was dismissed (×) for this visit. */
export function pageFlowDismissKey(widgetId, flowId) {
  return `stasht-widget-pageflow-dismissed:${widgetId}:${flowId}`;
}

/**
 * The form's fields during a page flow: "Ask first" keeps the message box (if the widget shows it) but never requires
 * it; "Ask after answers" hides it (the answers are the message), and so do Only for pricing at a handoff or the end and
 * 'never' at a handoff (their in-thread pricing / hand-over form is askFormFields').
 */
export function pageFlowFormFields(fields, askDetails) {
  const list = Array.isArray(fields) ? fields : [];
  if (askDetails === 'after' || askDetails === 'pricing' || askDetails === 'never') return list.filter((f) => f.key !== 'message');
  return list.map((f) => (f.key === 'message' ? { ...f, required: false, optionalHint: true } : f));
}

// --- Ask us… on product cards (Chris, 9 Dec 2026; plan front-desk-ask-us-plan-20261210) --------------------------------
// A product card's "Ask us…" button hands its product to Front Desk: window.StashtFrontDesk.ask({ id, name, surface })
// on a page that loads widget-loader.js, or a link carrying ?stasht_ask=<itemId>&stasht_src=<surface> (newsletters).
// The loader forwards it as { type: 'ask', product: { id, name }, surface } and the embed opens on the intake form with
// the opener written in, or sends the opener into a running chat. A widget whose config has no `ask` ignores all of it.
//
// ASK_PARAM … askFromSearch are copied verbatim into widget-loader.js between <ask-params> markers
// (tests/widget/widget-ask.test.mjs checks they match), so they stay ES5 and DOM-free.
// <ask-params>
var ASK_PARAM = 'stasht_ask';
var ASK_SRC_PARAM = 'stasht_src';
var ASK_SURFACES = ['storeel', 'newsletter', 'site', 'preview'];
var ASK_NAME_MAX = 200;

function askSurfaceFrom(value) {
  return typeof value === 'string' && ASK_SURFACES.indexOf(value) !== -1 ? value : null;
}

function askProductId(value) {
  var s = typeof value === 'number' ? String(value) : value;
  if (typeof s !== 'string' || !/^[1-9][0-9]{0,15}$/.test(s)) return null;
  return Number(s);
}

function askProductFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var id = askProductId(raw.id);
  if (id === null) return null;
  var name = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim().slice(0, ASK_NAME_MAX) : '';
  return { id: id, name: name };
}

function askFromSearch(search) {
  if (typeof search !== 'string' || search.length < 2) return null;
  var parts = search.replace(/^\?/, '').split('&');
  var id = null, surface = null, rest = [], found = false;
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i];
    if (!part) continue;
    var eq = part.indexOf('=');
    var key = eq === -1 ? part : part.slice(0, eq);
    var value = eq === -1 ? '' : part.slice(eq + 1);
    try { key = decodeURIComponent(key.replace(/\+/g, ' ')); } catch (e) { /* malformed escape: compare as is */ }
    if (key !== ASK_PARAM && key !== ASK_SRC_PARAM) {
      rest.push(part);
      continue;
    }
    found = true;
    try { value = decodeURIComponent(value.replace(/\+/g, ' ')); } catch (e) { value = ''; }
    if (key === ASK_PARAM) id = askProductId(value);
    else surface = askSurfaceFrom(value);
  }
  if (!found) return null;
  return { id: id, surface: surface, search: rest.length ? '?' + rest.join('&') : '' };
}
// </ask-params>
export { ASK_PARAM, ASK_SRC_PARAM, ASK_SURFACES, ASK_NAME_MAX, askSurfaceFrom, askProductId, askProductFrom, askFromSearch };

/** The visitor's first words after a tap (spec: real text, editable): "I want to know more about 4x8 White Oak." */
export function askOpener(name) {
  const clean = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') : '';
  return clean ? `I want to know more about ${clean}.` : '';
}

/** The live config's Ask us… (B: present only when the merchant turned it on and Storefront is ready), else null. */
export function askConfigFrom(config) {
  const ask = config && typeof config === 'object' ? config.ask : null;
  if (!ask || typeof ask !== 'object') return null;
  const label = typeof ask.label === 'string' && ask.label.trim() ? ask.label.trim().slice(0, 20) : 'Ask us…';
  const variant = ['button', 'icon', 'link'].includes(ask.variant) ? ask.variant : 'button';
  return { label, variant };
}

/** GET /widgets/{publicId}/ask/products/{itemId} (C): a product's name when only its id is known (?stasht_ask). */
export function askProductUrl(api, widgetId, itemId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/ask/products/${encodeURIComponent(String(itemId))}`;
}

/** The product's name from C's body ({ success, data: { id, name, … } }); '' when it isn't usable. */
export function askProductNameFrom(body) {
  const name = body && body.data && typeof body.data.name === 'string' ? body.data.name : '';
  return name.replace(/\s+/g, ' ').trim().slice(0, ASK_NAME_MAX);
}

/** POST /widgets/{publicId}/ask-events (G). */
export function askEventsUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/ask-events`;
}

export const ASK_EVENT_IDS_MAX = 50;

/** G's body: { event: 'view' | 'tap', surface, product_ids ≤ 50 distinct ids }; null when there is nothing to send. */
export function askEventBody(event, surface, ids) {
  if (event !== 'view' && event !== 'tap') return null;
  const where = askSurfaceFrom(surface);
  if (!where) return null;
  const seen = [];
  for (const raw of Array.isArray(ids) ? ids : []) {
    const id = askProductId(raw);
    if (id !== null && !seen.includes(id)) seen.push(id);
    if (seen.length === ASK_EVENT_IDS_MAX) break;
  }
  return seen.length ? { event, surface: where, product_ids: seen } : null;
}

/** E: what /submit and /messages carry for an Ask us… conversation ({} when none). */
export function askSendFields(ask) {
  const id = ask ? askProductId(ask.productId) : null;
  if (id === null) return {};
  const surface = askSurfaceFrom(ask.surface) || 'site';
  return { product_id: id, ask_surface: surface };
}

/**
 * What a tap does now (plan decision 7): 'form' (no conversation: the intake form with the opener in its message box,
 * or held for after submit when the form has none), 'chat' (a conversation is running: the opener goes into it), or
 * 'open' (the product is unknown: just open).
 */
export function askAction({ opener, phase, token, ended = false } = {}) {
  if (!opener) return 'open';
  return phase === 'chat' && token && !ended ? 'chat' : 'form';
}

export const ASK_REPEAT_MS = 3000;
export const ASK_PER_MINUTE = 5;

/**
 * Whether a tap may run now: the same product again within 3 s is a repeat, and at most 5 asks a minute. `history` is
 * [{ id, at }] of asks let through; returns the trimmed history with this one added when allowed.
 */
export function askThrottle(history, productId, now = Date.now()) {
  const recent = (Array.isArray(history) ? history : []).filter((h) => h && now - h.at < 60000);
  if (recent.some((h) => h.id === productId && now - h.at < ASK_REPEAT_MS)) return { allow: false, history: recent };
  if (recent.length >= ASK_PER_MINUTE) return { allow: false, history: recent };
  return { allow: true, history: [...recent, { id: productId, at: now }] };
}

/**
 * /submit's Ask us… fields: only while the form still carries the opener (a form without a message box: always), so a
 * visitor who replaced it with their own question, or a later launcher conversation, is not attributed.
 */
export function askSubmitFields(ask, { hasMessage, message = '' } = {}) {
  if (!ask || !ask.opener) return {};
  if (hasMessage && !String(message).includes(ask.opener)) return {};
  return askSendFields(ask);
}

// ---- Ask us… as a conversation (Chris, 12 Dec 2026: "Front Desk — conversation flow update") ---------------------------
// Tapping Ask us… with no conversation running opens the chat, not the form: the product title as the visitor's first
// message, then "What are you inquiring about?" with two radio pills inside that AI message (General question,
// Quotation). General question: the chosen product's card (its family's variants too, chosen first) and free chat, each
// message answered about that product by POST …/ask/reply or handed to a representative. Quotation, or a hand-over: the
// existing intake form inside the thread with the kind's wording, and /submit carries ask_intent + ask_turns. Nothing is
// stored before that /submit. The launcher path and a running chat are unchanged.
//
// All pure and DOM-free (inThreadChoice takes the embed's h()), so the Studio preview can mirror them; the embed reaches
// them through `import * as core` with typeof guards (a cached older widget-core.js: the intake form as before).

export const ASK_INTENT_QUESTION = 'Happy to help. What are you inquiring about?';
/** The intent control's visually hidden <legend>: the pills mean nothing to a screen reader without it. */
export const ASK_INTENT_LEGEND = 'What are you inquiring about?';
export const ASK_INTENTS = [{ id: 'general', label: 'General question' }, { id: 'quote', label: 'Quotation' }];
/** The AI's question this long after the visitor's opener; a choice's branch this long after its echo. */
export const ASK_OPEN_DELAY_MS = 600;
export const ASK_STEP_DELAY_MS = 550;
export const ASK_QUOTE_LEAD = 'I can get a quote over to you. I just need a few details and the team will price it up.';
/** At most this many cards for a chosen product: itself and its family's variants (the API sends ≤ 6). */
export const ASK_CARDS_MAX = 6;
/** /submit's ask_turns: at most 20 turns of at most 1,000 characters each. …/ask/reply's turns: at most 16. */
export const ASK_TURNS_MAX = 20;
export const ASK_REPLY_TURNS_MAX = 16;
export const ASK_TURN_BODY_MAX = 1000;
/** The View link beside a card that has a page (the card itself chooses the product). */
export const ASK_CARD_VIEW = 'View';

/** A product name for a sentence: one line, no trailing full stop ("Rift White Oak 4″"). */
function askSentenceName(name) {
  return typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().replace(/[.\s]+$/, '') : '';
}

/**
 * General question's reply with the chosen product's card(s): "What would you like to know about the ‹p›?", plus "We keep
 * it in N forms — tap another if it suits better." when `forms` (the cards shown) is more than one.
 */
export function askGeneralText(name, forms = 1) {
  const q = `What would you like to know about the ${askSentenceName(name)}?`;
  return forms > 1 ? `${q} We keep it in ${forms} forms — tap another if it suits better.` : q;
}

/** A card tapped in the thread: the visitor's words, then the assistant's. */
export function askChoiceEcho(name) {
  return `Tell me about the ${askSentenceName(name)}.`;
}
export function askChoiceReply(name) {
  return `What would you like to know about the ${askSentenceName(name)} — stock, sizes, lead time or price?`;
}

/** The hand-over's lead-in: "— first thing if we are closed" only when the API says the team is closed. */
export function askHandoverText(teamClosed = false) {
  const base = 'That one is better answered by someone on our team. Leave your details and a representative will come back to you';
  return teamClosed ? `${base} — first thing if we are closed.` : `${base}.`;
}

/**
 * The intake form inside the thread, by kind: 'quote' (Quotation) or 'rep' (a hand-over). Same form; only the
 * pre-filled message (cut to the form's 320), its placeholder and the button change. `intent` is /submit's ask_intent.
 */
export function askFormFor(kind, { name = '', question = '' } = {}) {
  if (kind === 'quote') {
    return {
      kind: 'quote', intent: 'quote', prefill: `Quote request — ${askSentenceName(name)}.`,
      placeholder: 'How many, and when do you need it?', button: 'Send request',
    };
  }
  return {
    kind: 'rep', intent: 'handover', prefill: [...String(question || '').trim()].slice(0, MESSAGE_MAX).join(''),
    placeholder: 'Anything else that would help?', button: 'Send to a rep',
  };
}

/**
 * The form's fields for an inline Ask us… form: the widget's own, with the message box carrying the kind's placeholder.
 * A form the owner set up without a message box gets an optional one, since the pre-filled message has to show.
 */
export function askFormFields(fields, form) {
  const list = Array.isArray(fields) ? fields : [];
  const placeholder = form && typeof form.placeholder === 'string' ? form.placeholder : '';
  const withMessage = list.some((f) => f && f.key === 'message')
    ? list : [...list, { key: 'message', label: DEFAULT_LABELS.message, required: false }];
  return withMessage.map((f) => (f.key === 'message' && placeholder ? { ...f, placeholder } : f));
}

/** One card from …/ask/products/{id} (WidgetAskUs::card), or null: { id, title, url|null, image|null, sku, spec, price }. */
function askCardFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = askProductId(raw.id);
  const title = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim().slice(0, ASK_NAME_MAX) : '';
  if (id === null || !title) return null;
  return {
    id, title, url: safeWebUrl(raw.url), image: safeHttpsUrl(raw.image),
    sku: shortText(raw.sku, PRODUCT_SKU_MAX), spec: shortText(raw.spec, PRODUCT_SPEC_MAX), price: shortText(raw.price, PRODUCT_PRICE_MAX),
  };
}

/**
 * The cards for the product a visitor chose, from …/ask/products/{id}'s body: the product itself first, then its family's
 * variants (`variants`, from the catalogue's family key, never name similarity), one per id, at most 6. [] when the body
 * names no usable product; just the one card when it has no variants (or an older API sends none).
 */
export function askCardsFrom(body) {
  const data = body && typeof body === 'object' ? body.data : null;
  const chosen = askCardFrom(data);
  if (!chosen) return [];
  const cards = [chosen];
  for (const raw of Array.isArray(data.variants) ? data.variants : []) {
    if (cards.length === ASK_CARDS_MAX) break;
    const card = askCardFrom(raw);
    if (card && !cards.some((c) => c.id === card.id)) cards.push(card);
  }
  return cards;
}

/**
 * The anonymous conversation as the API takes it: [{ from: 'visitor' | 'ai', body }], empty turns dropped, each body cut to
 * 1,000 characters; over `max`, the opener (it names the product) and the most recent max - 1.
 */
export function askTurnsFrom(turns, max = ASK_TURNS_MAX) {
  const list = [];
  for (const t of Array.isArray(turns) ? turns : []) {
    if (!t || (t.from !== 'visitor' && t.from !== 'ai')) continue;
    const body = [...String(t.body || '').trim()].slice(0, ASK_TURN_BODY_MAX).join('').trim();
    if (body) list.push({ from: t.from, body });
  }
  if (list.length <= max) return list;
  return max > 1 ? [list[0], ...list.slice(list.length - (max - 1))] : list.slice(-max);
}

/** POST /widgets/{publicId}/ask/reply (B): the assistant's answer about the chosen product, or a hand-over. */
export function askReplyUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/ask/reply`;
}

/** …/ask/reply's body: { product_id, turns (≤ 16, the last the visitor's), host_origin? }; null when it can't be asked. */
export function askReplyBody({ productId, turns, hostOrigin = null } = {}) {
  const id = askProductId(productId);
  const list = askTurnsFrom(turns, ASK_REPLY_TURNS_MAX);
  if (id === null || !list.length || list[list.length - 1].from !== 'visitor') return null;
  return { product_id: id, turns: list, ...(typeof hostOrigin === 'string' && hostOrigin ? { host_origin: hostOrigin } : {}) };
}

/**
 * What …/ask/reply's response means: { kind: 'answer', reply } (an AI bubble, no form), { kind: 'busy' } (429: too many
 * messages, try again), else { kind: 'handover', teamClosed }: the API said so, or anything it could not answer cleanly
 * (404, 422, a server error, offline: status 0). The default is a person, never a dead end.
 */
export function askReplyOutcome(status, body) {
  if (status === 429) return { kind: 'busy' };
  const data = status >= 200 && status < 300 && body && body.success !== false && body.data && typeof body.data === 'object' ? body.data : null;
  const teamClosed = !!data && data.team_closed === true;
  const reply = data && data.handover !== true && typeof data.reply === 'string' ? data.reply.trim() : '';
  return reply ? { kind: 'answer', reply } : { kind: 'handover', teamClosed };
}

/**
 * /submit's keys for an inline Ask us… form (C): product_id, ask_surface, ask_intent ('quote' | 'handover') and ask_turns
 * (askTurnsFrom, ≤ 20). {} without a usable product or intent.
 */
export function askIntentSubmitFields({ productId, surface, intent, turns } = {}) {
  const base = askSendFields({ productId, surface });
  if (!base.product_id || (intent !== 'quote' && intent !== 'handover')) return {};
  return { ...base, ask_intent: intent, ask_turns: askTurnsFrom(turns, ASK_TURNS_MAX) };
}

// ---- A page flow's details "Only for pricing" (Chris, 28 Dec 2026; spec flow-pricing-details-spec-20261228) ----------
// ask_details 'pricing': the flow's questions are asked here as for Ask after answers, but at an AI step there is no
// form. The visitor chats; each message goes to POST …/flow/reply (anonymous, nothing saved) and the AI answers. When
// they ask for pricing (the server spots it, no AI call) or the AI can't answer, Ask us…'s inline form opens in the
// thread, and /submit carries the flow's answers with ask_intent + ask_turns (no product). The thread, the turns, the
// form and the typing box are Ask us…'s (askTurnsFrom, askFormFields, askSplitAtRepeatedQuestion, askHandoverText).

/** The assistant's line before the pricing form (wording from the spec; no AI call is made for a pricing ask). */
export const FLOW_PRICING_LEAD = 'Happy to get you pricing. Leave your email and phone and our team will send it to you.';
/** The pricing form's pre-filled message (no product name: the flow has none). */
export const FLOW_PRICING_PREFILL = 'Pricing request.';

/** POST /widgets/{publicId}/flow/reply: the AI's answer in a pricing flow's chat, or a pricing ask / hand-over. */
export function flowReplyUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/flow/reply`;
}

/**
 * …/flow/reply's body: { flow_id, flow_answers (≤ 25), turns (≤ 16, the last the visitor's), page_path?, host_origin? };
 * null when it can't be asked (no flow, no turns, or the visitor didn't speak last).
 */
export function flowReplyBody({ flowId, answers = [], turns, path = '', hostOrigin = null, ask = null } = {}) {
  if (!Number.isInteger(flowId) || flowId <= 0) return null;
  const list = askTurnsFrom(turns, ASK_REPLY_TURNS_MAX);
  if (!list.length || list[list.length - 1].from !== 'visitor') return null;
  const { flow_answers: flowAnswers, page_path: pagePath } = pageFlowSubmitFields({ flowId, answers, path });
  const productId = ask ? askProductId(ask.productId) : null;
  return {
    flow_id: flowId, flow_answers: flowAnswers, turns: list,
    ...(pagePath ? { page_path: pagePath } : {}),
    ...(typeof hostOrigin === 'string' && hostOrigin ? { host_origin: hostOrigin } : {}),
    ...(productId !== null ? { product_id: productId } : {}),
  };
}

/**
 * True when this no-form flow's conversation has not begun: the visitor's first typed message starts it (POST
 * …/flow/start). A 'never' flow at its AI step, or any Visitor question (pricing or never: Chris, 31 Dec 2026).
 */
export function flowStartsConversation(flow, chat) {
  const turns = chat && Array.isArray(chat.turns) ? chat.turns : [];
  return (flow?.askDetails === 'never' || (chat != null && chat.question != null)) && !turns.some((t) => t && t.from === 'visitor');
}

/** POST /widgets/{publicId}/flow/start: opens the conversation (and its lead) at the visitor's first typed message. */
export function flowStartUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/flow/start`;
}

/** …/flow/start's body: …/flow/reply's shape, but its turns never carry the seed (flowReplySeed): the server replays that answer from flow_answers, as for /submit. */
export function flowStartBody(opts) {
  return flowReplyBody(opts);
}

/** What …/flow/start's response means: { kind: 'started', data } (it has a conversation_token), { kind: 'busy' } (429), else { kind: 'failed' }. */
export function flowStartOutcome(status, json) {
  if (status === 429) return { kind: 'busy' };
  if (status === 200 && json && json.success && json.data && json.data.conversation_token) return { kind: 'started', data: json.data };
  return { kind: 'failed' };
}

/** POST /widgets/{publicId}/chat/details: contact details sent onto the conversation's existing lead. */
export function chatDetailsUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/chat/details`;
}

/** …/chat/details' body: { conversation_token, name?, mobile?, email?, company? }, empty fields dropped. */
export function chatDetailsBody({ token, fields = {} } = {}) {
  const out = { conversation_token: token };
  for (const [k, v] of Object.entries(fields || {})) if (v !== '' && v != null) out[k] = v;
  return out;
}

/** The in-chat details form's fields: the widget's own contact fields, never the message box (/chat/details takes none). */
const CHAT_DETAILS_KEYS = ['name', 'mobile', 'email', 'company'];
export function chatDetailsFields(fields) {
  return (Array.isArray(fields) ? fields : []).filter((f) => f && CHAT_DETAILS_KEYS.includes(f.key));
}

/** A chat response's `details_needed`: true / false, or null when it doesn't say (an older API). */
export function detailsNeededFrom(data) {
  const v = data && typeof data === 'object' ? data.details_needed : undefined;
  return typeof v === 'boolean' ? v : null;
}

/**
 * What …/flow/reply's response means: { kind: 'answer', reply, products } (an AI bubble, cards as productsFrom draws
 * them), { kind: 'quote', teamClosed } (the visitor asked for pricing: the pricing form), { kind: 'busy' } (429), else
 * { kind: 'handover', teamClosed }: the API said so, or anything it could not answer cleanly (404, 422, a server error,
 * offline: status 0). As askReplyOutcome: the default is a person, never a dead end.
 */
export function flowReplyOutcome(status, body) {
  if (status === 429) return { kind: 'busy' };
  const data = status >= 200 && status < 300 && body && body.success !== false && body.data && typeof body.data === 'object' ? body.data : null;
  const teamClosed = !!data && data.team_closed === true;
  if (data && data.handover === true && data.intent === 'quote') return { kind: 'quote', teamClosed };
  const reply = data && data.handover !== true && typeof data.reply === 'string' ? data.reply.trim() : '';
  return reply ? { kind: 'answer', reply, products: productsFrom(data.products) } : { kind: 'handover', teamClosed };
}

/**
 * The visitor's turn that starts the AI step's chat at once (28 Dec 2026: not a silent wait): their last flow answer as
 * the server writes it (pageFlowAnswerText), e.g. { from: 'visitor', body: 'Explore products' }. It goes first in every
 * …/flow/reply's turns, never in /submit's ask_turns (the server replays that answer from flow_answers already). null
 * when nothing was answered before the AI step (it opens the flow): the widget then waits for the visitor to type.
 */
export function flowReplySeed(steps, answers) {
  const list = Array.isArray(answers) ? answers : [];
  const last = list[list.length - 1];
  const step = last ? (Array.isArray(steps) ? steps : []).find((s) => s && s.id === last.step_id) : null;
  if (!step) return null;
  const body = pageFlowAnswerText(step, last.option_ids || [], last.text || '');
  return body ? { from: 'visitor', body } : null;
}

/**
 * Chris, 29 Dec 2026: tapping a choice like "Explore products" must not send the AI off listing products — the chat
 * asks what they're after instead. When the visitor's last flow answer before the AI step was a choice (not typed
 * text), this is the assistant's opening question, shown at once with no AI call; null otherwise (a typed answer still
 * goes to the AI at once, see flowReplySeed).
 */
export const FLOW_OPENER_PRODUCTS = 'What products are you interested in?';
export const FLOW_OPENER_GENERAL = 'What would you like to know?';
export function flowChatOpener(steps, answers) {
  const list = Array.isArray(answers) ? answers : [];
  const last = list[list.length - 1];
  if (!last || !Array.isArray(last.option_ids) || !last.option_ids.length) return null;
  const seed = flowReplySeed(steps, list);
  if (!seed) return null;
  return /product|shop|browse|catalog/i.test(seed.body) ? FLOW_OPENER_PRODUCTS : FLOW_OPENER_GENERAL;
}

/**
 * The inline form for a pricing flow, by kind: 'quote' (Ask us…'s Quotation form, the message "Pricing request.") or
 * 'rep' (Ask us…'s hand-over form, the visitor's question pre-filled). `intent` is /submit's ask_intent.
 */
export function flowPricingFormFor(kind, { question = '' } = {}) {
  if (kind === 'quote') return { ...askFormFor('quote'), prefill: FLOW_PRICING_PREFILL };
  return askFormFor('rep', { question });
}

/** /submit's extra keys for a pricing flow's inline form: ask_intent + ask_turns (≤ 20), never a product. {} otherwise. */
export function flowAskSubmitFields({ intent, turns } = {}) {
  if (intent !== 'quote' && intent !== 'handover') return {};
  return { ask_intent: intent, ask_turns: askTurnsFrom(turns, ASK_TURNS_MAX) };
}

/**
 * The reusable in-thread choice (Chris: "any in-thread choice the assistant offers later … should use the same
 * control"): a <fieldset> with a visually hidden <legend> and real radio inputs drawn as pills (widget-embed.html
 * .ichoice). `h` is the embed's DOM builder. Once `chosen` is set both radios are disabled, the chosen pill is filled
 * with the brand colour and the other dims (a record, not a live control). onChange(optionId) fires on change.
 */
export function inThreadChoice(h, { name, legend, options = [], chosen = null, disabled = false, onChange = () => {} } = {}) {
  const done = chosen !== null && chosen !== undefined;
  return h('fieldset', { class: done ? 'ichoice done' : 'ichoice' },
    h('legend', { class: 'sr' }, legend),
    options.map((o) => h('label', {},
      h('input', {
        type: 'radio', id: `${name}-${o.id}`, name, value: o.id, checked: done && o.id === chosen, disabled: done || disabled,
        onchange: (ev) => { if (ev.target.checked) onChange(o.id); },
      }),
      h('span', {}, o.label))));
}

/**
 * A hand-over form went out: the turns split at the visitor's last turn when the form's message repeats it (trimmed,
 * whitespace collapsed; WidgetAskReply::splitAtRepeatedQuestion), since the form is pre-filled with that question. The
 * server saves the form message in that turn's place, so the question shows once and before the AI's hand-over reply:
 * `before` shows above the form's message, `after` below it (live, the server sends `after` back in `replies`). No repeat
 * (an edited message, a quote): every turn is `before`. Turn objects are kept as they are.
 */
export function askSplitAtRepeatedQuestion(turns, message) {
  const list = Array.isArray(turns) ? turns : [];
  const same = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const sent = same(message);
  if (sent) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].from === 'visitor') {
        if (same(list[i].body) === sent) return { before: list.slice(0, i), after: list.slice(i + 1) };
        break;
      }
    }
  }
  return { before: list, after: [] };
}

// --- Front Desk engagement numbers (Chris, 31 Dec 2026) -----------------------------------------------------------------
// The embed counts two things per visitor, anonymously: 'open' (the chat opened: launcher, greeting card, a page flow's
// pop-up, Ask us…) and 'chat' (a message sent or a flow choice tapped). Each browser gets a random id kept in the iframe's
// own localStorage (Studio's origin, never the customer's site); the server stores only a one-way hash of it per widget
// per day (WidgetEngagement), never an IP or a name. Studio's previews never count: the homepage preview's frame never
// gets the widget (widget-loader.js), the builder's preview and test chat are Studio's own React (no beacon), and a page
// marked surface=preview sends none (engagementCounted).

export const ENGAGEMENT_KINDS = ['open', 'chat'];
/** Where the browser's anonymous id lives (one for every widget: the server's hash is per widget and per day). */
export const VISITOR_ID_KEY = 'stasht-widget-visitor';
const VISITOR_ID_RE = /^[a-f0-9]{32}$/;

/** POST /widgets/{publicId}/engagement. */
export function engagementUrl(api, widgetId) {
  return `${api}/widgets/${encodeURIComponent(widgetId)}/engagement`;
}

/** 16 random bytes as 32 lowercase hex characters; null for anything else. */
export function visitorIdFrom(bytes) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length !== 16) return null;
  let out = '';
  for (let i = 0; i < 16; i++) {
    const b = Number(bytes[i]);
    if (!Number.isInteger(b) || b < 0 || b > 255) return null;
    out += b.toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * The browser's anonymous id: the one kept in `storage`, else a new one from `randomBytes()` (16 bytes), saved when the
 * storage allows. Storage blocked: a new id each call (the embed keeps one for the page view). Null without randomness.
 */
export function anonVisitorId(storage, randomBytes) {
  let saved = null;
  try {
    saved = storage ? storage.getItem(VISITOR_ID_KEY) : null;
  } catch {
    saved = null;
  }
  if (typeof saved === 'string' && VISITOR_ID_RE.test(saved)) return saved;
  let id = null;
  try {
    id = visitorIdFrom(typeof randomBytes === 'function' ? randomBytes() : null);
  } catch {
    id = null;
  }
  if (!id) return null;
  try {
    if (storage) storage.setItem(VISITOR_ID_KEY, id);
  } catch {
    // storage blocked: counted for this page view only
  }
  return id;
}

/** The beacon's body: { kind, visitor, host_origin }; null for an unknown kind or a malformed id. */
export function engagementBody(kind, visitor, hostOrigin) {
  if (!ENGAGEMENT_KINDS.includes(kind) || typeof visitor !== 'string' || !VISITOR_ID_RE.test(visitor)) return null;
  const host = typeof hostOrigin === 'string' && hostOrigin.trim() ? hostOrigin.trim().slice(0, 255) : null;
  return { kind, visitor, host_origin: host };
}

/** Whether this page's widget counts at all: never on a page marked as a Studio preview (?surface=preview). */
export function engagementCounted({ surface } = {}) {
  return surface !== 'preview';
}

/**
 * The kinds to send now for `kind`, given those already sent this page view (a Set), and marks them sent: at most one
 * 'open' and one 'chat' a page view. A 'chat' also stands for 'open' (the server counts whoever chatted as opened).
 */
export function engagementToSend(sent, kind) {
  if (!ENGAGEMENT_KINDS.includes(kind) || !sent || sent.has(kind)) return [];
  sent.add(kind);
  if (kind === 'chat') sent.add('open');
  return [kind];
}
