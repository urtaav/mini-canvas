// @ts-check
// Pure snapping math, no DOM.
import { getCorners } from './geometry.js';

/**
 * @typedef {import('./geometry.js').Box} Box
 * @typedef {{ left: number, top: number, right: number, bottom: number }} AABB
 * @typedef {{ xs: number[], ys: number[] }} Targets
 * @typedef {{ dx: number, dy: number, guidesX: number[], guidesY: number[] }} Snap
 */

/**
 * Axis-aligned box around a (possibly rotated) element.
 * @param {Box} b
 * @returns {AABB}
 */
export function getAABB(b) {
  const cs = getCorners(b);
  const xs = cs.map((p) => p.x);
  const ys = cs.map((p) => p.y);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

/**
 * Built ONCE when a drag starts: every line something can snap to,
 * sorted so each frame only needs a binary search.
 * @param {Box[]} others elements that are not being moved
 * @param {{ w: number, h: number }} page
 * @returns {Targets}
 */
export function collectTargets(others, page) {
  const xs = new Set([0, page.w / 2, page.w]);
  const ys = new Set([0, page.h / 2, page.h]);
  for (const b of others) {
    const a = getAABB(b);
    xs.add(a.left).add((a.left + a.right) / 2).add(a.right);
    ys.add(a.top).add((a.top + a.bottom) / 2).add(a.bottom);
  }
  const sort = (/** @type {Set<number>} */ s) => [...s].sort((a, b) => a - b);
  return { xs: sort(xs), ys: sort(ys) };
}

/**
 * Closest value in a sorted array, O(log n).
 * @param {number[]} sorted
 * @param {number} v
 */
export function nearest(sorted, v) {
  if (!sorted.length) return undefined;
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  // lo = first value >= v; the closest is it or the one before
  if (lo > 0 && v - sorted[lo - 1] <= sorted[lo] - v) return sorted[lo - 1];
  return sorted[lo];
}

/**
 * Best correction on one axis: try the 3 lines of the moving box
 * (start, center, end) and keep the smallest distance within threshold.
 * @param {number[]} lines
 * @param {number[]} targets
 * @param {number} threshold
 */
function snapAxis(lines, targets, threshold) {
  let best = { d: 0, at: /** @type {number[]} */ ([]), dist: Infinity };
  for (const line of lines) {
    const t = nearest(targets, line);
    if (t === undefined) continue;
    const dist = Math.abs(t - line);
    if (dist <= threshold && dist < best.dist) best = { d: t - line, at: [t], dist };
  }
  return best;
}

/**
 * @param {AABB} a where the moving box would be without snapping
 * @param {Targets} targets
 * @param {number} threshold page px
 * @returns {Snap}
 */
export function snapBox(a, targets, threshold) {
  const x = snapAxis([a.left, (a.left + a.right) / 2, a.right], targets.xs, threshold);
  const y = snapAxis([a.top, (a.top + a.bottom) / 2, a.bottom], targets.ys, threshold);
  return { dx: x.d, dy: y.d, guidesX: x.at, guidesY: y.at };
}

/**
 * Box around several boxes; null when there are none.
 * Loop instead of Math.min(...arr): spread blows the stack with huge arrays.
 * @param {AABB[]} boxes
 * @returns {AABB | null}
 */
export function unionAABB(boxes) {
  if (!boxes.length) return null;
  const u = { ...boxes[0] };
  for (const b of boxes) {
    if (b.left < u.left) u.left = b.left;
    if (b.top < u.top) u.top = b.top;
    if (b.right > u.right) u.right = b.right;
    if (b.bottom > u.bottom) u.bottom = b.bottom;
  }
  return u;
}
