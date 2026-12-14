// @ts-check
import { add, duplicate, getById, getElements, getPage, remove, reorder, subscribe } from './state.js';
import { putAsset } from './storage.js';
import { clearSelection, getSelected, setSelection, subscribeSelection, toggle } from './selection.js';
import { fitTextHeight } from './text-edit.js';
import { canRedo, canUndo, redo, subscribeHistory, transaction, undo } from './history.js';
import { endNudge, nudgeBy } from './interactions.js';
import { arrowDelta } from './geometry.js';
import { SHAPES, findShapes } from './shapes.js';

/**
 * @typedef {import('./state.js').El} El
 * @typedef {import('./state.js').ReorderOp} ReorderOp
 */

const COLORS = ['#17181c', '#6b4eff', '#ef476f', '#ff7a59', '#ffd166', '#06d6a0', '#118ab2', '#ffffff'];
const TEXT_PRESETS = {
  title: { text: 'Añade un título', fontSize: 96, fontWeight: 800 },
  subtitle: { text: 'Añade un subtítulo', fontSize: 56, fontWeight: 600 },
  body: { text: 'Añade un párrafo de texto', fontSize: 32, fontWeight: 400 },
};

const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));

let shapeColor = COLORS[1];

export function mountPanels() {
  setupTabs();
  setupTextPresets();
  setupImages();
  setupShapes();
  setupContextActions();
  setupHistoryButtons();
  setupLayers();
  setupKeyboard();
}

/** Add on top, centered in the page, and select it (like Canva). */
function addCentered(/** @type {Omit<El, 'id' | 'x' | 'y' | 'rotation'>} */ data) {
  const { w, h } = getPage();
  const el = add({ ...data, x: (w - data.w) / 2, y: (h - data.h) / 2, rotation: 0 });
  setSelection([el.id]);
  return el;
}

function setupTabs() {
  const buttons = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.rail-btn'));
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === btn));
      for (const s of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('[data-panel]'))) {
        s.hidden = s.dataset.panel !== btn.dataset.tab;
      }
    });
  }
}

function setupTextPresets() {
  for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-add]'))) {
    btn.addEventListener('click', () => {
      const kind = /** @type {keyof typeof TEXT_PRESETS} */ (btn.dataset.add);
      addText(TEXT_PRESETS[kind].text, kind);
    });
  }
}

/**
 * Text added centered with a preset's style (buttons, and text pasted from elsewhere).
 * @param {string} text
 * @param {keyof typeof TEXT_PRESETS} [kind]
 */
export function addText(text, kind = 'body') {
  const p = { ...TEXT_PRESETS[kind], text };
  // Width is a rough guess from the longest line; height is measured
  const longest = Math.max(...text.split('\n').map((l) => l.length));
  const w = Math.max(80, Math.min(900, longest * p.fontSize * 0.55));
  // add + measured height = one undo step
  transaction(() => {
    const el = addCentered({ type: 'text', w, h: p.fontSize * 1.2, color: '#1b2030', ...p });
    fitTextHeight(el.id);
  });
}

function setupImages() {
  const input = /** @type {HTMLInputElement} */ ($('#file'));
  input.addEventListener('change', async () => {
    for (const file of input.files ?? []) await addImageFile(file);
    input.value = '';
  });
  for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-sample]'))) {
    btn.addEventListener('click', () => addImage(/** @type {string} */ (btn.dataset.sample)));
  }
}

/**
 * Image from the computer (upload or pasted). Object URL: the file stays in
 * the browser, nothing is uploaded. The original blob goes to IndexedDB so
 * the design survives a reload.
 * @param {File} file
 */
export async function addImageFile(file) {
  if (!file.type.startsWith('image/')) return;
  /** @type {string | undefined} */
  let asset;
  try {
    asset = await putAsset(file);
  } catch (e) {
    console.warn('La imagen no se pudo guardar; se verá hasta recargar', e);
  }
  await addImage(URL.createObjectURL(file), asset);
}

/**
 * Decode before inserting: the image appears already painted instead of
 * blocking the first frame while the browser decodes it.
 * @param {string} src
 * @param {string} [asset] stored blob id (uploads only)
 */
async function addImage(src, asset) {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
  } catch {
    console.warn('No se pudo leer la imagen', src);
    return;
  }
  // Fit into a 600px box: shrinks big photos and grows tiny ones
  // (SVGs without width/height report a 150px default height)
  const max = 600;
  const nw = img.naturalWidth || max;
  const nh = img.naturalHeight || max;
  const ratio = max / Math.max(nw, nh);
  addCentered({ type: 'image', src, w: nw * ratio, h: nh * ratio, ...(asset ? { asset } : {}) });
}

function setupShapes() {
  const colors = $('#colors');
  const shapes = $('[data-panel="shapes"]');
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.background = c;
    b.setAttribute('aria-label', `Color ${c}`);
    b.setAttribute('aria-pressed', String(c === shapeColor));
    b.addEventListener('click', () => {
      shapeColor = c;
      for (const x of colors.children) x.setAttribute('aria-pressed', String(x === b));
      shapes.style.setProperty('--shape-color', c);
    });
    colors.append(b);
  }
  shapes.style.setProperty('--shape-color', shapeColor);

  for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-shape]'))) {
    btn.addEventListener('click', () => {
      const size = 300;
      const radius = { square: 0, rounded: 48, circle: size / 2 }[/** @type {'square'} */ (btn.dataset.shape)];
      addCentered({ type: 'rect', w: size, h: size, fill: shapeColor, radius });
    });
  }
  setupElements();
}

/** Default thickness in page px: lines read well at 6, icons at ~1/16 of their size */
const ICON_SIZE = 200;
const STROKE = { line: 6, icon: 12 };

/** Catalog buttons (figuras, líneas, íconos) + search box */
function setupElements() {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  for (const [key, s] of Object.entries(SHAPES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.catalog = key;
    b.title = s.name;
    b.setAttribute('aria-label', s.name);
    // Preview drawn from the same path the element will use
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${s.vb} ${s.vb}`);
    svg.setAttribute('aria-hidden', 'true');
    if (s.group === 'line') svg.setAttribute('preserveAspectRatio', 'none');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', s.d);
    if (s.rule) path.setAttribute('fill-rule', s.rule);
    path.setAttribute('class', s.mode === 'fill' ? 'pv-fill' : 'pv-stroke');
    if (s.dash) path.setAttribute('stroke-dasharray', '6 4');
    svg.append(path);
    b.append(svg);
    b.addEventListener('click', () => {
      const size = s.group === 'icon' ? ICON_SIZE : 300;
      addCentered({
        type: 'shape', shape: key, fill: shapeColor, w: s.w ?? size, h: s.h ?? size,
        ...(s.mode === 'stroke' ? { strokeWidth: STROKE[/** @type {'line' | 'icon'} */ (s.group)] } : {}),
      });
    });
    $(`#shapes-${s.group}`).append(b);
  }

  const search = /** @type {HTMLInputElement} */ ($('#el-search'));
  const empty = $('#el-empty');
  const norm = (/** @type {string} */ t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  search.addEventListener('input', () => {
    const q = search.value.trim();
    const hits = new Set(findShapes(q).map((s) => s.key));
    for (const group of ['shape', 'line', 'icon']) {
      const grid = $(`#shapes-${group}`);
      let shown = 0;
      for (const b of /** @type {HTMLCollectionOf<HTMLElement>} */ (grid.children)) {
        // The three rect presets aren't in the catalog: they search by their own words
        const ok = b.dataset.catalog ? hits.has(b.dataset.catalog) : !q || norm(b.dataset.search ?? '').includes(norm(q));
        b.hidden = !ok;
        if (ok) shown++;
      }
      grid.hidden = shown === 0;
      $(`[data-group-title="${group}"]`).hidden = shown === 0;
    }
    const none = [...document.querySelectorAll('[data-shape], [data-catalog]')].every((b) => /** @type {HTMLElement} */ (b).hidden);
    empty.hidden = !none;
    empty.textContent = none ? `Nada coincide con "${q}". Prueba con otra palabra.` : '';
  });
}

/**
 * Toolbar, keyboard and right-click menu all end here.
 * @param {string} action delete | duplicate | front | back | forward | backward
 */
export function runAction(action) {
  const ids = getSelected();
  if (!ids.length) return;
  // Deleting/moving 5 elements is one action -> one undo step
  transaction(() => runOn(action, ids));
}

/**
 * @param {string} action
 * @param {string[]} ids
 */
function runOn(action, ids) {
  if (action === 'delete') {
    // Locked means "don't touch": unlock first, like Canva
    for (const id of ids) if (!getById(id)?.locked) remove(id);
  } else if (action === 'duplicate') {
    const copies = ids.map((id) => duplicate(id)?.id).filter((x) => x !== undefined);
    setSelection(/** @type {string[]} */ (copies));
  } else {
    // Keep relative order: going up, move the top-most first; going down, the bottom-most first
    const order = getElements().map((e) => e.id).filter((id) => ids.includes(id));
    const seq = action === 'front' || action === 'forward' ? order.reverse() : order;
    for (const id of seq) reorder(id, /** @type {ReorderOp} */ (action));
  }
}

function setupContextActions() {
  const bar = $('#context');
  const buttons = /** @type {NodeListOf<HTMLButtonElement>} */ (bar.querySelectorAll('button'));
  const sync = () => {
    const none = getSelected().length === 0;
    for (const b of buttons) b.disabled = none;
  };
  for (const b of buttons) b.addEventListener('click', () => runAction(/** @type {string} */ (b.dataset.action)));
  subscribeSelection(sync);
  sync();
}

function setupHistoryButtons() {
  const btnUndo = /** @type {HTMLButtonElement} */ ($('#btn-undo'));
  const btnRedo = /** @type {HTMLButtonElement} */ ($('#btn-redo'));
  btnUndo.addEventListener('click', undo);
  btnRedo.addEventListener('click', redo);
  const sync = () => {
    btnUndo.disabled = !canUndo();
    btnRedo.disabled = !canRedo();
  };
  subscribeHistory(sync);
  sync();
}

function setupLayers() {
  const list = $('#layers');
  const section = /** @type {HTMLElement} */ (list.closest('section'));
  /** @type {Map<string, HTMLButtonElement>} */
  const rows = new Map();
  /** @type {Set<string>} selection currently painted in the list */
  let shown = new Set();
  let structureDirty = true;
  let frameRequested = false;

  /**
   * Coalesce: adding 2000 elements fires 2000 events, but the list is
   * rebuilt at most once per frame, and not at all while the panel is hidden.
   */
  const schedule = () => {
    if (frameRequested) return;
    frameRequested = true;
    requestAnimationFrame(() => {
      frameRequested = false;
      if (section.hidden) return; // drawn when the tab opens
      if (structureDirty) rebuild();
      else paintSelection();
    });
  };

  // Selection change: flip aria-selected on the rows that changed, no rebuild
  const paintSelection = () => {
    const next = new Set(getSelected());
    for (const id of shown) if (!next.has(id)) rows.get(id)?.setAttribute('aria-selected', 'false');
    for (const id of next) if (!shown.has(id)) rows.get(id)?.setAttribute('aria-selected', 'true');
    shown = next;
  };

  const rebuild = () => {
    structureDirty = false;
    rows.clear();
    const selected = new Set(getSelected());
    shown = selected;
    const items = [...getElements()].reverse().map((el) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.id = el.id;
      b.dataset.locked = String(Boolean(el.locked));
      b.setAttribute('aria-selected', String(selected.has(el.id)));
      const thumb = document.createElement('span');
      thumb.className = 'layer-thumb';
      if (el.type === 'image' && el.src) thumb.style.backgroundImage = `url("${el.src}")`;
      else if (el.type === 'rect') {
        thumb.style.background = el.fill ?? '#ccc';
        thumb.style.borderRadius = el.radius ? '50%' : '6px';
      } else if (el.type === 'shape') {
        const def = SHAPES[el.shape ?? ''];
        if (def) {
          thumb.innerHTML = `<svg viewBox="0 0 ${def.vb} ${def.vb}" aria-hidden="true"><path class="${def.mode === 'fill' ? 'pv-fill' : 'pv-stroke'}"></path></svg>`;
          const p = /** @type {SVGPathElement} */ (thumb.querySelector('path'));
          p.setAttribute('d', def.d);
          thumb.style.setProperty('--shape-color', el.fill ?? '#6b4eff');
        }
      } else {
        thumb.textContent = 'T';
        thumb.style.color = el.color ?? '#000';
      }
      const name = document.createElement('span');
      name.className = 'layer-name';
      name.textContent = el.type === 'text' ? el.text ?? 'Texto'
        : el.type === 'image' ? 'Imagen'
        : el.type === 'shape' ? SHAPES[el.shape ?? '']?.name ?? 'Forma'
        : 'Forma';
      b.append(thumb, name);
      if (el.locked) {
        const lock = document.createElement('span');
        lock.className = 'layer-lock';
        lock.title = 'Bloqueado';
        lock.innerHTML = '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
        b.append(lock);
      }
      li.append(b);
      rows.set(el.id, b);
      return li;
    });
    list.replaceChildren(...items);
  };

  list.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('button');
    const id = b?.dataset.id;
    if (!id || !getById(id)) return;
    if (e.shiftKey) toggle(id);
    else setSelection([id]);
  });

  // Structural changes rebuild; plain moves don't change the list
  subscribe((id, kind) => {
    if (kind === 'page') return;
    // Plain edits keep the list; locking adds or removes the padlock
    if (kind === 'update' && rows.get(id)?.dataset.locked === String(Boolean(getById(id)?.locked))) return;
    structureDirty = true;
    schedule();
  });
  subscribeSelection(schedule);
  // Opening the tab draws whatever changed while it was hidden
  $('[data-tab="layers"]').addEventListener('click', () => {
    structureDirty = true;
    schedule();
  });
  schedule();
}

function setupKeyboard() {
  window.addEventListener('keyup', (e) => {
    if (arrowDelta(e.key, false)) endNudge();
  });
  window.addEventListener('blur', endNudge);

  window.addEventListener('keydown', (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    // Don't steal keys while typing in a field (and in level 5, while editing text)
    if (t.closest('input, select, textarea, [contenteditable="true"]')) return;
    const mod = e.ctrlKey || e.metaKey;
    const arrow = arrowDelta(e.key, e.shiftKey);
    // Any other key (Ctrl+Z mid-hold, Delete...) closes the nudge step first
    if (!arrow) endNudge();

    if (arrow && !mod && !e.altKey) {
      if (!getSelected().length) return;
      e.preventDefault();
      nudgeBy(arrow);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (!getSelected().length) return;
      e.preventDefault();
      runAction('delete');
    } else if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      runAction('duplicate');
    } else if (mod && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
      e.preventDefault();
      const up = e.code === 'BracketRight';
      runAction(e.shiftKey ? (up ? 'front' : 'back') : up ? 'forward' : 'backward');
    } else if (mod && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelection(getElements().filter((el) => !el.locked).map((el) => el.id));
    } else if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    } else if (e.key === 'Escape') {
      clearSelection();
    }
  });
}
