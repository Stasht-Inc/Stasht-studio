// The Dashboard trial banner's data (Chris, 29 Oct 2026; components/Dashboard.tsx).
//
// The Admin Portal's "Trial Period Ends" date is the ACCOUNT's plan trial. GET /properties returns it as
// data.account_trial ({ trial_ends_at, trial_ends_on, trial_ended } or null; web API 1 Nov 2026). The banner used to
// read only an owned property's trial_ends_at, so an account with a plan trial and no property of its own (e.g.
// TheRoyalWoodShop) showed nothing. The account trial comes first; without one, the first owned property with a trial
// date shows as before (with its name).

// A custom plan's trial (Admin Portal: custom subscription -> Terms -> Add trial date; Chris 19-20 Nov 2026) arrives in the
// same account_trial, with custom_plan { name, collection_method }. It shows the same banner as an Enterprise trial did,
// but its end starts billing for the custom plan: the account does not move to Starter.
export interface CustomPlanInfo {
  name: string;
  collection_method: string;
}

export interface TrialSource {
  trial_ends_at?: string | null;
  trial_ends_on?: string | null;
  trial_ended?: boolean | null;
  name?: string;
  custom_plan?: CustomPlanInfo | null;
}

export interface TrialBanner {
  ended: boolean;
  daysLeft: number;
  endDate: string;
  name?: string;
  customPlan?: CustomPlanInfo;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
// A date-time without a zone ("2027-01-28 23:59:59", how property rows send it): its own calendar date.
const NO_ZONE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/;

const localDate = (y: string, m: string, d: string) => new Date(Number(y), Number(m) - 1, Number(d));

/** The trial's last day as a local calendar date (never a day early from a UTC parse); null when there is none. */
export function trialEndDate(t: TrialSource | null | undefined): Date | null {
  if (!t) return null;
  const on = typeof t.trial_ends_on === 'string' ? t.trial_ends_on.match(DATE_ONLY) : null;
  if (on) return localDate(on[1], on[2], on[3]);
  const at = typeof t.trial_ends_at === 'string' ? t.trial_ends_at.trim() : '';
  if (!at) return null;
  const bare = at.match(NO_ZONE);
  if (bare) return localDate(bare[1], bare[2], bare[3]);
  const parsed = new Date(at);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

/** The trial the banner is about: the account's plan trial, else the first owned property with a trial date. */
export function pickTrial(propertiesData: any): TrialSource | null {
  const d = propertiesData || {};
  const account = d.account_trial;
  if (account && (account.trial_ends_on || account.trial_ends_at)) {
    return {
      trial_ends_at: account.trial_ends_at,
      trial_ends_on: account.trial_ends_on,
      trial_ended: account.trial_ended,
      ...(account.custom_plan && typeof account.custom_plan.name === 'string' ? { custom_plan: account.custom_plan } : {}),
    };
  }
  const owned: any[] = Array.isArray(d.owned_properties) ? d.owned_properties : [];
  const withTrial = owned.find((p: any) => p?.trial_ends_at);
  return withTrial
    ? { trial_ends_at: withTrial.trial_ends_at, trial_ended: withTrial.trial_ended, name: withTrial.name }
    : null;
}

/** Days left while the trial runs, or an ended notice once it has finished; null = no banner. */
export function trialBannerFrom(propertiesData: any, now: Date = new Date(), locale?: string): TrialBanner | null {
  const trial = pickTrial(propertiesData);
  const endsOn = trialEndDate(trial);
  if (!trial || !endsOn) return null;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((endsOn.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24));
  const ended = Boolean(trial.trial_ended) || daysLeft < 0;
  const endDate = endsOn.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  return { ended, daysLeft, endDate, name: trial.name, ...(trial.custom_plan ? { customPlan: trial.custom_plan } : {}) };
}

/** The banner's sentence: a plan trial ends on Starter; a custom plan's trial ends with its billing starting. */
export function trialBannerText(banner: TrialBanner): string {
  const what = `Your trial${banner.name ? ` for ${banner.name}` : ''}`;
  const left = `${banner.daysLeft} ${banner.daysLeft === 1 ? 'day' : 'days'} left`;
  if (banner.customPlan) {
    const plan = banner.customPlan.name.trim();
    return banner.ended
      ? `${what} ended on ${banner.endDate}.`
      : `${what} ends on ${banner.endDate} (${left}). After that, billing for ${plan ? `your ${plan} plan` : 'your plan'} starts.`;
  }
  return banner.ended
    ? `${what} ended on ${banner.endDate}. Your account has moved to the Starter plan.`
    : `${what} ends on ${banner.endDate} (${left}). After that your account moves to the Starter plan.`;
}

// Add a card (Chris, 4 Nov 2026): while the trial runs and no card is on file, the banner adds this line with an
// action that opens the Add Payment Method modal. Card on file: GET /stripe/payment-methods (an account with no Stripe
// customer yet answers success with an empty list).
export const ADD_CARD_NOTICE = "Add credit card info to avoid disruption to service. You won't be billed until the trial is over";

/** A card is good through the last day of its expiry month; true when that is on or after `on` (or unknown). */
function validOn(card: any, on: Date): boolean {
  const month = Number(card?.exp_month);
  const year = Number(card?.exp_year);
  if (!Number.isFinite(month) || !Number.isFinite(year) || month < 1 || month > 12 || year < 1) return true;
  const lastDay = new Date(year, month, 0); // day 0 of the next month = the expiry month's last day
  return lastDay.getTime() >= new Date(on.getFullYear(), on.getMonth(), on.getDate()).getTime();
}

/**
 * Whether a card is on file, from GET /stripe/payment-methods; null = unknown (the call failed or said nothing). A card
 * counts only while it is still valid on the trial's last day (validThrough; review 4 Nov) — an expired card would
 * still disrupt service. No date given: any card counts.
 */
export function cardOnFileFrom(response: any, validThrough: Date | null = null): boolean | null {
  if (!response || response.success !== true || !Array.isArray(response.payment_methods)) return null;
  const cards = response.payment_methods;
  return validThrough ? cards.some((c: any) => validOn(c, validThrough)) : cards.length > 0;
}

/** The add-card line: only while the trial runs and the account is known to have no card (never on a failed check). */
export function showAddCardNotice(banner: TrialBanner | null | undefined, cardOnFile: boolean | null): boolean {
  // A custom plan paid by emailed invoice needs no card on file (Stasht emails the invoices).
  if (banner?.customPlan && banner.customPlan.collection_method !== 'charge_automatically') return false;
  return Boolean(banner && !banner.ended && cardOnFile === false);
}


// ---- The custom-plan invoice to pay (Chris 16 Dec 2026: "link the invoice so they can pay it") ----------------------
// GET /properties data.open_invoice: the newest open Enterprise invoice with Stripe's pay page (web API AccountPlanTrial).

export interface OpenInvoice {
  url: string;
  /** "Invoice RWS-0002 for CA$4,120.32 is due 16 Jan 2027." */
  text: string;
}

/** The open invoice to link, or null (none, or a link that isn't https). */
export function openInvoiceFrom(propertiesData: any, locale?: string): OpenInvoice | null {
  const inv = propertiesData?.open_invoice;
  if (!inv || typeof inv.url !== 'string' || !/^https:\/\/[^\s"<>]+$/i.test(inv.url)) return null;
  const cents = Number(inv.amount_cents);
  const currency = typeof inv.currency === 'string' && /^[A-Z]{3}$/i.test(inv.currency) ? inv.currency.toUpperCase() : 'CAD';
  const amount = Number.isFinite(cents) && cents > 0
    ? new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100)
    : null;
  const due = typeof inv.due_on === 'string' ? trialEndDate({ trial_ends_on: inv.due_on }) : null;
  const dueText = due ? due.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
  const number = typeof inv.number === 'string' && inv.number.trim() ? ` ${inv.number.trim()}` : '';
  const text = `Invoice${number}${amount ? ` for ${amount}` : ''} is ${dueText ? `due ${dueText}` : 'ready to pay'}.`;
  return { url: inv.url, text };
}
