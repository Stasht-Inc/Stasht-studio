// tests/widget/widget-phone.test.mjs — the Front Desk widget's Mobile Number country code (Chris, 28 Nov 2026:
// "why is phone number not showing country dropdown ... it should know where you live based off location").
// The widget is plain JS, so it carries its own copy of Studio's picker data and phone rules; these tests keep
// the copies in step with components/CountrySelect.tsx and utils/phoneUtils.ts (imported as TypeScript:
// Node >= 22.18), and check what /submit gets is E.164 the API's PhoneCanonicalizer keeps as is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import * as studio from '../../utils/phoneUtils.ts';

const {
  PHONE_COUNTRIES, PHONE_FLAGS, DEFAULT_DIAL_CODE, phoneCountryFor, dialCodeForCountry, countryFromTimeZone, countryFromLanguages,
  detectDialCode, browserLocation, splitTypedPhone, phoneE164, isPlausibleSplitPhone, validateValues, submissionValues,
} = core;

const countrySelect = readFileSync(new URL('../../components/CountrySelect.tsx', import.meta.url), 'utf8');
const phoneUtils = readFileSync(new URL('../../utils/phoneUtils.ts', import.meta.url), 'utf8');

// app/Services/Widget/PhoneCanonicalizer::toE164 (stasht-database), line for line.
function serverToE164(raw) {
  raw = String(raw ?? '').trim();
  if (raw === '') return null;
  const digits = raw.replace(/\D+/g, '');
  const hasPlus = raw.startsWith('+');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits[0] === '1') return `+${digits}`;
  if (hasPlus) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  return null;
}

test('the countries are Studio CountrySelect\'s, in its order', () => {
  const studioCountries = [...countrySelect.matchAll(/\{ code: '([A-Z]{2})', name: '([^']+)', dialCode: '(\+\d+)' \}/g)]
    .map(([, code, name, dialCode]) => ({ code, name, dialCode }));
  assert.equal(studioCountries.length, 8, 'read the list from CountrySelect.tsx');
  assert.deepEqual(PHONE_COUNTRIES, studioCountries);
});

test('the dial codes are the ones utils/phoneUtils.ts supports', () => {
  const supported = JSON.parse(phoneUtils.match(/SUPPORTED_DIAL_CODES = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  assert.deepEqual([...PHONE_COUNTRIES.map((c) => c.dialCode)].sort(), [...supported].sort());
});

test('every country has Studio\'s flag: the same size and colours', () => {
  for (const { code } of PHONE_COUNTRIES) {
    const spec = PHONE_FLAGS[code];
    assert.ok(Array.isArray(spec) && spec.length > 2, `${code} has a flag`);
    const jsx = countrySelect.match(new RegExp(`${code}: \\([^\\n]*\\n\\s*<svg width="(\\d+)" height="(\\d+)"[\\s\\S]*?</svg>`));
    assert.ok(jsx, `${code} is drawn in CountrySelect.tsx`);
    assert.deepEqual([spec[0], spec[1]], [Number(jsx[1]), Number(jsx[2])], `${code} size`);
    const colours = (s) => [...s.matchAll(/(?:fill|stroke)="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1].toUpperCase()).sort();
    const ours = spec.slice(2).flatMap(([, a]) => [a.fill, a.stroke]).filter(Boolean).map((c) => c.toUpperCase()).sort();
    assert.deepEqual(ours, colours(jsx[0]), `${code} colours`);
    for (const [tag] of spec.slice(2)) assert.ok(['rect', 'circle', 'path'].includes(tag));
  }
});

test('phoneCountryFor: +1 shows Canada (as in Studio), anything unknown the first entry', () => {
  assert.equal(phoneCountryFor('+1').code, 'CA');
  assert.equal(phoneCountryFor('+44').code, 'GB');
  assert.equal(phoneCountryFor('+999').code, 'IN');
  assert.equal(DEFAULT_DIAL_CODE, '+1');
});

test('countryFromTimeZone: where the visitor is, among the picker\'s countries', () => {
  const cases = {
    'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Halifax': 'CA', 'America/St_Johns': 'CA', 'America/Edmonton': 'CA',
    'America/New_York': 'US', 'America/Chicago': 'US', 'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'Pacific/Honolulu': 'US',
    'America/Indiana/Indianapolis': 'US', 'US/Eastern': 'US', 'Canada/Pacific': 'CA',
    'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Europe/London': 'GB', 'Asia/Shanghai': 'CN', 'Australia/Sydney': 'AU',
    'Australia/Perth': 'AU', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Asia/Tokyo': 'JP', 'europe/london': 'GB',
  };
  for (const [tz, iso] of Object.entries(cases)) assert.equal(countryFromTimeZone(tz), iso, tz);
  for (const tz of ['America/Mexico_City', 'America/Sao_Paulo', 'Europe/Madrid', 'Asia/Dubai', 'UTC', 'Etc/GMT+5', '', null, undefined, 42]) {
    assert.equal(countryFromTimeZone(tz), null, String(tz));
  }
});

test('countryFromLanguages: the first language whose region the picker offers', () => {
  assert.equal(countryFromLanguages(['fr-CA', 'en-US']), 'CA');
  assert.equal(countryFromLanguages(['es-MX', 'en-GB']), 'GB');
  assert.equal(countryFromLanguages(['zh-Hans-CN']), 'CN');
  assert.equal(countryFromLanguages(['en-us']), 'US');
  assert.equal(countryFromLanguages('de-DE'), 'DE');
  assert.equal(countryFromLanguages(['en', 'fr']), null, 'no region');
  assert.equal(countryFromLanguages(['es-419', 'pt-BR']), null, 'regions the picker does not offer');
  assert.equal(countryFromLanguages([]), null);
  assert.equal(countryFromLanguages(null), null);
});

test('detectDialCode: timezone first, then language, else +1', () => {
  assert.equal(detectDialCode({ timeZone: 'Asia/Kolkata', languages: ['en-US'] }), '+91', 'where they are beats their language');
  assert.equal(detectDialCode({ timeZone: 'America/Toronto', languages: ['en-GB'] }), '+1');
  assert.equal(detectDialCode({ timeZone: 'America/New_York', languages: ['en-US'] }), '+1');
  assert.equal(detectDialCode({ timeZone: 'Europe/London', languages: ['en-US'] }), '+44');
  assert.equal(detectDialCode({ timeZone: 'Australia/Melbourne', languages: [] }), '+61');
  assert.equal(detectDialCode({ timeZone: 'Europe/Madrid', languages: ['en-GB'] }), '+44', 'an unknown zone: the language');
  assert.equal(detectDialCode({ timeZone: 'America/Mexico_City', languages: ['es-MX'] }), '+1', 'neither: North America');
  assert.equal(detectDialCode({}), '+1');
  assert.equal(detectDialCode(), '+1');
  for (const code of PHONE_COUNTRIES.map((c) => c.dialCode)) {
    assert.ok(PHONE_COUNTRIES.some((c) => c.dialCode === code), 'always a code the picker offers');
  }
  assert.equal(dialCodeForCountry('us'), '+1');
  assert.equal(dialCodeForCountry('MX'), null);
});

test('browserLocation reads the timezone and languages and never throws', () => {
  const loc = browserLocation({ languages: ['en-CA', 'fr-CA'], language: 'en-CA' });
  assert.equal(typeof loc.timeZone, 'string');
  assert.deepEqual(loc.languages, ['en-CA', 'fr-CA']);
  assert.deepEqual(browserLocation({ language: 'en-GB' }).languages, ['en-GB']);
  assert.deepEqual(browserLocation(null).languages, [], 'no navigator: no languages');
  assert.ok(Array.isArray(browserLocation().languages), 'the real navigator by default');
});

// The same inputs through the widget's copy and Studio's own utils/phoneUtils.ts.
const SAMPLES = [
  ['+1', '416 555 0123'], ['+1', '(416) 555-0123'], ['+1', '1 416 555 0123'], ['+1', '416555012'], ['+1', '41655501234'],
  ['+1', '+44 7911 123456'], ['+1', '+447911123456'], ['+1', '+44'], ['+1', '+52 55 1234 5678'], ['+1', ''], ['+1', '   '], ['+1', 'abc'],
  ['+44', '07911 123456'], ['+44', '7911 123456'], ['+44', '+1 416 555 0123'], ['+91', '098765 43210'], ['+91', '98765 43210'],
  ['+61', '0412 345 678'], ['+33', '06 12 34 56 78'], ['+49', '0151 23456789'], ['+81', '090-1234-5678'], ['+86', '138 0013 8000'],
  ['+49', '123'], ['+44', '0'], ['+91', '+91 98765 43210'],
];

test('splitTypedPhone, phoneE164 and isPlausibleSplitPhone match utils/phoneUtils.ts', () => {
  for (const [code, typed] of SAMPLES) {
    assert.deepEqual(splitTypedPhone(code, typed), studio.splitTypedPhone(code, typed), `split ${code} ${typed}`);
    assert.equal(phoneE164(code, typed), studio.toE164(code, typed), `e164 ${code} ${typed}`);
    assert.equal(isPlausibleSplitPhone(code, typed), studio.isPlausibleSplitPhone(code, typed), `plausible ${code} ${typed}`);
  }
});

test('a pasted full number moves its code to the picker', () => {
  assert.deepEqual(splitTypedPhone('+1', '+44 7911 123456'), { countryCode: '+44', number: '7911123456' });
  assert.deepEqual(splitTypedPhone('+44', '+14165550123'), { countryCode: '+1', number: '4165550123' });
  assert.deepEqual(splitTypedPhone('+1', '416 555 0123'), { countryCode: '+1', number: '416 555 0123' }, 'no "+": unchanged');
  assert.deepEqual(splitTypedPhone('+1', '+52 55 1234 5678'), { countryCode: '+1', number: '+52 55 1234 5678' }, 'a code the picker lacks stays in the box');
});

const FIELDS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'mobile', label: 'Mobile Number', required: true },
  { key: 'message', label: 'Message', required: true },
];
// Chris's wording (Front Desk design, 9 Dec 2026): empty and too-short read differently.
const BAD_PHONE = 'Enter a valid mobile number';

test('validateValues with the picker checks the number after the code', () => {
  const ok = (mobileCode, mobile) => validateValues(FIELDS, { name: 'Sam', mobile, message: 'Hi' }, { mobileCode });
  assert.deepEqual(ok('+1', '416 555 0123'), {});
  assert.deepEqual(ok('+1', '1 (416) 555-0123'), {});
  assert.deepEqual(ok('+1', '416 555 012'), { mobile: BAD_PHONE }, '+1 needs ten digits');
  assert.deepEqual(ok('+44', '07911 123456'), {});
  assert.deepEqual(ok('+44', '79111'), { mobile: BAD_PHONE });
  assert.deepEqual(ok('+1', '+44 7911 123456'), {}, 'a pasted number is checked against its own code');
  assert.deepEqual(ok('+1', '+52 55 1234 5678'), {}, 'any other international number');
  assert.deepEqual(ok('+1', ''), { mobile: 'Enter a mobile number we can reply to' });
});

test('without the picker (an older embed) validateValues and submissionValues are unchanged', () => {
  assert.deepEqual(validateValues(FIELDS, { name: 'Sam', mobile: '416 818 1235', message: 'Hi' }), {});
  assert.deepEqual(validateValues(FIELDS, { name: 'Sam', mobile: '123', message: 'Hi' }), { mobile: BAD_PHONE });
  assert.deepEqual(submissionValues(FIELDS, { name: 'Sam', mobile: '416 818 1235', message: 'Hi' }, 'mobile'),
    { name: 'Sam', mobile: '416 818 1235', message: 'Hi' });
});

test('submissionValues with the picker sends E.164, which the API keeps as is', () => {
  const sent = (mobileCode, mobile) => submissionValues(FIELDS, { name: ' Sam ', mobile, message: 'Hi' }, 'mobile', { mobileCode }).mobile;
  const cases = [
    ['+1', '416 555 0123', '+14165550123'], ['+1', '1-416-555-0123', '+14165550123'], ['+1', '(212) 555 0187', '+12125550187'],
    ['+44', '07911 123456', '+447911123456'], ['+91', '98765 43210', '+919876543210'], ['+61', '0412 345 678', '+61412345678'],
    ['+33', '06 12 34 56 78', '+33612345678'], ['+49', '0151 23456789', '+4915123456789'], ['+81', '090-1234-5678', '+819012345678'],
    ['+86', '138 0013 8000', '+8613800138000'], ['+1', '+44 7911 123456', '+447911123456'], ['+1', '+52 55 1234 5678', '+525512345678'],
  ];
  for (const [code, typed, e164] of cases) {
    assert.equal(sent(code, typed), e164, `${code} ${typed}`);
    assert.equal(serverToE164(e164), e164, `PhoneCanonicalizer keeps ${e164}`);
  }
  assert.deepEqual(submissionValues(FIELDS, { name: 'Sam', mobile: '', message: 'Hi' }, 'mobile', { mobileCode: '+1' }).mobile, '', 'empty stays empty');
  const choice = [...FIELDS, { key: 'email', label: 'Email', required: false }];
  assert.deepEqual(submissionValues(choice, { name: 'Sam', mobile: '416 555 0123', email: 'sam@example.com', message: 'Hi' }, 'email', { mobileCode: '+1' }),
    { name: 'Sam', email: 'sam@example.com', message: 'Hi' }, 'Email chosen: no mobile at all');
});
