'use client';
// The first open after an update (CONTRACT 31, W6): when this person hasn't seen a version that is
// out, wait until the page has its content (no `aria-busy` in #main), then 1.5 s and 2.5 s more so
// the page's own prompts (the missing check-out, the away question) open first, at least 3 s after
// load while the splash plays, then a calm moment (U6's checks), then ask the server. Never in an
// automated browser, never on the page load of a landing (its toast offers the slides), at most
// once per page load.
import { useEffect, useRef } from 'react';
import { FIRST_TRY_MS, RETRY_MS } from '@/app/(app)/today/todayMissing';
import { isCalm, watchActivity } from '@/components/update/calmMoment';
import { landed, onLanded } from '@/components/update/handoff';
import { WHATS_NEW } from '@/config/whatsNew';
import { compareVersions } from '@/lib/versions';
import {
  fetchWhatsNew,
  markWhatsNewSeen,
  onSeenElsewhere,
  seenHere,
  seenValue,
} from './whatsNewClient';

/** After the content is in: the missing check-out's first try (1.5 s) and 2.5 s more. */
export const FIRST_OPEN_DELAY_MS = FIRST_TRY_MS + RETRY_MS + 500;
/** While the launch splash plays, nothing opens before this long after load. */
export const SPLASH_MS = 3000;
/** The calm moment is checked this often, and on focus and visibility changes (U6). */
export const CALM_EVERY_MS = 2000;
const BUSY_EVERY_MS = 250;
const BUSY = '#main[aria-busy="true"], #main [aria-busy="true"]';

// One first open per page load (a full load starts the module again).
let triedThisLoad = false;

/** W6: APP_VERSION is above `seen` and WHATS_NEW lists a version above it (up to APP_VERSION). */
export function shouldCheck({ version, seen }) {
  if (compareVersions(version, seen) <= 0) return false;
  return WHATS_NEW.some(
    (entry) =>
      compareVersions(entry.version, seen) > 0 && compareVersions(entry.version, version) <= 0,
  );
}

/** An automated browser, or the page load of a landing: the window never opens by itself. */
export function firstOpenOff(win = window) {
  if (win.navigator?.webdriver === true) return true;
  return (
    win.document.documentElement.getAttribute('data-update') === 'landing' || landed() !== null
  );
}

const aborted = () => new DOMException('stopped', 'AbortError');

/**
 * Resolves once `check()` is true: checked now, every `everyMs` and on the given events.
 * @param {() => boolean} check
 * @param {{ signal: AbortSignal, everyMs: number, events?: Array<[EventTarget, string]> }} options
 */
export function waitUntil(check, { signal, everyMs, events = [] }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    if (check()) return resolve();
    const stop = () => {
      clearInterval(timer);
      for (const [target, name] of events) target.removeEventListener(name, test);
      signal.removeEventListener('abort', cancel);
    };
    const test = () => {
      if (!check()) return;
      stop();
      resolve();
    };
    const cancel = () => {
      stop();
      reject(aborted());
    };
    const timer = setInterval(test, everyMs);
    for (const [target, name] of events) target.addEventListener(name, test);
    signal.addEventListener('abort', cancel);
  });
}

/** Resolves after `ms`, or rejects when stopped. */
export function sleep(ms, signal) {
  const started = Date.now();
  return waitUntil(() => Date.now() - started >= ms, { signal, everyMs: Math.min(ms, 250) || 1 });
}

/** W6's waits, in order, up to the calm moment. */
export async function waitForFirstOpen({ signal, win = window }) {
  const doc = win.document;
  await waitUntil(() => !doc.querySelector(BUSY), { signal, everyMs: BUSY_EVERY_MS });
  await sleep(FIRST_OPEN_DELAY_MS, signal);
  if (doc.documentElement.getAttribute('data-launch') !== 'skip') {
    await waitUntil(() => win.performance.now() >= SPLASH_MS, { signal, everyMs: BUSY_EVERY_MS });
  }
  await waitForCalm({ signal, win });
}

/** U6's checks (without the update's Later and once rules). */
export function waitForCalm({ signal, win = window }) {
  const events = [
    [win, 'focus'],
    [win.document, 'visibilitychange'],
  ];
  return waitUntil(() => isCalm(win.document), { signal, everyMs: CALM_EVERY_MS, events });
}

/** The automatic part: waits, asks the server, then opens the deck or saves "seen" silently. */
async function firstOpen({ userId, signal, show }) {
  await waitForFirstOpen({ signal });
  const deck = await fetchWhatsNew();
  if (signal.aborted || !deck) return;
  if (!deck.unseen || deck.slides.length === 0) {
    await markWhatsNewSeen({ userId, version: deck.version });
    return;
  }
  await waitForCalm({ signal });
  if (compareVersions(seenHere(userId), deck.version) >= 0) return; // seen in another tab
  show(deck, 0);
}

/**
 * Runs W6 once per page load. `show(deck, slide)` opens the window. Returns a ref holding the
 * running attempt's AbortController, so an on-purpose open can stop it.
 * @param {{ userId: number, version: string, seen: string,
 *   show: (deck: object, slide: number) => void }} options
 */
export function useFirstOpen({ userId, version, seen, show }) {
  const running = useRef(null);
  useEffect(() => {
    // W4: a save that failed is tried once more on this page load.
    const local = seenHere(userId);
    if (compareVersions(local, seen) > 0) markWhatsNewSeen({ userId, version: local });
    if (triedThisLoad || firstOpenOff()) return undefined;
    if (!shouldCheck({ version, seen: seenValue(userId, seen) })) return undefined;
    const controller = new AbortController();
    running.current = controller;
    const stops = [
      watchActivity(document),
      onLanded(() => controller.abort()),
      onSeenElsewhere(userId, () => controller.abort()),
    ];
    const stopAll = () => stops.forEach((stop) => stop?.());
    let finished = false;
    triedThisLoad = true;
    firstOpen({ userId, signal: controller.signal, show })
      .then(() => {
        finished = !controller.signal.aborted;
      })
      .catch(() => {})
      .finally(stopAll);
    return () => {
      controller.abort();
      stopAll();
      // Stopped half way (a remount, new props): the next run may try; a finished one never.
      if (!finished) triedThisLoad = false;
    };
  }, [userId, version, seen, show]);
  return running;
}

/** Tests only: the next mount tries again. */
export function resetFirstOpenForTests() {
  triedThisLoad = false;
}
