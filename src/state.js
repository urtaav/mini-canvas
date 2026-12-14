// @ts-check

/**
 * @typedef {'image' | 'text' | 'rect' | 'shape'} ElType
 * @typedef {{
 *   id: string, type: ElType,
 *   x: number, y: number, w: number, h: number, rotation: number,
 *   src?: string, text?: string, fontSize?: number, fontWeight?: number,
 *   color?: string, fill?: string, radius?: number, locked?: boolean,
 *   font?: string, italic?: boolean, align?: 'left' | 'center' | 'right', opacity?: number,
 *   asset?: string, flipX?: boolean, flipY?: boolean, link?: string,
 *   shape?: string, stroke?: string, strokeWidth?: number,
 *   crop?: { cx: number, cy: number, zoom: number }
 * }} El
 * @typedef {'add' | 'update' | 'remove' | 'order' | 'page'} ChangeKind
 * @typedef {(id: string, kind: ChangeKind) => void} Listener
 * @typedef {'front' | 'back' | 'forward' | 'backward'} ReorderOp
 * @typedef {(
 *   { kind: 'add', el: El, index: number } |
 *   { kind: 'remove', el: El, index: number } |
 *   { kind: 'update', id: string, before: Partial<El>, after: Partial<El> } |
 *   { kind: 'order', id: string, from: number, to: number } |
 *   { kind: 'page', before: { background?: string }, after: { background?: string } }
 * )} Op
 */

/** @type {((op: Op) => void) | null} history.js plugs in here */
let recorder = null;

/** @param {((op: Op) => void) | null} fn */
export function setRecorder(fn) {
  recorder = fn;
}

/**
 * Page size of this design. Chosen when the design is created (like Canva's
 * templates) and fixed after that: set once at startup, before anything mounts.
 * @type {{ w: number, h: number, name?: string, background?: string }}
 */
let page = { w: 1080, h: 1080 };

export function getPage() {
  return page;
}

/** @param {{ w: number, h: number, name?: string, background?: string }} p */
export function setPage(p) {
  page = { ...p };
}

/**
 * Page color (Canva's "Color de fondo"). Unlike the size it can change any
 * time, so it goes through the recorder like an element update.
 * Listeners get kind 'page' with an empty id.
 * @param {string} color
 */
export function setBackground(color) {
  const before = page.background ?? '#ffffff';
  if (before === color) return;
  recorder?.({ kind: 'page', before: { background: before }, after: { background: color } });
  page = { ...page, background: color };
  emit('', 'page');
}

/** @type {El[]} Array order = z-order (last one on top) */
const elements = [];
/** @type {Map<string, El>} */
const byId = new Map();
/** @type {Set<Listener>} */
const listeners = new Set();

let nextId = 1;

export function getElements() {
  return elements;
}

/** @param {string} id */
export function getById(id) {
  return byId.get(id);
}

/**
 * @param {Omit<El, 'id'>} data
 * @param {number} [index] insert position; default = on top
 */
export function add(data, index = elements.length) {
  const el = { ...data, id: `el${nextId++}` };
  restore(el, index);
  return el;
}

/**
 * Insert an element that already has an id (used by add and by undo of a remove).
 * @param {El} el
 * @param {number} index
 */
export function restore(el, index) {
  const copy = { ...el };
  // Loaded designs bring their own ids: new ones must never collide with them
  const n = Number(/^el(\d+)$/.exec(copy.id)?.[1]);
  if (n >= nextId) nextId = n + 1;
  elements.splice(index, 0, copy);
  byId.set(copy.id, copy);
  recorder?.({ kind: 'add', el: { ...copy }, index });
  emit(copy.id, 'add');
}

/**
 * Patch one element and notify only with its id, so the renderer
 * touches a single DOM node instead of redrawing everything.
 * @param {string} id
 * @param {Partial<Omit<El, 'id' | 'type'>>} patch
 */
export function update(id, patch) {
  const el = byId.get(id);
  if (!el) return;
  if (recorder) {
    // Only the fields being changed, so undo restores exactly those
    const before = /** @type {Partial<El>} */ ({});
    for (const k of /** @type {(keyof El)[]} */ (Object.keys(patch))) before[k] = /** @type {any} */ (el[k]);
    recorder({ kind: 'update', id, before, after: { ...patch } });
  }
  Object.assign(el, patch);
  emit(id, 'update');
}

/** @param {string} id */
export function remove(id) {
  const i = elements.findIndex((e) => e.id === id);
  if (i < 0) return;
  const [el] = elements.splice(i, 1);
  byId.delete(id);
  recorder?.({ kind: 'remove', el: { ...el }, index: i });
  emit(id, 'remove');
}

/**
 * Put an element at an exact index (used by undo/redo of a reorder).
 * @param {string} id
 * @param {number} to
 */
export function moveTo(id, to) {
  const from = elements.findIndex((e) => e.id === id);
  if (from < 0 || from === to) return;
  const [el] = elements.splice(from, 1);
  elements.splice(to, 0, el);
  recorder?.({ kind: 'order', id, from, to });
  emit(id, 'order');
}

/**
 * Copy placed right above the original, shifted like Canva does.
 * @param {string} id
 */
export function duplicate(id) {
  const i = elements.findIndex((e) => e.id === id);
  if (i < 0) return undefined;
  const { id: _old, ...data } = elements[i];
  return add({ ...data, x: data.x + 20, y: data.y + 20, locked: false }, i + 1);
}

/**
 * Change z-order. The page color is not an element, so "back" really is index 0.
 * @param {string} id
 * @param {ReorderOp} op
 */
export function reorder(id, op) {
  const from = elements.findIndex((e) => e.id === id);
  if (from < 0) return;
  const top = elements.length - 1;
  const to = {
    front: top,
    back: 0,
    forward: Math.min(top, from + 1),
    backward: Math.max(0, from - 1),
  }[op];
  moveTo(id, to);
}

/** Only for tests: start from an empty document. */
export function clearAll() {
  elements.length = 0;
  byId.clear();
}

/** @param {Listener} fn */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * @param {string} id
 * @param {ChangeKind} kind
 */
function emit(id, kind) {
  for (const fn of listeners) fn(id, kind);
}
