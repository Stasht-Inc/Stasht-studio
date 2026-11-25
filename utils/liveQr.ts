// Live QR code on a campaign page (Chris, 25 Nov 2026): the owner opens any Storeel (published or not) and its top bar's
// QR Code button shows a code for THIS campaign. Scanning opens /published-memory/<slug|id>?qr=<code> (the public page
// already handles ?qr=: utils/qrAccess). Turn off stops the code; Turn on makes a NEW one (the old print stops working).
// Its Moderation switch is the campaign's own setting (the same PUT /memories/{id} {moderation_enabled} the account QR
// popover and Edit Storeel use).
//
// The web API's contract (services/liveQrAPI.ts):
//   GET    /memories/{id}/live-qr   makes the first code automatically, unless the owner turned it off
//   POST   /memories/{id}/live-qr   turn on (a new code)
//   DELETE /memories/{id}/live-qr   turn off
//   → {success: true, data: {enabled, code, url, moderation_enabled, moderation_applies, moderation_editable}}; refusals {success: false,
//     message} (403 / 404 / 503 "Live QR codes are not set up yet"). The QR encodes data.url verbatim.
// Pure (one type-only import), so `node --test` loads it (tests/utils/liveQr.test.mjs).

import type { QrCode } from './qrCodes.ts';

export interface LiveQr {
  enabled: boolean;
  /** The public code (?qr=); null while off. */
  code: string | null;
  /** What the printed code encodes, verbatim; null while off. */
  url: string | null;
  /** The campaign's moderation (memories.moderation_enabled). */
  moderationEnabled: boolean;
  /** Whether moderation applies to this campaign (a business account's). */
  moderationApplies: boolean;
  /** Whether the Moderation switch shows: the campaign's OWNER and moderation applies (the account QR popover's rule). */
  moderationEditable: boolean;
  /** Optional, if the API ever sends them: the centre image and the colour (null: none / auto). */
  logoUrl: string | null;
  color: string | null;
}

/** Concise labels (Chris: 1–2 words). */
export const LIVE_QR_LABELS = {
  button: 'QR Code',
  copy: 'Copy link',
  download: 'Download',
  turnOff: 'Turn off',
  turnOn: 'Turn on',
  off: 'QR code is off',
  copied: 'Link copied',
  loading: 'Getting your QR code…',
  retry: 'Try again',
} as const;

export const LIVE_QR_GENERIC_ERROR = 'Something went wrong. Please try again.';
export const LIVE_QR_COPY_ERROR = "Couldn't copy the link.";

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function text(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t === '' ? null : t;
}

function flag(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

const HEX = /^#[0-9A-Fa-f]{6}$/;

/**
 * The popover's state from an answer (the server body {success, data}, or its data). null: not a usable answer (then
 * the popover shows the generic error). An answer that says enabled but carries no url / code counts as off: there
 * is nothing to print.
 */
export function liveQrFromResponse(res: unknown): LiveQr | null {
  if (!isObject(res)) return null;
  if (res.success === false) return null;
  const data = 'data' in res ? res.data : res;
  if (!isObject(data) || !('enabled' in data)) return null;
  const url = text(data.url);
  const code = text(data.code);
  const enabled = flag(data.enabled) && url !== null && code !== null;
  const logo = isObject(data.logo) ? data.logo : null;
  const color = text(data.color);
  return {
    enabled,
    code: enabled ? code : null,
    url: enabled ? url : null,
    moderationEnabled: flag(data.moderation_enabled),
    moderationApplies: flag(data.moderation_applies),
    // An answer without moderation_editable (before the 25 Nov addition): moderation_applies decides.
    moderationEditable: 'moderation_editable' in data ? flag(data.moderation_editable) : flag(data.moderation_applies),
    logoUrl: text(logo ? logo.url : data.logo_url),
    color: color && HEX.test(color) ? color.toUpperCase() : null,
  };
}

/** apiRequest's answer → the message to show: the server's message on a refusal, else the generic one. */
export function liveQrErrorOf(res: { success?: boolean; data?: unknown; error?: unknown; message?: unknown } | null | undefined): string {
  if (!res) return LIVE_QR_GENERIC_ERROR;
  const body = res.data;
  const fromBody = isObject(body) ? text(body.message) ?? text(body.error) : null;
  return fromBody ?? text(res.message) ?? text(res.error) ?? LIVE_QR_GENERIC_ERROR;
}

/** ok with data, or not ok with the message to show. */
export interface LiveQrResult {
  ok: boolean;
  data?: LiveQr;
  error?: string;
}

/** apiRequest answers success for any 2xx; a body that says success: false is still a refusal. */
export function liveQrResult(res: { success?: boolean; data?: unknown; error?: unknown; message?: unknown } | null | undefined): LiveQrResult {
  const body = res?.data;
  if (!res || !res.success || (isObject(body) && body.success === false)) return { ok: false, error: liveQrErrorOf(res) };
  const data = liveQrFromResponse(body);
  return data ? { ok: true, data } : { ok: false, error: LIVE_QR_GENERIC_ERROR };
}

/**
 * The live code as the branded QR / Download menu draw it (components/qr-codes/BrandedQr): the same look and the same
 * file names as the account QR ("qr-<campaign title>.png"). null while off.
 */
export function liveQrAsCode(state: LiveQr | null, memoryId: number, title: string | null | undefined): QrCode | null {
  if (!state || !state.enabled || !state.url || !state.code) return null;
  return {
    id: memoryId,
    publicCode: state.code,
    name: text(title) ?? 'campaign',
    memoryId,
    campaignTitle: text(title),
    campaignModeration: state.moderationEnabled,
    moderationEditable: state.moderationEditable,
    shortUrl: state.url,
    logoMode: state.logoUrl ? 'custom' : 'none',
    logoUrl: state.logoUrl,
    logoDefaultUrl: null,
    color: state.color,
  };
}

/**
 * The campaign page's own copy of the campaign after the switch: moderation_enabled and moderation_effective, which
 * campaignModerationOf (components/storeel/lib/moderation) reads for the Moderation tab, so it shows / hides at once.
 */
export function withCampaignModeration<T extends Record<string, unknown> | null | undefined>(memory: T, on: boolean): T {
  if (!memory) return memory;
  return { ...memory, moderation_enabled: on ? 1 : 0, moderation_effective: on };
}

/**
 * Who gets the QR Code button: the campaign's owner (who can Send / Edit; others see those disabled) on a real
 * (numeric) campaign that has Send / Edit — not a Suggested one, not read-only inventory (cars, catalogue products).
 */
export function liveQrButtonShown({ isOwner, memoryId, isSuggested, isInventory }: {
  isOwner: boolean; memoryId: unknown; isSuggested: boolean; isInventory: boolean;
}): boolean {
  return isOwner && !isSuggested && !isInventory && /^[1-9][0-9]*$/.test(String(memoryId ?? ''));
}
