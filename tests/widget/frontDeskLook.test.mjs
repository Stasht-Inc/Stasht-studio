// tests/widget/frontDeskLook.test.mjs — Studio's previews draw the Front Desk widget exactly as the live widget does
// (plan decision 18): the same stylesheet (copied verbatim from widget-embed.html, scoped to .fdw) and the same colour
// maths and copy as public/widget-core.js. Run with tsx: npx tsx --test tests/widget/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import * as look from '../../components/widgets/preview/frontDeskLook.ts';
import { WIDGET_EMBED_CSS } from '../../components/widgets/preview/widgetEmbedCss.ts';

const html = readFileSync(new URL('../../public/widget-embed.html', import.meta.url), 'utf8');
const squash = (s) => s.replace(/\s+/g, ' ').trim();
const COLOURS = ['#6C60FF', '#1F5742', '#F5E663', '#111111', '#FFFFFF', '#FFD400', '#22C55E', '#00BFFF', '#F97316', '#000000', '#3D405B', 'nope', '', null];

test('widgetEmbedCss.ts is widget-embed.html\'s stylesheet, verbatim', () => {
  const embedCss = html.slice(html.indexOf('<style>') + '<style>'.length, html.indexOf('</style>'));
  assert.equal(squash(WIDGET_EMBED_CSS), squash(embedCss), 'copy widget-embed.html\'s <style> into widgetEmbedCss.ts');
});

test('the colour maths match widget-core.js for every brand', () => {
  for (const c of COLOURS) {
    const hex = c ?? undefined;
    assert.deepEqual(look.brandTokens(hex), core.brandTokens(hex), `brandTokens(${c})`);
    assert.equal(look.brandText(hex), core.brandText(hex), `brandText(${c})`);
    assert.equal(look.contrastInk(look.safeBrand(hex)), core.contrastInk(hex), `contrastInk(${c})`);
    for (const amount of [0, 0.08, 0.13, 0.24, 0.5, 1, 2, -1]) assert.equal(look.tint(hex, amount), core.tint(hex, amount));
    assert.equal(look.alphaColor(hex, 0.14), core.alphaColor(hex, 0.14));
    assert.equal(look.contrastRatio(look.safeBrand(hex), '#ffffff'), core.contrastRatio(hex, '#ffffff'));
    assert.equal(look.initialsInk(look.safeBrand(hex)), core.initialsInk(hex));
  }
  assert.equal(look.mixColors('#000000', '#ffffff', 0.5), core.mixColors('#000000', '#ffffff', 0.5));
  assert.equal(look.INK, core.INK);
  assert.equal(look.TEXT_CONTRAST_MIN, core.TEXT_CONTRAST_MIN);
});

test('widgetVars are the custom properties widget-embed.js sets', () => {
  const vars = look.widgetVars('#F5E663');
  const t = core.brandTokens('#F5E663');
  assert.deepEqual(vars, {
    '--brand': t.brand, '--brand-ink': t.ink, '--brand-text': t.text, '--tint-8': t.tint8, '--tint-12': t.tint12, '--tint-13': t.tint13,
    '--tint-22': t.tint22, '--tint-24': t.tint24, '--ring': t.ring, '--head-sub': t.headSub,
  });
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  for (const name of Object.keys(vars)) assert.ok(embed.includes(`'${name}'`), `${name} is set by the live widget too`);
});

test('copy and lists match widget-core.js', () => {
  for (const name of ['LAUNCHER_LABEL', 'CALLOUT_SUBTEXT', 'AI_NOTICE', 'PRODUCT_CARDS_LABEL', 'PRODUCT_CARDS_MAX', 'CONTACT_CHOICE_LEGEND',
    'ONLINE_NOW', 'REPLY_SOON', 'STACK_PEOPLE_MAX', 'END_CHAT_QUESTION', 'END_CHAT_DETAIL', 'FLOW_CONTINUE', 'DEFAULT_DIAL_CODE']) {
    assert.deepEqual(look[name], core[name], name);
  }
  assert.deepEqual(look.PHONE_COUNTRIES, core.PHONE_COUNTRIES);
  assert.equal(core.placeholderFor({ key: 'message', label: 'Message', required: true }), look.MESSAGE_PLACEHOLDER);
  const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
  assert.ok(embed.includes(`placeholder: '${look.COMPOSER_PLACEHOLDER}'`));
});

test('the header, the callout count and the product line follow widget-core.js', () => {
  const person = { name: 'Dana' };
  for (const [business, agent] of [['The Floor Company', 'Chip'], ['', 'Chip'], ['  ', ''], [null, null]]) {
    assert.equal(look.headerTitle(business, agent), core.headerTitle({ business_name: business, agent_name: agent }));
  }
  for (const people of [0, 1, 3]) {
    for (const assistant of [false, true]) {
      const team = Array.from({ length: people }, () => person);
      const ai = assistant ? { name: 'AI' } : null;
      assert.equal(look.calloutCountText(people, assistant), core.calloutCountText(team, ai));
      for (const backAt of [null, '9:00 AM EST on Monday']) {
        assert.equal(look.headerStatusText(people, assistant, backAt), core.headerStatusText(team, ai, backAt));
      }
    }
  }
  for (const p of [{ sku: 'A', spec: 'B' }, { sku: 'A' }, { spec: 'B' }, {}, null]) assert.equal(look.productSpecLine(p), core.productSpecLine(p));
});

test('scopeWidgetCss keeps every rule inside .fdw and leaves the frame-only rules out', () => {
  const css = look.FRONT_DESK_PREVIEW_CSS;
  const scoped = look.scopeWidgetCss(WIDGET_EMBED_CSS);
  // Every selector of every rule starts with .fdw (keyframe steps excepted).
  const flat = scoped.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/@media[^{]+\{/g, '');
  for (const m of flat.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const sel of m[1].split(',').map((s) => s.trim()).filter(Boolean)) assert.match(sel, /^\.fdw\b/, sel);
  }
  assert.doesNotMatch(scoped, /:root|#root|\.host-shade|\.narrow|\bhtml\b/);
  assert.match(scoped, /\.fdw \{ --brand: #6C60FF;/, 'the page root becomes the wrapper');
  assert.match(scoped, /\.fdw \{ font: 13px\/1\.5 "Source Sans 3"/, 'and so does body');
  assert.match(scoped, /\.fdw \.callout\.pop \{ animation: fdw-callout-in \.34s/);
  assert.match(scoped, /@keyframes fdw-callout-in/);
  assert.match(scoped, /@keyframes fdw-tdot/);
  assert.match(scoped, /\.fdw \.tdot \{[^}]*animation: fdw-tdot/);
  assert.match(scoped, /@media \(prefers-reduced-motion: reduce\) \{\n\.fdw \.callout\.pop \{ animation: none; \}/);
  assert.match(scoped, /\.fdw \.left \.stack \{ direction: rtl; \}/);
  assert.match(scoped, /\.fdw \.count \{[^}]*color: var\(--brand-text\)/, 'the readable brand, as live');
  assert.ok(css.startsWith(scoped));
  assert.match(css, /\.fdw \.panel, \.fdw \.callout \{ max-width: 100%; \}/);
});
