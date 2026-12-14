// @ts-check
import { getById, moveTo, remove, restore, setBackground, setRecorder, update } from './state.js';

/**
 * Undo/redo by recording what each state change did (with enough data to
 * reverse it). One user action = one entry = a list of ops.
 * @typedef {import('./state.js').Op} Op
 */

const LIMIT = 200;

/** @type {Op[][]} */
let undoStack = [];
/** @type {Op[][]} */
let redoStack = [];
/** @type {Op[] | null} ops collected by the open transaction */
let pending = null;
let depth = 0;
/** True while undo/redo replays ops: those changes must not be recorded */
let replaying = false;
/** @type {Set<() => void>} */
const listeners = new Set();

setRecorder((op) => {
  if (replaying) return;
  if (pending) addTo(pending, op);
  else push([op]);
});

/**
 * Two updates in a row on the same element collapse into one:
 * keep the oldest "before" and the newest "after". A naive drag sends
 * 60 updates; undo should still be one step back.
 * @param {Op[]} ops
 * @param {Op} op
 */
function addTo(ops, op) {
  const last = ops[ops.length - 1];
  if (last && last.kind === 'page' && op.kind === 'page') {
    last.after = op.after;
    return;
  }
  if (last && last.kind === 'update' && op.kind === 'update' && last.id === op.id) {
    for (const k of /** @type {(keyof typeof op.before)[]} */ (Object.keys(op.before))) {
      if (!(k in last.before)) /** @type {any} */ (last.before)[k] = op.before[k];
    }
    Object.assign(last.after, op.after);
    return;
  }
  ops.push(op);
}

/** @param {Op[]} ops */
function push(ops) {
  if (!ops.length) return;
  undoStack.push(ops);
  if (undoStack.length > LIMIT) undoStack.shift();
  redoStack = [];
  emit();
}

/**
 * Group every change made inside `fn` into ONE undo step.
 * Nested calls join the outer transaction.
 * @template T
 * @param {() => T} fn
 * @returns {T}
 */
export function transaction(fn) {
  begin();
  try {
    return fn();
  } finally {
    end();
  }
}

/** For gestures that span many events: begin() on pointerdown, end() on pointerup. */
export function begin() {
  if (depth++ === 0) pending = [];
}

export function end() {
  if (depth === 0) return;
  if (--depth === 0) {
    const ops = pending ?? [];
    pending = null;
    push(ops);
  }
}

/** @param {Op} op */
function applyInverse(op) {
  if (op.kind === 'add') remove(op.el.id);
  else if (op.kind === 'remove') restore(op.el, op.index);
  else if (op.kind === 'update') update(op.id, op.before);
  else if (op.kind === 'page') setBackground(op.before.background ?? '#ffffff');
  else moveTo(op.id, op.from);
}

/** @param {Op} op */
function applyForward(op) {
  if (op.kind === 'add') restore(op.el, op.index);
  else if (op.kind === 'remove') remove(op.el.id);
  else if (op.kind === 'update' && getById(op.id)) update(op.id, op.after);
  else if (op.kind === 'order') moveTo(op.id, op.to);
  else if (op.kind === 'page') setBackground(op.after.background ?? '#ffffff');
}

export function undo() {
  const ops = undoStack.pop();
  if (!ops) return;
  replaying = true;
  try {
    // Reverse order: the last thing done is the first thing undone
    for (let i = ops.length - 1; i >= 0; i--) applyInverse(ops[i]);
  } finally {
    replaying = false;
  }
  redoStack.push(ops);
  emit();
}

export function redo() {
  const ops = redoStack.pop();
  if (!ops) return;
  replaying = true;
  try {
    for (const op of ops) applyForward(op);
  } finally {
    replaying = false;
  }
  undoStack.push(ops);
  emit();
}

export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

/** Forget everything (e.g. after loading the initial document). */
export function clearHistory() {
  undoStack = [];
  redoStack = [];
  pending = null;
  depth = 0;
  emit();
}

/** @param {() => void} fn */
export function subscribeHistory(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn();
}
