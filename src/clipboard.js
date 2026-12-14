// @ts-check
// Copy / cut / paste through the browser's own clipboard events (Ctrl+C/X/V):
// works between tabs, and also takes images or text copied from other apps.
import { add, getElements, getPage, remove } from './state.js';
import { getSelected, setSelection } from './selection.js';
import { transaction } from './history.js';
import { forPaste, fromDoc, toDoc } from './doc.js';
import { getAsset } from './storage.js';
import { addImageFile, addText } from './panels.js';

/** @typedef {import('./state.js').El} El */

/** Our own format next to text/plain; other apps ignore it */
const MIME = 'application/x-mini-canvas';

/** Last copy: decides the paste offset, and backs up MIME if the browser drops it */
let lastClip = '';
let lastPlain = '';
let pasteCount = 0;

/** @param {EventTarget | null} t */
const isTyping = (t) => t instanceof Element && Boolean(t.closest('input, select, textarea, [contenteditable]'));

/** Selected elements in z-order, so a pasted group keeps its stacking (copies come out unlocked). */
function selectedEls() {
  const sel = new Set(getSelected());
  return getElements().filter((el) => sel.has(el.id));
}

/**
 * @param {ClipboardEvent} e
 */
function copy(e) {
  const els = selectedEls();
  if (!els.length || !e.clipboardData) return false;
  const json = JSON.stringify(toDoc(els, getPage()));
  // Plain text too: pasting into a chat or a doc gives the words
  const plain = els.filter((el) => el.type === 'text').map((el) => el.text).join('\n');
  e.clipboardData.setData(MIME, json);
  e.clipboardData.setData('text/plain', plain);
  e.preventDefault();
  lastClip = json;
  lastPlain = plain;
  pasteCount = 0;
  return true;
}

/**
 * Uploaded images travel as `asset` ids (their blob: URL may be gone).
 * Reuse a live element's URL, else read the blob back from IndexedDB.
 * @param {El[]} els
 */
async function withSources(els) {
  const live = new Map(getElements().filter((el) => el.asset && el.src).map((el) => [el.asset, el.src]));
  const out = [];
  for (const el of els) {
    if (el.type === 'image' && el.asset) {
      let src = live.get(el.asset);
      if (!src) {
        const blob = await getAsset(el.asset).catch(() => undefined);
        if (blob) live.set(el.asset, (src = URL.createObjectURL(blob)));
      }
      if (!src) {
        console.warn('La imagen copiada ya no existe; no se pega', el.id);
        continue;
      }
      el.src = src;
    }
    out.push(el);
  }
  return out;
}

/** @param {string} json */
async function pasteElements(json) {
  const els = fromDoc(JSON.parse(json));
  if (!els?.length) return;
  // Each paste of the same copy cascades 20px further (cut: the first lands in place)
  pasteCount = json === lastClip ? pasteCount + 1 : 1;
  lastClip = json;
  const ready = await withSources(els);
  transaction(() => setSelection(forPaste(ready, pasteCount).map((d) => add(d).id)));
}

/**
 * "Copiar" from the right-click menu. execCommand runs our own copy handler
 * inside the click, so it writes the same two formats as Ctrl+C.
 */
export function copyFromMenu() {
  if (!document.execCommand('copy')) console.warn('El navegador no dejó copiar desde el menú');
}

/**
 * "Pegar" from the menu. Pages can't fire a real paste event, so read the
 * clipboard API (the browser may ask for permission). Our own copy is known
 * by its text and comes from memory; without permission, memory is the fallback.
 */
export async function pasteFromMenu() {
  try {
    for (const item of await navigator.clipboard.read()) {
      const image = item.types.find((t) => t.startsWith('image/'));
      if (image) {
        const blob = await item.getType(image);
        await addImageFile(new File([blob], 'pegado', { type: image }));
        return;
      }
      if (item.types.includes('text/plain')) {
        const plain = await (await item.getType('text/plain')).text();
        if (lastClip && plain === lastPlain) await pasteElements(lastClip);
        else if (plain.trim()) addText(plain.trim());
        return;
      }
    }
  } catch {
    if (lastClip) await pasteElements(lastClip);
  }
}

export function mountClipboard() {
  document.addEventListener('copy', (e) => {
    if (!isTyping(e.target)) copy(e);
  });

  document.addEventListener('cut', (e) => {
    if (isTyping(e.target) || !copy(e)) return;
    // Locked elements are copied but stay in place
    const ids = selectedEls().filter((el) => !el.locked).map((el) => el.id);
    transaction(() => ids.forEach(remove));
    pasteCount = -1;
  });

  document.addEventListener('paste', (e) => {
    if (isTyping(e.target) || !e.clipboardData) return;
    const dt = e.clipboardData;
    const plain = dt.getData('text/plain');
    const images = [...dt.files].filter((f) => f.type.startsWith('image/'));
    // Some browsers drop custom types: if the clipboard still holds what we
    // copied (and no image from another app), our last copy is the fallback
    const fallback = !images.length && lastClip && plain === lastPlain ? lastClip : '';
    const json = dt.getData(MIME) || fallback;
    if (!json && !images.length && !plain.trim()) return;
    e.preventDefault();
    const run = async () => {
      if (json) await pasteElements(json);
      else if (images.length) for (const f of images) await addImageFile(f);
      else addText(plain.trim());
    };
    run().catch((err) => console.error('No se pudo pegar', err));
  });
}
