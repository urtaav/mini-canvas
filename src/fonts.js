// @ts-check
// Font catalog: keys stored in the design -> CSS stacks, grouped for the picker.
// Web fonts live in assets/fonts (OFL / Apache, licenses there): no requests
// to third parties, and they look the same on every computer.

/** @typedef {{ key: string, name: string, css: string }} Font */

/** @type {{ label: string, fonts: Font[] }[]} */
export const FONT_GROUPS = [
  {
    label: 'Sin serifa',
    fonts: [
      { key: 'sans', name: 'Segoe UI', css: '"Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif' },
      { key: 'montserrat', name: 'Montserrat', css: '"Montserrat", sans-serif' },
      { key: 'poppins', name: 'Poppins', css: '"Poppins", sans-serif' },
      { key: 'raleway', name: 'Raleway', css: '"Raleway", sans-serif' },
      { key: 'nunito', name: 'Nunito', css: '"Nunito", sans-serif' },
    ],
  },
  {
    label: 'Para títulos',
    fonts: [
      { key: 'bebas', name: 'Bebas Neue', css: '"Bebas Neue", Impact, sans-serif' },
      { key: 'anton', name: 'Anton', css: '"Anton", Impact, sans-serif' },
      { key: 'oswald', name: 'Oswald', css: '"Oswald", sans-serif' },
      { key: 'impact', name: 'Impact', css: 'Impact, "Arial Black", sans-serif' },
    ],
  },
  {
    label: 'Con serifa',
    fonts: [
      { key: 'serif', name: 'Georgia', css: 'Georgia, "Times New Roman", serif' },
      { key: 'playfair', name: 'Playfair Display', css: '"Playfair Display", Georgia, serif' },
      { key: 'lora', name: 'Lora', css: '"Lora", Georgia, serif' },
      { key: 'dmserif', name: 'DM Serif Display', css: '"DM Serif Display", Georgia, serif' },
      { key: 'slab', name: 'Rockwell', css: '"Rockwell", "Roboto Slab", Georgia, serif' },
    ],
  },
  {
    label: 'Manuscritas',
    fonts: [
      { key: 'pacifico', name: 'Pacifico', css: '"Pacifico", cursive' },
      { key: 'dancing', name: 'Dancing Script', css: '"Dancing Script", cursive' },
      { key: 'caveat', name: 'Caveat', css: '"Caveat", cursive' },
      { key: 'lobster', name: 'Lobster', css: '"Lobster", cursive' },
      { key: 'greatvibes', name: 'Great Vibes', css: '"Great Vibes", cursive' },
      { key: 'marker', name: 'Permanent Marker', css: '"Permanent Marker", cursive' },
      { key: 'hand', name: 'Segoe Print', css: '"Segoe Print", "Comic Sans MS", cursive' },
    ],
  },
  {
    label: 'Monoespaciada',
    fonts: [{ key: 'mono', name: 'Cascadia Code', css: '"Cascadia Code", Consolas, monospace' }],
  },
];

/** key -> CSS font-family stack */
export const FONTS = /** @type {Record<string, string>} */ (
  Object.fromEntries(FONT_GROUPS.flatMap((g) => g.fonts.map((f) => [f.key, f.css])))
);

/**
 * Web fonts download on first use. Text height is measured from the real
 * glyphs, so wait for the font BEFORE measuring (otherwise the box is sized
 * with the fallback font and is wrong once the real one arrives).
 * @param {string | undefined} key
 */
export async function ensureFont(key) {
  const css = FONTS[key ?? 'sans'];
  if (!css) return;
  // Regular + bold: the bold toggle must not trigger a second late swap
  await Promise.all([document.fonts.load(`400 32px ${css}`), document.fonts.load(`700 32px ${css}`)]).catch(() => {});
}
