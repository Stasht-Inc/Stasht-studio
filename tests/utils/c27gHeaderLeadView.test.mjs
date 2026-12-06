// tests/utils/c27gHeaderLeadView.test.mjs
// Imports the TypeScript source directly — needs Node >= 22.18 (built-in type stripping).
// Chris 27 Nov 2026: the header shows the account's AI credits ("120 credits", "1 credit"; nothing until loaded), and
// a lead's avatar in the lead view has a real colour (their profile colour, else one from their name, never gray).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditsLabel } from '../../utils/creditsLabel.ts';
import { leadAvatarColor, leadInitialsColor, leadAvatarStyle } from '../../utils/leadAvatar.ts';

test('credits label: plural, singular, zero, thousands', () => {
  assert.equal(creditsLabel(120), '120 credits');
  assert.equal(creditsLabel(1), '1 credit');
  assert.equal(creditsLabel(0), '0 credits');
  assert.equal(creditsLabel(2500), '2,500 credits');
});

test('credits label: nothing while unknown', () => {
  for (const v of [undefined, null, NaN, '120', {}]) assert.equal(creditsLabel(v), null);
});

test('lead avatar: profile colour wins, with or without #', () => {
  assert.equal(leadAvatarColor({ profile_color: '#123abc', name: 'Mark' }), '#123abc');
  assert.equal(leadAvatarColor({ profile_color: '123abc', name: 'Mark' }), '#123abc');
});

test('lead avatar: same name, same colour; never a gray or a purple', () => {
  const grays = ['#E5E7EB', '#7F8C8D', '#34495E', '#2C3E50', '#9B59B6', '#8E44AD', '#6C60FF'];
  for (const name of ['Mark Smith', "Mark Smith - Today's Vehicles", 'Kim Lee', 'a', '+17248013801', 'Guest']) {
    const c = leadAvatarColor({ name });
    assert.equal(c, leadAvatarColor({ name }));
    assert.ok(!grays.includes(c), `${name} → ${c}`);
  }
  assert.equal(leadAvatarColor({ name: null }, 'Kim Lee'), leadAvatarColor({ name: 'Kim Lee' }));
  assert.ok(!grays.includes(leadAvatarColor(null)));
});

test('lead avatar: initials readable on light and dark colours', () => {
  assert.equal(leadInitialsColor('#E74C3C'), '#ffffff');
  assert.equal(leadInitialsColor('#FFF59D'), '#1f2937');
  assert.deepEqual(leadAvatarStyle({ profile_color: 'FFF59D' }), { backgroundColor: '#FFF59D', color: '#1f2937' });
});
