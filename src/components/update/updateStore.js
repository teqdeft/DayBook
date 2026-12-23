'use client';
// The update store (CONTRACT 31, U3, U4, U8, U15, U19): which build the server runs compared with
// this tab's own, Later per build (localStorage, shared by the tabs of this browser), "shown" per
// build (sessionStorage, this tab), the non-GET apiFetch calls in flight and the pages that refresh
// themselves. A module store read with useSyncExternalStore; the live check, apiFetch, AutoRefresh
// and the server wait feed it through noteBuild.
import { useSyncExternalStore } from 'react';
import { BUILD_ID } from '@/config/build';
import { APP_VERSION } from '@/config/version';
import { now } from '@/lib/time';
import { isVersion } from '@/lib/versions';
import { readBuildHeaders, updateKind } from './buildHeaders';
import { arriving } from './handoff';

export const LATER_PREFIX = 'daybook:update-later:';
export const SHOWN_PREFIX = 'daybook:update-shown:';
const MISSING_IN_A_ROW = 2; // answers without the header before a rollback counts (U4)
const OWN_IN_A_ROW = 3; // answers with the own build before a pending update ends (U4)
const AGAIN_GAP_MS = 60 * 60 * 1000; // U8: the pop-up asks again at most once an hour

/** `<build>` of the keys: `none` for a missing header. */
export const buildKey = (build) => build ?? 'none';

const seams = { fetch: null, local: null, session: null };
const listeners = new Set();
const writeListeners = new Set();
const NOT_PENDING = { pending: false, build: null, version: null, kind: null, later: false };
let state, counts, confirming, lastAgainAt, writes, refreshers, simulated, snapshot;

function reset({ own = BUILD_ID, ownVersion = APP_VERSION } = {}) {
  state = { own, ownVersion, ...NOT_PENDING, again: false };
  counts = { missing: 0, own: 0 };
  [confirming, lastAgainAt, writes, refreshers, simulated] = [null, -Infinity, 0, 0, false];
  snapshot = { ...state, refreshes: false };
}
reset();

function emit() {
  snapshot = { ...state, refreshes: refreshers > 0 };
  listeners.forEach((listener) => listener());
}

function storage(kind) {
  if (seams[kind]) return seams[kind];
  if (typeof window === 'undefined') return null;
  return kind === 'local' ? window.localStorage : window.sessionStorage;
}

/** One storage call; blocked or full storage changes nothing (this tab still remembers). */
function keyOp(kind, op, ...args) {
  try {
    return storage(kind)?.[op](...args) ?? null;
  } catch {
    return null;
  }
}
const readKey = (kind, key) => keyOp(kind, 'getItem', key);
const writeKey = (kind, key, value) => keyOp(kind, 'setItem', key, value);
const removeKey = (kind, key) => keyOp(kind, 'removeItem', key);

function becomePending(build, version) {
  const kind = build === null ? 'fix' : updateKind({ version, ownVersion: state.ownVersion });
  const later = readKey('local', LATER_PREFIX + buildKey(build)) === '1';
  state = { ...state, pending: true, build, version, kind, later, again: false };
  emit();
}

function endPending() {
  removeKey('local', LATER_PREFIX + buildKey(state.build));
  removeKey('session', SHOWN_PREFIX + buildKey(state.build));
  counts.own = 0;
  state = { ...state, ...NOT_PENDING, again: false };
  emit();
}

/** A missing header twice in a row: a rollback only when /api/version is gone and Daybook is up. */
async function confirmRollback() {
  const fetchFn = seams.fetch ?? globalThis.fetch;
  const ask = (path) =>
    Promise.resolve()
      .then(() => fetchFn(path, { cache: 'no-store', credentials: 'same-origin' }))
      .then(
        (response) => response.status,
        () => 0,
      );
  const [version, health] = await Promise.all([ask('/api/version'), ask('/api/health')]);
  if (version === 404 && health === 200 && counts.missing >= MISSING_IN_A_ROW) {
    becomePending(null, null);
  }
}

function noteMissing() {
  counts.own = 0;
  if (state.pending && state.build === null) return;
  counts.missing += 1;
  if (counts.missing < MISSING_IN_A_ROW || confirming) return;
  confirming = confirmRollback().finally(() => {
    confirming = null;
  });
}

function noteOwn() {
  counts.missing = 0;
  if (!state.pending) return;
  counts.own += 1;
  if (counts.own >= OWN_IN_A_ROW) endPending();
}

/**
 * U3, U4: what one counted answer says. Own build 'local' never becomes pending (unless a test
 * simulates); a server 'local' can't tell (never starts, never clears); another valid build is
 * pending at once, the newest seen winning.
 * @param {{ build: string | null, version: string | null }} answer
 */
export function noteBuild({ build, version } = {}) {
  if (state.own === 'local' && !simulated) return;
  if (build === 'local') return;
  if (build === null || build === undefined) {
    noteMissing();
    return;
  }
  if (build === state.own) {
    noteOwn();
    return;
  }
  counts.missing = 0;
  counts.own = 0;
  if (state.pending && state.build === build) return;
  becomePending(build, isVersion(version) ? version : null);
}

/** apiFetch's one call: reads the headers and notes them; never throws. */
export function noteBuildFrom(response) {
  try {
    const answer = readBuildHeaders(response);
    if (answer) noteBuild(answer);
  } catch {
    // an odd answer never breaks the call it came with
  }
}

/** @returns {{ pending: boolean, build: string | null, version: string | null,
 *   kind: 'version' | 'fix' | null, later: boolean, again: boolean, own: string,
 *   ownVersion: string, refreshes: boolean }} */
export function getUpdate() {
  return snapshot;
}

/** @returns {() => void} unsubscribe */
export function subscribeUpdate(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER_SNAPSHOT = Object.freeze({ ...snapshot });

export function useUpdate() {
  return useSyncExternalStore(subscribeUpdate, getUpdate, () => SERVER_SNAPSHOT);
}

/** AutoRefresh refreshes only while this is false (U9). */
export function updatePending() {
  return state.pending;
}

/** U8: Later (or Update now) for this build, for every tab of this browser. */
export function chooseLater() {
  if (!state.pending) return;
  writeKey('local', LATER_PREFIX + buildKey(state.build), '1');
  if (!state.later) {
    state = { ...state, later: true };
    emit();
  }
}

/** U15: false when the pop-up already opened by itself for this build in this tab session. */
export function markShown() {
  const key = SHOWN_PREFIX + buildKey(state.build);
  if (readKey('session', key) === '1') return false;
  writeKey('session', key, '1');
  return true;
}

/** Whether the pop-up already opened by itself for this build in this tab session. */
export function wasShown() {
  return readKey('session', SHOWN_PREFIX + buildKey(state.build)) === '1';
}

/** U8: a page that refreshes itself has skipped for 15 minutes; ask again, at most once an hour. */
export function askAgain() {
  if (!state.pending || state.again) return;
  const at = now().valueOf();
  if (at - lastAgainAt < AGAIN_GAP_MS) return;
  lastAgainAt = at;
  state = { ...state, again: true };
  emit();
}

/** The pop-up opened again: the ask is used up. */
export function clearAgain() {
  if (!state.again) return;
  state = { ...state, again: false };
  emit();
}

/** AutoRefresh on this page: the pop-up's second line and the tab's hidden words (U9). */
export function registerRefresher() {
  refreshers += 1;
  emit();
  return () => {
    refreshers = Math.max(0, refreshers - 1);
    emit();
  };
}

/** apiFetch counts its non-GET calls: one up before fetch, one down when it settles (U6, U10). */
export function writeStarted() {
  writes += 1;
}

export function writeEnded() {
  writes = Math.max(0, writes - 1);
  if (writes === 0) writeListeners.forEach((listener) => listener());
}

export function writesInFlight() {
  return writes;
}

/** Called each time the last write in flight settles. @returns {() => void} unsubscribe */
export function onWritesSettled(listener) {
  writeListeners.add(listener);
  return () => writeListeners.delete(listener);
}

function onStorage(event) {
  if (!state.pending || event?.newValue !== '1') return;
  if (event.key !== LATER_PREFIX + buildKey(state.build) || state.later) return;
  state = { ...state, later: true };
  emit();
}

/** Removes the keys of builds other than this one (a page of a new build loads, U8). */
function forgetOtherBuilds() {
  if (state.own === 'local') return; // `next dev` is no build of its own: it never forgets
  for (const [kind, prefix] of [
    ['local', LATER_PREFIX],
    ['session', SHOWN_PREFIX],
  ]) {
    const store = storage(kind);
    const keep = prefix + buildKey(state.own);
    try {
      const keys = Array.from({ length: store?.length ?? 0 }, (_, index) => store.key(index));
      keys
        .filter((key) => key?.startsWith(prefix) && key !== keep)
        .forEach((key) => {
          store.removeItem(key);
        });
    } catch {
      // storage blocked
    }
  }
}

/**
 * The engine's mount: forgets other builds' keys and hears Later from the other tabs.
 * @param {Window} [win]
 * @returns {() => void} stop
 */
export function startUpdateStore(win = window) {
  forgetOtherBuilds();
  win.addEventListener('storage', onStorage);
  return () => win.removeEventListener('storage', onStorage);
}

/**
 * U19: as if an answer carried `build`. In the page a simulated update landed on (the hand-off's
 * `to` is this build), the build counts as this page's own instead.
 * @param {{ build: string, version?: string | null }} answer
 */
export function simulateUpdate({ build, version = null }) {
  simulated = true;
  if (arriving()?.to === build) {
    state = { ...state, own: build, ownVersion: isVersion(version) ? version : state.ownVersion };
    emit();
    return;
  }
  noteBuild({ build, version });
}

/** Tests only: a fresh store, with fake storage and fetch, and another own build. */
export function resetUpdateForTests({ fetch, local, session, own, ownVersion } = {}) {
  Object.assign(seams, { fetch: fetch ?? null, local: local ?? null, session: session ?? null });
  listeners.clear();
  writeListeners.clear();
  reset({ own, ownVersion });
}
