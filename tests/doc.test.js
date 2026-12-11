import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDoc, fromDoc, assetIds, DOC_VERSION } from '../src/doc.js';

const page = { w: 1080, h: 1080 };
const img = { id: 'el2', type: 'image', x: 1, y: 2, w: 3, h: 4, rotation: 0, src: 'blob:http://x/abc', asset: 'a1' };
const sample = { id: 'el3', type: 'image', x: 0, y: 0, w: 10, h: 10, rotation: 5, src: 'assets/sun.svg' };
const text = { id: 'el4', type: 'text', x: 0, y: 0, w: 100, h: 50, rotation: 0, text: 'hola', fontSize: 40 };

test('toDoc: versioned, page size, uploaded images drop their dead blob: src', () => {
  const d = toDoc([img, sample, text], page);
  assert.equal(d.version, DOC_VERSION);
  assert.deepEqual(d.page, page);
  assert.equal(d.elements[0].src, undefined);
  assert.equal(d.elements[0].asset, 'a1');
  assert.equal(d.elements[1].src, 'assets/sun.svg');
  assert.equal(d.elements[2].text, 'hola');
});

test('toDoc: copies, never shares objects with the live state', () => {
  const d = toDoc([text], page);
  d.elements[0].text = 'otro';
  assert.equal(text.text, 'hola');
});

test('round trip keeps everything but runtime src', () => {
  const els = fromDoc(JSON.parse(JSON.stringify(toDoc([img, sample, text], page))));
  assert.deepEqual(els, [{ ...img, src: undefined }, sample, text].map((e) => JSON.parse(JSON.stringify(e))));
});

test('fromDoc: rejects missing, other versions and broken elements', () => {
  assert.equal(fromDoc(undefined), null);
  assert.equal(fromDoc({ version: 99, page, elements: [] }), null);
  const els = fromDoc({
    version: DOC_VERSION,
    page,
    elements: [text, { id: 'x', type: 'video', x: 0, y: 0, w: 1, h: 1, rotation: 0 }, { ...text, id: 'el9', w: 'NaN' }, null],
  });
  assert.deepEqual(els?.map((e) => e.id), ['el4']);
});

test('assetIds: only images with a stored blob', () => {
  assert.deepEqual([...assetIds([img, sample, text, { ...img, id: 'el7' }])], ['a1']);
});

import { forPaste } from '../src/doc.js';

test('forPaste: no ids, shifted 20px per paste, never locked, order kept', () => {
  const out = forPaste([{ ...text, locked: true }, img], 2);
  assert.equal('id' in out[0], false);
  assert.deepEqual(out.map((e) => [e.x, e.y]), [[40, 40], [41, 42]]);
  assert.equal(out[0].locked, false);
  assert.equal(out[1].asset, 'a1');
});

import { pageFromDoc, TEMPLATES, validPage } from '../src/doc.js';

test('pageFromDoc: saved size and name, or null when broken', () => {
  assert.deepEqual(pageFromDoc({ version: DOC_VERSION, page: { w: 1280, h: 720, name: 'Miniatura de YouTube' }, elements: [] }), { w: 1280, h: 720, name: 'Miniatura de YouTube' });
  assert.equal(pageFromDoc({ version: DOC_VERSION, page: { w: 'x', h: 720 }, elements: [] }), null);
  assert.equal(pageFromDoc(undefined), null);
});

test('validPage: custom sizes are rounded and kept in a sane range', () => {
  assert.deepEqual(validPage(1200.4, 630.6), { w: 1200, h: 631 });
  assert.equal(validPage(20, 500), null);
  assert.equal(validPage(500, 9000), null);
  assert.equal(validPage(NaN, 500), null);
});

test('TEMPLATES: every preset is a valid page with a name', () => {
  for (const t of TEMPLATES) {
    assert.ok(t.name && t.hint);
    assert.deepEqual(validPage(t.w, t.h), { w: t.w, h: t.h });
  }
});
