// @ts-check
import { add, getElements, getPage, restore, setPage, subscribe } from './state.js';
import { mountRenderer, setRenderMode } from './render.js';
import { setupInteractions } from './interactions.js';
import { mountSelection } from './selection.js';
import { mountPanels } from './panels.js';
import { fitTextHeight, setupTextEditing } from './text-edit.js';
import { getView, mountViewport } from './viewport.js';
import { clearHistory, transaction } from './history.js';
import { mountProperties } from './properties.js';
import { clearSaved, loadSaved, mountAutosave } from './storage.js';
import { mountExport } from './export.js';
import { mountClipboard } from './clipboard.js';
import { PAGE_SIZE } from './doc.js';
import { mountNewDesign } from './new-design.js';
import { ensureFont } from './fonts.js';
import { mountContextMenu } from './context-menu.js';
import { mountCrop } from './crop.js';

const workspace = /** @type {HTMLElement} */ (document.getElementById('workspace'));
const page = /** @type {HTMLElement} */ (document.getElementById('page'));
const content = /** @type {HTMLElement} */ (document.getElementById('content'));
const overlay = /** @type {HTMLElement} */ (document.getElementById('overlay'));
const status = /** @type {HTMLElement} */ (document.getElementById('status'));
const dragStats = /** @type {HTMLElement} */ (document.getElementById('drag-stats'));
const modeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('mode'));
const btnAddMany = /** @type {HTMLButtonElement} */ (document.getElementById('btn-add-many'));

// Saved design first (before anything mounts: the page size comes from it)
const saved = await loadSaved();
setPage(saved?.page ?? { w: PAGE_SIZE, h: PAGE_SIZE });
applyPageSize();
mountViewport({ workspace, page, label: /** @type {HTMLElement} */ (document.getElementById('zoom-label')), size: getPage() });

// A new or empty design starts as a clean page (the sample lives in Laboratorio)
saved?.elements.forEach((el, i) => restore(el, i));
// The page color can change (and be undone) at any time
const paintPage = () => page.style.setProperty('--page-bg', getPage().background ?? '#ffffff');
paintPage();
subscribe((_id, kind) => {
  if (kind === 'page') paintPage();
});

/**
 * Overlapping sample: image over image, text over text. Used by the
 * performance lab and the browser checks; placed relative to the page size.
 */
function addSample() {
  const { w, h } = getPage();
  const k = Math.min(w, h) / PAGE_SIZE;
  const ox = (w - PAGE_SIZE * k) / 2;
  const oy = (h - PAGE_SIZE * k) / 2;
  /** @param {Omit<import('./state.js').El, 'id'>} el */
  const put = (el) => add({ ...el, x: ox + el.x * k, y: oy + el.y * k, w: el.w * k, h: el.h * k, ...(el.fontSize ? { fontSize: el.fontSize * k } : {}) });
  return transaction(() => [
    put({ type: 'image', x: 90, y: 120, w: 620, h: 460, rotation: -4, src: 'assets/mountains.svg' }),
    put({ type: 'image', x: 520, y: 380, w: 440, h: 440, rotation: 8, src: 'assets/sun.svg' }),
    put({ type: 'text', x: 110, y: 700, w: 900, h: 120, rotation: 0, text: 'Hola, mini-canvas', fontSize: 96, fontWeight: 800, color: '#1f2a44' }),
    put({ type: 'text', x: 130, y: 805, w: 700, h: 70, rotation: 0, text: 'texto encima de texto', fontSize: 48, color: '#8b3dff' }),
  ]);
}

// Counter text written once per frame, not once per update
let lastCount = 0;
let countFrame = false;
mountRenderer(content, (count) => {
  lastCount = count;
  if (countFrame) return;
  countFrame = true;
  requestAnimationFrame(() => {
    countFrame = false;
    status.textContent = `Nodos actualizados: ${lastCount}`;
  });
});

mountSelection(overlay);

/** Read layout once per gesture, never inside pointermove.
 * Built from the view (not the page's rect) so a pending zoom frame can't skew it. */
const getPageOrigin = () => {
  const r = workspace.getBoundingClientRect();
  const v = getView();
  return { left: r.left + v.x, top: r.top + v.y, scale: v.scale };
};

setupInteractions({
  content,
  overlay,
  workspace,
  getPageOrigin,
  onStats: (s) => {
    const label = s.mode === 'naive' ? 'Ingenuo' : 'Optimizado';
    dragStats.textContent =
      `Último arrastre (${label.toLowerCase()}): ${s.events} eventos, ${s.domWrites} escrituras al DOM, ${s.msPerEvent.toFixed(2)} ms por evento.`;
  },
});

modeSelect.addEventListener('change', () => {
  setRenderMode(/** @type {'optimized' | 'naive'} */ (modeSelect.value));
});

mountPanels();
mountProperties();
setupTextEditing({ content, overlay });

// Measure text with its real font: wait for the web fonts this design uses
await Promise.all([...new Set(getElements().filter((el) => el.type === 'text').map((el) => el.font))].map(ensureFont));
// Sample texts were created with guessed heights; measure the real ones
for (const el of getElements()) fitTextHeight(el.id);
// The starting design is not something to undo
clearHistory();

const saveStatus = /** @type {HTMLElement} */ (document.getElementById('save-status'));
const SAVE_TEXT = { saving: 'Guardando…', saved: 'Guardado', error: 'No se pudo guardar' };
mountAutosave({
  onStatus: (st) => {
    saveStatus.textContent = SAVE_TEXT[st];
    saveStatus.dataset.state = st;
  },
});

mountClipboard();
mountNewDesign();
mountContextMenu({ content, workspace });
mountCrop({ content, overlay, workspace, getPageOrigin });

mountExport({
  onBusy: (busy) => document.body.classList.toggle('is-exporting', busy),
});

document.getElementById('btn-sample')?.addEventListener('click', () => {
  const els = addSample();
  for (const el of els) if (el.type === 'text') fitTextHeight(el.id);
});

document.getElementById('btn-reset')?.addEventListener('click', async () => {
  if (!confirm('Se borrará el diseño guardado y sus imágenes. ¿Continuar?')) return;
  await clearSaved();
  location.reload();
});

// Extra load so the naive/optimized difference becomes visible
const colors = ['#ff7a59', '#ffd166', '#06d6a0', '#118ab2', '#8b3dff', '#ef476f'];
const stressInput = /** @type {HTMLInputElement} */ (document.getElementById('stress-n'));
const stressStats = /** @type {HTMLElement} */ (document.getElementById('stress-stats'));

btnAddMany.addEventListener('click', () => {
  const n = Math.min(5000, Math.max(1, Number(stressInput.value) || 500));
  const t0 = performance.now();
  addMany(n);
  const script = performance.now() - t0;
  // rAF + setTimeout = after the browser has painted the new frame
  requestAnimationFrame(() =>
    setTimeout(() => {
      const total = performance.now() - t0;
      stressStats.textContent =
        `${n} agregados: ${script.toFixed(0)} ms de JS, ${total.toFixed(0)} ms hasta pintar. Total: ${getElements().length}`;
    }),
  );
});

/** @param {number} n */
const addMany = (n) => transaction(() => {
  for (let i = 0; i < n; i++) {
    const size = 30 + Math.random() * 90;
    const isText = i % 4 === 0;
    add({
      type: isText ? 'text' : 'rect',
      x: Math.random() * (getPage().w - size),
      y: Math.random() * (getPage().h - size),
      w: isText ? size * 2 : size,
      h: isText ? size / 2 : size,
      rotation: Math.random() * 40 - 20,
      fill: colors[i % colors.length],
      radius: i % 3 === 0 ? size / 2 : 6,
      text: isText ? 'texto' : undefined,
      fontSize: isText ? size / 3 : undefined,
      color: colors[(i + 2) % colors.length],
    });
  }
});

/**
 * The page size is per design: CSS size, print sheet size and the title
 * all come from it. Runs once at startup (a new design reloads the app).
 */
function applyPageSize() {
  const { w, h, name } = getPage();
  page.style.setProperty('--page-w', `${w}px`);
  page.style.setProperty('--page-h', `${h}px`);
  // @page can't use CSS variables: write the rule for this size
  const print = document.createElement('style');
  print.textContent = `@page { size: ${w}px ${h}px; margin: 0; }`;
  document.head.append(print);
  const title = /** @type {HTMLElement} */ (document.getElementById('doc-name'));
  const size = /** @type {HTMLElement} */ (document.getElementById('doc-size'));
  title.textContent = name ?? 'Diseño sin título';
  size.textContent = `${w} × ${h} px`;
}
