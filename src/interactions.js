// @ts-check
import { getById, getElements, getPage, update } from './state.js';
import { collectTargets, getAABB, snapBox, unionAABB } from './snapping.js';
import { begin as beginHistory, end as endHistory, transaction } from './history.js';
import { applyEl, getNode, getRenderMode, measureHeight, renderAllNaive, toTransform } from './render.js';
import {
  clearSelection, getBox, getGroupRect, getSelected, hideGuides, isSelected, positionBox, positionGroup,
  setSelection, showGuides, showHover, showMarquee, toggle,
} from './selection.js';
import {
  angleFromPointer, getCenter, groupScale, intersects, normRect, resizeEl, scaleAbout, setHeightKeepTop,
} from './geometry.js';

/**
 * @typedef {{ mode: string, events: number, domWrites: number, msPerEvent: number }} DragStats
 * @typedef {{ left: number, top: number, scale: number }} PageOrigin
 * @typedef {import('./geometry.js').Handle} Handle
 * @typedef {import('./state.js').El} El
 */

/**
 * @param {{
 *   content: HTMLElement, overlay: HTMLElement, workspace: HTMLElement,
 *   getPageOrigin: () => PageOrigin, onStats: (s: DragStats) => void
 * }} opts
 */
export function setupInteractions({ content, overlay, workspace, getPageOrigin, onStats }) {
  overlayEl = overlay;
  contentEl = content;
  // Hover outline: pointerover fires once per element entered, not per mouse move
  content.addEventListener('pointerover', (e) => {
    const n = /** @type {HTMLElement | null} */ ((/** @type {Element} */ (e.target)).closest('.el'));
    // Not while a button is held (dragging, marquee) or while typing in a text
    showHover(e.buttons === 0 && n && !n.classList.contains('is-editing') ? n.dataset.id ?? null : null);
  });
  content.addEventListener('pointerleave', () => showHover(null));

  content.addEventListener('pointerdown', (e) => {
    showHover(null);
    if (e.button !== 0) return;
    const node = /** @type {HTMLElement | null} */ ((/** @type {Element} */ (e.target)).closest('.el'));
    // Inside the text being edited: let the browser move the caret
    if (node?.classList.contains('is-editing')) return;
    const el = node?.dataset.id ? getById(node.dataset.id) : undefined;

    // Empty page: rubber-band selection (Shift adds)
    if (!node || !el) {
      e.preventDefault();
      startMarquee(e, getPageOrigin(), e.shiftKey);
      return;
    }

    if (e.shiftKey) {
      toggle(el.id);
      if (!isSelected(el.id)) return;
    } else if (!isSelected(el.id)) {
      setSelection([el.id]);
    }

    e.preventDefault();
    startMove(e, node, getPageOrigin(), onStats);
  });

  // Handles live in the overlay (pointer-events only on the handles)
  overlay.addEventListener('pointerdown', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const handle = t.dataset.handle;
    if (e.button === 0 && handle && t.dataset.group) {
      e.preventDefault();
      e.stopPropagation();
      startGroupResize(e, /** @type {Handle} */ (handle), getPageOrigin());
      return;
    }
    const [id] = getSelected();
    const el = id ? getById(id) : undefined;
    if (e.button !== 0 || !handle || !el) return;
    e.preventDefault();
    e.stopPropagation();
    if (handle === 'rotate') startRotate(e, el, getPageOrigin());
    else startResize(e, el, /** @type {Handle} */ (handle), getPageOrigin());
  });

  // The grey area around the page also starts a rubber band
  workspace.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target !== workspace) return;
    e.preventDefault();
    startMarquee(e, getPageOrigin(), e.shiftKey);
  });
}

/** Snap distance in screen pixels */
const SNAP_PX = 6;
/** Above this many moving elements, don't give each its own GPU layer */
const MAX_PROMOTED = 20;
/** @type {HTMLElement | null} */
let overlayEl = null;
/** @type {HTMLElement | null} */
let contentEl = null;

/** @typedef {import('./snapping.js').AABB} AABB */

/**
 * Group as ONE layer: the selected nodes go into a temporary wrapper, so a
 * group gesture writes one transform per frame instead of one per element.
 * Only when they are neighbours in z-order; otherwise unselected elements
 * in between would jump in front/behind while dragging.
 * @param {string[]} ids
 * @returns {HTMLElement | null}
 */
function liftGroup(ids) {
  if (ids.length < 2 || !contentEl) return null;
  const want = new Set(ids);
  const els = getElements();
  let first = -1;
  let last = -1;
  for (let i = 0; i < els.length; i++) {
    if (!want.has(els[i].id)) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (last - first + 1 !== ids.length) return null;
  const nodes = [];
  for (let i = first; i <= last; i++) {
    const n = getNode(els[i].id);
    if (!n) return null;
    nodes.push(n);
  }
  const layer = document.createElement('div');
  layer.className = 'group-layer';
  contentEl.insertBefore(layer, nodes[0]);
  layer.append(...nodes);
  return layer;
}

/** @param {HTMLElement} layer */
function dropGroup(layer) {
  layer.replaceWith(...layer.children);
}

/**
 * Rubber band: AABBs are computed once; each frame only compares numbers
 * and touches the selection when the hit list changes.
 * @param {PointerEvent} e
 * @param {PageOrigin} o
 * @param {boolean} additive Shift keeps what was selected
 */
function startMarquee(e, o, additive) {
  const base = additive ? getSelected() : [];
  if (!additive) clearSelection();
  const p0 = toPage(e, o);
  const candidates = getElements()
    .filter((el) => !el.locked)
    .map((el) => ({ id: el.id, a: getAABB(el) }));
  let active = false;
  let lastKey = '';

  gesture(e, /** @type {Element} */ (e.target), {
    frame: (ev) => {
      // A plain click (no real drag) only clears the selection
      if (!active && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 3) return;
      active = true;
      const r = normRect(p0, toPage(ev, o));
      showMarquee(r);
      const hits = candidates.filter((c) => intersects(r, c.a)).map((c) => c.id);
      const key = hits.join(',');
      if (key === lastKey) return;
      lastKey = key;
      setSelection(additive ? [...new Set([...base, ...hits])] : hits);
    },
    end: () => showMarquee(null),
  });
}

/**
 * Corner of the group frame: uniform scale around the opposite corner.
 * Text font size and rect corners scale with it, like Canva.
 * @param {PointerEvent} e
 * @param {Handle} handle
 * @param {PageOrigin} o
 */
function startGroupResize(e, handle, o) {
  const g = getGroupRect();
  if (!g) return;
  const items = getSelected()
    .map((id) => getById(id))
    .filter((el) => el !== undefined)
    .map((el) => ({ ...el }));
  const layer = liftGroup(items.map((el) => el.id));
  overlayEl?.classList.add('is-moving');
  /** @type {{ s: number, ax: number, ay: number } | null} */
  let k = null;

  gesture(e, /** @type {Element} */ (e.target), {
    frame: (ev) => {
      k = groupScale(g, handle, toPage(ev, o));
      const { s, ax, ay } = k;
      if (layer) {
        layer.style.transformOrigin = `${ax}px ${ay}px`;
        layer.style.transform = `scale(${s})`;
      } else {
        for (const el of items) {
          const node = getNode(el.id);
          if (node) applyEl(node, { ...el, ...scaleAbout(el, ax, ay, s) });
        }
      }
      positionGroup({
        left: ax + (g.left - ax) * s, top: ay + (g.top - ay) * s,
        right: ax + (g.right - ax) * s, bottom: ay + (g.bottom - ay) * s,
      });
    },
    end: () => {
      if (layer) dropGroup(layer);
      overlayEl?.classList.remove('is-moving');
      if (!k) return;
      const { s, ax, ay } = k;
      beginHistory();
      for (const el of items) update(el.id, scaleAbout(el, ax, ay, s));
      // Scaled text can wrap a hair differently: refit heights (one layout pass)
      const texts = items.filter((el) => el.type === 'text');
      const heights = texts.map((el) => measureHeight(el.id));
      texts.forEach((el, i) => {
        const cur = getById(el.id);
        if (cur && heights[i] && Math.abs(heights[i] - cur.h) > 0.5) update(el.id, setHeightKeepTop(cur, heights[i]));
      });
      endHistory();
    },
  });
}

/**
 * @param {AABB} a
 * @param {number} dx
 * @param {number} dy
 */
function shiftAABB(a, dx, dy) {
  return { left: a.left + dx, top: a.top + dy, right: a.right + dx, bottom: a.bottom + dy };
}

/**
 * @param {PointerEvent} e
 * @param {PageOrigin} o
 */
export function toPage(e, o) {
  return { x: (e.clientX - o.left) / o.scale, y: (e.clientY - o.top) / o.scale };
}

/**
 * Shared gesture plumbing: pointer capture, one rAF per frame, cleanup.
 * `frame` runs at most once per animation frame with the latest event;
 * `end` runs once on release.
 * @param {PointerEvent} e
 * @param {Element} target
 * @param {{ onEvent?: (ev: PointerEvent) => void, frame?: (ev: PointerEvent) => void, end: () => void }} h
 */
export function gesture(e, target, { onEvent, frame, end }) {
  target.setPointerCapture(e.pointerId);
  /** @type {PointerEvent | null} */
  let last = null;
  let requested = false;

  /** @param {PointerEvent} ev */
  const onMove = (ev) => {
    onEvent?.(ev);
    if (!frame) return;
    last = ev;
    if (requested) return;
    requested = true;
    requestAnimationFrame(() => {
      requested = false;
      if (last) frame(last);
    });
  };
  const onUp = () => {
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onUp);
    if (requested && last && frame) frame(last); // flush the pending frame
    requested = false;
    last = null;
    end();
  };
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
}

/**
 * Move every selected element. Naive vs optimized is kept from level 2.
 * @param {PointerEvent} e
 * @param {HTMLElement} grabbed
 * @param {PageOrigin} o
 * @param {(s: DragStats) => void} onStats
 */
function startMove(e, grabbed, o, onStats) {
  const mode = getRenderMode();
  const items = getSelected()
    .map((id) => ({ el: getById(id), node: getNode(id), box: getBox(id) }))
    // Locked ones stay put (they can still be selected, like in Canva)
    .filter((i) => i.el && i.node && !i.el.locked)
    .map((i) => ({ ...i, el: /** @type {El} */ (i.el), node: /** @type {HTMLElement} */ (i.node), sx: i.el?.x ?? 0, sy: i.el?.y ?? 0 }));
  if (!items.length) return;
  const start = { px: e.clientX, py: e.clientY };
  const stats = { events: 0, domWrites: 0, ms: 0 };
  let dx = 0;
  let dy = 0;

  // Snapping setup, once per drag: sorted target lines + the group's box
  const moving = new Set(items.map((i) => i.el.id));
  const targets = collectTargets(
    getElements().filter((el) => !moving.has(el.id)),
    getPage(),
  );
  const group = unionAABB(items.map((i) => getAABB(i.el)));
  const threshold = SNAP_PX / o.scale; // same feel at any zoom
  /** @type {import('./snapping.js').Snap | null} */
  let snap = null;

  // will-change gives each node its own GPU layer: great for a few, but with
  // 2000 selected it means 2000 layers (measured: 3 fps). Only for small drags.
  // Optimized + several neighbours in z-order: move them as one layer
  const layer = mode === 'optimized' ? liftGroup(items.map((i) => i.el.id)) : null;
  const promote = !layer && items.length <= MAX_PROMOTED;
  if (promote) for (const i of items) i.node.classList.add('is-dragging');
  // With several selected, one box per element doubles the writes; hide them while moving
  const hideBoxes = items.length > 1;
  if (hideBoxes) overlayEl?.classList.add('is-moving');
  // Whole drag = one undo step (naive mode writes state on every event)
  beginHistory();

  gesture(e, grabbed, {
    onEvent: (ev) => {
      const t0 = performance.now();
      stats.events++;
      dx = (ev.clientX - start.px) / o.scale;
      dy = (ev.clientY - start.py) / o.scale;
      // Alt = move freely, like Canva
      snap = ev.altKey || !group ? null : snapBox(shiftAABB(group, dx, dy), targets, threshold);
      if (snap) {
        dx += snap.dx;
        dy += snap.dy;
      }
      if (mode === 'naive') {
        for (const i of items) update(i.el.id, { x: i.sx + dx, y: i.sy + dy });
        stats.domWrites += renderAllNaive();
        showGuides(snap?.guidesX ?? [], snap?.guidesY ?? []);
      }
      stats.ms += performance.now() - t0;
    },
    frame:
      mode === 'optimized'
        ? () => {
            showGuides(snap?.guidesX ?? [], snap?.guidesY ?? []);
            if (group && hideBoxes) positionGroup(shiftAABB(group, dx, dy));
            if (layer) {
              layer.style.transform = `translate(${dx}px,${dy}px)`;
              stats.domWrites++;
              return;
            }
            for (const i of items) {
              const t = toTransform({ x: i.sx + dx, y: i.sy + dy, rotation: i.el.rotation });
              i.node.style.transform = t;
              if (i.box && !hideBoxes) i.box.style.transform = t;
              stats.domWrites++;
            }
          }
        : undefined,
    end: () => {
      hideGuides();
      if (layer) dropGroup(layer);
      overlayEl?.classList.remove('is-moving');
      for (const i of items) {
        if (promote) i.node.classList.remove('is-dragging');
        if (mode === 'optimized' && (dx || dy)) update(i.el.id, { x: i.sx + dx, y: i.sy + dy });
      }
      endHistory();
      if (stats.events) {
        onStats({ mode, events: stats.events, domWrites: stats.domWrites, msPerEvent: stats.ms / stats.events });
      }
    },
  });
}

/**
 * @param {PointerEvent} e
 * @param {El} el
 * @param {Handle} handle
 * @param {PageOrigin} o
 */
function startResize(e, el, handle, o) {
  const node = getNode(el.id);
  const box = getBox(el.id);
  if (!node || !box) return;
  const startEl = { ...el };
  const isCorner = handle.length === 2;
  /** @type {Partial<El> | null} */
  let next = null;

  gesture(e, /** @type {Element} */ (e.target), {
    frame: (ev) => {
      // Corners keep proportion for images and text (like Canva); rects only with Shift
      const keepRatio = isCorner && (startEl.type !== 'rect' || ev.shiftKey);
      const r = resizeEl(startEl, handle, toPage(ev, o), { keepRatio });
      next = { ...r };
      // Text corners scale the font; text side handles only change the width
      if (startEl.type === 'text' && isCorner) next.fontSize = (startEl.fontSize ?? 48) * (r.w / startEl.w);
      applyEl(node, { ...startEl, ...next });
      if (startEl.type === 'text') {
        // New width/font may re-wrap the text: measure the real height and
        // keep the top edge fixed (one layout read per frame, one node only)
        const fitted = setHeightKeepTop({ ...startEl, ...next }, measureHeight(el.id));
        Object.assign(next, fitted);
        node.style.transform = toTransform({ ...startEl, ...next });
      }
      positionBox(box, { ...startEl, ...next });
    },
    end: () => {
      if (next) update(el.id, next);
    },
  });
}

/**
 * Rotation uses the angle *delta* since grab, so the element never jumps
 * no matter where the handle sits.
 * @param {PointerEvent} e
 * @param {El} el
 * @param {PageOrigin} o
 */
function startRotate(e, el, o) {
  const node = getNode(el.id);
  const box = getBox(el.id);
  if (!node || !box) return;
  const startEl = { ...el };
  const center = getCenter(startEl);
  const startAngle = angleFromPointer(center, toPage(e, o));
  /** @type {number | null} */
  let rotation = null;

  node.classList.add('is-dragging');
  gesture(e, /** @type {Element} */ (e.target), {
    frame: (ev) => {
      let r = startEl.rotation + angleFromPointer(center, toPage(ev, o)) - startAngle;
      if (ev.shiftKey) r = Math.round(r / 15) * 15;
      rotation = ((r % 360) + 360) % 360;
      const t = toTransform({ ...startEl, rotation });
      node.style.transform = t;
      box.style.transform = t;
    },
    end: () => {
      node.classList.remove('is-dragging');
      if (rotation !== null) update(el.id, { rotation });
    },
  });
}

/**
 * Arrow-key nudge, same idea as a drag: while the key is held only the DOM
 * moves (one layer for a neighbouring group), state is written once on release.
 * Key repeat (~30/s) is summed and drawn once per frame.
 * @type {{ items: { id: string, sx: number, sy: number, rotation: number }[], dx: number, dy: number,
 *   layer: HTMLElement | null, group: AABB | null, naive: boolean, queued: boolean } | null}
 */
let nudge = null;

/** @param {{ dx: number, dy: number }} d */
export function nudgeBy(d) {
  if (!nudge) {
    const items = getSelected()
      .map((id) => getById(id))
      .filter((el) => el !== undefined && !el.locked)
      .map((el) => ({ id: el.id, sx: el.x, sy: el.y, rotation: el.rotation }));
    if (!items.length) return;
    // Naive mode writes state every frame (it's the counter-example); one undo step anyway
    const naive = getRenderMode() === 'naive';
    if (naive) beginHistory();
    const many = items.length > 1;
    if (many) overlayEl?.classList.add('is-moving');
    nudge = {
      items, dx: 0, dy: 0, naive, queued: false,
      layer: many && !naive ? liftGroup(items.map((i) => i.id)) : null,
      group: many ? getGroupRect() : null,
    };
  }
  nudge.dx += d.dx;
  nudge.dy += d.dy;
  if (nudge.queued) return;
  nudge.queued = true;
  requestAnimationFrame(nudgeFrame);
}

function nudgeFrame() {
  if (!nudge) return;
  nudge.queued = false;
  const { dx, dy, items, layer, group, naive } = nudge;
  if (group) positionGroup(shiftAABB(group, dx, dy));
  if (naive) {
    for (const i of items) update(i.id, { x: i.sx + dx, y: i.sy + dy });
    renderAllNaive();
  } else if (layer) {
    layer.style.transform = `translate(${dx}px,${dy}px)`;
  } else {
    for (const i of items) {
      const t = toTransform({ x: i.sx + dx, y: i.sy + dy, rotation: i.rotation });
      const node = getNode(i.id);
      const box = getBox(i.id);
      if (node) node.style.transform = t;
      if (box) box.style.transform = t;
    }
  }
}

/** Key released (or another key pressed): commit as ONE undo step. */
export function endNudge() {
  if (!nudge) return;
  const n = nudge;
  nudge = null;
  if (n.layer) dropGroup(n.layer);
  overlayEl?.classList.remove('is-moving');
  if (n.naive) {
    for (const i of n.items) update(i.id, { x: i.sx + n.dx, y: i.sy + n.dy });
    endHistory();
  } else if (n.dx || n.dy) {
    transaction(() => {
      for (const i of n.items) update(i.id, { x: i.sx + n.dx, y: i.sy + n.dy });
    });
  }
}
