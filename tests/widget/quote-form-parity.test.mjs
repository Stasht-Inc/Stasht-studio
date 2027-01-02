// tests/widget/quote-form-parity.test.mjs — a quote form's email and phone checks (2 Jan 2027 review): the website widget
// (widget-core) and Studio's Preview / Test panel (flowFields.ts) give the server's verdict on the same fixtures. Email:
// PHP FILTER_VALIDATE_EMAIL (checked with php -r on 2 Jan 2027); phone: PhoneCanonicalizer::toE164.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../../public/widget-core.js';
import { formEmailOk, formPhoneE164, formValueErrors, FORM_MESSAGES } from '../../components/widgets/flows/flowFields.ts';

export const EMAILS = [
  ['jo@example.com', true], ["o'brien+tag@mail.example.co.uk", true], ['A_B@EXAMPLE.COM', true], ['user@sub.domain-name.io', true],
  ['a@x.c', true], ['a@x.c0m', true],
  ['josé@example.com', false], ['a..b@x.com', false], ['.a@x.com', false], ['a.@x.com', false], ['a@x', false], ['a@-x.com', false],
  ['a@x-.com', false], ['a@x..com', false], ['a@1.2.3.4', false], ['a@x.123', false], ['a b@x.com', false], ['a@x_y.com', false], ['x@', false],
  ['@x.com', false], [`${'a'.repeat(65)}@x.com`, false],
];
export const PHONES = [
  ['4168181235', '+14168181235'], ['(416) 818-1235', '+14168181235'], ['+1 416 818 1235', '+14168181235'], ['14168181235', '+14168181235'],
  ['+44 20 7946 0958', '+442079460958'], ['+61 2 1234 5678', '+61212345678'], ['+1234567', null], ['8181235', null], ['24168181235', null],
  ['+1234567890123456', null], ['020 7946 0958', null], ['', null],
];

test('email: widget and Studio give the server\'s verdict', () => {
  for (const [email, ok] of EMAILS) {
    assert.equal(core.flowFormEmailOk(email), ok, `widget ${email}`);
    assert.equal(formEmailOk(email), ok, `Studio ${email}`);
  }
});

test('phone: widget and Studio give PhoneCanonicalizer::toE164', () => {
  for (const [phone, e164] of PHONES) {
    assert.equal(core.flowFormPhoneE164(phone), e164, `widget ${phone}`);
    assert.equal(formPhoneE164(phone), e164, `Studio ${phone}`);
  }
});

test('the form checks use them (the contact form keeps its own)', () => {
  const fields = [{ id: 'e', label: 'Email', type: 'email', required: false }, { id: 'p', label: 'Phone', type: 'phone', required: false }];
  const values = { e: 'josé@example.com', p: '+1234567' };
  const want = { e: FORM_MESSAGES.email, p: FORM_MESSAGES.phone };
  assert.deepEqual(core.flowFormErrors(fields, values, {}), want);
  assert.deepEqual(formValueErrors(fields, values, {}), want);
  assert.equal(core.isPlausibleEmail('josé@example.com'), true, 'the contact form is unchanged');
});
