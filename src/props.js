// @ts-check
// Pure helpers for the properties toolbar (no DOM).

/** @typedef {import('./state.js').El} El */

/**
 * Value shared by every element, or null when they differ ("mixed").
 * @template T
 * @param {Record<string, any>[]} els
 * @param {string} key
 * @param {T} fallback used when an element doesn't have the key
 * @returns {T | null}
 */
export function commonValue(els, key, fallback) {
  if (!els.length) return null;
  const first = els[0][key] ?? fallback;
  for (const el of els) if ((el[key] ?? fallback) !== first) return null;
  return first;
}

const SIZES = [8, 10, 12, 14, 16, 18, 21, 24, 28, 32, 36, 42, 48, 56, 64, 72, 80, 88, 96, 104, 120, 144, 160, 200, 250, 300, 400];

/**
 * − / + buttons jump to the next common size, like Canva.
 * @param {number} current
 * @param {1 | -1} dir
 */
export function nextFontSize(current, dir) {
  if (dir > 0) return SIZES.find((s) => s > current) ?? SIZES[SIZES.length - 1];
  return [...SIZES].reverse().find((s) => s < current) ?? SIZES[0];
}

/** Text fields that "Copiar estilo" carries from one text to another */
const TEXT_STYLE = /** @type {const} */ (['font', 'fontSize', 'fontWeight', 'italic', 'color', 'align']);

/**
 * "Copiar estilo": what can be painted onto another element. Corner
 * roundness is kept as a share of the short side, so it looks the same on
 * an element of another size.
 * @param {Partial<El>} el
 */
export function pickStyle(el) {
  /** @type {Record<string, any>} */
  const s = { type: el.type, opacity: el.opacity ?? 1 };
  if (el.type === 'text') for (const k of TEXT_STYLE) if (el[k] !== undefined) s[k] = el[k];
  if (el.type === 'rect' || el.type === 'image') s.radiusShare = (el.radius ?? 0) / Math.min(el.w ?? 1, el.h ?? 1);
  if ((el.type === 'rect' || el.type === 'shape') && el.fill) s.fill = el.fill;
  if (el.type === 'shape') {
    if (el.stroke) s.stroke = el.stroke;
    if (el.strokeWidth !== undefined) s.strokeWidth = el.strokeWidth;
  }
  return s;
}

/**
 * Patch that applies a picked style to `el`; fields that don't fit its type are skipped.
 * @param {Record<string, any>} style from pickStyle
 * @param {Partial<El>} el
 * @returns {Partial<El>}
 */
export function styleFor(style, el) {
  /** @type {Record<string, any>} */
  const patch = { opacity: style.opacity };
  if (el.type === 'text' && style.type === 'text') for (const k of TEXT_STYLE) if (k in style) patch[k] = style[k];
  if ((el.type === 'rect' || el.type === 'image') && style.radiusShare !== undefined) {
    patch.radius = style.radiusShare * Math.min(el.w ?? 0, el.h ?? 0);
  }
  if ((el.type === 'rect' || el.type === 'shape') && style.fill) patch.fill = style.fill;
  if (el.type === 'shape') {
    if (style.stroke) patch.stroke = style.stroke;
    if (style.strokeWidth !== undefined) patch.strokeWidth = style.strokeWidth;
  }
  return patch;
}
