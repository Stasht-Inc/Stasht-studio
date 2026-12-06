// Chris 8 Nov 2026 (b), point 2: the campaign page's "Publish" is replaced by "Send", which opens the Storeel stepper at
// its Send step (Edit still opens it at step 1). Every publish option moves into the stepper's Send card: View Only (2)
// / Public (1) / Private (3, the access-token link), Unpublish, and the published link's tools (copy, share, QR,
// share message). Chris 29 Nov 2026 (point 1): no "Publish now" — a "Visibility" choice that sending publishes with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLISH_CHOICES, PUBLISHING_SECTION_ID, publishStatus, opensAtTarget, campaignCanOpenStepper, PRIVATE_LINK_SEND_LINE, publishingLine,
} from '../../components/storeel/lib/publishing.ts';
import * as publishing from '../../components/storeel/lib/publishing.ts';
import { FLOW_STEPS } from '../../components/storeel/lib/storeelFlow.ts';

test('the three visibility choices, in today\'s order and roles, with today\'s descriptions (Chris 29 Nov: plain names)', () => {
  assert.deepEqual(PUBLISH_CHOICES.map((c) => [c.key, c.role]), [['view-only', 2], ['public', 1], ['private', 3]]);
  assert.deepEqual(PUBLISH_CHOICES.map((c) => c.title), ['View Only', 'Public', 'Private']);
  assert.equal(publishing.VISIBILITY_TITLE, 'Visibility');
  assert.deepEqual(PUBLISH_CHOICES.map((c) => c.description), [
    'Users can only view the campaign, no comments allowed',
    'Anyone can view and leave comments',
    'Only visible with a valid access token',
  ]);
});

test('publishStatus: 1 public, 2 view only, 3 private (access-token link); anything else is not published', () => {
  assert.deepEqual(publishStatus(1), { live: true, role: 1, label: 'Public' });
  assert.deepEqual(publishStatus(2), { live: true, role: 2, label: 'View Only' });
  assert.deepEqual(publishStatus('3'), { live: true, role: 3, label: 'Private' });
  for (const v of [0, null, undefined, '', '0', 4, 'yes']) assert.deepEqual(publishStatus(v), { live: false, role: null, label: null }, String(v));
});

test('Publishing is a section at the top of the Send card (Deepak, 9 Nov): no separate card 4', () => {
  assert.deepEqual(FLOW_STEPS, ['campaign', 'moments', 'send'], 'still three cards');
  assert.equal(PUBLISHING_SECTION_ID, 'st-publishing');
  assert.equal('publishingStepNumber' in publishing, false);
});

// Chris 9 Nov 2026 (point 6): the three options are one choice (Public pre-selected), applied by Save & Send; tapping
// an option publishes nothing. Chris 29 Nov 2026 (point 1): no "Publish now" and no publish-first line.
test('the Visibility line: nothing on an unpublished campaign (sending publishes it), only Private has one', () => {
  assert.equal(publishingLine(0), null);
  assert.equal(publishingLine(null), null);
  assert.equal(publishingLine(1), null);
  assert.equal(publishingLine(2), null);
  assert.equal(publishingLine(3), "Private link only: it can't be sent. Choose Public or View Only to send it.");
});

test('the choice the Publishing card opens with: Public when not published, else the mode it is in', () => {
  for (const v of [0, null, undefined, '', '0']) assert.equal(publishing.defaultPublishChoice(v), 1, String(v));
  assert.equal(publishing.defaultPublishChoice(1), 1);
  assert.equal(publishing.defaultPublishChoice(2), 2);
  assert.equal(publishing.defaultPublishChoice('3'), 3);
});

test('no "Publish now" any more (Chris 29 Nov 2026): no helper offers it', () => {
  assert.equal('canPublishNow' in publishing, false);
  for (const [k, v] of Object.entries(publishing)) {
    if (typeof v === 'string') assert.equal(/Publish now/.test(v), false, k);
  }
  for (const r of [0, 1, 2, 3]) for (const c of [1, 2, 3]) {
    assert.equal(/Publish now/.test(publishing.publishChoiceNote(r, c) ?? ''), false, `note ${r}/${c}`);
    assert.equal(/Publish now/.test(publishing.rightAwayLine(r) ?? ''), false, `right away ${r}`);
    assert.equal(/Publish now|Not published yet/.test(publishingLine(r) ?? ''), false, `line ${r}`);
  }
});

test('Save Changes applies the choice only where a send can\'t: a live campaign\'s new mode, or Private', () => {
  const a = publishing.saveAppliesChoice;
  assert.equal(a(0, 1), false, 'unpublished + Public: stays a draft (Save & Send publishes it)');
  assert.equal(a(0, 2), false, 'unpublished + View Only: stays a draft');
  assert.equal(a(0, 3), true, 'unpublished + Private: saving makes the private link (it can never be sent)');
  assert.equal(a(null, 3), true);
  assert.equal(a(1, 1), false, 'same mode: nothing to do');
  assert.equal(a('2', 2), false);
  assert.equal(a(1, 2), true, 'live Public → View Only');
  assert.equal(a(2, 1), true, 'live View Only → Public');
  assert.equal(a(1, 3), true, 'live Public → Private');
  assert.equal(a(3, 1), true, 'Private → Public');
  assert.equal(a(1, null), false, 'no choice (Create Campaign)');
  assert.equal(a(0, undefined), false);
});

test('the line under the options: Private can\'t be sent; another mode on a published campaign switches it', () => {
  const PRIVATE = "A Private campaign can't be sent: only people with its private link can open it. Save Changes makes that link.";
  assert.equal(publishing.publishChoiceNote(0, 1), null);
  assert.equal(publishing.publishChoiceNote(0, 2), null);
  assert.equal(publishing.publishChoiceNote(0, 3), PRIVATE);
  assert.equal(publishing.publishChoiceNote(1, 3), PRIVATE);
  assert.equal(publishing.publishChoiceNote(3, 3), null, 'already private: the line above says it');
  assert.equal(publishing.publishChoiceNote(1, 1), null);
  assert.equal(publishing.publishChoiceNote(1, 2), 'Save Changes or Save & Send changes it to View Only.');
  assert.equal(publishing.publishChoiceNote(3, 1), 'Save Changes or Save & Send changes it to Public.');
});

test('Create Campaign (Chris 29 Nov, point 1b): the Private note names its save button, Save as Draft', () => {
  assert.equal(publishing.publishChoiceNote(0, 3, 'Save as Draft'),
    "A Private campaign can't be sent: only people with its private link can open it. Save as Draft makes that link.");
  assert.equal(publishing.publishChoiceNote(0, 1, 'Save as Draft'), null);
  assert.equal(publishing.publishChoiceNote(0, 2, 'Save as Draft'), null);
});

test('"Private should not show Published" (Chris 29 Nov, point 2b): toast, link box heading, status line, busy line', () => {
  assert.equal(publishing.PRIVATE_SAVED_TOAST, 'Private link saved');
  assert.equal(publishing.linkPanelTitle(3), 'Private link');
  assert.equal(publishing.linkPanelTitle('3'), 'Private link');
  assert.equal(publishing.linkPanelTitle(1), 'Published Campaign');
  assert.equal(publishing.linkPanelTitle(2), 'Published Campaign');
  assert.equal(publishing.publishedStatusLabel(1), 'Public');
  assert.equal(publishing.publishedStatusLabel(2), 'View Only');
  assert.equal(publishing.publishedStatusLabel(3), null, 'no "Published · Private": the line under it says Private link only');
  assert.equal(publishing.publishedStatusLabel(0), null);
  assert.equal(publishing.publishingBusyLabel(3), 'Saving private link…');
  assert.equal(publishing.publishingBusyLabel(1), 'Publishing Campaign...');
  assert.equal(publishing.publishingBusyLabel(2), 'Publishing Campaign...');
  for (const text of [publishing.PRIVATE_SAVED_TOAST, publishing.linkPanelTitle(3), publishing.publishingBusyLabel(3), publishing.PRIVATE_LINK_FAILED, publishing.publishingLine(3)]) {
    assert.equal(/Publish/i.test(text ?? ''), false, text);
  }
});

test('what applies right away (no Save Changes): Unpublish, once published', () => {
  assert.equal(publishing.rightAwayLine(0), null);
  assert.equal(publishing.rightAwayLine(null), null);
  assert.equal(publishing.rightAwayLine(1), "Unpublish applies right away. It doesn't need Save Changes.");
  assert.equal(publishing.rightAwayLine(3), "Unpublish applies right away. It doesn't need Save Changes.");
});

test('Save & Send: the mode it sends in, and Private blocks it', () => {
  assert.equal(publishing.sendRoleFor(0, 2), 2);
  assert.equal(publishing.sendRoleFor(0, null), 1, 'no choice (Create Campaign): Public, as the API does');
  assert.equal(publishing.sendRoleFor(2, null), 2);
  assert.equal(publishing.sendRoleFor(1, 3), 3);
  assert.equal(publishing.choiceSendProblem(3), 'Choose Public or View Only in Visibility. A Private campaign can\'t be sent.');
  for (const c of [1, 2, null, undefined]) assert.equal(publishing.choiceSendProblem(c), null, String(c));
});

test('the send confirm says what sending does to the campaign', () => {
  assert.equal(publishing.confirmPublishLine(0, null), 'Sending publishes your campaign (Public), so people can open it.');
  assert.equal(publishing.confirmPublishLine(0, 2), 'Sending publishes your campaign (View Only), so people can open it.');
  assert.equal(publishing.confirmPublishLine(1, 2), 'Sending changes your campaign to View Only.');
  assert.equal(publishing.confirmPublishLine(2, 2), null);
  assert.equal(publishing.confirmPublishLine(2, null), null);
  assert.equal(publishing.confirmPublishLine(1, 3), null, 'private is blocked, not described');
});

test('Send opens the stepper at the Send card; Edit (or nothing) at the top', () => {
  assert.equal(opensAtTarget('send'), 'st-step-send');
  assert.equal(opensAtTarget('campaign'), null);
  assert.equal(opensAtTarget(undefined), null);
});

test('the stepper opens only on a saved campaign id (else the old Publish control stays)', () => {
  assert.equal(campaignCanOpenStepper(901), true);
  assert.equal(campaignCanOpenStepper('901'), true);
  for (const v of ['car:5', 'catalog_item:3', '', null, undefined, 'abc']) assert.equal(campaignCanOpenStepper(v), false, String(v));
});

test('a private campaign: the send confirm points at Visibility, at the top of the Send card', () => {
  assert.equal(PRIVATE_LINK_SEND_LINE, 'This campaign is shared by private link only. Choose Public or View Only in Visibility at the top of the Send card, then send it.');
});

// Review fixes (8 Nov 2026 b): one published normaliser; the device location never replaces a saved campaign's.
import { publishedRole } from '../../components/storeel/lib/publishing.ts';
import { detectsDeviceLocation, withDeviceLocation, defaultCampaignLocation, withDefaultLocation, placeLabel } from '../../components/storeel/lib/deviceLocation.ts';

test('publishedRole: one normaliser (1/2/3, numeric strings too) used everywhere; anything else is 0', () => {
  assert.equal(publishedRole(1), 1);
  assert.equal(publishedRole('2'), 2);
  assert.equal(publishedRole(' 3 '), 3);
  for (const v of [0, null, undefined, '', '0', 4, 'yes', true, false, NaN]) assert.equal(publishedRole(v), 0, String(v));
  assert.deepEqual(publishStatus('1'), { live: true, role: 1, label: 'Public' });
});

test('device location: only looked up when creating (never on a saved campaign: Edit / Send)', () => {
  assert.equal(detectsDeviceLocation({ open: true, campaignId: null, saved: false, deviceLocation: '' }), true);
  assert.equal(detectsDeviceLocation({ open: true, campaignId: 901, saved: true, deviceLocation: '' }), false, 'Edit / Send');
  assert.equal(detectsDeviceLocation({ open: true, campaignId: null, saved: true, deviceLocation: '' }), false, 'made in this flow');
  assert.equal(detectsDeviceLocation({ open: false, campaignId: null, saved: false, deviceLocation: '' }), false);
  assert.equal(detectsDeviceLocation({ open: true, campaignId: null, saved: false, deviceLocation: 'Mumbai, India' }), false);
});

test('device location: fills only a truly empty field, read from the current form (never overwrites)', () => {
  const empty = { title: 'T', location: '' };
  assert.deepEqual(withDeviceLocation(empty, 'Mumbai, India', false), { title: 'T', location: 'Mumbai, India' });
  const typed = { title: 'T', location: 'Paris' };
  assert.equal(withDeviceLocation(typed, 'Mumbai, India', false), typed, 'typed meanwhile: kept (same object)');
  const saved = { title: 'T', location: '' };
  assert.equal(withDeviceLocation(saved, 'Mumbai, India', true), saved, 'a saved campaign: never');
  assert.equal(withDeviceLocation({ location: '   ' }, 'Mumbai', false).location, 'Mumbai', 'blank counts as empty');
  assert.equal(withDeviceLocation(empty, '', false), empty);
});

test('Settings location (Chris 21 Nov P8): the default Location — the External account\'s own in the property view', () => {
  assert.equal(defaultCampaignLocation({ viewType: 'personal', profileLocation: ' Barrie, ON, Canada ' }), 'Barrie, ON, Canada');
  assert.equal(defaultCampaignLocation({ viewType: 'personal', profileLocation: null }), '');
  assert.equal(defaultCampaignLocation({ viewType: 'property', propertyLocation: 'Toronto', profileLocation: 'Barrie' }), 'Toronto');
  assert.equal(defaultCampaignLocation({ viewType: 'property', propertyLocation: '', profileLocation: 'Barrie' }), '', 'never the main account\'s');
});

test('Settings location: fills an empty, untouched field of a new campaign only — clearing sticks', () => {
  const empty = { title: 'T', location: '' };
  assert.deepEqual(withDefaultLocation(empty, 'Barrie', { saved: false, touched: false }), { title: 'T', location: 'Barrie' });
  assert.equal(withDefaultLocation(empty, 'Barrie', { saved: false, touched: true }), empty, 'cleared by the person: stays empty');
  assert.equal(withDefaultLocation(empty, 'Barrie', { saved: true, touched: false }), empty, 'saved campaign: never');
  const typed = { location: 'Paris' };
  assert.equal(withDefaultLocation(typed, 'Barrie', { saved: false, touched: false }), typed);
  assert.equal(withDefaultLocation(empty, '', { saved: false, touched: false }), empty);
});

test('placeLabel: "City, Country" from the reverse-geocode answer', () => {
  assert.equal(placeLabel({ address: { town: 'Barrie', country: 'Canada' } }), 'Barrie, Canada');
  assert.equal(placeLabel({ address: { country: 'Canada' } }), 'Canada');
  assert.equal(placeLabel({ display_name: 'A, B, C' }), 'A, B');
  assert.equal(placeLabel(null), '');
});

// Review I1: a mode switch on a published campaign (Save Changes; "Publish now" before 29 Nov) against an API without switch_role toggles it OFF (published 0):
// Studio publishes it again in the chosen mode, once. Never on the new API (it answers the chosen mode) or when the
// answer doesn't say (a second call would toggle it off).
test('a visibility switch is repaired only when the answer says it ended in another mode', () => {
  const r = publishing.switchNeedsRepublish;
  assert.equal(r({ switchRole: true, wasPublished: true, role: 2, reply: { published: 0 } }), true, 'old API toggled it off');
  assert.equal(r({ switchRole: true, wasPublished: true, role: 2, reply: { published: '0' } }), true);
  assert.equal(r({ switchRole: true, wasPublished: true, role: 2, reply: { published: 2 } }), false, 'new API');
  assert.equal(r({ switchRole: true, wasPublished: true, role: 2, reply: { link: 'x' } }), false, 'no mode in the answer');
  assert.equal(r({ switchRole: true, wasPublished: true, role: 2, reply: null }), false);
  assert.equal(r({ switchRole: true, wasPublished: false, role: 2, reply: { published: 0 } }), false, 'was unpublished: the toggle published it');
  assert.equal(r({ switchRole: false, wasPublished: true, role: 2, reply: { published: 0 } }), false, 'Unpublish');
});
