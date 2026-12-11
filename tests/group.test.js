import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normRect, intersects, groupScale, scaleAbout } from '../src/geometry.js';
import { unionAABB } from '../src/snapping.js';

test('normRect: any drag direction gives a positive box', () => {
  assert.deepEqual(normRect({ x: 50, y: 80 }, { x: 10, y: 20 }), { left: 10, top: 20, right: 50, bottom: 80 });
});

test('intersects: touching counts, apart does not', () => {
  const a = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(intersects(a, { left: 5, top: 5, right: 20, bottom: 20 }), true);
  assert.equal(intersects(a, { left: 10, top: 0, right: 20, bottom: 10 }), true);
  assert.equal(intersects(a, { left: 11, top: 0, right: 20, bottom: 10 }), false);
});

test('unionAABB: box around all, null when empty', () => {
  assert.deepEqual(
    unionAABB([{ left: 0, top: 5, right: 10, bottom: 10 }, { left: -5, top: 0, right: 8, bottom: 30 }]),
    { left: -5, top: 0, right: 10, bottom: 30 },
  );
  assert.equal(unionAABB([]), null);
});

test('groupScale: se corner dragged to double size, anchor = nw', () => {
  const g = { left: 100, top: 100, right: 300, bottom: 200 };
  const r = groupScale(g, 'se', { x: 500, y: 300 });
  assert.equal(r.s, 2);
  assert.deepEqual({ ax: r.ax, ay: r.ay }, { ax: 100, ay: 100 });
});

test('groupScale: nw corner, anchor = se, projection on the diagonal', () => {
  const g = { left: 100, top: 100, right: 300, bottom: 300 };
  // Pointer off the diagonal: only the diagonal component counts
  const r = groupScale(g, 'nw', { x: 200, y: 180 });
  assert.ok(Math.abs(r.s - 0.55) < 1e-9);
  assert.deepEqual({ ax: r.ax, ay: r.ay }, { ax: 300, ay: 300 });
});

test('groupScale: never collapses or flips', () => {
  const g = { left: 0, top: 0, right: 100, bottom: 100 };
  const r = groupScale(g, 'se', { x: -500, y: -500 }, 10);
  assert.ok(r.s > 0);
  assert.ok(100 * r.s >= 10 - 1e-9);
});

test('scaleAbout: center moves away from anchor, size scales, rotation kept', () => {
  const el = { x: 100, y: 100, w: 100, h: 50, rotation: 30 };
  assert.deepEqual(scaleAbout(el, 0, 0, 2), { x: 200, y: 200, w: 200, h: 100 });
});

test('scaleAbout: text font and rect radius scale too', () => {
  assert.equal(scaleAbout({ type: 'text', x: 0, y: 0, w: 10, h: 10, rotation: 0, fontSize: 40 }, 0, 0, 1.5).fontSize, 60);
  assert.equal(scaleAbout({ type: 'rect', x: 0, y: 0, w: 10, h: 10, rotation: 0, radius: 8 }, 0, 0, 0.5).radius, 4);
});
