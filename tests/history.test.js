import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { add, clearAll, getById, getElements, remove, reorder, update } from '../src/state.js';
import { canRedo, canUndo, clearHistory, redo, transaction, undo } from '../src/history.js';

const names = () => getElements().map((e) => e.text);
const base = { type: 'text', x: 0, y: 0, w: 10, h: 10, rotation: 0 };

beforeEach(() => {
  clearAll();
  clearHistory();
});

test('add -> undo removes it -> redo brings back the same id', () => {
  const a = add({ ...base, text: 'a' });
  assert.ok(canUndo());
  undo();
  assert.deepEqual(names(), []);
  assert.ok(canRedo());
  redo();
  assert.deepEqual(names(), ['a']);
  assert.equal(getElements()[0].id, a.id);
});

test('update -> undo restores only the changed fields', () => {
  const a = add({ ...base, text: 'a' });
  clearHistory();
  update(a.id, { x: 50, rotation: 30 });
  undo();
  assert.equal(getById(a.id)?.x, 0);
  assert.equal(getById(a.id)?.rotation, 0);
  redo();
  assert.equal(getById(a.id)?.x, 50);
});

test('remove -> undo puts it back at its old index', () => {
  add({ ...base, text: 'a' });
  const b = add({ ...base, text: 'b' });
  add({ ...base, text: 'c' });
  remove(b.id);
  undo();
  assert.deepEqual(names(), ['a', 'b', 'c']);
});

test('reorder -> undo restores the order', () => {
  const a = add({ ...base, text: 'a' });
  add({ ...base, text: 'b' });
  add({ ...base, text: 'c' });
  reorder(a.id, 'front');
  assert.deepEqual(names(), ['b', 'c', 'a']);
  undo();
  assert.deepEqual(names(), ['a', 'b', 'c']);
});

test('transaction = one undo step; consecutive updates of one element are merged', () => {
  const a = add({ ...base, text: 'a' });
  const b = add({ ...base, text: 'b' });
  clearHistory();
  transaction(() => {
    for (let i = 1; i <= 60; i++) update(a.id, { x: i }); // like a naive drag
    update(b.id, { y: 5 });
  });
  assert.equal(getById(a.id)?.x, 60);
  undo();
  assert.equal(getById(a.id)?.x, 0);
  assert.equal(getById(b.id)?.y, 0);
  assert.equal(canUndo(), false);
});

test('a new action after undo clears redo', () => {
  const a = add({ ...base, text: 'a' });
  update(a.id, { x: 1 });
  undo();
  assert.ok(canRedo());
  update(a.id, { x: 2 });
  assert.equal(canRedo(), false);
});

test('undo/redo themselves are not recorded', () => {
  add({ ...base, text: 'a' });
  undo();
  redo();
  undo();
  assert.deepEqual(names(), []);
  assert.equal(canUndo(), false);
});
