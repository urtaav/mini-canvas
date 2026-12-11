import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitView, screenToPage, zoomAt } from '../src/geometry.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('screenToPage undoes translate + scale', () => {
  const p = screenToPage({ scale: 0.5, x: 100, y: 50 }, { x: 150, y: 100 });
  close(p.x, 100);
  close(p.y, 100);
});

test('zoomAt keeps the point under the cursor fixed', () => {
  const view = { scale: 0.5, x: 100, y: 50 };
  const cursor = { x: 300, y: 250 };
  const before = screenToPage(view, cursor);
  const next = zoomAt(view, 2, cursor);
  close(next.scale, 1);
  const after = screenToPage(next, cursor);
  close(after.x, before.x);
  close(after.y, before.y);
});

test('zoomAt clamps between min and max', () => {
  const view = { scale: 1, x: 0, y: 0 };
  close(zoomAt(view, 100, { x: 0, y: 0 }).scale, 5);
  close(zoomAt(view, 0.0001, { x: 0, y: 0 }).scale, 0.1);
});

test('fitView centers the page with padding', () => {
  const v = fitView({ w: 1000, h: 600 }, { w: 1080, h: 1080 }, 40);
  close(v.scale, 520 / 1080);
  close(v.x, (1000 - 520) / 2);
  close(v.y, 40);
});

test('fitView: tall page (story 1080x1920) is limited by height', () => {
  const v = fitView({ w: 1000, h: 1000 }, { w: 1080, h: 1920 }, 40);
  close(v.scale, 920 / 1920);
  close(v.y, 40);
  close(v.x, (1000 - 1080 * v.scale) / 2);
});

test('fitView: wide page (YouTube 1280x720) is limited by width', () => {
  const v = fitView({ w: 1000, h: 1000 }, { w: 1280, h: 720 }, 40);
  close(v.scale, 920 / 1280);
  close(v.x, 40);
});
