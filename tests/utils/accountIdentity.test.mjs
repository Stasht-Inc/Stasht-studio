// Chris 16 Dec 2026: Profile Settings renamed "Linda L." to "Amy P."; the header kept the stored property's old name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freshPropertyIdentity } from '../../utils/accountIdentity.ts';

const current = { id: 106, name: 'Linda L.', image: 'https://s3.test/properties/linda.jpg', user_role: 'owner' };

test('the open property takes the name and image the server has now', () => {
  const payload = { data: { properties: [{ id: 105, name: 'Other' }, { id: 106, name: 'Amy P.', image: 'https://s3.test/images/amy.jpg' }] } };
  assert.deepEqual(freshPropertyIdentity(payload, current), { name: 'Amy P.', image: 'https://s3.test/images/amy.jpg' });
});

test('owned / shared shapes are read too, and an unchanged property gives nothing', () => {
  assert.deepEqual(freshPropertyIdentity({ owned_properties: [], shared_properties: [{ id: '106', name: 'Amy P.', image: current.image }] }, current), { name: 'Amy P.' });
  assert.equal(freshPropertyIdentity({ properties: [{ ...current }] }, current), null);
});

test('missing, blank or absent values never wipe what is shown', () => {
  assert.equal(freshPropertyIdentity({ properties: [{ id: 999, name: 'X' }] }, current), null);
  assert.equal(freshPropertyIdentity({ properties: [{ id: 106, name: '  ' }] }, current), null);
  assert.equal(freshPropertyIdentity(null, current), null);
  assert.equal(freshPropertyIdentity({ properties: [{ id: 106 }] }, null), null);
  // A removed image clears it.
  assert.deepEqual(freshPropertyIdentity({ properties: [{ id: 106, name: 'Linda L.', image: null }] }, current), { image: '' });
});
