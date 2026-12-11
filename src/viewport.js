// @ts-check
import { fitView, zoomAt } from './geometry.js';
import { setScreenScale } from './selection.js';

/** @typedef {import('./geometry.js').View} View */

const FIT_PAD = 32;
/** Height reserved for the floating properties bar */
const TOOLBAR_SPACE = 52;
const STEP = 1.25;

/** @type {View} */
let view = { scale: 1, x: 0, y: 0 };
/** While true, resizing the window re-fits the page. Any manual zoom/pan turns it off. */
let fitMode = true;

/** @type {HTMLElement} */ let workspace;
/** @type {HTMLElement} */ let page;
/** @type {HTMLElement} */ let overlay;
/** @type {HTMLElement} */ let label;
/** @type {{ w: number, h: number }} */
let pageSize = { w: 1080, h: 1080 };
/** Workspace position on screen, cached on resize so wheel events don't read layout */
let wsRect = { left: 0, top: 0, w: 0, h: 0 };
let frameRequested = false;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let zoomIdle;
let spaceDown = false;

export function getView() {
  return view;
}

/**
 * Zoom and pan are ONE transform on the page container. Elements, handles
 * and guides inside it never change; the browser just scales the layer.
 * @param {{ workspace: HTMLElement, page: HTMLElement, label: HTMLElement, size: { w: number, h: number } }} opts
 */
export function mountViewport(opts) {
  ({ workspace, page, label } = opts);
  overlay = /** @type {HTMLElement} */ (page.querySelector('.overlay'));
  pageSize = opts.size;

  new ResizeObserver(() => {
    const r = workspace.getBoundingClientRect();
    wsRect = { left: r.left, top: r.top, w: r.width, h: r.height };
    if (fitMode) setView(fitPage(), true);
  }).observe(workspace);

  workspace.addEventListener('wheel', onWheel, { passive: false });
  setupPan();
  setupButtons();
  setupKeys();
}

/**
 * @param {View} next
 * @param {boolean} [fit]
 */
function setView(next, fit = false) {
  view = next;
  fitMode = fit;
  // Many wheel events per frame -> one style write per frame
  if (frameRequested) return;
  frameRequested = true;
  requestAnimationFrame(() => {
    frameRequested = false;
    page.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    // Handles/guides keep a constant size on screen. Set on the overlay, NOT the
    // page: a custom property is inherited, so on .page every element would get
    // its style recalculated on each zoom frame (measured: 25 ms/frame with 2000).
    overlay.style.setProperty('--inv', String(1 / view.scale));
    setScreenScale(view.scale);
    label.textContent = `${Math.round(view.scale * 100)}%`;
  });
}

/**
 * Whole page visible, leaving room at the top for the floating properties bar
 * so it never covers the page edge.
 */
function fitPage() {
  const v = fitView({ w: wsRect.w, h: wsRect.h - TOOLBAR_SPACE }, pageSize, FIT_PAD);
  return { ...v, y: v.y + TOOLBAR_SPACE };
}

/** @param {number} factor */
function zoomCenter(factor) {
  setView(zoomAt(view, factor, { x: wsRect.w / 2, y: wsRect.h / 2 }));
}

/**
 * Ctrl/⌘ + wheel (also trackpad pinch, which the browser reports as ctrl+wheel) = zoom at cursor.
 * Plain wheel = pan; Shift + wheel = horizontal pan.
 * @param {WheelEvent} e
 */
function onWheel(e) {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    const cursor = { x: e.clientX - wsRect.left, y: e.clientY - wsRect.top };
    setView(zoomAt(view, Math.exp(-e.deltaY * 0.0015), cursor));
    markZooming();
  } else {
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
    setView({ ...view, x: view.x - dx, y: view.y - dy });
  }
}

/**
 * While zooming continuously, keep the page on its own GPU layer: scaling is
 * then just compositing (fast, a bit blurry). When the user stops, drop it so
 * the browser re-paints text sharp at the new size.
 */
function markZooming() {
  page.classList.add('is-zooming');
  clearTimeout(zoomIdle);
  zoomIdle = setTimeout(() => page.classList.remove('is-zooming'), 150);
}

/** Space + drag, or middle button drag. Capture phase so elements don't start a move. */
function setupPan() {
  workspace.addEventListener(
    'pointerdown',
    (e) => {
      if (!(spaceDown && e.button === 0) && e.button !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      workspace.setPointerCapture(e.pointerId);
      workspace.classList.add('is-panning');
      const start = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };

      /** @param {PointerEvent} ev */
      const onMove = (ev) => setView({ ...view, x: start.x + ev.clientX - start.px, y: start.y + ev.clientY - start.py });
      const onUp = () => {
        workspace.classList.remove('is-panning');
        workspace.removeEventListener('pointermove', onMove);
        workspace.removeEventListener('pointerup', onUp);
        workspace.removeEventListener('pointercancel', onUp);
      };
      workspace.addEventListener('pointermove', onMove);
      workspace.addEventListener('pointerup', onUp);
      workspace.addEventListener('pointercancel', onUp);
    },
    true,
  );
}

function setupButtons() {
  for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-zoom]'))) {
    b.addEventListener('click', () => {
      if (b.dataset.zoom === 'in') zoomCenter(STEP);
      else if (b.dataset.zoom === 'out') zoomCenter(1 / STEP);
      else setView(fitPage(), true);
    });
  }
}

/** @param {EventTarget | null} t */
function isTyping(t) {
  return t instanceof HTMLElement && !!t.closest('input, select, textarea, button, [contenteditable="true"], [contenteditable="plaintext-only"]');
}

function setupKeys() {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !isTyping(e.target)) {
      e.preventDefault(); // no page scroll
      if (!spaceDown) {
        spaceDown = true;
        workspace.classList.add('can-pan');
      }
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    // Take over Ctrl +/-/0 so the browser zooms the design, not the whole UI
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomCenter(STEP);
    } else if (e.key === '-') {
      e.preventDefault();
      zoomCenter(1 / STEP);
    } else if (e.key === '0') {
      e.preventDefault();
      setView(fitPage(), true);
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      spaceDown = false;
      workspace.classList.remove('can-pan');
    }
  });
  // Releasing space outside the window would leave pan mode stuck
  window.addEventListener('blur', () => {
    spaceDown = false;
    workspace.classList.remove('can-pan');
  });
}
