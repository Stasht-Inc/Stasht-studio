// Small pure helpers for the Contact Us widget manager/preview.
// contrastInk/safeColor/safeHttpsUrl are duplicated from public/widget-core.js on purpose:
// the embed page ships as plain static JS and is not importable from the app bundle. Keep in sync.

import type { BusinessHours, FormFieldKey, FormFieldSetting, FormFieldSettings, KnowledgeSource, WeekdayKey } from '../../services/widgetsAPI';

// Mirrors public/widget-core.js (Chris's ContactWidget design).
export const DEFAULT_BRAND = '#6C60FF';
export const DEFAULT_CALLOUT = 'Hi there! Have a question?';
export const CALLOUT_SUBTEXT = 'Chat with us here.';
export const DEFAULT_WELCOME = 'Enter your question below and a representative will get right back to you.';
export const MESSAGE_MAX = 320;
export const WELCOME_MAX = 500;
export const PRODUCTION_ORIGIN = 'https://studio.stasht.com';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value.trim());
}

export function safeColor(value: string | null | undefined, fallback = DEFAULT_BRAND): string {
  return typeof value === 'string' && isHexColor(value) ? value.trim() : fallback;
}

export function safeHttpsUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Black or white text, whichever reads better on the given hex background. */
export function contrastInk(hex: string | null | undefined): string {
  const h = safeColor(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '#111111' : '#ffffff';
}

/**
 * Origin the loader script is served from. widget-loader.js derives its iframe base from the
 * script's own src, so the snippet must point at a real public Studio origin: never localhost.
 */
export function installOrigin(): string {
  if (typeof window === 'undefined') return PRODUCTION_ORIGIN;
  const { origin, hostname } = window.location;
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');
  return local ? PRODUCTION_ORIGIN : origin;
}

export function installSnippet(widgetId: string): string {
  return `<script src="${installOrigin()}/widget-loader.js" data-widget-id="${widgetId}" async></script>`;
}

/** Best-effort clipboard write with a textarea fallback (non-secure contexts, older browsers). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** "https://www.Example.com/contact" -> "example.com" (matches the server's WidgetHostMatcher). Returns '' if nothing usable. */
// Dev builds only (Task 15): `localhost` or `localhost:<port>` counts as a domain, so the homepage preview can be
// tried against a site running on this machine. Production builds (import.meta.env.DEV is false) and the node unit
// tests (no import.meta.env) behave exactly as before.
const DEV_LOCALHOST = /^localhost(:\d{1,5})?$/;
function isDevLocalhost(domain: string): boolean {
  return !!import.meta.env?.DEV && DEV_LOCALHOST.test(domain);
}

export function normalizeDomain(input: string): string {
  const host = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/[/?#].*$/, '');
  if (isDevLocalhost(host)) return host; // keeps the port
  return host
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')
    .replace(/^www\./, '');
}

export function isPlausibleDomain(domain: string): boolean {
  return isDevLocalhost(domain) || /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain);
}

// The page the homepage preview frames: https://{domain}/ (http:// for the dev-only localhost, which has no TLS).
export function homepageUrl(domain: string): string {
  const host = domain.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  return `${isDevLocalhost(host) ? 'http' : 'https'}://${host}/`;
}

// --- "Also show on these pages" (mirrors WidgetShownPaths.php; matched by pathShown() in public/widget-core.js) ---
// Owner decision 2026-10-15 (ClickUp wdy2xh28hp): the widget shows on the home page only, plus these.
export const SHOWN_PATHS_MAX = 20;
export const SHOWN_PATH_LENGTH_MAX = 200;
const SHOWN_PATH_INPUT_MAX = 2000; // a pasted link, before it is reduced to its page address

const HOME_PAGE = /^\/(?:index\.(?:html?|php))?$/i;

export type ShownPathResult = { path: string; error?: undefined } | { path?: undefined; error: string };

/**
 * One typed or pasted entry -> the page address to save, or why it can't be added. Accepts a page
 * address ("/contact", "/inventory/*") or a link ("https://www.example.com/contact?x#y",
 * "example.com/contact"); a link must be on one of `domains` (the form's current allowed domains,
 * already normalized; none = any website). Query string, hash and a trailing slash are dropped.
 */
export function shownPathFromInput(raw: string, domains: string[], opts: { allowHome?: boolean } = {}): ShownPathResult {
  const entry = raw.trim();
  if (entry.length > SHOWN_PATH_INPUT_MAX) return { error: 'That link is too long.' };

  let path: string;
  if (entry.startsWith('/') && !entry.startsWith('//')) {
    path = entry;
  } else {
    const rest = entry.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/\//i, '');
    const [, hostPart, after] = rest.match(/^([^/?#]*)([\s\S]*)$/) as RegExpMatchArray;
    const host = /^[^\s:@]+(?::\d{1,5})?$/.test(hostPart) ? normalizeDomain(hostPart) : '';
    if (!host || !isPlausibleDomain(host)) {
      return { error: `"${entry}" isn't a page. Enter a page address that starts with /, e.g. /contact, or a link such as example.com/contact.` };
    }
    if (domains.length && !domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { error: `That page isn't on your website (${domains.join(', ')}).` };
    }
    path = after.startsWith('/') ? after : `/${after}`;
  }

  path = path.replace(/[?#][\s\S]*$/, '');
  if (path.length > 1) path = path.replace(/\/+$/, '') || '/';

  if (!opts.allowHome && HOME_PAGE.test(path)) return { error: 'The widget always shows on your home page, so there is no need to add it.' };
  if (path.length > SHOWN_PATH_LENGTH_MAX) return { error: `Each page address can be ${SHOWN_PATH_LENGTH_MAX} characters at most.` };
  if (/\s/.test(path)) return { error: 'Enter the page address without spaces.' };
  return { path };
}

/** The list with `path` added, unless it is already there (ignoring case, like the matching). */
export function withShownPath(current: string[], path: string): string[] {
  return current.some((p) => p.toLowerCase() === path.toLowerCase()) ? current : [...current, path];
}

/** Why the list can't be saved, or null. Entries are already checked one by one as they are added. */
export function shownPathsProblem(paths: string[]): string | null {
  return paths.length > SHOWN_PATHS_MAX ? `You can list up to ${SHOWN_PATHS_MAX} pages.` : null;
}

// --- "Hide on these pages" (Chris 11 Nov 2026; theme.hide_paths, matched by widgetShownOn() in public/widget-core.js) ---
// Same entries and limits as "Also show on these pages"; a match wins, even on the home page.

/** One typed or pasted entry -> the page address to hide the widget on, or why it can't be added. */
export function hidePathFromInput(raw: string, domains: string[]): ShownPathResult {
  return shownPathFromInput(raw, domains, { allowHome: true });
}

// --- "Business hours only" (Chris 10 Dec 2026; theme.hours_only) ---
// On: outside the widget's business hours everyone signed in shows as offline. Off unless the theme says true.

/** theme.hours_only as the builder's switch value; absent (older API builds) or anything but true = off. */
export function hoursOnlyFromTheme(theme: unknown): boolean {
  return !!theme && typeof theme === 'object' && (theme as { hours_only?: unknown }).hours_only === true;
}

/**
 * What to save: the switch only counts while the widget has business hours or closed dates (review, 2 Jan 2027: a closed
 * date shows everyone offline that day even with the weekly hours off).
 */
export function hoursOnlyToSave(hoursOn: boolean, hoursOnly: boolean, hasClosedDates = false): boolean {
  return (hoursOn || hasClosedDates) && hoursOnly;
}

// --- Closed dates (Chris, 2 Jan 2027; top-level closed_dates, kept in the theme JSON by the API) ---
// Each date is closed all day in the widget's timezone, business hours or not. Same limits as the API
// (WidgetBusinessHours::normalizeClosedDates).

export interface ClosedDate {
  date: string; // YYYY-MM-DD ('' while a new row is being filled in)
  name: string; // optional, e.g. "New Year's Day"
  // "Every year" (Chris, 2 Jan 2027): closed on this month and day every year; the year is only where it was set.
  // A yearly 29 Feb is closed only in leap years (WidgetBusinessHours). Absent on older saves = one-off.
  yearly: boolean;
}

export const CLOSED_DATES_MAX = 60;
export const CLOSED_NAME_MAX = 60;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A real calendar date as YYYY-MM-DD. */
export function isClosedDateValue(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** A new row: Every year on (most closed dates are holidays that come back). */
export function newClosedDate(): ClosedDate {
  return { date: '', name: '', yearly: true };
}

/** Today as YYYY-MM-DD in an IANA timezone (the browser's when it's blank or unknown). */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const fmt = (tz?: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  try {
    return fmt(timeZone || undefined);
  } catch {
    return fmt(undefined);
  }
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * The date's month and day on or after today (YYYY-MM-DD): a past date unticked from Every year would otherwise be a
 * past one-off, dropped on the next save. 29 Feb goes to the next leap year's. A date already upcoming, or not a real
 * date, is returned as it is.
 */
export function nextOccurrence(date: string, today: string): string {
  if (!isClosedDateValue(date) || date >= today) return date;
  const md = date.slice(5);
  for (let y = +today.slice(0, 4); ; y++) {
    if (md === '02-29' && !isLeap(y)) continue;
    const candidate = `${y}-${md}`;
    if (candidate >= today) return candidate;
  }
}

// --- Every year rows: a day + month picker, no year (Chris, 2 Jan 2027: the row must not show a year) ---
// The row still stores YYYY-MM-DD (the API matches month and day). While only one of the two is picked, the missing part
// is "00" ("2027-12-00"): not a real date, so closedDatesProblem() asks for a date before saving.

export const MONTH_OPTIONS = MONTHS.map((label, i) => ({ value: String(i + 1).padStart(2, '0'), label }));

/** Days in a month ("01".."12"); February has 29 (a yearly 29 Feb is closed in leap years). */
export function daysInMonth(month: string): number {
  return month === '02' ? 29 : [4, 6, 9, 11].includes(+month) ? 30 : 31;
}

/** The picked month and day of a row's date ("" for one not picked yet). */
export function monthDayOf(date: string): { month: string; day: string } {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date);
  return { month: m && m[1] !== '00' ? m[1] : '', day: m && m[2] !== '00' ? m[2] : '' };
}

/**
 * The row's date with its month or day changed: the stored year kept (this year in the widget's timezone for a new row),
 * the day clamped to the month, and 29 Feb moved to a leap year so the date stays real.
 */
export function withMonthDay(date: string, part: 'month' | 'day', value: string, today: string): string {
  const year = /^\d{4}-/.test(date) ? +date.slice(0, 4) : +today.slice(0, 4);
  const cur = monthDayOf(date);
  const month = part === 'month' ? value : cur.month;
  let day = part === 'day' ? value : cur.day;
  if (month && day && +day > daysInMonth(month)) day = String(daysInMonth(month)).padStart(2, '0');
  let y = year;
  if (month === '02' && day === '29') while (!isLeap(y)) y++;
  return `${y}-${month || '00'}-${day || '00'}`;
}

/** One-off rows are one per date; yearly rows one per month and day (a one-off and a yearly on the same day are fine). */
function closedDateKey(r: { date: string; yearly?: boolean }): string {
  return r.yearly === true ? `y${r.date.slice(5)}` : `o${r.date}`;
}

// Row order: Every year rows first, by month and day (their stored year is hidden), then one-off rows by full date.
const byDateThenYearly = (a: { date: string; yearly?: boolean }, b: { date: string; yearly?: boolean }) => {
  const ay = a.yearly === true;
  const by = b.yearly === true;
  if (ay !== by) return ay ? -1 : 1;
  return ay ? a.date.slice(5).localeCompare(b.date.slice(5)) || a.date.localeCompare(b.date) : a.date.localeCompare(b.date);
};

/** The API's closed_dates as builder rows (Every year rows by month-day first, then one-off by date); anything unusable is left out (an older API: none). No yearly = one-off. */
export function closedDatesFromApi(raw: unknown): ClosedDate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is { date: string; name?: unknown; yearly?: unknown } => !!e && typeof e === 'object' && typeof (e as { date?: unknown }).date === 'string' && isClosedDateValue((e as { date: string }).date))
    .map((e) => ({ date: e.date, name: typeof e.name === 'string' ? e.name : '', yearly: e.yearly === true }))
    .sort(byDateThenYearly);
}

/** What to save: rows with a date, names trimmed (blank → null), sorted, one per date (yearly: one per month and day). */
export function closedDatesToApi(rows: ClosedDate[]): { date: string; name: string | null; yearly: boolean }[] {
  const seen = new Set<string>();
  const out: { date: string; name: string | null; yearly: boolean }[] = [];
  for (const r of [...rows].sort(byDateThenYearly)) {
    if (!r.date || seen.has(closedDateKey(r))) continue;
    seen.add(closedDateKey(r));
    const name = r.name.replace(/\s+/g, ' ').trim();
    out.push({ date: r.date, name: name || null, yearly: r.yearly === true });
  }
  return out;
}

/** Why the rows can't be saved, else null: a row without a real date, a date twice, a long name, too many. */
export function closedDatesProblem(rows: ClosedDate[]): string | null {
  if (rows.length > CLOSED_DATES_MAX) return `You can list up to ${CLOSED_DATES_MAX} closed dates.`;
  const seen = new Set<string>();
  for (const r of rows) {
    if (!isClosedDateValue(r.date)) return 'Choose a date for each closed day, or remove it.';
    if (seen.has(closedDateKey(r))) return 'Each date can only be listed once.';
    seen.add(closedDateKey(r));
    if (r.name.trim().length > CLOSED_NAME_MAX) return `Names can be up to ${CLOSED_NAME_MAX} characters.`;
  }
  return null;
}

/** Days without a page load after which an install is shown as possibly removed. */
export const STALE_INSTALL_DAYS = 7;

/** "just now", "5 minutes ago", "3 hours ago", "12 days ago". */
export function timeAgo(iso: string | null | undefined, now: number = Date.now()): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return 'a while ago';
  const minutes = Math.max(0, Math.floor((now - t) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** True when the most recent sighting is older than STALE_INSTALL_DAYS. */
export function isStaleInstall(lastSeenIso: string | null | undefined, now: number = Date.now()): boolean {
  const t = lastSeenIso ? Date.parse(lastSeenIso) : NaN;
  return Number.isNaN(t) || now - t > STALE_INSTALL_DAYS * 24 * 60 * 60 * 1000;
}

// --- Form fields (mirrors WidgetFormFields.php and public/widget-core.js) --------------------

export const FORM_FIELD_KEYS: FormFieldKey[] = ['name', 'mobile', 'email', 'company', 'message'];
export const FORM_FIELD_LABEL_MAX = 40;

/** What each field is, for the builder's rows (the visitor-facing label is editable). */
export const FORM_FIELD_NAMES: Record<FormFieldKey, string> = {
  name: 'Name', mobile: 'Mobile number', email: 'Email', company: 'Company', message: 'Message',
};

export const DEFAULT_FORM_FIELD_SETTINGS: FormFieldSettings = {
  name: { show: true, required: true, label: 'Name' },
  mobile: { show: true, required: true, label: 'Mobile Number' },
  email: { show: false, required: false, label: 'Email' },
  company: { show: true, required: false, label: 'Company Name' },
  message: { show: true, required: true, label: 'Message' },
};

export function resolveFormFields(stored: Partial<FormFieldSettings> | null | undefined): FormFieldSettings {
  const out = {} as FormFieldSettings;
  for (const key of FORM_FIELD_KEYS) {
    const f = { ...DEFAULT_FORM_FIELD_SETTINGS[key], ...(stored?.[key] || {}) };
    out[key] = { show: !!f.show, required: !!f.show && !!f.required, label: f.label ?? '' };
  }
  return out;
}

/**
 * Mobile and email both shown: visitors pick "Phone" (default) or "Email" with radios and fill
 * in that one, so the two fields' own required flags no longer apply (WidgetFormFields::isContactChoice,
 * widget-core hasContactChoice).
 */
export function isContactChoice(fields: FormFieldSettings): boolean {
  return fields.mobile.show && fields.email.show;
}

export const CONTACT_CHOICE_NOTE = 'Visitors choose Phone (default) or Email.';

/** A visitor must always leave a mobile number or an email: both shown (they pick one), or the shown one required. */
export function formCanReply(fields: FormFieldSettings): boolean {
  return isContactChoice(fields)
    || (fields.mobile.show && fields.mobile.required) || (fields.email.show && fields.email.required);
}

/**
 * Apply one field's change in the builder: hidden fields aren't required, and when mobile or email
 * becomes the only contact field shown it is required (otherwise nobody could be replied to).
 */
export function withFormFieldChange(
  fields: FormFieldSettings, key: FormFieldKey, patch: Partial<FormFieldSetting>,
): FormFieldSettings {
  const next: FormFieldSettings = { ...fields, [key]: { ...fields[key], ...patch } };
  if (!next[key].show) next[key] = { ...next[key], required: false };
  for (const contact of ['mobile', 'email'] as const) {
    const other = contact === 'mobile' ? 'email' : 'mobile';
    if (next[contact].show && !next[other].show && !next[contact].required) next[contact] = { ...next[contact], required: true };
  }
  return next;
}

/** The radio text the widget shows: "Phone" / "Email" (Chris 12 Dec 2026), or the owner's own label (widget-core contactMethodLabel). */
export function contactMethodLabel(key: 'mobile' | 'email', f: FormFieldSetting): string {
  const label = f.label.trim() || DEFAULT_FORM_FIELD_SETTINGS[key].label;
  return key === 'mobile' && label === DEFAULT_FORM_FIELD_SETTINGS.mobile.label ? 'Phone' : label;
}

/** The input placeholder the widget shows ("Name *", "Business (optional)") — same as widget-core placeholderFor(). */
export function fieldPlaceholder(key: FormFieldKey, f: FormFieldSetting): string {
  const label = f.label.trim() || DEFAULT_FORM_FIELD_SETTINGS[key].label;
  if (key === 'message' && label === DEFAULT_FORM_FIELD_SETTINGS.message.label) return 'I want to know more...';
  return f.required ? `${label} *` : `${label} (optional)`;
}

/** Mirrors consentText() in public/widget-core.js: the consent line under the form, naming the business. */
export function consentLine(businessName: string | null | undefined, channel: 'sms' | 'email'): string {
  const who = (businessName ?? '').trim() || 'us';
  return channel === 'email'
    ? `By submitting, you agree to receive emails from ${who} about your inquiry.`
    : `By submitting, you agree to receive text messages from ${who} about your inquiry. Msg & data rates may apply. Msg frequency varies. Reply STOP to opt out, HELP for help.`;
}

/** Crops an image to a centred square and shrinks it (default 256px) before upload. */
export async function squareAvatarDataUrl(file: File, size = 256): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close?.();
  // PNG keeps transparency; everything else becomes a small JPEG.
  return file.type === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9);
}

// --- After hours (mirrors WidgetBusinessHours.php; spec 2026-09-29 part 2 §2) -----------------

export const DAY_KEYS: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_NAMES: Record<WeekdayKey, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};
export const AI_NOTES_MAX = 2000;

export interface DayHours {
  open: boolean;
  from: string; // "HH:MM"
  to: string;
}
export type WeekHours = Record<WeekdayKey, DayHours>;

const WEEKDAY: DayHours = { open: true, from: '09:00', to: '17:00' };
const WEEKEND: DayHours = { open: false, from: '09:00', to: '17:00' };
export const DEFAULT_WEEK_HOURS: WeekHours = {
  mon: WEEKDAY, tue: WEEKDAY, wed: WEEKDAY, thu: WEEKDAY, fri: WEEKDAY, sat: WEEKEND, sun: WEEKEND,
};

/** 00:00, 00:15 … 23:45: the server accepts 15-minute steps only. */
export const TIME_OPTIONS: string[] = Array.from({ length: 96 }, (_, i) =>
  `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);

/** "13:30" -> "1:30 PM". */
export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Stored hours -> the builder's rows; null when the widget has no hours set. */
export function weekFromApi(stored: BusinessHours | null | undefined): WeekHours | null {
  if (!stored || typeof stored !== 'object') return null;
  const week = {} as WeekHours;
  for (const day of DAY_KEYS) {
    const range = stored[day];
    week[day] = Array.isArray(range) && range.length === 2
      ? { open: true, from: range[0], to: range[1] }
      : { ...DEFAULT_WEEK_HOURS[day], open: false };
  }
  return week;
}

export function weekToApi(week: WeekHours): BusinessHours {
  const out = {} as BusinessHours;
  for (const day of DAY_KEYS) out[day] = week[day].open ? [week[day].from, week[day].to] : null;
  return out;
}

/** The first open day whose closing time isn't after its opening time, as a message; else null. */
export function weekProblem(week: WeekHours): string | null {
  for (const day of DAY_KEYS) {
    const d = week[day];
    if (d.open && d.to <= d.from) return `Closing time must be after opening time on ${DAY_NAMES[day]}.`;
  }
  return null;
}

/** The owner's own timezone (IANA), used when business hours are first set. */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto';
  } catch {
    return 'America/Toronto';
  }
}

const FALLBACK_ZONES = [
  'America/St_Johns', 'America/Halifax', 'America/Toronto', 'America/New_York', 'America/Winnipeg', 'America/Chicago',
  'America/Regina', 'America/Edmonton', 'America/Denver', 'America/Phoenix', 'America/Vancouver', 'America/Los_Angeles',
  'America/Anchorage', 'Pacific/Honolulu', 'Europe/London', 'Asia/Kolkata', 'UTC',
];

/** Every IANA timezone the browser knows (the current one kept), A–Z. */
export function timeZoneOptions(current: string): string[] {
  let zones: string[] = [];
  try {
    zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zones = [];
  }
  const list = new Set(zones.length ? zones : FALLBACK_ZONES);
  if (current) list.add(current);
  return [...list].sort();
}

// Mirrors POWERED_BY_URL / STASHT_MARK_* in public/widget-core.js — the preview shows the same foot line.
export const POWERED_BY_URL = 'https://stasht.com/?utm_source=contact-widget&utm_medium=referral&utm_campaign=powered-by';
export const STASHT_MARK_VIEWBOX = '0 0 78.99 52.48';
export const STASHT_MARK_PATH = 'M75.57,52.48h3.42c-5.63-1.56-12.32-2.8-19.72-3.6.58-1.96.88-4.15.88-6.55,0-3.19-.46-5.9-1.37-8.12-.91-2.23-2.34-4.16-4.28-5.81-1.94-1.65-4.89-3.33-8.83-5.05-5.31-2.21-8.52-3.67-9.63-4.39-1.11-.72-1.67-1.58-1.67-2.6,0-1.65,1.59-2.47,4.78-2.47,1.82,0,4.18.43,7.07,1.29,2.89.86,5.62,1.9,8.21,3.13l5.27-13.25c-3.52-1.65-6.91-2.9-10.17-3.76-3.27-.86-6.76-1.29-10.47-1.29-7.4,0-13.12,1.54-17.17,4.63-4.05,3.08-6.07,7.4-6.07,12.94,0,4.38,1.03,8,3.09,10.86,2.06,2.86,5.67,5.41,10.85,7.65,5.67,2.38,9.1,3.99,10.27,4.81,1.18.82,1.77,1.76,1.77,2.81,0,2.04-2.11,3.05-6.32,3.05-2.82,0-6.03-.45-9.63-1.37-3.6-.91-6.91-2.07-9.93-3.47v7.43c-5.9.78-11.27,1.85-15.91,3.14h1.99c10.72-1.33,23.32-2.1,36.79-2.1s26.06.77,36.79,2.1Z';

// Chris, 9 Dec 2026: Front Desk needs the website imported to answer questions, so the builder puts an
// "Import your website" alert at the top until it is. sources = the widget's knowledge sources once loaded
// (a brand-new widget: []); null = not loaded yet or the load failed (no alert: we don't know).
// Needed when there is no website source, or it isn't ready with text (importing, failed, blocked, empty).
export function needsWebsiteImport(sources: readonly Pick<KnowledgeSource, 'kind' | 'status' | 'chars'>[] | null): boolean {
  if (sources === null) return false;
  const website = sources.find((s) => s.kind === 'website');
  // An import already running over good text (the nightly refresh, or another tab) keeps that text: no alert.
  return !website || !(website.chars > 0) || (website.status !== 'ready' && website.status !== 'importing');
}
