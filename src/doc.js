// @ts-check
// Saved design format. Pure, no DOM: the PNG/PDF exporters read this same shape.
import { shapeDef } from './shapes.js';

/**
 * @typedef {import('./state.js').El} El
 * @typedef {{ w: number, h: number, name?: string, background?: string }} Page
 * @typedef {{ version: number, page: Page, elements: El[] }} Doc
 */

export const DOC_VERSION = 1;
/** Default page (and the sample design): square post */
export const PAGE_SIZE = 1080;

const MIN_SIDE = 100;
const MAX_SIDE = 5000;

/**
 * Sizes people make in Canva, in CSS px. The letter flyer is 96 dpi so the
 * print PDF comes out at exactly 8.5 x 11 in (1 px = 0.75 pt).
 * @type {{ id: string, name: string, hint: string, w: number, h: number }[]}
 */
export const TEMPLATES = [
  { id: 'ig-post', name: 'Post de Instagram', hint: 'Cuadrado', w: 1080, h: 1080 },
  { id: 'ig-portrait', name: 'Post vertical', hint: 'Instagram y Facebook', w: 1080, h: 1350 },
  { id: 'story', name: 'Historia o TikTok', hint: 'Reels, Stories, TikTok', w: 1080, h: 1920 },
  { id: 'facebook', name: 'Publicación de Facebook', hint: 'Enlace compartido', w: 1200, h: 630 },
  { id: 'youtube', name: 'Miniatura de YouTube', hint: '16:9', w: 1280, h: 720 },
  { id: 'letter', name: 'Aviso tamaño carta', hint: 'Para imprimir', w: 816, h: 1056 },
];

/**
 * A usable page size, or null. Whole pixels, between 100 and 5000 per side.
 * @param {number} w
 * @param {number} h
 * @returns {{ w: number, h: number } | null}
 */
export function validPage(w, h) {
  const rw = Math.round(w);
  const rh = Math.round(h);
  const ok = (/** @type {number} */ v) => Number.isFinite(v) && v >= MIN_SIDE && v <= MAX_SIDE;
  return ok(rw) && ok(rh) ? { w: rw, h: rh } : null;
}

/** Only plain #rrggbb reaches CSS: a saved or pasted doc is untrusted input */
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Page stored with a design (older saves without a usable size -> null).
 * @param {unknown} raw
 * @returns {Page | null}
 */
export function pageFromDoc(raw) {
  const page = /** @type {Partial<Doc> | null | undefined} */ (raw)?.page;
  if (!page) return null;
  const p = validPage(page.w, page.h);
  if (!p) return null;
  /** @type {Page} */
  const out = { ...p };
  if (typeof page.name === 'string') out.name = page.name;
  if (typeof page.background === 'string' && HEX.test(page.background)) out.background = page.background.toLowerCase();
  return out;
}

/**
 * Designs saved before level 17 carried the white page as a locked rect at the
 * bottom. The page now has its own color, so that rect turns into it.
 * @param {El[]} elements
 * @param {{ w: number, h: number }} page
 * @returns {{ elements: El[], background?: string }}
 */
export function liftBackground(elements, page) {
  const [first, ...rest] = elements;
  const isBg = first && first.type === 'rect' && first.locked && !first.rotation &&
    first.x === 0 && first.y === 0 && first.w === page.w && first.h === page.h;
  if (!isBg) return { elements };
  return { elements: rest, background: first.fill && HEX.test(first.fill) ? first.fill : '#ffffff' };
}

/**
 * A link that is safe to put in an href, or null. Only http(s): a pasted
 * design could carry "javascript:" and the print PDF makes links clickable.
 * @param {unknown} raw
 */
export function safeLink(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  // "ejemplo.com" -> https://ejemplo.com, but leave other schemes to be rejected
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null;
  } catch {
    return null;
  }
}

/** Crop zoom limit (also the slider's max) */
export const MAX_ZOOM = 5;

const TYPES = new Set(['image', 'text', 'rect', 'shape']);
const NUMS = /** @type {const} */ (['x', 'y', 'w', 'h', 'rotation']);

/**
 * @param {El[]} elements in z-order
 * @param {Page} page
 * @returns {Doc}
 */
export function toDoc(elements, page) {
  return {
    version: DOC_VERSION,
    page: { ...page },
    elements: elements.map((el) => {
      const copy = { ...el };
      // Uploaded images live as blobs keyed by `asset`; their blob: URL dies on reload
      if (copy.asset) delete copy.src;
      return copy;
    }),
  };
}

/**
 * Elements from a stored doc, or null if it can't be used.
 * Broken elements are skipped instead of failing the whole design.
 * @param {unknown} raw
 * @returns {El[] | null}
 */
export function fromDoc(raw) {
  const doc = /** @type {Partial<Doc> | null | undefined} */ (raw);
  if (!doc || doc.version !== DOC_VERSION || !Array.isArray(doc.elements)) return null;
  return doc.elements.filter(isValid).map((el) => {
    const copy = { ...el };
    // A crop is three plain numbers; anything else would break the layout math
    const c = /** @type {Record<string, unknown> | undefined} */ (copy.crop);
    const ok = c && [c.cx, c.cy].every((v) => typeof v === 'number' && v >= 0 && v <= 1) &&
      typeof c.zoom === 'number' && c.zoom >= 1 && c.zoom <= MAX_ZOOM;
    if (copy.crop !== undefined && !ok) delete copy.crop;
    return copy;
  });
}

/** @param {unknown} v */
function isValid(v) {
  const el = /** @type {Record<string, unknown> | null} */ (v);
  if (!el || typeof el !== 'object' || typeof el.id !== 'string' || !TYPES.has(/** @type {string} */ (el.type))) return false;
  // Shapes are a key into our own catalog, never a path from the file
  if (el.type === 'shape' && !(typeof el.shape === 'string' && shapeDef(el.shape))) return false;
  return NUMS.every((k) => Number.isFinite(el[k]));
}

/**
 * Blob ids still in use (several elements can share one after duplicating).
 * @param {El[]} elements
 */
export function assetIds(elements) {
  const ids = new Set();
  for (const el of elements) if (el.asset) ids.add(el.asset);
  return ids;
}

/** Each paste of the same copy lands this much further, like duplicate */
const PASTE_STEP = 20;

/**
 * Copied elements ready to add: no id (state gives new ones), shifted so
 * repeated pastes cascade instead of stacking exactly on top.
 * @param {El[]} els
 * @param {number} n how many times this copy was pasted before (1 = first)
 * @returns {Omit<El, 'id'>[]}
 */
export function forPaste(els, n) {
  return els.map(({ id: _id, ...el }) => ({ ...el, x: el.x + PASTE_STEP * n, y: el.y + PASTE_STEP * n, locked: false }));
}
