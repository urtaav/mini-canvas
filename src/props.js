// @ts-check
// Pure helpers for the properties toolbar (no DOM).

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
