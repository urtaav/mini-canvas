// @ts-check
// IndexedDB: the design as one JSON-like record + each uploaded image as its original Blob.
// Blobs (not base64) because they have no practical size limit and the exporters
// can draw them directly.
import { getElements, getPage, subscribe } from './state.js';
import { assetIds, fromDoc, liftBackground, pageFromDoc, toDoc } from './doc.js';

/** @typedef {import('./state.js').El} El */

const DB_NAME = 'mini-canvas';
const DOC_KEY = 'current';
/** Wait this long after the last change before writing */
const SAVE_DELAY = 600;

/** @type {Promise<IDBDatabase> | null} */
let dbPromise = null;
/** Set while a new design replaces this one: nothing may save over it */
let frozen = false;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('docs');
      req.result.createObjectStore('assets');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/**
 * One request in its own transaction; resolves when the transaction commits.
 * @template T
 * @param {'docs' | 'assets'} store
 * @param {IDBTransactionMode} mode
 * @param {(s: IDBObjectStore) => IDBRequest<T>} fn
 * @returns {Promise<T>}
 */
async function run(store, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Store an uploaded file; returns the id elements will reference.
 * @param {Blob} blob
 */
export async function putAsset(blob) {
  const id = crypto.randomUUID();
  await run('assets', 'readwrite', (s) => s.put(blob, id));
  return id;
}

/** @param {string} id */
export function getAsset(id) {
  return /** @type {Promise<Blob | undefined>} */ (run('assets', 'readonly', (s) => s.get(id)));
}

/** Forget the saved design and its images. */
export async function clearSaved() {
  await run('docs', 'readwrite', (s) => s.clear());
  await run('assets', 'readwrite', (s) => s.clear());
}

/**
 * Saved design ready to render (uploaded images get a fresh object URL),
 * or null when there is nothing usable. Older saves have no page: 1080 square.
 * @returns {Promise<{ elements: El[], page: import('./doc.js').Page } | null>}
 */
export async function loadSaved() {
  try {
    const raw = await run('docs', 'readonly', (s) => s.get(DOC_KEY));
    const all = fromDoc(raw);
    if (!all) return null;
    const page = pageFromDoc(raw) ?? { w: 1080, h: 1080 };
    // Saves from before level 17: their white locked rect becomes the page color
    const lifted = liftBackground(all, page);
    const els = lifted.elements;
    if (lifted.background && !page.background) page.background = lifted.background;
    /** @type {Map<string, string | null>} duplicates share one blob and one URL */
    const urls = new Map();
    for (const id of assetIds(els)) {
      const blob = await getAsset(id);
      urls.set(id, blob ? URL.createObjectURL(blob) : null);
    }
    const ready = els.filter((el) => {
      if (!el.asset) return true;
      const url = urls.get(el.asset);
      if (url) el.src = url;
      else console.warn('Falta la imagen guardada; se omite el elemento', el.id);
      return Boolean(url);
    });
    // Blobs nobody references (deleted images, uploads never saved). Only here,
    // at load: during a session undo can still bring a deleted image back.
    pruneAssets(assetIds(ready)).catch((e) => console.warn('No se pudieron limpiar imágenes viejas', e));
    return { elements: ready, page };
  } catch (e) {
    console.warn('No se pudo leer el diseño guardado', e);
    return null;
  }
}

/** @param {Set<string>} keep */
async function pruneAssets(keep) {
  const keys = /** @type {IDBValidKey[]} */ (await run('assets', 'readonly', (s) => s.getAllKeys()));
  const dead = keys.filter((k) => !keep.has(String(k)));
  if (!dead.length) return;
  const db = await openDb();
  const tx = db.transaction('assets', 'readwrite');
  for (const k of dead) tx.objectStore('assets').delete(k);
}

/**
 * Replace the stored design with a new one (the caller reloads the page).
 * Autosave is frozen first so a pending save can't write the old design back.
 * @param {import('./doc.js').Doc} doc
 */
export async function replaceDesign(doc) {
  frozen = true;
  await run('docs', 'readwrite', (s) => s.put(doc, DOC_KEY));
}

/**
 * Save shortly after the last change. A drag only commits on release and
 * 2000 updates in one go still mean one write.
 * @param {{ onStatus: (s: 'saving' | 'saved' | 'error') => void }} opts
 */
export function mountAutosave({ onStatus }) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  let pending = false;

  const flush = async () => {
    clearTimeout(timer);
    if (!pending || frozen) return;
    pending = false;
    try {
      await run('docs', 'readwrite', (s) => s.put(toDoc(getElements(), getPage()), DOC_KEY));
      if (!pending) onStatus('saved');
    } catch (e) {
      console.warn('No se pudo guardar el diseño', e);
      onStatus('error');
    }
  };

  let lastChange = 0;
  // Debounce without resetting a timer per change (2000 updates = 1 timer, not 2000)
  const tick = () => {
    const wait = lastChange + SAVE_DELAY - performance.now();
    if (wait > 0) timer = setTimeout(tick, wait);
    else flush();
  };
  subscribe(() => {
    lastChange = performance.now();
    if (pending) return;
    pending = true;
    onStatus('saving');
    timer = setTimeout(tick, SAVE_DELAY);
  });
  // Leaving the tab: write now instead of waiting for the timer
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  return { flush };
}
