import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commonValue, nextFontSize } from '../src/props.js';

test('commonValue: same value in all -> that value', () => {
  assert.equal(commonValue([{ color: '#111' }, { color: '#111' }], 'color', '#000'), '#111');
});

test('commonValue: different values -> null (mixed)', () => {
  assert.equal(commonValue([{ fontSize: 20 }, { fontSize: 30 }], 'fontSize', 48), null);
});

test('commonValue: missing values use the fallback', () => {
  assert.equal(commonValue([{}, { opacity: 1 }], 'opacity', 1), 1);
  assert.equal(commonValue([], 'opacity', 1), null);
});

test('nextFontSize: steps through common sizes like Canva', () => {
  assert.equal(nextFontSize(48, 1), 56);
  assert.equal(nextFontSize(48, -1), 42);
  assert.equal(nextFontSize(50, 1), 56); // between steps -> next one up
  assert.equal(nextFontSize(50, -1), 48);
  assert.equal(nextFontSize(8, -1), 8); // floor
  assert.equal(nextFontSize(400, 1), 400); // ceiling
});
