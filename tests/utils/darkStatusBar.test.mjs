// tests/utils/darkStatusBar.test.mjs — Node >= 22.18 (type stripping).
// Chris, 26 Nov 2026 (point 7): the open campaign page on a phone is black behind the status bar; leaving puts it back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { darkenStatusBar } from '../../utils/darkStatusBar.ts';

const meta = (content) => {
  const attrs = new Map(content == null ? [['name', 'theme-color']] : [['name', 'theme-color'], ['content', content]]);
  return { attrs, removed: false, getAttribute: (k) => attrs.get(k) ?? null, setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), remove() { this.removed = true; } };
};
const fakeDoc = (metas) => {
  const head = [];
  return {
    head: { appendChild: (n) => { head.push(n); metas.push(n); } }, headNodes: head,
    documentElement: { style: { backgroundColor: '' } },
    querySelectorAll: () => metas.slice(),
    createElement: () => meta(null),
  };
};

test('black theme-color + page background while open, the old ones back after', () => {
  const metas = [meta('#6C60FF')];
  const doc = fakeDoc(metas);
  const restore = darkenStatusBar(doc);
  assert.equal(metas[0].getAttribute('content'), '#000000');
  assert.equal(doc.documentElement.style.backgroundColor, '#000000');
  restore();
  assert.equal(metas[0].getAttribute('content'), '#6C60FF');
  assert.equal(doc.documentElement.style.backgroundColor, '');
  restore(); // twice is harmless
  assert.equal(metas[0].getAttribute('content'), '#6C60FF');
});

test('no theme-color meta: one is added for the page and removed after', () => {
  const metas = [];
  const doc = fakeDoc(metas);
  const restore = darkenStatusBar(doc);
  assert.equal(doc.headNodes.length, 1);
  assert.equal(doc.headNodes[0].getAttribute('content'), '#000000');
  restore();
  assert.equal(doc.headNodes[0].removed, true);
});
