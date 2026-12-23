'use client';
// The calm moment (CONTRACT 31, U6): the pop-up (and What's new's first-open window, W6) opens
// only when nothing is going on: the tab is visible, nobody pressed, typed, scrolled or touched
// for 3 s, no window, menu or list of suggestions is open, no text entry has focus, no save is on
// its way and the launch splash isn't playing. The engine adds its own Later and once rules.
import { isTextEntry } from './unsavedWork';
import { writesInFlight } from './updateStore';

const ACTIVITY = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'];
export const QUIET_MS = 3000;
export const SPLASH_MS = 3000;

// Any open window (not only Daybook's), a modal, an open list of suggestions (blockedNow() of
// live/previewWait.js reads the same two) or an open menu.
const BUSY = [
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[role="combobox"][aria-expanded="true"]',
  '[role="menu"]',
].join(', ');

let lastActivity = -Infinity;
const clock = () => (typeof performance === 'undefined' ? 0 : performance.now());

function note() {
  lastActivity = clock();
}

/**
 * Starts watching the last pointerdown, keydown, wheel, scroll and touchstart.
 * @param {Document} doc
 * @returns {() => void} stop
 */
export function watchActivity(doc) {
  const options = { capture: true, passive: true };
  const onActivity = () => note(); // its own listener, so one watcher's stop leaves the others
  for (const type of ACTIVITY) doc.addEventListener(type, onActivity, options);
  return () => {
    for (const type of ACTIVITY) doc.removeEventListener(type, onActivity, options);
  };
}

/** The launch splash plays for its first 3 s unless the launch script skipped it. */
function splashPlaying(doc, at) {
  const launch = doc.documentElement?.getAttribute?.('data-launch');
  return launch !== 'skip' && at < SPLASH_MS;
}

/**
 * U6's checks of the page.
 * @param {Document} [doc]
 * @param {{ now?: number }} [options] `now`: performance.now() (a test's clock)
 * @returns {boolean}
 */
export function isCalm(doc = document, { now = clock() } = {}) {
  if (!doc || doc.visibilityState !== 'visible') return false;
  if (now - lastActivity < QUIET_MS) return false;
  if (doc.querySelector(BUSY)) return false;
  if (isTextEntry(doc.activeElement)) return false;
  if (writesInFlight() > 0) return false;
  return !splashPlaying(doc, now);
}

/** Tests only: no activity seen yet. */
export function resetCalmForTests() {
  lastActivity = -Infinity;
}
