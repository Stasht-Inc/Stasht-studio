// tests/utils/addMediaWindow.test.mjs
// Chris, 26 Nov 2026 (points 5, 8): a campaign's "+" offers one "Add Media" (photos or videos), and its window is just
// "Add Media" — no "Campaigns (optional)", no "Choose a Moment". Storeel step 2's "+ Campaigns" / "+ Products" keep the
// Campaigns list (Chris 20 Nov, I9).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMediaWindow } from '../../utils/addMediaWindow.ts';
import { addWidgetOptions, ADD_WIDGET_KINDS } from '../../components/widgets/addWidgetOptions.ts';

test('every "+" chooser offers one "Add Media" first, and no separate Video', () => {
  for (const opts of [addWidgetOptions({ docuSign: false }), addWidgetOptions({ docuSign: false, shopifyProduct: true })]) {
    assert.deepEqual([opts[0].kind, opts[0].label, opts[0].desc], ['moment', 'Add Media', 'Add photos or videos']);
    assert.ok(!opts.some((o) => o.kind === 'video'), 'no Video option');
    assert.ok(!opts.some((o) => o.label === 'Moment'), 'no "Moment" option');
  }
  assert.ok(ADD_WIDGET_KINDS.includes('video'), "the 'video' kind stays known (its dialog code is kept)");
});

test('opened from a campaign\'s "+" (no openOn): "Add Media", no Campaigns list, no Choose a Moment', () => {
  assert.deepEqual(addMediaWindow({ hasCampaigns: true }), { inCampaign: true, title: 'Add Media', showCampaigns: false, showMomentPicker: false });
  assert.deepEqual(addMediaWindow({}), { inCampaign: true, title: 'Add Media', showCampaigns: false, showMomentPicker: false });
});

test('Storeel step 2 "+ Campaigns" / "+ Products" keep the Campaigns list', () => {
  assert.equal(addMediaWindow({ openOn: 'campaigns', hasCampaigns: true }).showCampaigns, true);
  assert.equal(addMediaWindow({ openOn: 'product', hasCampaigns: true }).showCampaigns, true);
  assert.equal(addMediaWindow({ openOn: 'campaigns', hasCampaigns: false }).showCampaigns, false); // nothing to list
  assert.equal(addMediaWindow({ openOn: 'campaigns', hasCampaigns: true }).showMomentPicker, false);
});

test('the media library window and editing a held photo are unchanged', () => {
  assert.deepEqual(addMediaWindow({ libraryMode: true, hasCampaigns: true }), { inCampaign: false, title: 'Add a Moment', showCampaigns: false, showMomentPicker: true });
  assert.deepEqual(addMediaWindow({ editing: true, hasCampaigns: true, openOn: 'campaigns' }), { inCampaign: false, title: 'Add a Moment', showCampaigns: false, showMomentPicker: true });
});
