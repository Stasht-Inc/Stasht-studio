// tests/widget/widget-hit.test.mjs — click-through around the widget (wdy2xh1tjc): the hit rects the
// embed reports and the clip-path the loader builds from them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../../public/widget-core.js';

const { HIT_PAD, HIT_RECTS_MAX, hitRectFor } = core;

// widget-loader.js is a classic script and carries its own copies of the two helpers between
// <hit-area> markers. Load that copy too, and run every case against both.
const loaderSrc = readFileSync(new URL('../../public/widget-loader.js', import.meta.url), 'utf8');
const block = loaderSrc.match(/\/\/ <hit-area>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/hit-area>/);
assert.ok(block, 'widget-loader.js has a <hit-area> block');
const loader = new Function(`${block[1]}\nreturn { sanitizeHitRects, hitClipPath };`)();
const impls = [['core', core], ['loader', loader]];
const squash = (s) => s.replace(/\s+/g, ' ').trim();

test('the loader copies of the hit-area helpers match widget-core.js', () => {
  for (const name of ['sanitizeHitRects', 'hitClipPath']) {
    assert.equal(squash(loader[name].toString()), squash(core[name].toString()), name);
  }
});

test('hitRectFor pads a box (more below, for the shadow) and rounds outward', () => {
  // Wider since Chris's Front Desk design (9 Dec 2026): its softer shadows reach further.
  assert.deepEqual(HIT_PAD, { top: 8, x: 18, bottom: 28 });
  assert.deepEqual(hitRectFor({ left: 270.4, top: 196.6, width: 58, height: 58 }, 18),
    { x: 252, y: 188, w: 95, h: 95, r: 26 });
  assert.deepEqual(hitRectFor({ left: 16, top: 12, width: 316, height: 120 }, 16, { top: 0, x: 0, bottom: 0 }),
    { x: 16, y: 12, w: 316, h: 120, r: 16 });
  assert.equal(hitRectFor({ left: 0, top: 0, width: 10, height: 10 }).r, 8); // no radius: just the pad's corner
});

for (const [label, { sanitizeHitRects }] of impls) {
  test(`sanitizeHitRects (${label}) keeps valid rects and clamps them to the frame`, () => {
    assert.deepEqual(sanitizeHitRects([{ x: 8, y: 6, w: 332, h: 150, r: 22 }], 348, 250),
      [{ x: 8, y: 6, w: 332, h: 150, r: 22 }]);
    // Hanging off the frame: clamped; the radius is capped at half the smaller side.
    assert.deepEqual(sanitizeHitRects([{ x: -5, y: 200, w: 400, h: 100, r: 60 }], 348, 250),
      [{ x: 0, y: 200, w: 348, h: 50, r: 25 }]);
    // r is optional.
    assert.deepEqual(sanitizeHitRects([{ x: 1.234, y: 2, w: 3.456, h: 4 }], 10, 10),
      [{ x: 1.23, y: 2, w: 3.46, h: 4, r: 0 }]);
    // A rect wholly outside the frame is dropped; if that leaves none, no clip.
    assert.deepEqual(sanitizeHitRects([{ x: 0, y: 0, w: 5, h: 5 }, { x: 500, y: 0, w: 5, h: 5 }], 100, 100),
      [{ x: 0, y: 0, w: 5, h: 5, r: 0 }]);
    assert.equal(sanitizeHitRects([{ x: 500, y: 0, w: 5, h: 5 }], 100, 100), null);
  });

  test(`sanitizeHitRects (${label}) means "no clip" for anything unexpected`, () => {
    const ok = { x: 0, y: 0, w: 10, h: 10 };
    for (const raw of [undefined, null, 'x', {}, [], [null], ['rect'], [{ ...ok, x: '0' }], [{ ...ok, w: NaN }],
      [{ ...ok, h: Infinity }], [{ ...ok, r: '4' }], [{ ...ok, w: -1 }], [{ y: 0, w: 1, h: 1 }],
      Array.from({ length: HIT_RECTS_MAX + 1 }, () => ok)]) {
      assert.equal(sanitizeHitRects(raw, 100, 100), null, JSON.stringify(raw));
    }
    for (const [w, h] of [[0, 100], [100, 0], [NaN, 100], ['100', 100], [Infinity, 100]]) {
      assert.equal(sanitizeHitRects([ok], w, h), null, `${w}x${h}`);
    }
    assert.equal(sanitizeHitRects(Array.from({ length: HIT_RECTS_MAX }, () => ok), 100, 100).length, HIT_RECTS_MAX);
  });

  test(`sanitizeHitRects (${label}) never lets markup or CSS through`, () => {
    const evil = [{ x: 0, y: 0, w: 10, h: 10, r: 2, extra: "'); background:url(x)" }];
    const out = sanitizeHitRects(evil, 100, 100);
    assert.deepEqual(out, [{ x: 0, y: 0, w: 10, h: 10, r: 2 }]);
  });
}

for (const [label, { hitClipPath }] of impls) {
  test(`hitClipPath (${label}) builds one clockwise subpath per rect`, () => {
    assert.equal(hitClipPath([{ x: 0, y: 0, w: 10, h: 20, r: 0 }]), "path('M0 0H10V20H0Z')");
    assert.equal(hitClipPath([{ x: 10, y: 20, w: 30, h: 40, r: 5 }]),
      "path('M15 20H35A5 5 0 0 1 40 25V55A5 5 0 0 1 35 60H15A5 5 0 0 1 10 55V25A5 5 0 0 1 15 20Z')");
    assert.equal(hitClipPath([{ x: 0, y: 0, w: 10, h: 10 }, { x: 1.257, y: 2.5, w: 3, h: 4, r: 0 }]),
      "path('M0 0H10V10H0Z M1.26 2.5H4.26V6.5H1.26Z')");
  });

  test(`hitClipPath (${label}) output contains only path syntax`, () => {
    const d = hitClipPath([{ x: 8.25, y: 6, w: 332, h: 150, r: 22 }, { x: 262, y: 190, w: 79, h: 85, r: 37 }]);
    assert.match(d, /^path\('[MHVAZ0-9. -]+'\)$/);
  });
}

// --- Shadows drawn on the host page (Chris's Front Desk design, 9 Dec 2026) -----------------------------------------
// With ?shade=1 the loader draws the panel's, callout's and launcher's shadows under the frame, and the frame is
// clipped tight to the visible parts: clicks a few pixels from them reach the customer's page.

const shadeBlock = loaderSrc.match(/\/\/ <host-shade>[^\n]*\n([\s\S]*?)\n\s*\/\/ <\/host-shade>/);
assert.ok(shadeBlock, 'widget-loader.js has a <host-shade> block');
const loaderShade = new Function(`${shadeBlock[1]}\nreturn { SHADE_SHADOWS, sanitizeShadeRects };`)();
const embedHtml = readFileSync(new URL('../../public/widget-embed.html', import.meta.url), 'utf8');
const embedJs = readFileSync(new URL('../../public/widget-embed.js', import.meta.url), 'utf8');

test('the loader copies of the host-shade helpers match widget-core.js', () => {
  assert.deepEqual(loaderShade.SHADE_SHADOWS, core.SHADE_SHADOWS);
  assert.equal(squash(loaderShade.sanitizeShadeRects.toString()), squash(core.sanitizeShadeRects.toString()));
});

test('SHADE_SHADOWS are exactly the shadows widget-embed.html gives the panel, the callout and the launcher', () => {
  const shadowOf = (selector) => {
    const at = embedHtml.indexOf(`\n      ${selector} {`);
    assert.ok(at !== -1, selector);
    return /box-shadow: ([^;]+);/.exec(embedHtml.slice(at, embedHtml.indexOf('}', at)))[1].trim();
  };
  assert.equal(core.SHADE_SHADOWS.panel, shadowOf('.panel'));
  assert.equal(core.SHADE_SHADOWS.callout, shadowOf('.callout'));
  assert.equal(core.SHADE_SHADOWS.launcher, shadowOf('.launcher'));
  assert.match(embedHtml, /\.host-shade \.panel, \.host-shade \.callout, \.host-shade \.launcher \{ box-shadow: none; \}/,
    'the frame draws none of them itself when the host page does');
});

test('shadeRectFor and the tight pads', () => {
  assert.deepEqual(core.shadeRectFor({ left: 28.004, top: 12.5, width: 360, height: 612.456 }, 16, 'panel'),
    { x: 28, y: 12.5, w: 360, h: 612.46, r: 16, k: 'panel' });
  assert.deepEqual(core.SHADE_HIT_PAD, { top: 6, x: 6, bottom: 6 });
  assert.deepEqual(core.SHADE_CALLOUT_HIT_PAD, { top: 6, x: 6, bottom: 12 }, 'room for the callout\'s tail');
  for (const pad of [core.SHADE_HIT_PAD, core.SHADE_CALLOUT_HIT_PAD]) {
    for (const side of ['top', 'x', 'bottom']) assert.ok(pad[side] < HIT_PAD[side] || side === 'top', `${side} tighter than HIT_PAD`);
  }
});

for (const [label, { sanitizeShadeRects }] of [['core', core], ['loader', loaderShade]]) {
  test(`sanitizeShadeRects (${label}) keeps known kinds, clamps to the frame, and flags only a real pop`, () => {
    assert.deepEqual(sanitizeShadeRects([{ x: 28, y: 12, w: 360, h: 600, r: 16, k: 'panel' }], 416, 640),
      [{ x: 28, y: 12, w: 360, h: 600, r: 16, k: 'panel', pop: false }]);
    assert.deepEqual(sanitizeShadeRects([{ x: 28, y: 12, w: 318, h: 130, r: 18, k: 'callout', pop: true }, { x: 300, y: 160, w: 58, h: 58, r: 18, k: 'launcher', pop: 'yes' }], 374, 242),
      [{ x: 28, y: 12, w: 318, h: 130, r: 18, k: 'callout', pop: true }, { x: 300, y: 160, w: 58, h: 58, r: 18, k: 'launcher', pop: false }]);
    assert.deepEqual(sanitizeShadeRects([{ x: -4, y: 0, w: 100, h: 50, r: 40, k: 'panel' }], 50, 40), [{ x: 0, y: 0, w: 50, h: 40, r: 20, k: 'panel', pop: false }]);
    assert.deepEqual(sanitizeShadeRects([{ x: 500, y: 0, w: 5, h: 5, r: 0, k: 'panel' }], 100, 100), [], 'outside the frame: dropped');
    assert.deepEqual(sanitizeShadeRects([], 100, 100), []);
  });

  test(`sanitizeShadeRects (${label}) draws nothing for anything unexpected, and never passes text through`, () => {
    const ok = { x: 0, y: 0, w: 10, h: 10, r: 2, k: 'panel' };
    for (const raw of [undefined, null, 'x', {}, [null], ['rect'], [{ ...ok, k: 'evil' }], [{ ...ok, k: '__proto__' }], [{ ...ok, k: 'toString' }],
      [{ ...ok, x: '0' }], [{ ...ok, r: undefined }], [{ ...ok, w: -1 }], [{ ...ok, h: Infinity }], Array.from({ length: 7 }, () => ok)]) {
      assert.deepEqual(sanitizeShadeRects(raw, 100, 100), [], JSON.stringify(raw));
    }
    assert.deepEqual(sanitizeShadeRects([ok], 0, 100), []);
    const [out] = sanitizeShadeRects([{ ...ok, extra: "'); background:url(x)", k: 'launcher' }], 100, 100);
    assert.deepEqual(Object.keys(out).sort(), ['h', 'k', 'pop', 'r', 'w', 'x', 'y']);
  });
}

test('the loader asks for host shadows only where it can clip, and draws them in a layer that takes no clicks', () => {
  assert.match(loaderSrc, /\+ \(canClip \? '&shade=1' : ''\)/);
  assert.ok(loaderSrc.indexOf('var canClip') < loaderSrc.indexOf("'&shade=1'"), 'canClip is known before the frame src is built');
  assert.match(loaderSrc, /'pointer-events': 'none'/);
  assert.match(loaderSrc, /'z-index': '2147482999'/, 'just under the frame (2147483000)');
  assert.match(loaderSrc, /drawShade\(rects \? sanitizeShadeRects\(msg\.shade, width, height\) : \[\]\)/, 'no clip: no shadows (an unclipped frame draws its own)');
  assert.match(loaderSrc, /clearShade\(\);/, 'a soft hide clears them');
  assert.match(loaderSrc, /shadeLayer\.remove\(\);/, 'a removed frame takes them with it');
});

test('the embed draws its own shadows unless the loader says it does (?shade=1) and widget-core.js has the helpers', () => {
  assert.match(embedJs, /const HOST_SHADE = params\.get\('shade'\) === '1' && typeof core\.shadeRectFor === 'function'/);
  assert.match(embedJs, /if \(HOST_SHADE\) document\.documentElement\.classList\.add\('host-shade'\);/);
  // The Side bookmark's anchor rides along since 11 Dec 2026 (widget-launcher.test.mjs).
  assert.match(embedJs, /const size = shade \? \{ width, height, position, hit, shade \} : \{ width, height, position, hit \};/);
  const named = /import\s*\{([^}]*)\}\s*from\s*'\.\/widget-core\.js'/.exec(embedJs)[1];
  for (const name of ['shadeRectFor', 'SHADE_HIT_PAD', 'SHADE_CALLOUT_HIT_PAD', 'SHADE_SHADOWS']) assert.doesNotMatch(named, new RegExp(`\\b${name}\\b`), name);
});
