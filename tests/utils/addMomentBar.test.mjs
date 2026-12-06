// tests/utils/addMomentBar.test.mjs — Chris, 25 Nov 2026: the "Add a moment" bar uses the owner's button text + colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMomentBarLook, ADD_MOMENT_BAR_DEFAULT_TEXT } from '../../utils/addMomentBar.ts';

const rm = (data, extra = {}) => ({ widget_type: 'cta', widget_data: { mode: 'request_moment', ...data }, ...extra });

test('no Share Request a Moment widget (QR code) = the bar as before', () => {
  assert.deepEqual(addMomentBarLook([]), { text: ADD_MOMENT_BAR_DEFAULT_TEXT, buttonColor: undefined, textColor: undefined });
  assert.deepEqual(addMomentBarLook(undefined).text, 'Add a moment');
  assert.equal(addMomentBarLook([{ widget_type: 'cta', widget_data: { mode: 'link', buttonText: 'Book' } }]).text, 'Add a moment');
});

test("the owner's words and colours", () => {
  const look = addMomentBarLook([rm({ buttonText: '  Send us your photo ', buttonColor: '#0F766E', textColor: '#FFF' })]);
  assert.deepEqual(look, { text: 'Send us your photo', buttonColor: '#0F766E', textColor: '#FFF' });
});

test('blank text falls back; bad colours are ignored', () => {
  const look = addMomentBarLook([rm({ buttonText: '  ', buttonColor: 'red;background:url(x)', textColor: '' })]);
  assert.deepEqual(look, { text: 'Add a moment', buttonColor: undefined, textColor: undefined });
  assert.equal(addMomentBarLook([rm({ buttonColor: 'rgb(10, 20, 30)' })]).buttonColor, 'rgb(10, 20, 30)');
});

test('the first visible, approved one in timeline order', () => {
  const look = addMomentBarLook([
    rm({ buttonText: 'Hidden' }, { is_visible: false, widget_order: 0 }),
    rm({ buttonText: 'Pending' }, { admin_approval: 0, widget_order: 0 }),
    rm({ buttonText: 'Second' }, { widget_order: 5 }),
    rm({ buttonText: 'First' }, { widget_order: 2 }),
  ]);
  assert.equal(look.text, 'First');
});

test("the editor's untouched 'Share a Moment' keeps the bar's 'Add a moment'", () => {
  assert.equal(addMomentBarLook([rm({ buttonText: 'Share a Moment', buttonColor: '#6C60FF', textColor: '#FFFFFF' })]).text, 'Add a moment');
});
