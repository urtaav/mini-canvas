import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { add, clearAll, duplicate, getElements, remove, reorder, restore, subscribe } from '../src/state.js';

const ids = () => getElements().map((e) => e.text);
const base = { type: 'text', x: 0, y: 0, w: 10, h: 10, rotation: 0 };

/** @type {Record<string, string>} */
let byName;
beforeEach(() => {
  clearAll();
  byName = {};
  for (const name of ['a', 'b', 'c', 'd']) byName[name] = add({ ...base, text: name }).id;
});

test('reorder front/back', () => {
  reorder(byName.b, 'front');
  assert.deepEqual(ids(), ['a', 'c', 'd', 'b']);
  reorder(byName.d, 'back');
  assert.deepEqual(ids(), ['d', 'a', 'c', 'b']);
});

test('the page color is not an element: back really is the bottom, locked or not', () => {
  restore({ ...base, id: 'lk', text: 'lk', locked: true }, 0);
  reorder(byName.c, 'back');
  assert.deepEqual(ids(), ['c', 'lk', 'a', 'b', 'd']);
  reorder(byName.c, 'backward');
  assert.deepEqual(ids(), ['c', 'lk', 'a', 'b', 'd']);
});

test('forward/backward move one step and stop at the ends', () => {
  reorder(byName.b, 'forward');
  assert.deepEqual(ids(), ['a', 'c', 'b', 'd']);
  reorder(byName.d, 'forward');
  assert.deepEqual(ids(), ['a', 'c', 'b', 'd']);
  reorder(byName.c, 'backward');
  assert.deepEqual(ids(), ['c', 'a', 'b', 'd']);
});

test('remove drops the element and notifies with kind "remove"', () => {
  const events = [];
  const off = subscribe((id, kind) => events.push([id, kind]));
  remove(byName.c);
  off();
  assert.deepEqual(ids(), ['a', 'b', 'd']);
  assert.deepEqual(events, [[byName.c, 'remove']]);
});

test('duplicate goes right above the original, offset, with a new id', () => {
  const copy = duplicate(byName.b);
  assert.ok(copy);
  assert.notEqual(copy.id, byName.b);
  assert.deepEqual(ids(), ['a', 'b', 'b', 'c', 'd']);
  assert.equal(copy.x, 20);
  assert.equal(copy.y, 20);
});

test('restore with a loaded id: later adds never reuse it', () => {
  restore({ ...base, id: 'el500', text: 'cargado' }, getElements().length);
  const next = add({ ...base, text: 'nuevo' });
  assert.equal(next.id, 'el501');
});
