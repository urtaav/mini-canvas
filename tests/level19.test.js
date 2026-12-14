import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverRect, placeImage, panCrop, cropForFrame, NO_CROP } from '../src/paint.js';
import { fromDoc } from '../src/doc.js';

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);

test('placeImage without crop is the old cover', () => {
  const a = placeImage(400, 200, 100, 100);
  const b = coverRect(400, 200, 100, 100);
  for (const k of ['dx', 'dy', 'dw', 'dh']) near(a[k], b[k], k);
  assert.deepEqual(a.crop, NO_CROP);
});

test('zoom 2 doubles the drawn image around the chosen center', () => {
  const p = placeImage(100, 100, 100, 100, { cx: 0.5, cy: 0.5, zoom: 2 });
  assert.deepEqual([p.dx, p.dy, p.dw, p.dh], [-50, -50, 200, 200]);
});

test('the center is clamped so the box never shows an empty edge', () => {
  const p = placeImage(100, 100, 100, 100, { cx: 0, cy: 1, zoom: 2 });
  assert.equal(p.dx, 0); // left edge of the image at the box's left edge
  assert.equal(p.dy, -100); // bottom edge at the box's bottom
  assert.deepEqual(p.crop, { cx: 0.25, cy: 0.75, zoom: 2 });
  assert.equal(placeImage(10, 10, 10, 10, { cx: 0.5, cy: 0.5, zoom: 0.2 }).crop.zoom, 1);
});

test('panCrop: dragging the picture right shows more of its left side', () => {
  const c = panCrop(100, 100, 100, 100, { cx: 0.5, cy: 0.5, zoom: 2 }, 20, 0);
  near(c.cx, 0.4, 'cx');
  near(c.cy, 0.5, 'cy');
});

test('cropForFrame: a smaller frame on a fixed picture = zoom + new center', () => {
  // picture 200x200 drawn at 0,0; frame is its top-left quarter
  const r = cropForFrame(100, 100, { x: 0, y: 0, w: 200, h: 200 }, { x: 0, y: 0, w: 100, h: 100 });
  assert.deepEqual(r.frame, { x: 0, y: 0, w: 100, h: 100 });
  near(r.crop.zoom, 2, 'zoom');
  near(r.crop.cx, 0.25, 'cx');
  near(r.crop.cy, 0.25, 'cy');
});

test('cropForFrame: the frame cannot leave the picture', () => {
  const r = cropForFrame(100, 100, { x: 0, y: 0, w: 100, h: 100 }, { x: -50, y: 20, w: 120, h: 200 });
  assert.deepEqual(r.frame, { x: 0, y: 20, w: 70, h: 80 });
});

test('fromDoc drops a broken crop but keeps the image', () => {
  const base = { type: 'image', x: 0, y: 0, w: 10, h: 10, rotation: 0, src: 'a.svg' };
  const els = fromDoc({ version: 1, page: { w: 100, h: 100 }, elements: [
    { ...base, id: 'a', crop: { cx: 0.3, cy: 0.6, zoom: 1.5 } },
    { ...base, id: 'b', crop: { cx: 'x', cy: null, zoom: 1e9 } },
  ] });
  assert.deepEqual(els?.[0].crop, { cx: 0.3, cy: 0.6, zoom: 1.5 });
  assert.equal(els?.[1].crop, undefined);
});
