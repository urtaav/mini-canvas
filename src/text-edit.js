// @ts-check
import { getById, remove, update } from './state.js';
import { measureHeight } from './render.js';
import { getBox, positionBox, setSelection } from './selection.js';
import { setHeightKeepTop } from './geometry.js';

/** @type {string | null} */
let editingId = null;

export function isEditing() {
  return editingId !== null;
}

/**
 * Double click on a text -> edit it in place.
 * Same idea as dragging: while typing only the DOM changes; state is
 * written once when editing ends.
 * @param {{ content: HTMLElement, overlay: HTMLElement }} opts
 */
export function setupTextEditing({ content, overlay }) {
  content.addEventListener('dblclick', (e) => {
    const node = /** @type {HTMLElement | null} */ ((/** @type {Element} */ (e.target)).closest('.el-text'));
    const id = node?.dataset.id;
    if (!node || !id || editingId === id) return;
    startEditing(id, node, overlay);
  });
}

/**
 * @param {string} id
 * @param {HTMLElement} node
 * @param {HTMLElement} overlay
 */
function startEditing(id, node, overlay) {
  const el = getById(id);
  if (!el || el.locked) return;
  editingId = id;
  setSelection([id]);
  overlay.classList.add('is-editing');

  // plaintext-only: Enter inserts a line break and paste drops formatting
  node.contentEditable = 'plaintext-only';
  node.classList.add('is-editing');
  node.focus();
  selectAll(node);

  const box = getBox(id);
  const start = { ...el };

  const onInput = () => {
    // One layout read per keystroke, only for this node
    const next = setHeightKeepTop(start, measureHeight(id));
    node.style.transform = `translate(${next.x}px, ${next.y}px) rotate(${start.rotation}deg)`;
    if (box) positionBox(box, { ...start, ...next });
  };

  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      node.blur();
    }
    // Keep Delete/Ctrl+D/etc. from reaching the editor shortcuts
    e.stopPropagation();
  };

  // Drag handlers call preventDefault on pointerdown, which also stops the
  // browser from moving focus, so blur never fires. End editing ourselves.
  /** @param {PointerEvent} e */
  const onOutside = (e) => {
    if (!node.contains(/** @type {Node} */ (e.target))) node.blur();
  };

  const finish = () => {
    node.removeEventListener('input', onInput);
    node.removeEventListener('keydown', onKey);
    node.removeEventListener('blur', finish);
    document.removeEventListener('pointerdown', onOutside, true);
    node.contentEditable = 'false';
    node.classList.remove('is-editing');
    overlay.classList.remove('is-editing');
    editingId = null;
    window.getSelection()?.removeAllRanges();

    const text = (node.innerText ?? '').replace(/\n$/, '');
    // Like Canva: an emptied text box disappears
    if (!text.trim()) {
      remove(id);
      return;
    }
    const next = setHeightKeepTop(start, measureHeight(id));
    update(id, { text, ...next });
  };

  node.addEventListener('input', onInput);
  node.addEventListener('keydown', onKey);
  node.addEventListener('blur', finish);
  document.addEventListener('pointerdown', onOutside, true);
}

/** @param {HTMLElement} node */
function selectAll(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/**
 * Sync state.h with the rendered height of a text (after adding it,
 * changing its font size or width).
 * @param {string} id
 */
export function fitTextHeight(id) {
  const el = getById(id);
  if (!el || el.type !== 'text') return;
  const h = measureHeight(id);
  if (h && Math.abs(h - el.h) > 0.5) update(id, setHeightKeepTop(el, h));
}
