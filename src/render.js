// @ts-check
import { getById, getElements, subscribe } from './state.js';
import { FONTS } from './fonts.js';

/** @typedef {import('./state.js').El} El */

/** @typedef {'optimized' | 'naive'} RenderMode */

/** @type {Map<string, HTMLElement>} one DOM node per element */
const nodes = new Map();
let updatedCount = 0;
/** @type {RenderMode} */
let mode = 'optimized';

/** @param {RenderMode} next */
export function setRenderMode(next) {
  mode = next;
  // Re-apply every node so none keeps styles from the other mode
  for (const el of getElements()) {
    const node = nodes.get(el.id);
    if (node) applyEl(node, el);
  }
}

export function getRenderMode() {
  return mode;
}

/**
 * NAIVE on purpose: rewrites every node and reads layout after each
 * write (offsetWidth), forcing the browser to recalculate layout N times
 * per mouse event. This is the classic "layout thrashing" mistake.
 * @returns {number} nodes written
 */
export function renderAllNaive() {
  let writes = 0;
  for (const el of getElements()) {
    const node = nodes.get(el.id);
    if (!node) continue;
    applyEl(node, el);
    void node.offsetWidth; // forced synchronous layout
    writes++;
  }
  return writes;
}

/**
 * @param {HTMLElement} container
 * @param {(count: number) => void} [onUpdate]
 */
export function mountRenderer(container, onUpdate) {
  for (const el of getElements()) syncNode(container, el);

  subscribe((id, kind) => {
    if (kind === 'remove') {
      nodes.get(id)?.remove();
      nodes.delete(id);
      return;
    }
    const el = getById(id);
    if (!el) return;
    syncNode(container, el);
    // DOM order = paint order, so it must follow the array after add/reorder
    if (kind === 'order' || kind === 'add') placeNode(container, el.id);
    updatedCount++;
    onUpdate?.(updatedCount);
  });
}

/**
 * Move one node next to its neighbour in the array. Touches a single
 * node, no full re-append.
 * @param {HTMLElement} container
 * @param {string} id
 */
function placeNode(container, id) {
  const els = getElements();
  // Fast path: new elements go on top, no need to scan the whole array
  const i = els[els.length - 1]?.id === id ? els.length - 1 : els.findIndex((e) => e.id === id);
  const node = nodes.get(id);
  if (!node || i < 0) return;
  const next = i + 1 < els.length ? nodes.get(els[i + 1].id) ?? null : null;
  if (node.nextSibling !== next) container.insertBefore(node, next);
}

/** @param {string} id */
export function getNode(id) {
  return nodes.get(id);
}

/**
 * Real rendered height of a node. Reading layout is expensive, so call it
 * only at known moments (typing, resize frame, commit), never in a loop.
 * offsetHeight ignores transforms, so rotation and page scale don't matter.
 * @param {string} id
 */
export function measureHeight(id) {
  return nodes.get(id)?.offsetHeight ?? 0;
}

/**
 * @param {HTMLElement} container
 * @param {El} el
 */
function syncNode(container, el) {
  let node = nodes.get(el.id);
  if (!node) {
    node = createNode(el);
    nodes.set(el.id, node);
    container.append(node);
  }
  applyEl(node, el);
}

/** @param {El} el */
function createNode(el) {
  /** @type {HTMLElement} */
  let node;
  node = document.createElement('div');
  if (el.type === 'image') {
    // Box + picture: corners clip on the box, flipping happens on the picture,
    // so the selection handles and every gesture keep working on the box
    const img = document.createElement('img');
    img.draggable = false;
    img.alt = '';
    node.append(img);
  }
  node.className = `el el-${el.type}`;
  node.dataset.id = el.id;
  return node;
}

/**
 * The <img> inside an image element's box.
 * @param {HTMLElement | undefined} node
 */
export function imageOf(node) {
  return /** @type {HTMLImageElement | null} */ (node?.firstElementChild ?? null);
}

/** @param {{x: number, y: number, rotation: number}} el */
export function toTransform(el) {
  return `translate(${el.x}px, ${el.y}px) rotate(${el.rotation}deg)`;
}

/**
 * Optimized: position goes in transform only, so the compositor can
 * move the layer without recalculating page layout.
 * Naive: position in left/top, which triggers layout on every change.
 * @param {HTMLElement} node
 * @param {El} el
 */
export function applyEl(node, el) {
  node.style.width = `${el.w}px`;
  // Text height follows its content (like Canva); state.h is kept in sync by measureHeight
  node.style.height = el.type === 'text' ? 'auto' : `${el.h}px`;
  if (mode === 'naive') {
    node.style.left = `${el.x}px`;
    node.style.top = `${el.y}px`;
    node.style.transform = `rotate(${el.rotation}deg)`;
  } else {
    node.style.left = '';
    node.style.top = '';
    node.style.transform = toTransform(el);
  }

  node.classList.toggle('is-locked', Boolean(el.locked));
  // Links only work in the print PDF; in the editor the tooltip tells it's there
  node.title = el.link ? `Enlace: ${el.link}` : '';
  if (el.type === 'image') {
    const img = imageOf(node);
    if (img) {
      if (el.src && img.getAttribute('src') !== el.src) img.src = el.src;
      img.style.scale = el.flipX || el.flipY ? `${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1}` : '';
    }
    node.style.borderRadius = el.radius ? `${el.radius}px` : '';
  } else if (el.type === 'text') {
    // Never overwrite what the user is typing (e.g. color changed mid-edit)
    if (!node.classList.contains('is-editing') && node.textContent !== el.text) node.textContent = el.text ?? '';
    node.style.fontSize = `${el.fontSize ?? 48}px`;
    node.style.fontWeight = String(el.fontWeight ?? 400);
    node.style.fontStyle = el.italic ? 'italic' : '';
    node.style.fontFamily = FONTS[el.font ?? 'sans'] ?? FONTS.sans;
    node.style.textAlign = el.align ?? 'left';
    node.style.color = el.color ?? '#000';
  } else if (el.type === 'rect') {
    node.style.background = el.fill ?? '#ccc';
    node.style.borderRadius = `${el.radius ?? 0}px`;
  }
  node.style.opacity = el.opacity === undefined || el.opacity === 1 ? '' : String(el.opacity);
}
