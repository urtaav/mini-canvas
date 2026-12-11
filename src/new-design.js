// @ts-check
// "Nuevo diseño": pick the size from a template or type one. Like Canva, the
// size is fixed for the life of the design, so creating one stores it and
// reloads the editor (every module then starts with the right page).
import { TEMPLATES, toDoc, validPage } from './doc.js';
import { getElements } from './state.js';
import { replaceDesign } from './storage.js';

/** Template thumbnails fit in this many px, keeping the real proportion */
const THUMB = 64;

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function node(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text) n.textContent = text;
  return n;
}

/** @param {{ w: number, h: number, name: string }} page */
async function create(page) {
  const hasWork = getElements().some((el) => !el.locked);
  if (hasWork && !confirm('Se reemplazará tu diseño actual. ¿Continuar?')) return;
  // A white locked background the size of the page, nothing else
  const bg = { id: 'el1', type: /** @type {const} */ ('rect'), x: 0, y: 0, w: page.w, h: page.h, rotation: 0, fill: '#ffffff', locked: true };
  await replaceDesign(toDoc([bg], page));
  location.reload();
}

export function mountNewDesign() {
  const dialog = /** @type {HTMLDialogElement} */ ($('new-design'));
  const grid = $('nd-templates');
  const wIn = /** @type {HTMLInputElement} */ ($('nd-w'));
  const hIn = /** @type {HTMLInputElement} */ ($('nd-h'));
  const error = $('nd-error');

  for (const t of TEMPLATES) {
    const card = node('button', 'nd-card');
    card.setAttribute('type', 'button');
    const k = THUMB / Math.max(t.w, t.h);
    const thumb = node('span', 'nd-thumb');
    const shape = node('span');
    shape.style.width = `${Math.round(t.w * k)}px`;
    shape.style.height = `${Math.round(t.h * k)}px`;
    thumb.append(shape);
    card.append(thumb, node('strong', '', t.name), node('span', 'nd-hint', t.hint), node('span', 'nd-size', `${t.w} × ${t.h} px`));
    card.addEventListener('click', () => create({ w: t.w, h: t.h, name: t.name }));
    grid.append(card);
  }

  $('nd-custom-go').addEventListener('click', () => {
    const p = validPage(Number(wIn.value), Number(hIn.value));
    error.hidden = Boolean(p);
    if (!p) {
      error.textContent = 'Usa entre 100 y 5000 px por lado.';
      return;
    }
    create({ ...p, name: 'Tamaño personalizado' });
  });

  $('btn-new').addEventListener('click', () => {
    error.hidden = true;
    dialog.showModal();
  });
}
