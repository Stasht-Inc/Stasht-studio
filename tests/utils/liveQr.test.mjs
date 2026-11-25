// tests/utils/liveQr.test.mjs
// Imports the TypeScript source directly — needs Node >= 22.18 (built-in type stripping).
//
// A campaign's live QR code (Chris, 25 Nov 2026): reading GET / POST / DELETE /memories/{id}/live-qr, the error to show,
// the code the branded QR + Download draw, the page's moderation patch and who gets the button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVE_QR_GENERIC_ERROR, LIVE_QR_LABELS, liveQrAsCode, liveQrButtonShown, liveQrErrorOf, liveQrFromResponse, liveQrResult,
  withCampaignModeration,
} from '../../utils/liveQr.ts';
import { campaignModerationOf } from '../../components/storeel/lib/moderation.ts';
import { qrFileName } from '../../utils/qrCodes.ts';
import { qrFromSearch } from '../../utils/qrAccess.ts';

const URL_ON = 'https://studio.stasht.com/published-memory/fall-promo?qr=LQ7K2M9P';
const ON = { enabled: true, code: 'LQ7K2M9P', url: URL_ON, moderation_enabled: false, moderation_applies: true, moderation_editable: true };

test('an answer reads as the popover needs it', () => {
  assert.deepEqual(liveQrFromResponse({ success: true, data: ON }), {
    enabled: true, code: 'LQ7K2M9P', url: URL_ON, moderationEnabled: false, moderationApplies: true, moderationEditable: true, logoUrl: null, color: null,
  });
  // the data alone reads the same
  assert.equal(liveQrFromResponse(ON).url, URL_ON);
});

test('off: no code, no url; enabled without a url counts as off', () => {
  const off = liveQrFromResponse({ success: true, data: { enabled: false, code: null, url: null, moderation_enabled: true, moderation_applies: false } });
  assert.equal(off.enabled, false);
  assert.equal(off.code, null);
  assert.equal(off.url, null);
  assert.equal(off.moderationEnabled, true);
  assert.equal(off.moderationApplies, false);
  assert.equal(liveQrFromResponse({ success: true, data: { ...ON, url: null } }).enabled, false);
  assert.equal(liveQrFromResponse({ success: true, data: { ...ON, code: '' } }).enabled, false);
});

test('flags: 1 / "1" / true are on; anything else off', () => {
  assert.equal(liveQrFromResponse({ data: { ...ON, moderation_enabled: 1, moderation_applies: '1' } }).moderationEnabled, true);
  assert.equal(liveQrFromResponse({ data: { ...ON, moderation_enabled: 1, moderation_applies: '1' } }).moderationApplies, true);
  assert.equal(liveQrFromResponse({ data: { ...ON, moderation_enabled: 0, moderation_applies: null } }).moderationApplies, false);
});

test('the switch: moderation_editable decides (owner only); an answer without it falls back to moderation_applies', () => {
  const admin = liveQrFromResponse({ data: { ...ON, moderation_applies: true, moderation_editable: false } });
  assert.equal(admin.moderationApplies, true);
  assert.equal(admin.moderationEditable, false, 'a property admin who is not the owner: no switch');
  assert.equal(liveQrAsCode(admin, 801, 'x').moderationEditable, false);
  const older = { ...ON };
  delete older.moderation_editable;
  assert.equal(liveQrFromResponse({ data: older }).moderationEditable, true);
  assert.equal(liveQrFromResponse({ data: { ...older, moderation_applies: false } }).moderationEditable, false);
});

test('not an answer: null', () => {
  assert.equal(liveQrFromResponse(null), null);
  assert.equal(liveQrFromResponse({ success: false, message: 'x' }), null);
  assert.equal(liveQrFromResponse({ success: true, data: [] }), null);
  assert.equal(liveQrFromResponse({ success: true, data: { code: 'A' } }), null, 'no enabled: not this contract');
});

test('optional logo / colour, if the API ever sends them', () => {
  const s = liveQrFromResponse({ data: { ...ON, logo: { url: 'https://b.s3.amazonaws.com/a.png' }, color: '#00704a' } });
  assert.equal(s.logoUrl, 'https://b.s3.amazonaws.com/a.png');
  assert.equal(s.color, '#00704A');
  assert.equal(liveQrFromResponse({ data: { ...ON, logo_url: 'https://x/y.png', color: 'red' } }).logoUrl, 'https://x/y.png');
  assert.equal(liveQrFromResponse({ data: { ...ON, color: 'red' } }).color, null);
});

test('results: ok with the state; a refusal shows the server message; nonsense shows the generic error', () => {
  assert.deepEqual(liveQrResult({ success: true, data: { success: true, data: ON } }).data.code, 'LQ7K2M9P');
  // apiRequest on a 503: success false, the body spread on top (message)
  const r503 = liveQrResult({ success: false, error: 'Live QR codes are not set up yet', message: 'Live QR codes are not set up yet' });
  assert.deepEqual(r503, { ok: false, error: 'Live QR codes are not set up yet' });
  // a 2xx whose body still says success: false
  assert.deepEqual(liveQrResult({ success: true, data: { success: false, message: 'Not yours' } }), { ok: false, error: 'Not yours' });
  assert.deepEqual(liveQrResult({ success: true, data: { success: true, data: 'nope' } }), { ok: false, error: LIVE_QR_GENERIC_ERROR });
  assert.deepEqual(liveQrResult(null), { ok: false, error: LIVE_QR_GENERIC_ERROR });
  assert.equal(liveQrErrorOf({ success: false }), LIVE_QR_GENERIC_ERROR);
});

test('the drawn code encodes data.url verbatim and names the downloads like the account QR', () => {
  const state = liveQrFromResponse({ data: ON });
  const code = liveQrAsCode(state, 801, 'Fall Promo');
  assert.equal(code.shortUrl, URL_ON);
  assert.equal(code.publicCode, 'LQ7K2M9P');
  assert.equal(code.logoUrl, null);
  assert.equal(code.color, null);
  assert.equal(qrFileName(code.name, 'png'), 'qr-fall-promo.png');
  assert.equal(qrFileName(liveQrAsCode(state, 801, '').name, 'svg'), 'qr-campaign.svg');
  assert.equal(liveQrAsCode(liveQrFromResponse({ data: { ...ON, enabled: false } }), 801, 'x'), null, 'off: nothing to draw');
  assert.equal(liveQrAsCode(null, 801, 'x'), null);
});

test('the scanned url carries a ?qr= the public page reads', () => {
  assert.equal(qrFromSearch(new URL(URL_ON).search), 'LQ7K2M9P');
});

test('the page patch: the Moderation tab reads the new value at once', () => {
  const memory = { id: 801, moderation_enabled: 0, moderation_effective: false, title: 'T' };
  const on = withCampaignModeration(memory, true);
  assert.equal(campaignModerationOf(on), true);
  assert.equal(on.moderation_enabled, 1);
  assert.equal(on.title, 'T');
  assert.equal(campaignModerationOf(withCampaignModeration(on, false)), false);
  assert.equal(memory.moderation_enabled, 0, 'not mutated');
  assert.equal(withCampaignModeration(null, true), null);
});

test('who gets the QR Code button', () => {
  const base = { isOwner: true, memoryId: '801', isSuggested: false, isInventory: false };
  assert.equal(liveQrButtonShown(base), true);
  assert.equal(liveQrButtonShown({ ...base, memoryId: 801 }), true);
  assert.equal(liveQrButtonShown({ ...base, isOwner: false }), false);
  assert.equal(liveQrButtonShown({ ...base, isSuggested: true }), false);
  assert.equal(liveQrButtonShown({ ...base, isInventory: true }), false);
  assert.equal(liveQrButtonShown({ ...base, memoryId: 'car-12' }), false);
  assert.equal(liveQrButtonShown({ ...base, memoryId: undefined }), false);
});

test('labels stay concise (1–2 words on buttons)', () => {
  for (const k of ['button', 'copy', 'download', 'turnOff', 'turnOn']) {
    assert.ok(LIVE_QR_LABELS[k].split(/\s+/).length <= 2, k);
  }
  assert.equal(LIVE_QR_LABELS.off, 'QR code is off');
});
