import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, polygonPath, starPath, findShapes, shapeDef } from '../src/shapes.js';
import { fromDoc } from '../src/doc.js';
import { scaleAbout } from '../src/geometry.js';
import { pickStyle, styleFor } from '../src/props.js';

/** All numbers in a path string */
const nums = (d) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

test('polygonPath: n corners inside the 100 box, closed', () => {
  const d = polygonPath(6);
  assert.equal((d.match(/[ML]/g) ?? []).length, 6);
  assert.ok(d.endsWith('Z'));
  for (const v of nums(d)) assert.ok(v >= 0 && v <= 100, `fuera de la caja: ${v}`);
});

test('starPath: 2 points per arm, first one at the top center', () => {
  const d = starPath(5, 0.45);
  assert.equal((d.match(/[ML]/g) ?? []).length, 10);
  assert.ok(d.startsWith('M50 0 '), d.slice(0, 12));
});

test('every shape has a name, a path, a viewBox and a draw mode', () => {
  assert.ok(Object.keys(SHAPES).length >= 30);
  for (const [key, s] of Object.entries(SHAPES)) {
    assert.ok(s.name && s.d && s.vb > 0, key);
    assert.ok(['fill', 'stroke'].includes(s.mode), key);
    assert.ok(['shape', 'line', 'icon'].includes(s.group), key);
  }
});

test('findShapes: search ignores accents and case, also by keyword', () => {
  assert.ok(findShapes('corazon').some((s) => s.key === 'heart'));
  assert.ok(findShapes('ESTRELLA').some((s) => s.key === 'star5'));
  assert.ok(findShapes('flecha').length >= 3);
  assert.equal(findShapes('').length, Object.keys(SHAPES).length);
  assert.equal(findShapes('zzzz').length, 0);
});

test('shapeDef: unknown key -> undefined', () => {
  assert.equal(shapeDef('nope'), undefined);
  assert.equal(shapeDef('heart')?.name, 'Corazón');
});

test('fromDoc keeps known shapes and drops unknown ones', () => {
  const base = { type: 'shape', x: 0, y: 0, w: 10, h: 10, rotation: 0 };
  const els = fromDoc({ version: 1, page: { w: 100, h: 100 }, elements: [{ ...base, id: 'a', shape: 'heart' }, { ...base, id: 'b', shape: '<script>' }] });
  assert.deepEqual(els?.map((e) => e.id), ['a']);
});

test('group scale: stroke width and image corners grow with the group', () => {
  const p = scaleAbout({ type: 'shape', x: 0, y: 0, w: 100, h: 100, rotation: 0, strokeWidth: 4 }, 0, 0, 2);
  assert.equal(p.strokeWidth, 8);
  const q = scaleAbout({ type: 'image', x: 0, y: 0, w: 100, h: 100, rotation: 0, radius: 10 }, 0, 0, 3);
  assert.equal(q.radius, 30);
});

test('copy style: rect color goes to a shape, shape outline goes to a shape', () => {
  assert.deepEqual(styleFor(pickStyle({ type: 'rect', w: 10, h: 10, fill: '#123456' }), { type: 'shape', w: 5, h: 5 }), { opacity: 1, fill: '#123456' });
  const from = { type: 'shape', w: 10, h: 10, fill: '#ff0000', stroke: '#000000', strokeWidth: 6 };
  assert.deepEqual(styleFor(pickStyle(from), { type: 'shape', w: 1, h: 1 }), { opacity: 1, fill: '#ff0000', stroke: '#000000', strokeWidth: 6 });
});

test('scalePath: stretches every command to the box (H/V one axis, A radii per axis)', async () => {
  const { scalePath } = await import('../src/shapes.js');
  assert.equal(scalePath('M0 50 H100 V0 Z', 4, 0.5), 'M0 25 H400 V0 Z');
  assert.equal(scalePath('M50 0 A50 50 0 1 1 49.99 0 Z', 2, 1), 'M100 0 A100 50 0 1 1 99.98 0 Z');
  assert.equal(scalePath('M0 0 C10 20 30 40 50 60 Q1 2 3 4', 2, 3), 'M0 0 C20 60 60 120 100 180 Q2 6 6 12');
});

test('every catalog path uses only absolute commands scalePath understands', () => {
  for (const [key, s] of Object.entries(SHAPES)) assert.ok(/^[MLHVCQAZ0-9.\s-]+$/.test(s.d), key);
});
