// The hand-off flag (CONTRACT 31, U13), a contract between versions: an old page writes it right
// before its reload and the new page's launch script and UpdateLanding read it. Never change v1;
// a new need adds v2 beside it. Also the landing's result for the engine (U14). Plain module (no
// 'use client'): the launch script's lines are built here as a string.

export const HANDOFF_KEY = 'daybook:update';
/** The cover's line beside the v1 flag (U14: the landing keeps the line the old page showed). */
export const HANDOFF_LINE_KEY = 'daybook:update-line';
export const HANDOFF_LINES = Object.freeze(['button', 'anyway', 'saved', 'report']);
export const HANDOFF_MAX_AGE_MS = 30000;
/** The landing cover goes by itself after this long when the page never gets to lift it. */
export const LANDING_FAILSAFE_MS = 6000;

const FIELDS = ['from', 'to', 'version', 'kind', 'at', 'path', 'scrollY', 'slide', 'toast'];

/**
 * Writes the flag of U13 (`v: 1` added) and, beside it, the cover's line key. Never throws.
 * @param {Storage} storage sessionStorage
 * @param {{ from: string, to: string | null, version: string | null, kind: 'version' | 'fix',
 *   at: number, path: string, scrollY: number, slide: number | null,
 *   toast: { title: string, body?: string } | null }} flag
 * @param {'button' | 'anyway' | 'saved' | 'report' | null} [line] the cover's line (Words)
 * @returns {boolean} whether the flag was written
 */
export function writeHandoff(storage, flag, line = null) {
  const value = { v: 1 };
  for (const field of FIELDS) value[field] = flag?.[field] ?? null;
  value.scrollY = Math.max(0, Math.round(Number(flag?.scrollY) || 0));
  try {
    storage.setItem(HANDOFF_KEY, JSON.stringify(value));
  } catch {
    return false;
  }
  try {
    if (HANDOFF_LINES.includes(line)) storage.setItem(HANDOFF_LINE_KEY, line);
    else storage.removeItem(HANDOFF_LINE_KEY);
  } catch {
    // the landing shows the button's line
  }
  return true;
}

const toastOf = (value) =>
  value && typeof value.title === 'string'
    ? { title: value.title, body: typeof value.body === 'string' ? value.body : undefined }
    : null;

/**
 * Takes the flag: removed either way, returned only when it is v1, fresh and for this address.
 * @param {Storage} storage sessionStorage
 * @param {{ now: number, path: string }} where `path`: pathname + search + hash
 * @returns {object | null}
 */
export function takeHandoff(storage, { now, path }) {
  let flag = null;
  try {
    const raw = storage.getItem(HANDOFF_KEY);
    storage.removeItem(HANDOFF_KEY);
    flag = raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
  if (!flag || flag.v !== 1 || typeof flag.at !== 'number' || flag.path !== path) return null;
  const age = now - flag.at;
  if (!(age >= 0 && age <= HANDOFF_MAX_AGE_MS)) return null;
  return {
    v: 1,
    from: typeof flag.from === 'string' ? flag.from : null,
    to: typeof flag.to === 'string' ? flag.to : null,
    version: typeof flag.version === 'string' ? flag.version : null,
    kind: flag.kind === 'version' ? 'version' : 'fix',
    at: flag.at,
    path: flag.path,
    scrollY: Math.max(0, Number(flag.scrollY) || 0),
    slide: Number.isInteger(flag.slide) && flag.slide >= 0 ? flag.slide : null,
    toast: toastOf(flag.toast),
  };
}

/**
 * The lines LAUNCH_SCRIPT runs first (a string, ES5, no imports): a fresh flag for this address
 * puts the landing on <html> before the first paint (with the cover's line, data-update-line) and
 * starts its failsafe; any other flag goes. The line key is read once and goes either way.
 */
export const HANDOFF_SCRIPT = `(function () {
  try {
    var raw = sessionStorage.getItem('${HANDOFF_KEY}');
    var line = sessionStorage.getItem('${HANDOFF_LINE_KEY}');
    if (line !== null) sessionStorage.removeItem('${HANDOFF_LINE_KEY}');
    if (!raw) return;
    var flag = JSON.parse(raw);
    var here = location.pathname + location.search + location.hash;
    var age = flag ? Date.now() - flag.at : -1;
    if (!flag || flag.v !== 1 || typeof flag.at !== 'number' || flag.path !== here ||
        !(age >= 0 && age <= ${HANDOFF_MAX_AGE_MS})) {
      sessionStorage.removeItem('${HANDOFF_KEY}');
      return;
    }
    var root = document.documentElement;
    root.setAttribute('data-update', 'landing');
    root.setAttribute('data-update-kind', flag.kind === 'version' ? 'version' : 'fix');
    if (/^(${HANDOFF_LINES.join('|')})$/.test(line)) root.setAttribute('data-update-line', line);
    root.setAttribute('data-launch', 'skip');
    window.__daybookLandingFailsafe = setTimeout(function () {
      root.removeAttribute('data-update');
    }, ${LANDING_FAILSAFE_MS});
  } catch (error) {
    try {
      sessionStorage.removeItem('${HANDOFF_KEY}');
    } catch (ignored) {}
  }
})();`;

let arrivingFlag = null;
let landedValue = null;
const listeners = new Set();

/** The flag this page is landing from (UpdateLanding took it), or null. */
export function arriving() {
  return arrivingFlag;
}

export function setArriving(flag) {
  arrivingFlag = flag ?? null;
}

/** @returns {{ kind, version, slide, to, toast } | null} once the landing ran, else null */
export function landed() {
  return landedValue;
}

/** @returns {() => void} unsubscribe */
export function onLanded(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** UpdateLanding hands the landing to the engine. */
export function setLanded(value) {
  landedValue = value ?? null;
  listeners.forEach((listener) => listener(landedValue));
}
