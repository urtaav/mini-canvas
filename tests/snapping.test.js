import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAABB, nearest, collectTargets, snapBox } from '../src/snapping.js';

const PAGE = { w: 1000, h: 1000 };

test('nearest: binary search returns the closest value', () => {
  const xs = [0, 100, 250, 500, 1000];
  assert.equal(nearest(xs, 240), 250);
  assert.equal(nearest(xs, 130), 100);
  assert.equal(nearest(xs, -50), 0);
  assert.equal(nearest(xs, 5000), 1000);
  assert.equal(nearest([], 10), undefined);
});

test('getAABB: rotated element uses the box around its corners', () => {
  const a = getAABB({ x: 0, y: 0, w: 100, h: 100, rotation: 45 });
  const half = Math.SQRT2 * 50;
  assert.ok(Math.abs(a.left - (50 - half)) < 1e-6);
  assert.ok(Math.abs(a.right - (50 + half)) < 1e-6);
});

test('collectTargets: edges + centers of others and of the page, sorted, unique', () => {
  const t = collectTargets([{ x: 100, y: 200, w: 100, h: 50, rotation: 0 }], PAGE);
  assert.deepEqual(t.xs, [0, 100, 150, 200, 500, 1000]);
  assert.deepEqual(t.ys, [0, 200, 225, 250, 500, 1000]);
});

test('snapBox: left edge snaps to a nearby line', () => {
  const t = { xs: [100], ys: [] };
  const r = snapBox({ left: 104, top: 0, right: 154, bottom: 50 }, t, 6);
  assert.equal(r.dx, -4);
  assert.deepEqual(r.guidesX, [100]);
});

test('snapBox: center line snaps too (page center)', () => {
  const t = { xs: [0, 500, 1000], ys: [] };
  const r = snapBox({ left: 447, top: 0, right: 547, bottom: 50 }, t, 6); // center 497
  assert.equal(r.dx, 3);
  assert.deepEqual(r.guidesX, [500]);
});

test('snapBox: picks the closest of left/center/right', () => {
  const t = { xs: [100, 205], ys: [] };
  // left 103 is 3 away from 100; right 203 is 2 away from 205 -> right wins
  const r = snapBox({ left: 103, top: 0, right: 203, bottom: 50 }, t, 6);
  assert.equal(r.dx, 2);
  assert.deepEqual(r.guidesX, [205]);
});

test('snapBox: nothing within threshold -> no snap, no guides', () => {
  const r = snapBox({ left: 120, top: 120, right: 170, bottom: 170 }, { xs: [100], ys: [100] }, 6);
  assert.deepEqual(r, { dx: 0, dy: 0, guidesX: [], guidesY: [] });
});

test('snapBox: both axes independently', () => {
  const r = snapBox({ left: 98, top: 305, right: 148, bottom: 355 }, { xs: [100], ys: [300] }, 6);
  assert.equal(r.dx, 2);
  assert.equal(r.dy, -5);
  assert.deepEqual(r.guidesY, [300]);
});
