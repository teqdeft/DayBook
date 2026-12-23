'use client';
// Update now never loses work (CONTRACT 31, U10, U11): what on the page isn't saved yet, in U10's
// order (a save on its way, an upload, the report, Settings changes, typed text), and the hold
// that keeps the leave questions quiet while the update reloads the page. The report, Settings,
// Roles and the uploads register here; typed text is watched from page load. "As it came" is the
// field's value when the person first focused it: React keeps a controlled field's defaultValue
// equal to its value, so defaultValue only serves a field never focused.
import { writesInFlight } from './updateStore';

/** @type {Set<object>} */
const entries = new Set();
const typed = new WeakSet();
const originals = new WeakMap(); // the value a field had before the person typed in it
let updating = 0;

const TEXT_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'number',
  'password',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
]);
const NOT_TYPED = new Set(['search', 'password', 'hidden']);
const LABEL_MAX = 40;

/** U6: a text entry (a textarea, an editable box, an input one types in). */
export function isTextEntry(el) {
  if (!el || typeof el !== 'object' || !el.tagName) return false;
  const tag = String(el.tagName).toLowerCase();
  if (tag === 'textarea') return true;
  if (el.isContentEditable === true) return true;
  const editable = el.getAttribute?.('contenteditable');
  if (editable !== null && editable !== undefined && editable !== 'false') return true;
  if (tag !== 'input') return false;
  return TEXT_TYPES.has(String(el.type || 'text').toLowerCase());
}

/**
 * @param {{ kind: 'upload' } | { kind: 'owner' } | { kind: 'form', dirty: () => boolean } |
 *   { kind: 'report', state: () => 'saved' | 'waiting' | 'saving' | 'failed' | 'invalid' | 'held',
 *     flush: () => Promise<boolean>, focus: () => void }} entry
 * @returns {() => void} unregister
 */
export function registerUnsaved(entry) {
  entries.add(entry);
  return () => {
    entries.delete(entry);
  };
}

const ofKind = (kind) => [...entries].filter((entry) => entry.kind === kind);

const textOf = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The field's label: its <label>, else aria-label, else aria-labelledby; cut at 40. */
export function labelOf(field, doc = field?.ownerDocument) {
  let text = textOf(field?.labels?.[0]);
  if (!text) text = (field?.getAttribute?.('aria-label') ?? '').replace(/\s+/g, ' ').trim();
  if (!text) {
    const ids = (field?.getAttribute?.('aria-labelledby') ?? '').split(/\s+/).filter(Boolean);
    text = ids
      .map((id) => textOf(doc?.getElementById?.(id)))
      .filter(Boolean)
      .join(' ');
  }
  text = text.replace(/\s*\(optional\)\s*$/i, '').trim();
  if (!text) return null;
  return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1).trimEnd()}…` : text;
}

function valueOf(field) {
  const tag = String(field.tagName).toLowerCase();
  return String((tag === 'textarea' || tag === 'input' ? field.value : field.textContent) ?? '');
}

/** U10's typing: typed by the person, still on the page and seen, not blank, not as it came. */
function typedAndKept(field) {
  if (!typed.has(field) || field.isConnected === false) return false;
  const type = String(field.type ?? '').toLowerCase();
  if (NOT_TYPED.has(type) || field.readOnly || field.disabled) return false;
  if (field.offsetParent === null && !(field.getClientRects?.().length > 0)) return false;
  const value = valueOf(field);
  if (!value.trim()) return false;
  const base = originals.has(field) ? originals.get(field) : field.defaultValue;
  return base === undefined || value !== String(base);
}

function typingIn(doc) {
  if (ofKind('owner').length > 0) return null;
  const main = doc?.getElementById?.('main');
  if (!main) return null;
  const fields = main.querySelectorAll('textarea, input, [contenteditable]');
  for (const field of fields) {
    if (isTextEntry(field) && typedAndKept(field)) {
      return { kind: 'typing', label: labelOf(field, doc), field };
    }
  }
  return null;
}

/**
 * U10's order: a save on its way, an upload, the report, Settings changes, typed text.
 * @returns {null | { kind: 'saving' } | { kind: 'upload' } |
 *   { kind: 'report', state: string, entry: object } | { kind: 'changes' } |
 *   { kind: 'typing', label: string | null, field: Element }}
 */
export function findUnsaved(doc = document) {
  if (writesInFlight() > 0) return { kind: 'saving' };
  if (ofKind('upload').length > 0) return { kind: 'upload' };
  for (const entry of ofKind('report')) {
    const state = entry.state();
    if (state && state !== 'saved') return { kind: 'report', state, entry };
  }
  if (ofKind('form').some((entry) => entry.dirty())) return { kind: 'changes' };
  return typingIn(doc);
}

/** The value before any typing: on focus, and on the first keystroke of a field never focused. */
function remember(field, always) {
  if (!isTextEntry(field) || typed.has(field)) return;
  if (always || !originals.has(field)) originals.set(field, valueOf(field));
}

/**
 * Watches trusted `input` events from page load (capture listeners), so typed text can be told
 * from text the page put there itself.
 * @returns {() => void} stop
 */
export function watchTyping(doc = document) {
  const onFocus = (event) => remember(event?.target, true);
  const onBeforeInput = (event) => {
    if (event?.isTrusted) remember(event.target, false);
  };
  const onInput = (event) => {
    if (!event?.isTrusted) return;
    const field = event.target;
    if (isTextEntry(field) && field.closest?.('#main')) typed.add(field);
  };
  const listeners = [
    ['focusin', onFocus],
    ['beforeinput', onBeforeInput],
    ['input', onInput],
  ];
  listeners.forEach(([type, fn]) => doc.addEventListener(type, fn, true));
  return () => listeners.forEach(([type, fn]) => doc.removeEventListener(type, fn, true));
}

// From page load: this module runs before the shell hydrates, and a person can type by then.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  watchTyping(document);
}

/** Runs first on `beforeunload` and stops the others: no leave question during the update. */
function quiet(event) {
  event.stopImmediatePropagation();
}

/**
 * U11: from Update now until the page unloads or the cover lifts, the report, upload and
 * Settings leave questions stay quiet (the report's keepalive save on pagehide still runs).
 * @returns {() => void} release
 */
export function holdUpdating(win = window) {
  updating += 1;
  win.addEventListener('beforeunload', quiet, true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    updating = Math.max(0, updating - 1);
    if (updating === 0) win.removeEventListener('beforeunload', quiet, true);
  };
}

export function isUpdating() {
  return updating > 0;
}
