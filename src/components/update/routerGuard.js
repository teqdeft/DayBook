'use client';
// A save in an old tab never reloads the page by surprise (CONTRACT 31, U9b). Next turns a
// router.refresh() that meets a new build into a full page load, so while an update is pending
// and not running, a refresh runs the update instead (the engine listens). It wraps
// `window.next.router.refresh` (Next's publicAppRouterInstance, the object every useRouter() copies
// `refresh` from at its first render) when this module is evaluated, before hydration. While any
// window is open the refresh waits until it closes. Risk: a Next upgrade may move that object;
// routerGuard.test.js fails then, and the fallback is a useAppRouter() wrapper.
import { getUpdate, updatePending } from './updateStore';
import { isUpdating } from './unsavedWork';

const WRAPPED = Symbol.for('daybook.routerGuard');
const WAIT_EVERY_MS = 200;
const listeners = new Set();
let waiting = null;
let popupOpen = false;

const dialogOpen = (doc) => Boolean(doc?.querySelector?.('[role="dialog"]'));

/** The engine says whether its own pop-up is open: a refresh then changes nothing. */
export function setPopupOpen(open) {
  popupOpen = Boolean(open);
}

/** @returns {() => void} unsubscribe */
export function onGuardedRefresh(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const guarding = () => updatePending() && listeners.size > 0;

function hand() {
  const update = getUpdate();
  listeners.forEach((listener) => listener(update));
}

/** Waits until no window is open, then hands the refresh over (or lets Next have it). */
function waitForWindows(win, run) {
  if (waiting) return;
  waiting = win.setTimeout(function check() {
    waiting = null;
    if (isUpdating() || popupOpen) return;
    if (dialogOpen(win.document)) {
      waiting = win.setTimeout(check, WAIT_EVERY_MS);
      return;
    }
    if (guarding()) hand();
    else run();
  }, WAIT_EVERY_MS);
}

/**
 * Wraps Next's refresh once (idempotent). Runs at import.
 * @param {Window} [win]
 * @returns {boolean} whether the router is wrapped
 */
export function guardRouter(win = typeof window === 'undefined' ? undefined : window) {
  const router = win?.next?.router;
  if (!router || typeof router.refresh !== 'function') return false;
  if (router.refresh[WRAPPED]) return true;
  const original = router.refresh;
  const guarded = function refresh(...args) {
    const run = () => original.apply(router, args);
    // The page is about to reload into the new build: nothing to refresh.
    if (isUpdating()) return undefined;
    if (!guarding()) return run();
    if (popupOpen) return undefined;
    if (dialogOpen(win.document)) {
      waitForWindows(win, run);
      return undefined;
    }
    hand();
    return undefined;
  };
  guarded[WRAPPED] = true;
  router.refresh = guarded;
  return true;
}

guardRouter();
