import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liftBackground, pageFromDoc, safeLink } from '../src/doc.js';
import { pickStyle, styleFor } from '../src/props.js';
import { alignDelta } from '../src/geometry.js';

const page = { w: 1080, h: 1350 };

test('liftBackground: old full-page locked rect becomes the page color', () => {
  const bg = { id: 'el1', type: 'rect', x: 0, y: 0, w: 1080, h: 1350, rotation: 0, fill: '#fafafa', locked: true };
  const t = { id: 'el2', type: 'text', x: 5, y: 5, w: 10, h: 10, rotation: 0 };
  const r = liftBackground([bg, t], page);
  assert.equal(r.background, '#fafafa');
  assert.deepEqual(r.elements.map((e) => e.id), ['el2']);
});

test('liftBackground: a locked rect that does not cover the page stays an element', () => {
  const small = { id: 'el1', type: 'rect', x: 0, y: 0, w: 500, h: 500, rotation: 0, fill: '#000', locked: true };
  const r = liftBackground([small], page);
  assert.equal(r.background, undefined);
  assert.equal(r.elements.length, 1);
});

test('pageFromDoc keeps a valid background and drops a bad one', () => {
  assert.equal(pageFromDoc({ page: { w: 500, h: 500, background: '#AABBCC' } })?.background, '#aabbcc');
  assert.equal(pageFromDoc({ page: { w: 500, h: 500, background: 'url(x)' } })?.background, undefined);
});

test('safeLink: http(s) only, adds https:// to bare domains', () => {
  assert.equal(safeLink('ejemplo.com/a'), 'https://ejemplo.com/a');
  assert.equal(safeLink('  http://x.mx  '), 'http://x.mx/');
  assert.equal(safeLink('javascript:alert(1)'), null);
  assert.equal(safeLink('data:text/html,hi'), null);
  assert.equal(safeLink(''), null);
  assert.equal(safeLink('no es un enlace'), null);
});

test('copy style: text -> text copies the type, not the words or size of the box', () => {
  const from = { type: 'text', w: 100, h: 20, font: 'bebas', fontSize: 80, fontWeight: 700, italic: true, color: '#f00', align: 'center', opacity: 0.5, text: 'A' };
  const to = { type: 'text', w: 300, h: 40, text: 'B' };
  assert.deepEqual(styleFor(pickStyle(from), to), {
    opacity: 0.5, font: 'bebas', fontSize: 80, fontWeight: 700, italic: true, color: '#f00', align: 'center',
  });
});

test('copy style: corner roundness follows the size of the target', () => {
  const from = { type: 'rect', w: 200, h: 100, radius: 50, fill: '#0f0' }; // 50% of the short side
  const img = { type: 'image', w: 400, h: 600 };
  assert.deepEqual(styleFor(pickStyle(from), img), { opacity: 1, radius: 200 });
  assert.deepEqual(styleFor(pickStyle(from), { type: 'rect', w: 10, h: 10 }), { opacity: 1, radius: 5, fill: '#0f0' });
});

test('copy style: image -> text only carries opacity', () => {
  assert.deepEqual(styleFor(pickStyle({ type: 'image', w: 10, h: 10, opacity: 0.3, flipX: true }), { type: 'text', w: 1, h: 1 }), { opacity: 0.3 });
});

test('alignDelta: moves the visible box to each edge of the page', () => {
  const box = { left: 100, top: 200, right: 300, bottom: 260 };
  const area = { left: 0, top: 0, right: 1080, bottom: 1350 };
  assert.deepEqual(alignDelta(box, area, 'left'), { dx: -100, dy: 0 });
  assert.deepEqual(alignDelta(box, area, 'center'), { dx: 340, dy: 0 });
  assert.deepEqual(alignDelta(box, area, 'right'), { dx: 780, dy: 0 });
  assert.deepEqual(alignDelta(box, area, 'top'), { dx: 0, dy: -200 });
  assert.deepEqual(alignDelta(box, area, 'middle'), { dx: 0, dy: 445 });
  assert.deepEqual(alignDelta(box, area, 'bottom'), { dx: 0, dy: 1090 });
});

test('page color: one undo step even when a color picker sends many inputs', async () => {
  const { setBackground, getPage, setPage } = await import('../src/state.js');
  const { transaction, undo, redo, clearHistory } = await import('../src/history.js');
  setPage({ w: 100, h: 100, background: '#ffffff' });
  clearHistory();
  transaction(() => {
    setBackground('#111111');
    setBackground('#222222');
    setBackground('#333333');
  });
  assert.equal(getPage().background, '#333333');
  undo();
  assert.equal(getPage().background, '#ffffff');
  redo();
  assert.equal(getPage().background, '#333333');
});
