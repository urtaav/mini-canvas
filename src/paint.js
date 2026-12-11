// @ts-check
// Pure helpers for drawing the design on a canvas exactly like the DOM shows it.

/**
 * Where to draw the WHOLE image so that, clipped to the box, it looks like
 * `object-fit: cover`. Whole image + clip instead of a source rectangle:
 * Chrome maps drawImage source rects wrongly for SVGs.
 * @param {number} nw natural image width
 * @param {number} nh natural image height
 * @param {number} w box width
 * @param {number} h box height
 */
export function coverRect(nw, nh, w, h) {
  const scale = Math.max(w / nw, h / nh);
  const dw = nw * scale;
  const dh = nh * scale;
  return { dx: (w - dw) / 2, dy: (h - dh) / 2, dw, dh };
}

/**
 * Lines as the browser wrapped them. Each glyph comes with the top of its
 * on-screen box: when the top jumps, the browser started a new line.
 * Copying the DOM's wraps (instead of re-wrapping with measureText) is what
 * keeps the export identical to the editor.
 * @param {{ ch: string, top: number }[]} chars
 * @param {number} [jump] how much the top must grow to count as a new line
 * @returns {string[]}
 */
export function splitLines(chars, jump = 1) {
  /** @type {string[]} */
  const lines = [];
  let cur = '';
  let top = /** @type {number | null} */ (null);
  for (const { ch, top: t } of chars) {
    if (ch === '\n') {
      lines.push(cur);
      cur = '';
      top = null;
      continue;
    }
    if (top !== null && t > top + jump && cur !== '') {
      lines.push(cur);
      cur = '';
    }
    if (top === null || t > top + jump) top = t;
    cur += ch;
  }
  lines.push(cur);
  // pre-wrap: spaces at a wrap point hang past the edge and don't count for alignment
  return lines.map((l) => l.replace(/ +$/, ''));
}

/**
 * @param {string} align
 * @param {number} boxW
 * @param {number} lineW
 */
export function lineX(align, boxW, lineW) {
  if (align === 'center') return (boxW - lineW) / 2;
  if (align === 'right') return boxW - lineW;
  return 0;
}

/**
 * Alphabetic baseline of line `i` the way CSS places it: the extra
 * line-height is split evenly above and below the font's box.
 * @param {number} i line index
 * @param {number} lineHeight px
 * @param {number} ascent font box ascent
 * @param {number} descent font box descent
 */
export function baselineY(i, lineHeight, ascent, descent) {
  return i * lineHeight + (lineHeight - (ascent + descent)) / 2 + ascent;
}
