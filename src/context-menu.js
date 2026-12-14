// @ts-check
// Right-click menu like Canva's, plus the two tools it opens:
// "Copiar estilo" (paint the style onto the next element clicked) and "Enlace".
import { getById, getElements, getPage, update } from './state.js';
import { getSelected, setSelection } from './selection.js';
import { transaction } from './history.js';
import { getAABB, unionAABB } from './snapping.js';
import { alignDelta } from './geometry.js';
import { pickStyle, styleFor } from './props.js';
import { safeLink } from './doc.js';
import { runAction } from './panels.js';
import { copyFromMenu, pasteFromMenu } from './clipboard.js';
import { fitTextHeight } from './text-edit.js';
import { canCrop, startCrop } from './crop.js';

/**
 * @typedef {import('./state.js').El} El
 * @typedef {import('./geometry.js').AlignEdge} AlignEdge
 * @typedef {{ label: string, keys?: string, icon?: string, run?: () => void, disabled?: boolean, danger?: boolean, sub?: Item[] }} Item
 * @typedef {Item | 'sep'} Entry
 */

const isMac = /Mac/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

/** @type {HTMLElement} */
let menu;
/** @type {HTMLElement | null} */
let submenu = null;
/** @type {Record<string, any> | null} style picked by "Copiar estilo", waiting for a click */
let painting = null;
/** @type {HTMLElement} */
let workspaceEl;

/** @returns {El[]} */
const selectedEls = () => /** @type {El[]} */ (getSelected().map(getById).filter(Boolean));

/**
 * @param {{ content: HTMLElement, workspace: HTMLElement }} opts
 */
export function mountContextMenu({ content, workspace }) {
  workspaceEl = workspace;
  menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.append(menu);

  workspace.addEventListener('contextmenu', (e) => {
    const t = /** @type {Element} */ (e.target);
    // Text being typed keeps the browser's own menu (spelling, paste...)
    if (t.closest('.is-editing, input, textarea')) return;
    e.preventDefault();
    stopPainting();
    const node = /** @type {HTMLElement | null} */ (t.closest('.el'));
    const id = node?.dataset.id;
    // Like Canva: right-click on something not selected selects it first
    if (id && !getSelected().includes(id)) setSelection([id]);
    if (!id && !t.closest('.overlay .sel-box, .overlay .sel-group')) setSelection([]);
    open(selectedEls().length ? elementEntries() : pageEntries(), e.clientX, e.clientY);
  });

  // Close on any click outside, scroll/zoom, or losing the window
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(/** @type {Node} */ (e.target)) && !submenu?.contains(/** @type {Node} */ (e.target))) close();
  }, true);
  workspace.addEventListener('wheel', close, { passive: true });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);

  // Capture phase: runs before the drag/select handler, so the painting click
  // only paints (it doesn't also start moving the element)
  content.addEventListener('pointerdown', (e) => {
    if (!painting || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const node = /** @type {HTMLElement | null} */ ((/** @type {Element} */ (e.target)).closest('.el'));
    const el = node?.dataset.id ? getById(node.dataset.id) : undefined;
    if (el && !el.locked) paintOnto(el);
    stopPainting();
  }, true);
  workspace.addEventListener('pointerdown', (e) => {
    if (painting && e.target === workspace) stopPainting();
  });

  // Capture + stop: while the menu (or the painter) is up, its keys must not
  // also reach the editor shortcuts (Escape there would clear the selection)
  window.addEventListener('keydown', (e) => {
    if (!menu.hidden) {
      e.stopImmediatePropagation();
      menuKeys(e);
      return;
    }
    if (e.key === 'Escape' && painting) {
      e.stopImmediatePropagation();
      stopPainting();
      return;
    }
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest('input, select, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    // Canva's shortcut for the style painter
    if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      startPainting();
    }
  }, true);

  mountLinkDialog();
}

/** @returns {Entry[]} */
function elementEntries() {
  const els = selectedEls();
  const allLocked = els.every((e) => e.locked);
  const anyLocked = els.some((e) => e.locked);
  const several = els.length > 1;
  /** @type {[string, AlignEdge][]} */
  const edges = [['Izquierda', 'left'], ['Centro', 'center'], ['Derecha', 'right'], ['Arriba', 'top'], ['Medio', 'middle'], ['Abajo', 'bottom']];
  return [
    { label: 'Copiar', keys: `${MOD}C`, icon: 'i-copy', run: copyFromMenu },
    { label: 'Copiar estilo', keys: `${MOD}Alt+C`, icon: 'i-brush', run: startPainting, disabled: several },
    { label: 'Pegar', keys: `${MOD}V`, icon: 'i-paste', run: () => void pasteFromMenu() },
    ...(!several && canCrop(els[0]?.id) ? [{ label: 'Recortar', icon: 'i-crop', run: () => startCrop(els[0].id) }] : []),
    { label: 'Duplicar', keys: `${MOD}D`, icon: 'i-duplicate', run: () => runAction('duplicate') },
    { label: 'Eliminar', keys: 'Supr', icon: 'i-trash', run: () => runAction('delete'), disabled: allLocked, danger: true },
    'sep',
    {
      label: 'Capa', icon: 'i-layers', sub: [
        { label: 'Al frente', keys: `${MOD}Shift+]`, icon: 'i-front', run: () => runAction('front') },
        { label: 'Traer adelante', keys: `${MOD}]`, icon: 'i-up', run: () => runAction('forward') },
        { label: 'Enviar atrás', keys: `${MOD}[`, icon: 'i-down', run: () => runAction('backward') },
        { label: 'Al fondo', keys: `${MOD}Shift+[`, icon: 'i-back', run: () => runAction('back') },
        { label: 'Mostrar capas', icon: 'i-layers', run: showLayers },
      ],
    },
    {
      // Several selected: align them to each other (the box around all), like Canva
      label: several ? 'Alinear elementos' : 'Alinear a la página', icon: 'i-align', disabled: allLocked,
      sub: edges.map(([label, edge]) => ({ label, run: () => align(edge, several) })),
    },
    'sep',
    anyLocked
      ? { label: 'Desbloquear', icon: 'i-unlock', run: () => setLocked(false) }
      : { label: 'Bloquear', icon: 'i-lock', run: () => setLocked(true) },
    { label: els.some((e) => e.link) ? 'Editar enlace' : 'Enlace', keys: `${MOD}K`, icon: 'i-link', run: openLinkDialog },
  ];
}

/** @returns {Entry[]} */
function pageEntries() {
  return [
    { label: 'Pegar', keys: `${MOD}V`, icon: 'i-paste', run: () => void pasteFromMenu() },
    { label: 'Color de fondo', icon: 'i-palette', run: () => /** @type {HTMLInputElement} */ (document.getElementById('p-bg')).click() },
    { label: 'Seleccionar todo', keys: `${MOD}A`, icon: 'i-select', run: () => setSelection(getElements().filter((e) => !e.locked).map((e) => e.id)), disabled: !getElements().length },
    'sep',
    { label: 'Mostrar capas', icon: 'i-layers', run: showLayers },
  ];
}

/**
 * @param {Entry[]} entries
 * @param {number} x
 * @param {number} y
 */
function open(entries, x, y) {
  closeSub();
  fill(menu, entries);
  menu.hidden = false;
  place(menu, x, y);
  /** @type {HTMLElement | null} */ (menu.querySelector('[role="menuitem"]:not([aria-disabled="true"])'))?.focus();
}

function close() {
  closeSub();
  if (menu) menu.hidden = true;
}

function closeSub() {
  submenu?.remove();
  submenu = null;
  menu?.querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
}

/**
 * Keep the menu fully on screen: flip left/up near the edges.
 * @param {HTMLElement} m
 * @param {number} x
 * @param {number} y
 * @param {number} [flipX] where to go when it doesn't fit on the right
 */
function place(m, x, y, flipX = x) {
  const r = m.getBoundingClientRect();
  const left = x + r.width > innerWidth - 8 ? Math.max(8, flipX - r.width) : x;
  const top = Math.max(8, Math.min(y, innerHeight - r.height - 8));
  m.style.left = `${left}px`;
  m.style.top = `${top}px`;
}

/**
 * @param {HTMLElement} box
 * @param {Entry[]} entries
 */
function fill(box, entries) {
  box.replaceChildren(...entries.map((it) => {
    if (it === 'sep') {
      const s = document.createElement('div');
      s.className = 'ctx-sep';
      s.setAttribute('role', 'separator');
      return s;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ctx-item${it.danger ? ' is-danger' : ''}`;
    b.setAttribute('role', 'menuitem');
    b.tabIndex = -1;
    if (it.disabled) b.setAttribute('aria-disabled', 'true');
    b.innerHTML = `<svg aria-hidden="true"><use href="#${it.icon ?? 'i-blank'}"/></svg><span></span>`;
    /** @type {HTMLElement} */ (b.querySelector('span')).textContent = it.label;
    if (it.keys) {
      const k = document.createElement('kbd');
      k.textContent = it.keys;
      b.append(k);
    }
    if (it.sub) {
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', 'false');
      b.append(Object.assign(document.createElement('span'), { className: 'ctx-arrow', textContent: '›' }));
      const sub = it.sub;
      const show = () => {
        if (it.disabled || b.getAttribute('aria-expanded') === 'true') return;
        openSub(b, sub);
      };
      b.addEventListener('pointerenter', show);
      b.addEventListener('click', show);
    } else {
      // Hovering a plain item of the main menu closes an open submenu
      if (box === menu) b.addEventListener('pointerenter', closeSub);
      b.addEventListener('click', () => {
        if (it.disabled) return;
        close();
        it.run?.();
      });
    }
    b.addEventListener('pointerenter', () => b.focus());
    return b;
  }));
}

/**
 * @param {HTMLElement} parent
 * @param {Item[]} items
 */
function openSub(parent, items) {
  closeSub();
  submenu = document.createElement('div');
  submenu.className = 'ctx-menu is-sub';
  submenu.setAttribute('role', 'menu');
  fill(submenu, items);
  document.body.append(submenu);
  parent.setAttribute('aria-expanded', 'true');
  const r = parent.getBoundingClientRect();
  place(submenu, r.right + 2, r.top - 4, r.left - 2);
}

/**
 * Arrows move, Right/Enter opens a submenu, Left/Escape goes back.
 * @param {KeyboardEvent} e
 */
function menuKeys(e) {
  const active = /** @type {HTMLElement} */ (document.activeElement);
  const box = submenu?.contains(active) ? submenu : menu;
  const items = /** @type {HTMLElement[]} */ ([...box.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])')]);
  const i = items.indexOf(active);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    items[(i + step + items.length) % items.length]?.focus();
  } else if (e.key === 'ArrowRight' && active.getAttribute('aria-haspopup')) {
    e.preventDefault();
    active.click();
    /** @type {HTMLElement | null} */ (submenu?.querySelector('[role="menuitem"]:not([aria-disabled="true"])') ?? null)?.focus();
  } else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && box === submenu) {
    e.preventDefault();
    const parent = /** @type {HTMLElement | null} */ (menu.querySelector('[aria-expanded="true"]'));
    closeSub();
    parent?.focus();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    close();
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    active.click();
  } else if (e.key === 'Tab') {
    e.preventDefault();
  }
}

function showLayers() {
  /** @type {HTMLElement | null} */ (document.querySelector('[data-tab="layers"]'))?.click();
}

/** @param {boolean} on */
function setLocked(on) {
  transaction(() => {
    for (const el of selectedEls()) update(el.id, { locked: on });
  });
}

/**
 * Move each unlocked element so its visible box touches the edge: of the
 * page (one element) or of the box around all of them (several).
 * @param {AlignEdge} edge
 * @param {boolean} toEachOther
 */
function align(edge, toEachOther) {
  const els = selectedEls().filter((el) => !el.locked);
  const { w, h } = getPage();
  const area = toEachOther ? unionAABB(els.map(getAABB)) : { left: 0, top: 0, right: w, bottom: h };
  transaction(() => {
    for (const el of els) {
      const { dx, dy } = alignDelta(getAABB(el), area, edge);
      if (dx || dy) update(el.id, { x: el.x + dx, y: el.y + dy });
    }
  });
}

// ---- Copiar estilo ----

function startPainting() {
  const [el] = selectedEls();
  if (!el || selectedEls().length !== 1) return;
  painting = pickStyle(el);
  workspaceEl.classList.add('is-painting');
}

function stopPainting() {
  painting = null;
  workspaceEl?.classList.remove('is-painting');
}

/** @param {El} el */
function paintOnto(el) {
  if (!painting) return;
  const patch = styleFor(painting, el);
  transaction(() => {
    update(el.id, patch);
    // A new font or size changes how tall the text is
    if (el.type === 'text') fitTextHeight(el.id);
  });
  setSelection([el.id]);
}

// ---- Enlace ----

function mountLinkDialog() {
  const dialog = /** @type {HTMLDialogElement} */ (document.getElementById('link-dialog'));
  const form = /** @type {HTMLFormElement} */ (dialog.querySelector('form'));
  const input = /** @type {HTMLInputElement} */ (document.getElementById('link-url'));
  const error = /** @type {HTMLElement} */ (document.getElementById('link-error'));
  const removeBtn = /** @type {HTMLButtonElement} */ (document.getElementById('link-remove'));

  /** @param {string | undefined} link */
  const save = (link) => {
    transaction(() => {
      for (const el of selectedEls()) update(el.id, { link });
    });
    dialog.close();
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const href = safeLink(input.value);
    error.hidden = Boolean(href);
    if (!href) {
      error.textContent = 'Escribe un enlace web, por ejemplo ejemplo.com o https://ejemplo.com.';
      input.focus();
      return;
    }
    save(href);
  });
  removeBtn.addEventListener('click', () => save(undefined));
  /** @type {HTMLElement} */ (dialog.querySelector('[data-close]')).addEventListener('click', () => dialog.close());

  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k' || !getSelected().length) return;
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest('input, select, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    e.preventDefault();
    openLinkDialog();
  });
}

function openLinkDialog() {
  const els = selectedEls();
  if (!els.length) return;
  const dialog = /** @type {HTMLDialogElement} */ (document.getElementById('link-dialog'));
  const input = /** @type {HTMLInputElement} */ (document.getElementById('link-url'));
  const current = els.find((e) => e.link)?.link ?? '';
  input.value = current;
  /** @type {HTMLElement} */ (document.getElementById('link-error')).hidden = true;
  /** @type {HTMLButtonElement} */ (document.getElementById('link-remove')).hidden = !current;
  dialog.showModal();
  input.select();
}
