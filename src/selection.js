// @ts-check
import { getById, subscribe } from './state.js';
import { toTransform } from './render.js';
import { getAABB, unionAABB } from './snapping.js';
import { sideHandles } from './geometry.js';

/** @typedef {import('./geometry.js').Handle} Handle */

/** @type {Set<string>} */
const selected = new Set();
/** @type {Set<() => void>} */
const listeners = new Set();
/** @type {Map<string, HTMLElement>} overlay box per selected element */
const boxes = new Map();
/** @type {HTMLElement} */
let overlay;
/** @type {HTMLElement} one frame around a multi-selection, with corner handles */
let groupFrame;
/** @type {HTMLElement} rubber-band rectangle */
let marquee;
/** @type {HTMLElement} outline under the mouse: shows what a click would select */
let hoverBox;
/** @type {string | null} */
let hoverId = null;
let groupQueued = false;
/** Page zoom, set by viewport.js: handle room depends on size ON SCREEN */
let screenScale = 1;

/**
 * Called on every zoom frame; only the selected boxes are re-checked.
 * @param {number} scale
 */
export function setScreenScale(scale) {
  screenScale = scale;
  for (const [id, box] of boxes) {
    const el = getById(id);
    if (el) fitHandles(box, el);
  }
}

/**
 * Small on screen: side pills would sit on top of the corners (Canva hides them).
 * @param {HTMLElement} box
 * @param {{ w: number, h: number }} b
 */
function fitHandles(box, b) {
  if (!box.firstChild) return; // multi-selection boxes have no handles
  const show = sideHandles(b.w, b.h, screenScale);
  box.classList.toggle('no-ew', !show.ew);
  box.classList.toggle('no-ns', !show.ns);
}

/** @type {Handle[]} */
const ALL_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
/** @type {Handle[]} Canva-like: text has no top/bottom handles (height follows content) */
const TEXT_HANDLES = ['nw', 'ne', 'se', 'sw', 'e', 'w'];

export function getSelected() {
  return [...selected];
}

/** @param {string} id */
export function isSelected(id) {
  return selected.has(id);
}

/** @param {string[]} ids */
export function setSelection(ids) {
  selected.clear();
  for (const id of ids) selected.add(id);
  emit();
}

/** @param {string} id */
export function toggle(id) {
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  emit();
}

export function clearSelection() {
  if (selected.size === 0) return;
  selected.clear();
  emit();
}

/** @param {() => void} fn */
export function subscribeSelection(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** @param {string} id */
export function getBox(id) {
  return boxes.get(id);
}

/**
 * The overlay lives in its own layer: drawing boxes and handles
 * never touches the content nodes.
 * @param {HTMLElement} overlayLayer
 */
export function mountSelection(overlayLayer) {
  overlay = overlayLayer;
  groupFrame = document.createElement('div');
  groupFrame.className = 'sel-group';
  groupFrame.hidden = true;
  groupFrame.append(...makeHandles(['nw', 'ne', 'se', 'sw'], false, true));
  marquee = document.createElement('div');
  marquee.className = 'marquee';
  marquee.hidden = true;
  hoverBox = document.createElement('div');
  hoverBox.className = 'hover-box';
  hoverBox.hidden = true;
  overlay.append(hoverBox, groupFrame, marquee);
  subscribeSelection(draw);
  // Once selected, its own box takes over
  subscribeSelection(() => {
    if (hoverId && selected.has(hoverId)) showHover(null);
  });
  // Keep a box in sync when its element changes (commit, naive drag, undo...)
  subscribe((id, kind) => {
    if (id === hoverId) {
      const h = getById(id);
      if (h) positionHover(h);
      else showHover(null);
    }
    if (kind === 'remove' && selected.delete(id)) {
      emit();
      return;
    }
    const box = boxes.get(id);
    const el = getById(id);
    // Locked/unlocked: handles come or go
    if (box && el && box.dataset.locked !== String(Boolean(el.locked))) draw();
    if (box && el) {
      positionBox(box, el);
      if (selected.size > 1) queueGroup();
    }
  });
}

function emit() {
  for (const fn of listeners) fn();
}

function draw() {
  for (const [id, box] of boxes) {
    if (!selected.has(id)) {
      box.remove();
      boxes.delete(id);
    }
  }
  const single = selected.size === 1;
  groupFrame.hidden = selected.size < 2;
  // A locked member would refuse to scale: no group handles then
  groupFrame.classList.toggle('has-locked', [...selected].some((id) => getById(id)?.locked));
  if (!groupFrame.hidden) queueGroup();
  for (const id of selected) {
    const el = getById(id);
    if (!el) continue;
    let box = boxes.get(id);
    if (!box) {
      box = document.createElement('div');
      box.className = 'sel-box';
      overlay.append(box);
      boxes.set(id, box);
    }
    box.classList.toggle('is-member', !single);
    box.dataset.locked = String(Boolean(el.locked));
    if (single && el.locked) box.replaceChildren(lockBadge());
    else box.replaceChildren(...(single ? makeHandles(el.type === 'text' ? TEXT_HANDLES : ALL_HANDLES) : []));
    positionBox(box, el);
  }
}

/** Small padlock on a locked element's box: shows why there are no handles */
function lockBadge() {
  const b = document.createElement('div');
  b.className = 'lock-badge';
  b.title = 'Bloqueado: clic derecho > Desbloquear';
  b.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  return b;
}

/**
 * @param {Handle[]} handles
 * @param {boolean} [withRotate]
 * @param {boolean} [group] handles of the group frame
 */
function makeHandles(handles, withRotate = true, group = false) {
  const nodes = handles.map((h) => {
    const n = document.createElement('div');
    n.className = `handle handle-${h.length === 1 ? 'edge' : 'corner'}`;
    n.dataset.handle = h;
    if (group) n.dataset.group = '1';
    return n;
  });
  if (!withRotate) return nodes;
  const rotate = document.createElement('div');
  rotate.className = 'handle handle-rotate';
  rotate.dataset.handle = 'rotate';
  rotate.title = 'Rotar (Shift = pasos de 15°)';
  return [...nodes, rotate];
}

/** @type {HTMLElement[]} reused line nodes, never recreated mid-drag */
const guidePool = [];

/**
 * Pink snap guides across the whole page.
 * @param {number[]} xs vertical lines
 * @param {number[]} ys horizontal lines
 */
export function showGuides(xs, ys) {
  const lines = [...xs.map((v) => ({ v, dir: 'v' })), ...ys.map((v) => ({ v, dir: 'h' }))];
  while (guidePool.length < lines.length) {
    const g = document.createElement('div');
    overlay.append(g);
    guidePool.push(g);
  }
  guidePool.forEach((g, i) => {
    const line = lines[i];
    g.hidden = !line;
    if (!line) return;
    g.className = `guide guide-${line.dir}`;
    g.style.transform = line.dir === 'v' ? `translateX(${line.v}px)` : `translateY(${line.v}px)`;
  });
}

export function hideGuides() {
  for (const g of guidePool) g.hidden = true;
}

/**
 * @param {HTMLElement} box
 * @param {{ x: number, y: number, w: number, h: number, rotation: number }} b
 */
export function positionBox(box, b) {
  box.style.width = `${b.w}px`;
  box.style.height = `${b.h}px`;
  box.style.transform = toTransform(b);
  fitHandles(box, b);
}

/** Box around everything selected (page coords), or null. */
export function getGroupRect() {
  const boxes = [];
  for (const id of selected) {
    const el = getById(id);
    if (el) boxes.push(getAABB(el));
  }
  return unionAABB(boxes);
}

/**
 * Draw the group frame at a given rect (used live during group gestures).
 * @param {import('./snapping.js').AABB} r
 */
export function positionGroup(r) {
  // Size only when it changes: a group move must not trigger overlay layout every frame
  const w = `${r.right - r.left}px`;
  const h = `${r.bottom - r.top}px`;
  if (groupFrame.style.width !== w) groupFrame.style.width = w;
  if (groupFrame.style.height !== h) groupFrame.style.height = h;
  groupFrame.style.transform = `translate(${r.left}px,${r.top}px)`;
}

// Committing a group move updates every member: redraw the frame once per frame, not per update
function queueGroup() {
  if (groupQueued) return;
  groupQueued = true;
  requestAnimationFrame(() => {
    groupQueued = false;
    const r = selected.size > 1 ? getGroupRect() : null;
    if (r) positionGroup(r);
  });
}

/** @param {import('./snapping.js').AABB | null} r */
export function showMarquee(r) {
  marquee.hidden = !r;
  if (!r) return;
  marquee.style.width = `${r.right - r.left}px`;
  marquee.style.height = `${r.bottom - r.top}px`;
  marquee.style.transform = `translate(${r.left}px,${r.top}px)`;
}

/**
 * Hover outline (Canva shows where an element ends before you click it).
 * @param {string | null} id
 */
export function showHover(id) {
  const el = id ? getById(id) : undefined;
  if (!id || !el || selected.has(id)) {
    hoverId = null;
    hoverBox.hidden = true;
    return;
  }
  if (id === hoverId && !hoverBox.hidden) return;
  hoverId = id;
  hoverBox.hidden = false;
  positionHover(el);
}

/** @param {{ x: number, y: number, w: number, h: number, rotation: number }} b */
function positionHover(b) {
  hoverBox.style.width = `${b.w}px`;
  hoverBox.style.height = `${b.h}px`;
  hoverBox.style.transform = toTransform(b);
}
