// tests/widget/widget-launcher.test.mjs — Chris's "Front-end launcher" and "Launcher icon" (11 Dec 2026): the Floating
// circle (callout + round button, the default), a Tab on the page's bottom edge and a Side bookmark on its side edge,
// halfway down; the support / chat / message icon on every style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';
import * as look from '../../components/widgets/preview/frontDeskLook.ts';
import { WIDGET_EMBED_CSS } from '../../components/widgets/preview/widgetEmbedCss.ts';

const {
  LAUNCHER_STYLES, LAUNCHER_ICONS, LAUNCHER_NAME, LAUNCHER_ICON_PATHS, TAB_INSET, launcherStyleFrom, launcherIconFrom,
  launcherIconPaths, frameBottom, widgetLayout, WIDGET_INSET, NARROW_LAUNCHER_INSET,
} = core;

const embed = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../../public/widget-embed.html', import.meta.url), 'utf8');
const loader = readFileSync(new URL('../../public/widget-loader.js', import.meta.url), 'utf8');
const squash = (s) => s.replace(/\s+/g, ' ').trim();

test('styles and icons: the saved value, anything else the circle / the chat glyph (new widgets save support)', () => {
  assert.deepEqual(LAUNCHER_STYLES, ['circle', 'tab', 'bookmark', 'genie']);
  assert.deepEqual(LAUNCHER_ICONS, ['support', 'chat', 'message']);
  for (const s of LAUNCHER_STYLES) assert.equal(launcherStyleFrom(s), s);
  for (const i of LAUNCHER_ICONS) assert.equal(launcherIconFrom(i), i);
  for (const bad of [undefined, null, '', 'banner', 'Tab', 1, {}, ['tab']]) {
    assert.equal(launcherStyleFrom(bad), 'circle', String(bad));
    assert.equal(launcherIconFrom(bad), 'chat', String(bad));
  }
  assert.equal(LAUNCHER_NAME, 'Front Desk');
  assert.equal(TAB_INSET, 16);
});

test('icon strokes are lucide\'s Headphones, MessageCircle and MessageSquareText', () => {
  assert.match(LAUNCHER_ICON_PATHS.support[0], /^M3 14h3a2 2 0 0 1 2 2v3/);
  assert.deepEqual(LAUNCHER_ICON_PATHS.chat, ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z']);
  assert.equal(LAUNCHER_ICON_PATHS.message.length, 3);
  assert.deepEqual(launcherIconPaths('chat'), LAUNCHER_ICON_PATHS.chat);
  assert.deepEqual(launcherIconPaths('nope'), LAUNCHER_ICON_PATHS.chat); // unset: today's chat glyph
  for (const d of Object.values(LAUNCHER_ICON_PATHS).flat()) assert.match(d, /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/, 'path data only');
});

test('Studio\'s previews mirror the launcher helpers', () => {
  assert.deepEqual(look.LAUNCHER_STYLES, LAUNCHER_STYLES);
  assert.deepEqual(look.LAUNCHER_ICONS, LAUNCHER_ICONS);
  assert.deepEqual(look.LAUNCHER_ICON_PATHS, LAUNCHER_ICON_PATHS);
  assert.equal(look.LAUNCHER_NAME, LAUNCHER_NAME);
  assert.equal(look.TAB_INSET, TAB_INSET);
  for (const v of ['circle', 'tab', 'bookmark', 'x', undefined, 'support', 'chat', 'message']) {
    assert.equal(look.launcherStyleFrom(v), launcherStyleFrom(v));
    assert.equal(look.launcherIconFrom(v), launcherIconFrom(v));
  }
});

test('widgetLayout: closed, the Tab sits on the bottom edge 16 px in and the bookmark on the side edge', () => {
  for (const vw of [1440, 390]) {
    // The shadow room above (and below the bookmark) is the circle's own (13 px since Chris's 10% bigger, 11 Dec).
    const room = widgetLayout({ vw, vh: 900, edge: true }).pad.top;
    const tab = widgetLayout({ vw, vh: 900, edge: true, launcher: 'tab' });
    assert.deepEqual(tab.pad, { top: room, x: TAB_INSET, bottom: 0 }, `tab at ${vw}`);
    const mark = widgetLayout({ vw, vh: 900, edge: true, launcher: 'bookmark' });
    assert.deepEqual(mark.pad, { top: room, x: 0, bottom: room }, `bookmark at ${vw}`);
  }
});

test('widgetLayout: the circle and every open panel keep the layout from before (no regression)', () => {
  for (const vw of [1440, 390]) {
    const before = widgetLayout({ vw, vh: 900, edge: true });
    assert.deepEqual(widgetLayout({ vw, vh: 900, edge: true, launcher: 'circle' }), before);
    assert.deepEqual(widgetLayout({ vw, vh: 900, edge: true, launcher: 'garbage' }), before);
    assert.equal(before.pad.x, vw < 620 ? NARROW_LAUNCHER_INSET : WIDGET_INSET);
    const open = widgetLayout({ vw, vh: 900, edge: true, open: true });
    for (const style of LAUNCHER_STYLES) assert.deepEqual(widgetLayout({ vw, vh: 900, edge: true, open: true, launcher: style }), open, style);
  }
  // An older loader (no ?edge=1): the old padding whatever the style.
  assert.deepEqual(widgetLayout({ vw: 1440, vh: 900, launcher: 'tab' }), widgetLayout({ vw: 1440, vh: 900 }));
});

test('frameBottom: the bookmark\'s centre halfway down, never above the top; anything else the bottom edge', () => {
  assert.equal(frameBottom({ mid: 40 }, 80), 'max(0px, min(calc(50% - 40px), calc(100% - 80px)))');
  assert.equal(frameBottom({ mid: 39.6 }, 300.2), 'max(0px, min(calc(50% - 40px), calc(100% - 300px)))');
  for (const bad of [null, undefined, 'x', {}, { mid: '40' }, { mid: -1 }, { mid: NaN }, { mid: Infinity }, { mid: 90 }]) {
    assert.equal(frameBottom(bad, 80), '0', JSON.stringify(bad));
  }
  assert.equal(frameBottom({ mid: 10 }, 0), '0');
  assert.equal(frameBottom({ mid: 10 }, NaN), '0');
  assert.doesNotMatch(frameBottom({ mid: 40 }, 80), /[;{}<>"']/, 'never more than a length');
});

test('the loader copies frameBottom verbatim and uses it for the frame and its shadow layer', () => {
  const block = loader.match(/\/\/ <frame-anchor>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/frame-anchor>/);
  assert.ok(block, 'widget-loader.js has a <frame-anchor> block');
  const copy = new Function(`${block[1]}\nreturn frameBottom;`)();
  assert.equal(squash(copy.toString()), squash(frameBottom.toString()));
  for (const [a, h] of [[{ mid: 40 }, 80], [null, 80], [{ mid: 200 }, 80]]) assert.equal(copy(a, h), frameBottom(a, h));
  assert.match(loader, /'bottom': frameBottom\(msg\.anchor, height\)/);
  assert.match(loader, /'right': next\.right, 'bottom': next\.bottom \}/);
});

test('the embed reads the style and icon through core., guarded, and sends the bookmark\'s anchor', () => {
  const named = /import\s*\{([^}]*)\}\s*from\s*'\.\/widget-core\.js'/.exec(embed)[1];
  for (const name of ['launcherStyleFrom', 'launcherIconPaths', 'LAUNCHER_NAME', 'frameBottom']) assert.doesNotMatch(named, new RegExp(`\\b${name}\\b`), name);
  assert.match(embed, /typeof core\.launcherStyleFrom === 'function'/);
  assert.match(embed, /typeof core\.launcherIconPaths === 'function'/);
  assert.match(embed, /launcher: launcherStyle\(\)/, 'widgetLayout gets the style');
  assert.match(embed, /tell\('resize', anchor \? \{ \.\.\.size, anchor \} : size\)/);
  // The greeting card is the Floating circle's only.
  assert.match(embed, /const greeting = style === 'circle' && greetingHere && !pop/);
});

test('the stylesheet: the Tab square at the bottom, the bookmark square on the page side; Studio\'s copy matches', () => {
  assert.match(html, /\.tab-launcher \{[^}]*border-radius: 16px 16px 0 0;/);
  assert.match(html, /\.mark-launcher \{[^}]*border-radius: 16px 0 0 16px;/);
  assert.match(html, /\.closed\.left \.mark-launcher \{ border-radius: 0 16px 16px 0; \}/);
  assert.match(html, /\.mark-icon \{[^}]*background: rgba\(255, 255, 255, \.15\);/);
  assert.match(html, /\.host-shade \.tab-launcher, \.host-shade \.mark-launcher \{ box-shadow: none; \}/);
  // Same shadow as the circle's launcher: the host page draws it as kind 'launcher'.
  assert.match(html, /\.tab-launcher, \.mark-launcher \{[^}]*box-shadow: 0 12px 26px -8px rgba\(20, 17, 14, \.45\);/);
  for (const rule of ['.tab-launcher {', '.mark-launcher {', '.mark-icon {', '.closed.tab, .closed.bookmark { min-width: 0; }']) {
    assert.ok(WIDGET_EMBED_CSS.includes(rule), rule);
  }
});

// --- Chris, 12 Dec 2026: Genie (no launcher) and "Initiate chat response" -----------------------------------------------
import { greetingShownOn as coreGreetingShownOn, launcherStyleFrom as coreLauncherStyleFrom } from '../../public/widget-core.js';
import { greetingShownOn as studioGreetingShownOn, launcherStyleFrom as studioLauncherStyleFrom } from '../../components/widgets/preview/frontDeskLook.ts';

test('genie is a launcher style in the widget and in Studio', () => {
  assert.equal(coreLauncherStyleFrom('genie'), 'genie');
  assert.equal(studioLauncherStyleFrom('genie'), 'genie');
  assert.equal(coreLauncherStyleFrom('lamp'), 'circle');
});

test('greetingShownOn: all everywhere, home (and unset, Chris 12 Dec) on the home page only, off nowhere (widget and Studio agree)', () => {
  const cases = [
    ['all', '/', true], ['all', '/about', true], [undefined, '/about', false], [undefined, '/', true], [null, '/inventory', false],
    ['home', '/', true], ['home', '/index.html', true], ['home', '/INDEX.PHP', true], ['home', '/about', false], ['home', '/inventory/', false],
    ['off', '/', false], ['off', '/about', false],
  ];
  for (const [setting, path, want] of cases) {
    assert.equal(coreGreetingShownOn(path, { theme: { greeting_pages: setting } }), want, `core ${setting} ${path}`);
    assert.equal(studioGreetingShownOn(path, setting), want, `studio ${setting} ${path}`);
  }
  assert.equal(coreGreetingShownOn('/x', null), false, 'no setting: home page only');
  assert.equal(coreGreetingShownOn('/', null), true, 'no setting: the home page shows it');
});
