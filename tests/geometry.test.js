import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotatePoint, getCorners, resizeEl, angleFromPointer, setHeightKeepTop } from '../src/geometry.js';

/** Compare numbers with a small tolerance (floating point from sin/cos). */
function near(actual, expected, msg) {
  for (const k of Object.keys(expected)) {
    assert.ok(Math.abs(actual[k] - expected[k]) < 1e-6, `${msg ?? ''} ${k}: ${actual[k]} != ${expected[k]}`);
  }
}

test('rotatePoint: 90° clockwise like CSS rotate (y points down)', () => {
  near(rotatePoint({ x: 1, y: 0 }, 90), { x: 0, y: 1 });
  near(rotatePoint({ x: 0, y: 1 }, 90), { x: -1, y: 0 });
});

test('getCorners: unrotated rect', () => {
  const c = getCorners({ x: 10, y: 20, w: 100, h: 50, rotation: 0 });
  near(c[0], { x: 10, y: 20 });
  near(c[2], { x: 110, y: 70 });
});

test('getCorners: rotates around the center', () => {
  const [nw] = getCorners({ x: 0, y: 0, w: 100, h: 50, rotation: 90 });
  near(nw, { x: 75, y: -25 });
});

const box = { x: 0, y: 0, w: 100, h: 50, rotation: 0 };

test('resize se: grows from the top-left anchor', () => {
  near(resizeEl(box, 'se', { x: 150, y: 80 }), { x: 0, y: 0, w: 150, h: 80 });
});

test('resize nw: anchor is the bottom-right corner', () => {
  near(resizeEl(box, 'nw', { x: -20, y: -10 }), { x: -20, y: -10, w: 120, h: 60 });
});

test('resize e: only width changes', () => {
  near(resizeEl(box, 'e', { x: 130, y: 999 }), { x: 0, y: 0, w: 130, h: 50 });
});

test('resize w past the opposite edge: clamps to min size, right edge stays', () => {
  near(resizeEl(box, 'w', { x: 200, y: 0 }, { minSize: 10 }), { x: 90, y: 0, w: 10, h: 50 });
});

test('resize se with keepRatio: uses the larger scale on both axes', () => {
  near(resizeEl(box, 'se', { x: 200, y: 60 }, { keepRatio: true }), { x: 0, y: 0, w: 200, h: 100 });
});

test('resize e on a rotated element keeps the opposite edge fixed', () => {
  const rotated = { x: 0, y: 0, w: 100, h: 100, rotation: 90 };
  // Rotated 90°, the "east" edge points down on screen
  near(resizeEl(rotated, 'e', { x: 50, y: 150 }), { x: -25, y: 25, w: 150, h: 100 });
});

test('angleFromPointer: 0° when the pointer is straight above the center', () => {
  assert.equal(Math.round(angleFromPointer({ x: 0, y: 0 }, { x: 0, y: -10 })), 0);
  assert.equal(Math.round(angleFromPointer({ x: 0, y: 0 }, { x: 10, y: 0 })), 90);
  assert.equal(Math.round(angleFromPointer({ x: 0, y: 0 }, { x: -10, y: 0 })), 270);
});

test('angleFromPointer: snaps to 15° steps', () => {
  const p = rotatePoint({ x: 0, y: -10 }, 50);
  assert.equal(angleFromPointer({ x: 0, y: 0 }, p, 15), 45);
});

test('setHeightKeepTop: unrotated text grows downwards', () => {
  near(setHeightKeepTop({ x: 0, y: 0, w: 100, h: 50, rotation: 0 }, 80), { x: 0, y: 0, h: 80 });
});

test('setHeightKeepTop: rotated text keeps its top edge in place', () => {
  // rotated 90°, the "top" edge sits on the right side of the screen
  near(setHeightKeepTop({ x: 0, y: 0, w: 100, h: 50, rotation: 90 }, 75), { x: -12.5, y: -12.5, h: 75 });
});

import { arrowDelta } from '../src/geometry.js';

test('arrowDelta: 1px, 10px with Shift, null for other keys', () => {
  assert.deepEqual(arrowDelta('ArrowLeft', false), { dx: -1, dy: 0 });
  assert.deepEqual(arrowDelta('ArrowDown', true), { dx: 0, dy: 10 });
  assert.equal(arrowDelta('a', false), null);
});

import { sideHandles } from '../src/geometry.js';

test('sideHandles: which side handles stay visible (true) for the on-screen size', () => {
  assert.deepEqual(sideHandles(400, 30, 1), { ew: false, ns: true });
  assert.deepEqual(sideHandles(400, 40, 1), { ew: true, ns: true });
  assert.deepEqual(sideHandles(400, 100, 0.3), { ew: false, ns: true });
  assert.deepEqual(sideHandles(100, 400, 2), { ew: true, ns: true });
});
