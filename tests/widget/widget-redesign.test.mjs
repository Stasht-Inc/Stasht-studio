// tests/widget/widget-redesign.test.mjs — Chris's Front Desk design (9 Dec 2026): brand tints, Chris's validation
// wording, product card rows (sku · spec, price), files attached on the intake form, the callout's count and the
// layout an edge loader gets (28 px from the corner; inset 12 / 16 px below 620 px).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';

const {
  tint, mixColors, alphaColor, brandTokens, brandText, contrastRatio, INK, TEXT_CONTRAST_MIN, contrastInk, validateValues, VALIDATION_MESSAGES, BAD_MOBILE, BAD_EMAIL,
  productsFrom, productSpecLine, chatMessageFrom, PRODUCT_CARDS_MAX, PRODUCT_CARDS_LABEL, queueIntakeFiles, intakeFilesToSend,
  CHAT_MAX_FILES, calloutCountText, ONLINE_NOW, widgetLayout, isNarrow, ROOT_PAD, FRAME_MAX_W, FRAME_MAX_H, THREAD_H,
  CALLOUT_DELAY_MS, PAGE_FLOW_POPUP_DELAY_MS, LAUNCHER_LABEL, fieldsForMethod,
} = core;

const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../public/widget-embed.html', import.meta.url), 'utf8');
const loader = readFileSync(new URL('../../public/widget-loader.js', import.meta.url), 'utf8');

// --- tint(): the brand mixed into white -------------------------------------------------------------------------

test('tint mixes the brand into white: the demo\'s green gives its visitor bubble and AI border', () => {
  // The Floor Company demo (#1F5742): --visitor-bg rgb(226, 233, 230) at 13%, --ai-border rgb(201, 215, 210) at 24%.
  assert.equal(tint('#1F5742', 0.13), '#e2e9e6');
  assert.equal(tint('#1F5742', 0.24), '#c9d7d2');
  assert.equal(tint('#1F5742', 0), '#ffffff');
  assert.equal(tint('#1F5742', 1), '#1f5742');
  assert.equal(tint('#6C60FF', 0.08), '#f3f2ff');
});

test('tint clamps the amount and falls back to Stasht purple for anything that is not a #rrggbb colour', () => {
  assert.equal(tint('#1F5742', 2), '#1f5742');
  assert.equal(tint('#1F5742', -1), '#ffffff');
  assert.equal(tint('#1F5742', 'x'), '#ffffff');
  assert.equal(tint('red', 1), '#6c60ff');
  assert.equal(tint(undefined, 1), '#6c60ff');
  assert.equal(tint('#1F5742"; background: url(x)', 0.5), tint('#6C60FF', 0.5), 'never passes text through');
});

test('mixColors and alphaColor', () => {
  assert.equal(mixColors('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mixColors('#ffffff', '#1F5742', 0.88), '#e4ebe8');
  assert.equal(alphaColor('#1F5742', 0.14), 'rgba(31, 87, 66, 0.14)');
  assert.equal(alphaColor('nope', 0.5), 'rgba(108, 96, 255, 0.5)');
});

test('brandTokens: every derived colour of the token table, with dark ink on a pale brand', () => {
  const green = brandTokens('#1F5742');
  assert.deepEqual(Object.keys(green).sort(), ['brand', 'headSub', 'ink', 'ring', 'text', 'tint12', 'tint13', 'tint22', 'tint24', 'tint8']);
  assert.equal(green.ink, '#ffffff');
  assert.equal(green.tint13, '#e2e9e6');
  assert.equal(green.text, '#1F5742', 'a dark brand is its own text colour');
  assert.equal(green.ring, 'rgba(31, 87, 66, 0.14)');
  assert.equal(green.headSub, '#e4ebe8', 'white at 88% over the brand');
  const pale = brandTokens('#F5E663');
  assert.equal(pale.ink, contrastInk('#F5E663'));
  assert.equal(pale.ink, '#111111');
  assert.equal(pale.headSub, mixColors('#111111', '#F5E663', 0.88), 'the dark ink at 88% over a pale brand');
  assert.equal(pale.text, brandText('#F5E663'));
  assert.equal(pale.ring, alphaColor(pale.text, 0.14), 'the focus ring follows the readable brand');
  assert.equal(brandTokens(null).brand, '#6C60FF', 'no colour set: Stasht purple');
});

// --- brandText(): the brand as a foreground on white (pale brands darkened toward ink) -------------------------------

const rgbDistance = (a, b) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));

test('contrastRatio is WCAG\'s', () => {
  assert.equal(contrastRatio('#000000', '#ffffff'), 21);
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1);
  assert.equal(contrastRatio('#ffffff', '#000000'), contrastRatio('#000000', '#ffffff'), 'order does not matter');
  assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.01);
  assert.equal(INK, '#14110E');
  assert.equal(TEXT_CONTRAST_MIN, 4.5);
});

test('brandText leaves a brand that already reads on white alone', () => {
  assert.equal(brandText('#1F5742'), '#1F5742', 'the demo green: 8.4:1');
  assert.equal(brandText('#111111'), '#111111');
});

test('brandText: Stasht purple (4.41:1) is darkened by a hair to pass', () => {
  const purple = brandText('#6C60FF');
  assert.ok(contrastRatio(purple, '#ffffff') >= 4.5);
  assert.ok(rgbDistance(purple, '#6c60ff') < 8, `near the brand (got ${purple})`);
});

test('brandText darkens a pale brand toward ink just enough to reach 4.5:1 on white', () => {
  const text = brandText('#F5E663');
  const ratio = contrastRatio(text, '#ffffff');
  assert.ok(contrastRatio('#F5E663', '#ffffff') < 2, 'the brand itself is unreadable on white');
  assert.ok(ratio >= 4.5, `reaches 4.5:1 (got ${ratio.toFixed(2)})`);
  assert.ok(ratio < 4.7, `only just (got ${ratio.toFixed(2)}): it keeps as much of the brand as it can`);
  assert.notEqual(text, '#14110e', 'still the brand, not plain ink');
  for (const pale of ['#FFFFFF', '#FFD400', '#22C55E', '#00BFFF', '#F97316', '#FDE2E4']) {
    const r = contrastRatio(brandText(pale), '#ffffff');
    assert.ok(r >= 4.5 && r < 4.7, `${pale} -> ${brandText(pale)} at ${r.toFixed(2)}:1`);
  }
  assert.equal(brandText('nope'), brandText('#6C60FF'), 'anything not #rrggbb: Stasht purple');
});

test('the page draws brand-coloured text, icons and borders on white in --brand-text; solid fills keep --brand', () => {
  // The rule whose whole selector list is `selector` (at the start of a line).
  const rule = (selector) => {
    const at = html.indexOf(`\n      ${selector} {`);
    assert.ok(at !== -1, `rule ${selector}`);
    return html.slice(at, html.indexOf('}', at));
  };
  for (const selector of ['.count', '.disc.mark', '.disc.ai', '.prompt .pdisc', '.seg input:checked + span', '.attach:hover:not([disabled])',
    '.meta .ai-tag', '.pc:hover, .camp:hover', '.camp-cta', '.fchip', '.field:focus', '.phonebox:focus-within', '.sendbtn[disabled]']) {
    assert.match(rule(selector), /var\(--brand-text\)/, selector);
    assert.doesNotMatch(rule(selector), /var\(--brand\)/, `${selector} never the raw brand`);
  }
  assert.match(rule('.thumb'), /color: var\(--brand-text\)/, 'the bag icon');
  for (const selector of ['.launcher', '.send', '.sendbtn', '.callout .disc.mark', '.fchip[aria-pressed="true"]']) {
    assert.match(rule(selector), /background: var\(--brand\); color: var\(--brand-ink\)/, `${selector}: brand fill, contrastInk on it`);
  }
  assert.match(html, /--brand-text: var\(--brand\)/, 'falls back to the brand with a cached older widget-core.js');
  assert.match(embed, /\['--brand-text', t\.text\]/, 'set from brandTokens');
});

// --- Validation wording (Chris's table; plan decision 14) ---------------------------------------------------------

const FIELDS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'mobile', label: 'Mobile Number', required: true },
  { key: 'email', label: 'Email', required: true },
  { key: 'company', label: 'Company Name', required: true },
  { key: 'message', label: 'Message', required: true },
];

test('validateValues uses Chris\'s wording for empty fields', () => {
  const empty = { name: ' ', mobile: '', email: '', company: '', message: '\n' };
  assert.deepEqual(validateValues(FIELDS, empty), {
    name: 'Enter your name',
    mobile: 'Enter a mobile number we can reply to',
    email: 'Enter an email address we can reply to',
    company: 'Enter your company name',
    message: 'Enter your question',
  });
  assert.deepEqual(VALIDATION_MESSAGES, validateValues(FIELDS, empty));
});

test('validateValues: a malformed email and a number too short for its country', () => {
  const values = { name: 'Sam', mobile: '416 555 01', email: 'sam@example', company: 'Co', message: 'Hi' };
  assert.deepEqual(validateValues(FIELDS, values, { mobileCode: '+1' }), { mobile: BAD_MOBILE, email: BAD_EMAIL });
  assert.equal(BAD_MOBILE, 'Enter a valid mobile number', 'our per-country rule, not a 10-digit floor');
  assert.equal(BAD_EMAIL, 'That email address doesn’t look right');
  // Seven digits is a valid UK number length; North America needs ten.
  assert.deepEqual(validateValues(FIELDS, { ...values, email: 'sam@example.test', mobile: '7911123' }, { mobileCode: '+44' }), {});
});

test('with the Phone / Email choice only the chosen field is checked, with its own wording', () => {
  const choice = FIELDS.filter((f) => f.key !== 'company').map((f) => ({ ...f, required: f.key === 'mobile' || f.key === 'email' ? false : f.required }));
  const values = { name: 'Sam', mobile: '', email: '', message: 'Hi' };
  assert.deepEqual(validateValues(fieldsForMethod(choice, 'email'), values), { email: 'Enter an email address we can reply to' });
  assert.deepEqual(validateValues(fieldsForMethod(choice, 'mobile'), values, { mobileCode: '+1' }), { mobile: 'Enter a mobile number we can reply to' });
});

// --- Product card rows (plan decision 10) --------------------------------------------------------------------------

const OAK = 'https://floor.example.test/products/white-oak';
const RED = 'https://floor.example.test/products/red-oak';
const BIRCH = 'https://floor.example.test/products/birch';
const WALNUT = 'https://floor.example.test/products/walnut';

test('productsFrom reads the newer sku, spec and price keys, and renders gracefully without them', () => {
  const cards = productsFrom([
    { title: '4x8 White Oak', url: OAK, image: null, sku: ' WVF-WO-4X8 ', spec: '3/4 in · A-1 face', price: '$148' },
    { title: '4x8 Red Oak', url: RED, sku: '', spec: null, price: 132 },
    { title: 'Baltic Birch', url: BIRCH, sku: { bad: 1 }, spec: ['x'], price: '   ' },
    { title: 'Walnut', url: WALNUT, sku: 'VNR-BW-10' },
  ]);
  assert.equal(cards.length, 4, 'up to 9 since 2 Jan 2027; 3 show at first');
  assert.equal(PRODUCT_CARDS_MAX, 3);
  assert.deepEqual(cards.map((c) => [c.sku, c.spec, c.price]), [
    ['WVF-WO-4X8', '3/4 in · A-1 face', '$148'],
    [null, null, '132'],
    [null, null, null],
    ['VNR-BW-10', null, null],
  ]);
});

test('productsFrom keeps the extra lines short and on one line', () => {
  const [card] = productsFrom([{ title: 'Oak', url: OAK, sku: 'A'.repeat(60), spec: 'line one\nline   two', price: '$'.padEnd(40, '9') }]);
  assert.equal([...card.sku].length, 40);
  assert.ok(card.sku.endsWith('…'));
  assert.equal(card.spec, 'line one line two');
  assert.equal([...card.price].length, 24);
});

test('productSpecLine: "SKU · spec", either alone, or nothing', () => {
  assert.equal(productSpecLine({ sku: 'WVF-WO-4X8', spec: '3/4 in' }), 'WVF-WO-4X8 · 3/4 in');
  assert.equal(productSpecLine({ sku: 'WVF-WO-4X8', spec: null }), 'WVF-WO-4X8');
  assert.equal(productSpecLine({ sku: null, spec: '3/4 in' }), '3/4 in');
  assert.equal(productSpecLine({ title: 'Oak' }), '');
  assert.equal(productSpecLine(null), '');
});

test('chatMessageFrom carries the new keys on AI product cards; the label is "From the stock list"', () => {
  const m = chatMessageFrom({ id: 9, from: 'team', is_ai: true, body: `Here you go. ${OAK}`, products: [{ title: 'Oak', url: OAK, sku: 'OAK-1', price: '$148' }] });
  assert.deepEqual(m.products.map((p) => [p.sku, p.spec, p.price]), [['OAK-1', null, '$148']]);
  assert.equal(PRODUCT_CARDS_LABEL, 'From the stock list');
});

// --- Files attached on the intake form (plan decision 6) ------------------------------------------------------------

const file = (name, type = 'image/png', size = 1000) => ({ name, type, size });

test('queueIntakeFiles applies the chat\'s limits: 3 files, 5 MB, photos and PDFs', () => {
  let q = queueIntakeFiles([], [file('a.png'), file('b.pdf', 'application/pdf')]);
  assert.deepEqual(q.queued.map((f) => f.name), ['a.png', 'b.pdf']);
  assert.equal(q.error, null);
  q = queueIntakeFiles(q.queued, [file('c.exe', 'application/x-msdownload'), file('d.jpg', 'image/jpeg'), file('e.jpg', 'image/jpeg')]);
  assert.deepEqual(q.queued.map((f) => f.name), ['a.png', 'b.pdf', 'd.jpg']);
  assert.equal(q.error, 'You can attach JPG, PNG, GIF or WebP photos and PDF files.');
  q = queueIntakeFiles(q.queued, [file('f.png')]);
  assert.equal(q.queued.length, CHAT_MAX_FILES);
  assert.equal(q.error, 'You can attach up to 3 files per message.');
  assert.equal(queueIntakeFiles([], [file('big.png', 'image/png', 6 * 1024 * 1024)]).error, 'big.png is over 5 MB.');
  assert.deepEqual(queueIntakeFiles(null, undefined), { queued: [], error: null });
});

test('intakeFilesToSend: the queue once /submit gave a conversation token, else nothing', () => {
  const queued = [file('a.png'), file('b.png')];
  assert.deepEqual(intakeFilesToSend(queued, 'tok_123'), queued);
  assert.equal(intakeFilesToSend(queued, ''), null);
  assert.equal(intakeFilesToSend(queued, null), null);
  assert.equal(intakeFilesToSend([], 'tok_123'), null);
  assert.equal(intakeFilesToSend([1, 2, 3, 4], 'tok').length, CHAT_MAX_FILES);
});

// --- Callout count, timing, launcher ----------------------------------------------------------------------------

test('calloutCountText counts people only; one person or the assistant alone reads "Online now"', () => {
  const person = { name: 'Dana' };
  assert.equal(calloutCountText([person, person, person], { name: 'AI' }), '3 online');
  assert.equal(calloutCountText([person], null), ONLINE_NOW);
  assert.equal(calloutCountText([], { name: 'AI' }), ONLINE_NOW);
  assert.equal(calloutCountText([], null), '');
  assert.equal(calloutCountText(undefined, null), '');
});

test('the callout and a page flow\'s pop-up both wait 5 s (production since Chris, 9 Dec); the launcher\'s label', () => {
  assert.equal(CALLOUT_DELAY_MS, 5000);
  assert.equal(PAGE_FLOW_POPUP_DELAY_MS, 5000);
  assert.equal(LAUNCHER_LABEL, 'Ask Front Desk');
});

// --- Layout -----------------------------------------------------------------------------------------------------

test('isNarrow: below 620 px; unknown widths are desktop', () => {
  assert.equal(isNarrow(619), true);
  assert.equal(isNarrow(390), true);
  assert.equal(isNarrow(620), false);
  assert.equal(isNarrow(1440), false);
  assert.equal(isNarrow(0), false);
  assert.equal(isNarrow(undefined), false);
  assert.equal(isNarrow('x'), false);
});

test('widgetLayout with an edge loader: 31 px from the corner, a 396 px panel, the thread grows to min(616, vh - 237)', () => {
  const desk = widgetLayout({ vw: 1440, vh: 900, edge: true, open: true });
  assert.deepEqual(desk.pad, { top: 13, x: 31, bottom: 31 });
  assert.equal(desk.panelW, 396);
  assert.equal(desk.panelMaxH, FRAME_MAX_H - 13 - 31);
  assert.equal(widgetLayout({ vw: 1440, vh: 700, edge: true }).panelMaxH, 700 - 13 - 31);
  assert.equal(desk.threadTall, 616);
  assert.equal(desk.narrow, false);
  assert.equal(widgetLayout({ vw: 1440, vh: 700, edge: true }).threadTall, 463);
  assert.equal(widgetLayout({ vw: 1440, vh: 400, edge: true }).threadTall, THREAD_H, 'never shorter than the text-only thread');
  assert.equal(widgetLayout({ vw: 1440, vh: 2000, edge: true }).panelMaxH, FRAME_MAX_H - 13 - 31, 'within the loader\'s cap');
  for (const vh of [500, 700, 900, 1400]) {
    const l = widgetLayout({ vw: 1440, vh, edge: true, open: true });
    assert.ok(l.panelMaxH + l.pad.top + l.pad.bottom <= Math.min(vh, FRAME_MAX_H), `fits at ${vh}px`);
    assert.ok(l.panelW + l.pad.x * 2 <= FRAME_MAX_W);
  }
});

test('widgetLayout below 620 px: the panel spans the viewport inset 13 px; the launcher sits 18 px in', () => {
  const open = widgetLayout({ vw: 390, vh: 844, edge: true, open: true });
  assert.deepEqual(open.pad, { top: 13, x: 13, bottom: 13 });
  assert.equal(open.panelW, 390 - 26);
  assert.equal(open.narrow, true);
  const closed = widgetLayout({ vw: 390, vh: 844, edge: true, open: false });
  assert.deepEqual(closed.pad, { top: 13, x: 18, bottom: 18 });
  for (const vw of [320, 390, 430, 619]) {
    const l = widgetLayout({ vw, vh: 700, edge: true, open: true });
    assert.equal(l.panelW + l.pad.x * 2, vw, `spans ${vw}px`);
    assert.ok(vw <= FRAME_MAX_W);
  }
});

test('widgetLayout with an older loader (frame 18 px in, 528 x 792) keeps the previous padding', () => {
  const l = widgetLayout({ vw: 1440, vh: 900, edge: false, open: true });
  assert.deepEqual(l.pad, ROOT_PAD);
  assert.equal(l.panelW, 396);
  assert.equal(l.panelMaxH, 753);
  assert.equal(widgetLayout({ vw: 390, vh: 844 }).panelW, 322);
  assert.equal(widgetLayout().edge, false);
});

// --- Source checks: cache safety, the loader, the page ----------------------------------------------------------------

test('the embed reaches the new helpers through core., guarded, never a named import', () => {
  const named = /import\s*\{([^}]*)\}\s*from\s*'\.\/widget-core\.js'/.exec(embed)[1];
  const names = ['tint', 'brandTokens', 'brandText', 'contrastRatio', 'widgetLayout', 'queueIntakeFiles', 'intakeFilesToSend', 'calloutCountText', 'productSpecLine',
    'PRODUCT_CARDS_LABEL', 'PAGE_FLOW_POPUP_DELAY_MS', 'LAUNCHER_LABEL', 'VALIDATION_MESSAGES'];
  for (const name of names) assert.doesNotMatch(named, new RegExp(`\\b${name}\\b`), name);
  for (const name of ['brandTokens', 'widgetLayout', 'queueIntakeFiles', 'calloutCountText']) {
    assert.match(embed, new RegExp(`typeof core\\.${name} === 'function'`), `${name} is checked before use`);
  }
});

test('the loader puts the frame at the corner, says so (?edge=1), and caps it as widget-core does', () => {
  assert.match(loader, /\+ '&edge=1'/);
  assert.match(loader, /'bottom': '0', 'right': '0'/);
  assert.match(loader, new RegExp(`Math\\.min\\(Number\\(msg\\.width\\) \\|\\| 0, ${FRAME_MAX_W}\\)`));
  assert.match(loader, new RegExp(`Math\\.min\\(Number\\(msg\\.height\\) \\|\\| 0, ${FRAME_MAX_H}\\)`));
  assert.match(embed, /params\.get\('edge'\) === '1'/);
});

test('the page loads Archivo and Source Sans 3 from Google Fonts, with system fallbacks', () => {
  assert.match(html, /https:\/\/fonts\.googleapis\.com\/css2\?family=Archivo:wght@600;700&(amp;)?family=Source\+Sans\+3:wght@400;500(;600)?&(amp;)?display=swap/);
  assert.match(html, /"Source Sans 3", system-ui/);
  assert.match(html, /--display: Archivo, system-ui/);
  assert.match(html, /prefers-reduced-motion: reduce/);
});
