// @ts-check
// Pure math, no DOM: easy to test with `node --test`.

/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ x: number, y: number, w: number, h: number, rotation: number }} Box
 * @typedef {'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'} Handle
 */

const DEG = Math.PI / 180;

/**
 * Rotate around the origin. Positive = clockwise on screen, same as CSS rotate().
 * @param {Point} p
 * @param {number} deg
 * @returns {Point}
 */
export function rotatePoint(p, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** @param {Box} b */
export function getCenter(b) {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/**
 * Corners in page coords, in order nw, ne, se, sw.
 * @param {Box} b
 * @returns {Point[]}
 */
export function getCorners(b) {
  const c = getCenter(b);
  const hw = b.w / 2;
  const hh = b.h / 2;
  return [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ].map((p) => {
    const r = rotatePoint(p, b.rotation);
    return { x: c.x + r.x, y: c.y + r.y };
  });
}

/**
 * Handle direction from the center, in the element's own (unrotated) axes.
 * e.g. 'se' = (+1, +1), 'n' = (0, -1)
 * @param {Handle} handle
 */
export function handleDir(handle) {
  return {
    x: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0,
    y: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0,
  };
}

/**
 * Resize by dragging a handle. The point opposite the handle stays fixed.
 * Works for rotated elements by doing the math in the element's local axes:
 *  1. find the anchor (opposite corner/edge) in page coords
 *  2. un-rotate the pointer around the anchor -> local vector
 *  3. new size = that vector along the handle's axes
 *  4. rebuild the center from the anchor and convert back to x/y
 * @param {Box} b
 * @param {Handle} handle
 * @param {Point} pointer page coords
 * @param {{ keepRatio?: boolean, minSize?: number }} [opts]
 * @returns {{ x: number, y: number, w: number, h: number }}
 */
export function resizeEl(b, handle, pointer, { keepRatio = false, minSize = 10 } = {}) {
  const d = handleDir(handle);
  const center = getCenter(b);
  const anchorOffset = rotatePoint({ x: (-d.x * b.w) / 2, y: (-d.y * b.h) / 2 }, b.rotation);
  const anchor = { x: center.x + anchorOffset.x, y: center.y + anchorOffset.y };

  const local = rotatePoint({ x: pointer.x - anchor.x, y: pointer.y - anchor.y }, -b.rotation);

  let w = d.x ? Math.max(minSize, d.x * local.x) : b.w;
  let h = d.y ? Math.max(minSize, d.y * local.y) : b.h;

  if (keepRatio && d.x && d.y) {
    const scale = Math.max(w / b.w, h / b.h);
    w = b.w * scale;
    h = b.h * scale;
  }

  const toCenter = rotatePoint({ x: (d.x * w) / 2, y: (d.y * h) / 2 }, b.rotation);
  const nc = { x: anchor.x + toCenter.x, y: anchor.y + toCenter.y };
  return { x: nc.x - w / 2, y: nc.y - h / 2, w, h };
}

/**
 * Change height keeping the top edge where it is on screen, even when
 * rotated. Text boxes grow this way while you type.
 * @param {Box} b
 * @param {number} h
 */
export function setHeightKeepTop(b, h) {
  const c = getCenter(b);
  const up = rotatePoint({ x: 0, y: -b.h / 2 }, b.rotation);
  const down = rotatePoint({ x: 0, y: h / 2 }, b.rotation);
  const nc = { x: c.x + up.x + down.x, y: c.y + up.y + down.y };
  return { x: nc.x - b.w / 2, y: nc.y - h / 2, h };
}

/**
 * Rotation for a handle placed above the element: 0° when the pointer is
 * straight above the center, growing clockwise. Result in [0, 360).
 * @param {Point} center
 * @param {Point} pointer
 * @param {number} [snapStep] e.g. 15 to snap while Shift is held
 */
export function angleFromPointer(center, pointer, snapStep) {
  let deg = Math.atan2(pointer.y - center.y, pointer.x - center.x) / DEG + 90;
  if (snapStep) deg = Math.round(deg / snapStep) * snapStep;
  return ((deg % 360) + 360) % 360;
}

/**
 * Camera over the workspace: page drawn at translate(x, y) scale(scale).
 * @typedef {{ scale: number, x: number, y: number }} View
 */

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 5;

/**
 * Screen point (relative to the workspace) -> page coords.
 * @param {View} v
 * @param {Point} p
 */
export function screenToPage(v, p) {
  return { x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale };
}

/**
 * Zoom by `factor` keeping the page point under `cursor` where it is:
 * the cursor stays over the same spot of the design.
 * @param {View} v
 * @param {number} factor
 * @param {Point} cursor workspace coords
 * @returns {View}
 */
export function zoomAt(v, factor, cursor) {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.scale * factor));
  const k = scale / v.scale;
  return { scale, x: cursor.x - (cursor.x - v.x) * k, y: cursor.y - (cursor.y - v.y) * k };
}

/**
 * Whole page visible and centered. Pages can be any rectangle (story, thumbnail...).
 * @param {{ w: number, h: number }} area workspace size
 * @param {{ w: number, h: number }} page
 * @param {number} pad
 * @returns {View}
 */
export function fitView(area, page, pad) {
  const scale = Math.max(MIN_ZOOM, Math.min((area.w - pad * 2) / page.w, (area.h - pad * 2) / page.h));
  return { scale, x: (area.w - page.w * scale) / 2, y: (area.h - page.h * scale) / 2 };
}

/**
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Rect
 */

/**
 * Box between two drag points, whatever the direction.
 * @param {Point} a
 * @param {Point} b
 * @returns {Rect}
 */
export function normRect(a, b) {
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) };
}

/**
 * @param {Rect} a
 * @param {Rect} b
 */
export function intersects(a, b) {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

/**
 * Uniform group scale from a corner handle. Anchor = opposite corner.
 * Pointer is projected on the box diagonal, so the ratio never breaks.
 * @param {Rect} g group box
 * @param {Handle} handle corner handle
 * @param {Point} pointer page coords
 * @param {number} [minSize] smallest side allowed
 */
export function groupScale(g, handle, pointer, minSize = 10) {
  const east = handle.includes('e');
  const south = handle.includes('s');
  const ax = east ? g.left : g.right;
  const ay = south ? g.top : g.bottom;
  const dx = (east ? g.right : g.left) - ax;
  const dy = (south ? g.bottom : g.top) - ay;
  const len2 = dx * dx + dy * dy || 1;
  const s = ((pointer.x - ax) * dx + (pointer.y - ay) * dy) / len2;
  const minS = minSize / Math.max(1e-9, Math.min(g.right - g.left, g.bottom - g.top));
  return { s: Math.max(s, minS), ax, ay };
}

/**
 * Scale one element around (ax, ay). Rotation stays; the center moves.
 * @param {Box & { type?: string, fontSize?: number, radius?: number, strokeWidth?: number }} el
 * @param {number} ax
 * @param {number} ay
 * @param {number} s
 * @returns {{ x: number, y: number, w: number, h: number, fontSize?: number, radius?: number }}
 */
export function scaleAbout(el, ax, ay, s) {
  const cx = ax + (el.x + el.w / 2 - ax) * s;
  const cy = ay + (el.y + el.h / 2 - ay) * s;
  const w = el.w * s;
  const h = el.h * s;
  /** @type {ReturnType<typeof scaleAbout>} */
  const patch = { x: cx - w / 2, y: cy - h / 2, w, h };
  if (el.type === 'text' && el.fontSize) patch.fontSize = el.fontSize * s;
  if ((el.type === 'rect' || el.type === 'image') && el.radius) patch.radius = el.radius * s;
  if (el.type === 'shape' && el.strokeWidth) patch.strokeWidth = el.strokeWidth * s;
  return patch;
}

/** @type {Record<string, [number, number]>} */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * Keyboard nudge like Canva: 1 px, 10 px with Shift (page px, any zoom).
 * @param {string} key
 * @param {boolean} shift
 * @returns {{ dx: number, dy: number } | null}
 */
export function arrowDelta(key, shift) {
  const dir = ARROWS[key];
  if (!dir) return null;
  const step = shift ? 10 : 1;
  return { dx: dir[0] * step, dy: dir[1] * step };
}

/** Below this many screen px a side pill (22px) collides with the corners (13px) */
const SIDE_HANDLE_MIN = 36;

/**
 * Side handles visible for a box of w x h page px at a zoom `scale`.
 * e/w pills sit on the vertical sides (need height), n/s on the horizontal ones.
 * @param {number} w
 * @param {number} h
 * @param {number} scale
 */
export function sideHandles(w, h, scale) {
  return { ew: h * scale >= SIDE_HANDLE_MIN, ns: w * scale >= SIDE_HANDLE_MIN };
}

/**
 * @typedef {'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'} AlignEdge
 * @typedef {{ left: number, top: number, right: number, bottom: number }} Edges
 */

/**
 * "Alinear a la página": how far to move so the VISIBLE box (rotation
 * included) touches that edge of the area. Only one axis moves.
 * @param {Edges} box
 * @param {Edges} area
 * @param {AlignEdge} edge
 */
export function alignDelta(box, area, edge) {
  const mid = (/** @type {number} */ a, /** @type {number} */ b) => (a + b) / 2;
  const dx = {
    left: area.left - box.left,
    center: mid(area.left, area.right) - mid(box.left, box.right),
    right: area.right - box.right,
  }[/** @type {'left'} */ (edge)];
  const dy = {
    top: area.top - box.top,
    middle: mid(area.top, area.bottom) - mid(box.top, box.bottom),
    bottom: area.bottom - box.bottom,
  }[/** @type {'top'} */ (edge)];
  return { dx: dx ?? 0, dy: dy ?? 0 };
}
