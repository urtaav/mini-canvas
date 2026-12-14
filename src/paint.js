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
  const { dx, dy, dw, dh } = placeImage(nw, nh, w, h);
  return { dx, dy, dw, dh };
}

/**
 * How a picture fills its box. Never stretched: at zoom 1 it covers the box
 * (like object-fit: cover); zoom > 1 enlarges it. (cx, cy) is the point of the
 * picture, as a share of its size, that sits at the center of the box.
 * @typedef {{ cx: number, cy: number, zoom: number }} Crop
 */

/** @type {Crop} */
export const NO_CROP = Object.freeze({ cx: 0.5, cy: 0.5, zoom: 1 });

/** @param {number} v @param {number} lo @param {number} hi */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Where to draw the picture inside a w x h box (box coords), plus the crop
 * after clamping: the center is pushed back if the box would show an empty edge.
 * @param {number} nw natural width
 * @param {number} nh natural height
 * @param {number} w
 * @param {number} h
 * @param {Crop} [crop]
 */
export function placeImage(nw, nh, w, h, crop = NO_CROP) {
  const zoom = Math.max(1, crop.zoom || 1);
  const s = Math.max(w / nw, h / nh) * zoom;
  const dw = nw * s;
  const dh = nh * s;
  // Half of the visible part, as a share of the picture
  const hx = w / dw / 2;
  const hy = h / dh / 2;
  const cx = clamp(crop.cx, hx, 1 - hx);
  const cy = clamp(crop.cy, hy, 1 - hy);
  return { dx: w / 2 - cx * dw, dy: h / 2 - cy * dh, dw, dh, crop: { cx, cy, zoom } };
}

/**
 * Drag the picture by (mx, my) box px inside its frame.
 * @param {number} nw @param {number} nh @param {number} w @param {number} h
 * @param {Crop} crop
 * @param {number} mx
 * @param {number} my
 */
export function panCrop(nw, nh, w, h, crop, mx, my) {
  const p = placeImage(nw, nh, w, h, crop);
  return placeImage(nw, nh, w, h, { ...p.crop, cx: p.crop.cx - mx / p.dw, cy: p.crop.cy - my / p.dh }).crop;
}

/**
 * Crop mode: the picture stays put on the page and the frame moves. Given
 * where the picture is drawn and the new frame (same coords), return the
 * frame kept inside the picture and the crop that draws the picture there.
 * @param {number} nw @param {number} nh
 * @param {{ x: number, y: number, w: number, h: number }} img
 * @param {{ x: number, y: number, w: number, h: number }} frame
 */
export function cropForFrame(nw, nh, img, frame) {
  const x = Math.max(frame.x, img.x);
  const y = Math.max(frame.y, img.y);
  const f = { x, y, w: Math.min(frame.x + frame.w, img.x + img.w) - x, h: Math.min(frame.y + frame.h, img.y + img.h) - y };
  const zoom = img.w / nw / Math.max(f.w / nw, f.h / nh);
  return { frame: f, crop: { cx: (f.x + f.w / 2 - img.x) / img.w, cy: (f.y + f.h / 2 - img.y) / img.h, zoom } };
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

/**
 * How a shape is painted, the same for the DOM (SVG) and the canvas export.
 * Line and icon shapes are strokes in the element's color; filled shapes can
 * add an outline. Thickness is in page px whatever the size of the box.
 * @param {{ mode: 'fill' | 'stroke', dash?: boolean }} def
 * @param {{ fill?: string, stroke?: string, strokeWidth?: number }} el
 */
export function shapePaint(def, el) {
  const color = el.fill ?? '#6b4eff';
  if (def.mode === 'stroke') {
    const width = el.strokeWidth ?? 6;
    return { fill: null, stroke: color, width, dash: def.dash ? [width * 3, width * 2] : null };
  }
  const width = el.stroke ? el.strokeWidth ?? 0 : 0;
  return { fill: color, stroke: width > 0 ? el.stroke ?? null : null, width, dash: null };
}
