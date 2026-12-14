// @ts-check
// Crop mode (Canva's "Recortar"): double click an image, drag the picture to
// choose what shows, drag the handles to move the frame, zoom with the slider.
// Like a drag, only the DOM changes while cropping; "Listo" writes one undo step.
import { getById, subscribe, update } from './state.js';
import { applyEl, getNode, imageOf, placeCropped, toTransform } from './render.js';
import { getBox, getSelected, positionBox, setSelection, subscribeSelection } from './selection.js';
import { gesture, toPage } from './interactions.js';
import { transaction } from './history.js';
import { getCenter, resizeEl, rotatePoint } from './geometry.js';
import { NO_CROP, cropForFrame, panCrop, placeImage } from './paint.js';

/**
 * @typedef {import('./state.js').El} El
 * @typedef {import('./paint.js').Crop} Crop
 * @typedef {{ x: number, y: number, w: number, h: number, crop: Crop }} Draft
 * @typedef {{ left: number, top: number, scale: number }} PageOrigin
 */

/** @type {{ id: string, node: HTMLElement, start: El, crop0: Crop, nw: number, nh: number, draft: Draft, ghost: HTMLElement } | null} */
let session = null;
/** Our own commit fires state events: don't treat them as "someone else changed it" */
let committing = false;

/** @type {HTMLElement} */
let overlayEl;
/** @type {() => PageOrigin} */
let originOf;
/** @type {HTMLInputElement} */
let zoomInput;

/**
 * @param {{ content: HTMLElement, overlay: HTMLElement, workspace: HTMLElement, getPageOrigin: () => PageOrigin }} opts
 */
export function mountCrop({ content, overlay, workspace, getPageOrigin }) {
  overlayEl = overlay;
  originOf = getPageOrigin;
  zoomInput = /** @type {HTMLInputElement} */ (document.getElementById('p-crop-zoom'));

  content.addEventListener('dblclick', (e) => {
    const node = /** @type {HTMLElement | null} */ ((/** @type {Element} */ (e.target)).closest('.el-image'));
    if (node?.dataset.id) startCrop(node.dataset.id);
  });

  // Capture: while cropping, a press on the picture pans it instead of moving
  // the element; anywhere else applies the crop and carries on as usual
  content.addEventListener('pointerdown', (e) => {
    if (!session) return;
    if (e.button === 0 && session.node.contains(/** @type {Node} */ (e.target))) {
      e.preventDefault();
      e.stopPropagation();
      startPan(e);
    } else {
      finishCrop(true);
    }
  }, true);
  overlay.addEventListener('pointerdown', (e) => {
    const handle = /** @type {HTMLElement} */ (e.target).dataset.handle;
    if (!session || e.button !== 0 || !handle || handle === 'rotate') return;
    e.preventDefault();
    e.stopPropagation();
    startFrame(e, /** @type {import('./geometry.js').Handle} */ (handle));
  }, true);
  workspace.addEventListener('pointerdown', (e) => {
    if (session && e.target === workspace) finishCrop(true);
  }, true);

  window.addEventListener('keydown', (e) => {
    if (!session) return;
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    // Page zoom keeps working; everything else (Delete, arrows, undo...) waits
    if (mod && ['+', '=', '-', '0'].includes(e.key)) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault();
      finishCrop(e.key === 'Enter');
    }
  }, true);

  // Something else took over (undo button, layers panel, another tool)
  subscribe((id) => {
    if (session && !committing && id === session.id) finishCrop(false);
  });
  subscribeSelection(() => {
    if (!session) return;
    const sel = getSelected();
    if (sel.length !== 1 || sel[0] !== session.id) finishCrop(true);
  });

  zoomInput.addEventListener('input', () => {
    if (!session) return;
    const zoom = Number(zoomInput.value) / 100;
    setDraft({ ...session.draft, crop: { ...session.draft.crop, zoom } });
  });
  document.getElementById('p-crop-reset')?.addEventListener('click', () => {
    if (session) setDraft({ ...session.draft, crop: { ...NO_CROP } });
  });
  document.getElementById('p-crop-done')?.addEventListener('click', () => finishCrop(true));
  document.getElementById('p-crop')?.addEventListener('click', () => {
    const [id] = getSelected();
    if (id) startCrop(id);
  });
}

/** Single unlocked image whose picture has loaded */
export function canCrop(/** @type {string | undefined} */ id) {
  const el = id ? getById(id) : undefined;
  return Boolean(el && el.type === 'image' && !el.locked && imageOf(getNode(el.id))?.naturalWidth);
}

/** @param {string} id */
export function startCrop(id) {
  if (session?.id === id || !canCrop(id)) return;
  if (session) finishCrop(true);
  const el = /** @type {El} */ (getById(id));
  const node = /** @type {HTMLElement} */ (getNode(id));
  const img = /** @type {HTMLImageElement} */ (imageOf(node));
  setSelection([id]);

  // The whole picture, dimmed, right behind the element: shows what's outside the frame
  const ghost = document.createElement('div');
  ghost.className = 'crop-ghost';
  const gimg = /** @type {HTMLImageElement} */ (img.cloneNode());
  ghost.append(gimg);
  node.before(ghost);

  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const crop = placeImage(nw, nh, el.w, el.h, el.crop).crop;
  session = { id, node, start: { ...el }, nw, nh, crop0: crop, draft: { x: el.x, y: el.y, w: el.w, h: el.h, crop }, ghost };
  overlayEl.classList.add('is-cropping');
  node.classList.add('is-cropping');
  document.body.dataset.cropping = '';
  setDraft(session.draft);
}

/** @param {boolean} apply true = "Listo", false = cancel */
export function finishCrop(apply) {
  if (!session) return;
  const { id, node, start, crop0, draft, ghost } = session;
  session = null;
  ghost.remove();
  overlayEl.classList.remove('is-cropping');
  node.classList.remove('is-cropping');
  delete document.body.dataset.cropping;
  const moved = ['x', 'y', 'w', 'h'].some((k) => Math.abs(/** @type {any} */ (draft)[k] - /** @type {any} */ (start)[k]) > 0.01);
  const recropped = ['cx', 'cy', 'zoom'].some((k) => Math.abs(/** @type {any} */ (draft.crop)[k] - /** @type {any} */ (crop0)[k]) > 1e-4);
  const el = getById(id);
  if (apply && el && (moved || recropped)) {
    committing = true;
    try {
      transaction(() => update(id, { x: draft.x, y: draft.y, w: draft.w, h: draft.h, crop: draft.crop }));
    } finally {
      committing = false;
    }
  } else if (el) {
    applyEl(node, el);
    const box = getBox(id);
    if (box) positionBox(box, el);
  }
}

/**
 * Show a draft: the element, its box and the dimmed full picture.
 * @param {Draft} next
 */
function setDraft(next) {
  if (!session) return;
  const { nw, nh, start, node, ghost } = session;
  // Clamp once here so every view (slider, ghost, element) agrees
  const crop = placeImage(nw, nh, next.w, next.h, next.crop).crop;
  session.draft = { ...next, crop };
  const el = { ...start, ...session.draft };
  applyEl(node, el);
  const box = getBox(session.id);
  if (box) positionBox(box, el);
  ghost.style.width = `${el.w}px`;
  ghost.style.height = `${el.h}px`;
  ghost.style.transform = toTransform(el);
  const gimg = /** @type {HTMLImageElement} */ (ghost.firstElementChild);
  placeCropped(gimg, el);
  gimg.style.scale = el.flipX || el.flipY ? `${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1}` : '';
  zoomInput.value = String(Math.round(crop.zoom * 100));
}

/**
 * Where the picture is drawn, in the box's own (unrotated) coords as seen on
 * screen: a flipped box mirrors its content, so mirror the offset too.
 * @param {Draft} d
 */
function shownPicture(d) {
  if (!session) throw new Error('no crop session');
  const p = placeImage(session.nw, session.nh, d.w, d.h, d.crop);
  return {
    x: session.start.flipX ? d.w - p.dx - p.dw : p.dx,
    y: session.start.flipY ? d.h - p.dy - p.dh : p.dy,
    w: p.dw,
    h: p.dh,
  };
}

/**
 * Drag inside the frame: the picture follows the pointer.
 * @param {PointerEvent} e
 */
function startPan(e) {
  if (!session) return;
  const o = originOf();
  const base = session.draft;
  const p0 = toPage(e, o);
  const rot = session.start.rotation;
  const { flipX, flipY } = session.start;
  gesture(e, /** @type {Element} */ (e.target), {
    frame: (ev) => {
      if (!session) return;
      const p = toPage(ev, o);
      // Pointer movement in the box's axes, then in the picture's (un-flipped) axes
      const m = rotatePoint({ x: p.x - p0.x, y: p.y - p0.y }, -rot);
      const crop = panCrop(session.nw, session.nh, base.w, base.h, base.crop, flipX ? -m.x : m.x, flipY ? -m.y : m.y);
      setDraft({ ...base, crop });
    },
    end: () => {},
  });
}

/**
 * Drag a handle: the picture stays where it is on the page, the frame moves.
 * @param {PointerEvent} e
 * @param {import('./geometry.js').Handle} handle
 */
function startFrame(e, handle) {
  if (!session) return;
  const o = originOf();
  const base = { ...session.draft, rotation: session.start.rotation };
  const picture = shownPicture(session.draft);
  const c0 = getCenter(base);
  const { flipX, flipY } = session.start;
  gesture(e, /** @type {Element} */ (e.target), {
    frame: (ev) => {
      if (!session) return;
      const r = resizeEl(base, handle, toPage(ev, o), { minSize: 20 });
      // New frame in the old box's own coords (where the picture is known)
      const off = rotatePoint({ x: r.x + r.w / 2 - c0.x, y: r.y + r.h / 2 - c0.y }, -base.rotation);
      const wanted = { x: base.w / 2 + off.x - r.w / 2, y: base.h / 2 + off.y - r.h / 2, w: r.w, h: r.h };
      const { frame: f, crop } = cropForFrame(session.nw, session.nh, picture, wanted);
      // Back to page coords: the frame's center, rotated like the element
      const fc = rotatePoint({ x: f.x + f.w / 2 - base.w / 2, y: f.y + f.h / 2 - base.h / 2 }, base.rotation);
      setDraft({
        x: c0.x + fc.x - f.w / 2, y: c0.y + fc.y - f.h / 2, w: f.w, h: f.h,
        // cropForFrame measures on the picture as shown; a flip mirrors it back
        crop: { zoom: crop.zoom, cx: flipX ? 1 - crop.cx : crop.cx, cy: flipY ? 1 - crop.cy : crop.cy },
      });
    },
    end: () => {},
  });
}
