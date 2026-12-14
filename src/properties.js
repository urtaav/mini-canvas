// @ts-check
import { getById, getPage, setBackground, subscribe, update } from './state.js';
import { getSelected, isSelected, subscribeSelection } from './selection.js';
import { begin, end, transaction } from './history.js';
import { fitTextHeight } from './text-edit.js';
import { commonValue, nextFontSize } from './props.js';
import { FONT_GROUPS, ensureFont } from './fonts.js';
import { shapeDef } from './shapes.js';

/**
 * Floating properties bar (Canva-style): shows the controls that fit the
 * selection and writes changes through state.update, so undo works for free.
 * @typedef {import('./state.js').El} El
 */

const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));

let liveOpen = false;
/** Continuous controls (color picker, sliders): first input opens one undo step, change closes it */
function liveStart() {
  if (liveOpen) return;
  liveOpen = true;
  begin();
}
function liveEnd() {
  if (!liveOpen) return;
  liveOpen = false;
  end();
}

/**
 * What a toolbar group can target: the element type, plus for shapes whether
 * it is filled ("solid-shape": color + outline) or drawn ("line-shape": thickness).
 * @param {El} el
 */
function tagsOf(el) {
  if (el.type !== 'shape') return [el.type];
  return ['shape', shapeDef(el.shape ?? '')?.mode === 'stroke' ? 'line-shape' : 'solid-shape'];
}

/** @returns {El[]} */
function selectedEls() {
  return /** @type {El[]} */ (getSelected().map(getById).filter(Boolean));
}

/**
 * @param {(el: El) => Partial<El>} patch
 * @param {{ only?: El['type'], refit?: boolean }} [opts]
 */
function apply(patch, { only, refit = false } = {}) {
  for (const el of selectedEls()) {
    if (only && el.type !== only) continue;
    update(el.id, patch(el));
    // Font changes alter the text's height
    if (refit) fitTextHeight(el.id);
  }
}

/** @param {() => void} fn one click = one undo step */
const once = (fn) => transaction(fn);

export function mountProperties() {
  const bar = /** @type {HTMLElement} */ ($('props'));
  const groups = /** @type {NodeListOf<HTMLElement>} */ (bar.querySelectorAll('[data-for]'));
  const font = /** @type {HTMLSelectElement} */ ($('p-font'));
  const size = /** @type {HTMLInputElement} */ ($('p-size'));
  const color = /** @type {HTMLInputElement} */ ($('p-color'));
  const bold = /** @type {HTMLButtonElement} */ ($('p-bold'));
  const italic = /** @type {HTMLButtonElement} */ ($('p-italic'));
  const aligns = /** @type {NodeListOf<HTMLButtonElement>} */ (bar.querySelectorAll('[data-align]'));
  const fill = /** @type {HTMLInputElement} */ ($('p-fill'));
  const radius = /** @type {HTMLInputElement} */ ($('p-radius'));
  const opacity = /** @type {HTMLInputElement} */ ($('p-opacity'));
  const opacityOut = /** @type {HTMLOutputElement} */ ($('p-opacity-out'));
  const bg = /** @type {HTMLInputElement} */ ($('p-bg'));
  const stroke = /** @type {HTMLInputElement} */ ($('p-stroke'));
  const strokeW = /** @type {HTMLInputElement} */ ($('p-stroke-w'));
  const lineW = /** @type {HTMLInputElement} */ ($('p-line-w'));

  /**
   * @param {HTMLInputElement} input
   * @param {boolean} [mixed] selection has different colors: don't pretend it's one
   */
  const paintSwatch = (input, mixed = false) => {
    input.parentElement?.style.setProperty('--swatch', input.value);
    input.parentElement?.classList.toggle('is-mixed', mixed);
  };

  // ---- state -> controls ----
  const sync = () => {
    const els = selectedEls();
    // Nothing selected = the page is: its color, like clicking Canva's background
    const locked = els.some((e) => e.locked);
    /** @param {string} key "page", "locked", "any" or element types ("rect image") */
    const fits = (key) => {
      if (key === 'page') return els.length === 0;
      if (key === 'locked') return locked;
      if (!els.length || locked) return false;
      const keys = key.split(' ');
      return key === 'any' || els.every((e) => tagsOf(e).some((t) => keys.includes(t)));
    };
    bar.hidden = false;
    for (const g of groups) g.hidden = !fits(/** @type {string} */ (g.dataset.for));
    if (!els.length) {
      bg.value = getPage().background ?? '#ffffff';
      paintSwatch(bg);
      return;
    }
    const allOf = (/** @type {El['type']} */ t) => els.every((e) => e.type === t);

    if (allOf('text')) {
      font.value = commonValue(els, 'font', 'sans') ?? 'sans';
      const fs = commonValue(els, 'fontSize', 48);
      size.value = fs === null ? '' : String(Math.round(fs));
      size.placeholder = fs === null ? '—' : '';
      const c = commonValue(els, 'color', '#000000');
      color.value = c ?? '#000000';
      paintSwatch(color, c === null);
      bold.setAttribute('aria-pressed', String(els.every((e) => (e.fontWeight ?? 400) >= 600)));
      italic.setAttribute('aria-pressed', String(els.every((e) => !!e.italic)));
      const al = commonValue(els, 'align', 'left');
      for (const b of aligns) b.setAttribute('aria-pressed', String(b.dataset.align === al));
    }
    if (els.every((e) => e.type === 'rect' || e.type === 'shape')) {
      const f = commonValue(els, 'fill', '#cccccc');
      fill.value = f ?? '#cccccc';
      paintSwatch(fill, f === null);
    }
    if (allOf('shape')) {
      const sc = commonValue(els, 'stroke', '#17181c');
      stroke.value = sc ?? '#17181c';
      paintSwatch(stroke, sc === null);
      strokeW.value = String(Math.round(els[0].stroke ? els[0].strokeWidth ?? 0 : 0));
      lineW.value = String(Math.round(els[0].strokeWidth ?? 6));
    }
    if (els.every((e) => e.type === 'rect' || e.type === 'image')) {
      const r = els[0];
      radius.value = String(Math.round(((r.radius ?? 0) / Math.min(r.w, r.h)) * 100));
    }
    const op = commonValue(els, 'opacity', 1) ?? 1;
    opacity.value = String(Math.round(op * 100));
    opacityOut.value = `${Math.round(op * 100)}%`;
  };

  // Many updates (naive drag, undo of 200) -> one sync per frame
  let frame = false;
  const scheduleSync = () => {
    if (frame) return;
    frame = true;
    requestAnimationFrame(() => {
      frame = false;
      sync();
    });
  };
  subscribeSelection(scheduleSync);
  subscribe((id, kind) => {
    // O(1): committing a 2000-element move calls this 2000 times
    if (!frame && (kind === 'page' || isSelected(id))) scheduleSync();
  });

  // ---- controls -> state ----
  // Each option shows its own typeface, grouped like Canva's picker
  font.replaceChildren(
    ...FONT_GROUPS.map((g) => {
      const og = document.createElement('optgroup');
      og.label = g.label;
      for (const f of g.fonts) {
        const o = new Option(f.name, f.key);
        o.style.fontFamily = f.css;
        og.append(o);
      }
      return og;
    }),
  );
  font.addEventListener('change', async () => {
    const key = font.value;
    // Load first: the height refit must measure the real font, not the fallback
    await ensureFont(key);
    once(() => apply(() => ({ font: key }), { only: 'text', refit: true }));
  });

  const setSize = (/** @type {(el: El) => number} */ fn) =>
    once(() => apply((el) => ({ fontSize: Math.min(400, Math.max(8, fn(el))) }), { only: 'text', refit: true }));
  size.addEventListener('change', () => {
    const v = Number(size.value);
    if (v) setSize(() => v);
  });
  $('p-size-up').addEventListener('click', () => setSize((el) => nextFontSize(el.fontSize ?? 48, 1)));
  $('p-size-down').addEventListener('click', () => setSize((el) => nextFontSize(el.fontSize ?? 48, -1)));

  color.addEventListener('input', () => {
    liveStart();
    paintSwatch(color);
    apply(() => ({ color: color.value }), { only: 'text' });
  });
  color.addEventListener('change', liveEnd);

  const toggleBold = () => {
    const on = bold.getAttribute('aria-pressed') !== 'true';
    once(() => apply(() => ({ fontWeight: on ? 700 : 400 }), { only: 'text', refit: true }));
  };
  const toggleItalic = () => {
    const on = italic.getAttribute('aria-pressed') !== 'true';
    once(() => apply(() => ({ italic: on }), { only: 'text', refit: true }));
  };
  bold.addEventListener('click', toggleBold);
  italic.addEventListener('click', toggleItalic);

  for (const b of aligns) {
    b.addEventListener('click', () =>
      once(() => apply(() => ({ align: /** @type {El['align']} */ (b.dataset.align) }), { only: 'text' })),
    );
  }

  fill.addEventListener('input', () => {
    liveStart();
    paintSwatch(fill);
    apply((el) => (el.type === 'rect' || el.type === 'shape' ? { fill: fill.value } : {}));
  });
  fill.addEventListener('change', liveEnd);

  radius.addEventListener('input', () => {
    liveStart();
    // Slider is % of the short side: 50% = circle/pill, whatever the size
    apply((el) => (el.type === 'text' ? {} : { radius: (Number(radius.value) / 100) * Math.min(el.w, el.h) }));
  });

  stroke.addEventListener('input', () => {
    liveStart();
    paintSwatch(stroke);
    // Picking an outline color with no outline yet: give it a visible one
    apply((el) => ({ stroke: stroke.value, ...(el.stroke ? {} : { strokeWidth: Math.max(el.strokeWidth ?? 0, 4) }) }), { only: 'shape' });
    if (Number(strokeW.value) === 0) strokeW.value = '4';
  });
  stroke.addEventListener('change', liveEnd);
  strokeW.addEventListener('input', () => {
    liveStart();
    apply((el) => ({ strokeWidth: Number(strokeW.value), ...(el.stroke ? {} : { stroke: stroke.value }) }), { only: 'shape' });
  });
  strokeW.addEventListener('change', liveEnd);
  lineW.addEventListener('input', () => {
    liveStart();
    apply(() => ({ strokeWidth: Number(lineW.value) }), { only: 'shape' });
  });
  lineW.addEventListener('change', liveEnd);

  bg.addEventListener('input', () => {
    liveStart();
    paintSwatch(bg);
    setBackground(bg.value);
  });
  bg.addEventListener('change', liveEnd);

  $('p-flip-h').addEventListener('click', () => once(() => apply((el) => ({ flipX: !el.flipX }), { only: 'image' })));
  $('p-flip-v').addEventListener('click', () => once(() => apply((el) => ({ flipY: !el.flipY }), { only: 'image' })));
  $('p-unlock').addEventListener('click', () => once(() => apply(() => ({ locked: false }))));
  radius.addEventListener('change', liveEnd);

  opacity.addEventListener('input', () => {
    liveStart();
    opacityOut.value = `${opacity.value}%`;
    apply(() => ({ opacity: Number(opacity.value) / 100 }));
  });
  opacity.addEventListener('change', liveEnd);

  // Safety: if a picker closes without "change", don't leave the step open
  for (const el of [color, fill, radius, opacity, bg, stroke, strokeW, lineW]) el.addEventListener('blur', liveEnd);

  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || bar.hidden) return;
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest('input, select, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    if (!selectedEls().every((el) => el.type === 'text')) return;
    if (e.key.toLowerCase() === 'b') {
      e.preventDefault();
      toggleBold();
    } else if (e.key.toLowerCase() === 'i') {
      e.preventDefault();
      toggleItalic();
    }
  });

  sync();
}
