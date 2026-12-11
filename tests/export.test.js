import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverRect, splitLines, lineX, baselineY } from '../src/paint.js';
import { buildPdf } from '../src/pdf.js';

test('coverRect: wide image in a square box overflows left/right, centered', () => {
  assert.deepEqual(coverRect(200, 100, 50, 50), { dx: -25, dy: 0, dw: 100, dh: 50 });
});

test('coverRect: tall image in a wide box overflows top/bottom', () => {
  assert.deepEqual(coverRect(100, 400, 100, 50), { dx: 0, dy: -175, dw: 100, dh: 400 });
});

test('splitLines: a new line starts when the glyph top jumps or on \\n', () => {
  const chars = [
    { ch: 'H', top: 0 }, { ch: 'o', top: 0 }, { ch: ' ', top: 0 },
    { ch: 'l', top: 58 }, { ch: 'a', top: 58 },
    { ch: '\n', top: 999 },
    { ch: 'x', top: 116 },
  ];
  assert.deepEqual(splitLines(chars), ['Ho', 'la', 'x']);
});

test('splitLines: empty lines from consecutive \\n are kept', () => {
  assert.deepEqual(splitLines([{ ch: 'a', top: 0 }, { ch: '\n', top: 0 }, { ch: '\n', top: 0 }, { ch: 'b', top: 116 }]), ['a', '', 'b']);
});

test('splitLines: sub-line jitter (italic, mixed glyphs) is not a new line', () => {
  const chars = [{ ch: 'a', top: 10 }, { ch: 'b', top: 13 }, { ch: 'c', top: 60 }];
  assert.deepEqual(splitLines(chars, 25), ['ab', 'c']);
});

test('lineX: left, center, right', () => {
  assert.equal(lineX('left', 300, 100), 0);
  assert.equal(lineX('center', 300, 100), 100);
  assert.equal(lineX('right', 300, 100), 200);
});

test('baselineY: CSS half-leading around the font box', () => {
  // line-height 120, ascent 80, descent 20 -> half-leading 10 -> baseline 90
  assert.equal(baselineY(0, 120, 80, 20), 90);
  assert.equal(baselineY(2, 120, 80, 20), 330);
});

/** Bytes -> latin1 string, so offsets in the string = offsets in the file */
const latin1 = (u8) => Array.from(u8, (b) => String.fromCharCode(b)).join('');

test('buildPdf: header, image stream intact, xref offsets point at each object', () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildPdf(jpeg, { imgW: 2160, imgH: 2160, pageW: 810, pageH: 810 });
  const s = latin1(pdf);
  assert.ok(s.startsWith('%PDF-1.4'));
  assert.ok(s.trimEnd().endsWith('%%EOF'));
  assert.ok(s.includes('/MediaBox [0 0 810 810]'));
  assert.ok(s.includes('/Width 2160 /Height 2160'));
  assert.ok(s.includes(`/Length ${jpeg.length}`));
  assert.ok(s.includes(latin1(jpeg)));

  const startxref = Number(/startxref\n(\d+)/.exec(s)[1]);
  assert.ok(s.startsWith('xref', startxref));
  const entries = s.slice(startxref).split('\n').slice(3, 8); // skip 'xref', '0 6', free entry
  entries.forEach((line, i) => {
    assert.equal(line.length + 1, 20, 'each xref entry is 20 bytes');
    const off = Number(line.slice(0, 10));
    assert.ok(s.startsWith(`${i + 1} 0 obj`, off), `object ${i + 1} at ${off}`);
  });
});
