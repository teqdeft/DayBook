'use client';
// Seen on Requests (CONTRACT 33, Q21, Q38): a waiting card counts as seen when at least half of it
// is in view for 2 s in a row while the tab is visible, or at once when Approve or Decline (also
// Approve edit, Create project) is pressed on it. Seen keys join a queue sent 250 ms after the last
// one joined, at most 20 per POST, with `keepalive` when the page is hidden; each key is sent once
// per page load and errors are dropped. createSeenTracker holds that logic with its browser parts
// passed in (the observer class, the document, the timers, the sender), so it is unit tested
// without a browser; SeenTracker.jsx gives it the real ones and useSeen() hands out markSeen.
import { createContext, useContext } from 'react';

/** A card in view this long counts as seen (Q21). */
export const DWELL_MS = 2000;
/** The queue goes this long after the last key joined. */
export const QUEUE_MS = 250;
/** At most this many keys per POST (the route's limit). */
export const BATCH = 20;

/** markSeen(key) for the action buttons; a no-op outside SeenTracker (Seen off, Handled). */
export const SeenContext = createContext({ markSeen: () => {} });

/** @returns {{ markSeen: (key: string) => void }} */
export function useSeen() {
  return useContext(SeenContext);
}

/** 'leave-41' to { kind: 'leave', id: 41 }; null for anything else. */
export function itemOfKey(key) {
  const match = /^([a-z]+)-(\d+)$/.exec(String(key ?? ''));
  return match ? { kind: match[1], id: Number(match[2]) } : null;
}

const keyOf = (element) => element?.getAttribute?.('data-request-key') ?? null;

/**
 * The queue: keys in, POSTs of at most BATCH out, 250 ms after the last key joined (or at once).
 * @param {{ sent: Set<string>, send: (items: object[], options: { keepalive: boolean }) =>
 *   unknown, timers: { setTimeout: Function, clearTimeout: Function } }} parts
 */
function createQueue({ sent, send, timers }) {
  let queue = [];
  let timer = null;
  function flush({ keepalive = false } = {}) {
    timers.clearTimeout(timer);
    timer = null;
    const items = queue.map(itemOfKey).filter(Boolean);
    queue = [];
    for (let start = 0; start < items.length; start += BATCH) {
      try {
        Promise.resolve(send(items.slice(start, start + BATCH), { keepalive })).catch(() => {});
      } catch {
        // Seen is a hint: a failed send is dropped (Q21).
      }
    }
  }
  function add(key) {
    if (!key || sent.has(key)) return false;
    sent.add(key);
    queue.push(key);
    timers.clearTimeout(timer);
    timer = timers.setTimeout(() => flush(), QUEUE_MS);
    return true;
  }
  return { add, flush, pending: () => queue.length > 0 };
}

/**
 * The 2 s timers: a card in view starts one (only while the tab is visible and the key isn't sent
 * yet), out of view stops it; when one runs out, `onSeen(key)`.
 * @param {{ sent: Set<string>, visible: () => boolean, timers: { setTimeout: Function,
 *   clearTimeout: Function }, onSeen: (key: string) => void }} parts
 */
function createDwell({ sent, visible, timers, onSeen }) {
  const dwell = new Map();
  const stop = (key) => {
    timers.clearTimeout(dwell.get(key));
    dwell.delete(key);
  };
  const start = (key) => {
    if (dwell.has(key) || sent.has(key) || !visible()) return;
    dwell.set(
      key,
      timers.setTimeout(() => {
        dwell.delete(key);
        onSeen(key);
      }, DWELL_MS),
    );
  };
  const stopAll = () => {
    for (const key of [...dwell.keys()]) stop(key);
  };
  return { start, stop, stopAll };
}

/**
 * The observer of the cards: which are at least half in view, starting and stopping their timers.
 * @param {{ Observer: typeof IntersectionObserver, dwell: ReturnType<typeof createDwell> }} parts
 */
function createWatch({ Observer, dwell }) {
  const inView = new Map();
  const watched = new Set();
  const observer = new Observer(
    (entries) => {
      for (const entry of entries) {
        const key = keyOf(entry.target);
        if (!key) continue;
        const shown = entry.isIntersecting && entry.intersectionRatio >= 0.5;
        inView.set(key, shown ? entry.target : null);
        if (shown) dwell.start(key);
        else dwell.stop(key);
      }
    },
    { threshold: 0.5 },
  );
  return {
    watch(element) {
      if (watched.has(element)) return;
      watched.add(element);
      observer.observe(element);
    },
    unwatch(key) {
      const element = inView.get(key);
      if (element) observer.unobserve(element);
      inView.delete(key);
    },
    // The tab is visible again: the cards in view start their 2 s again.
    restart() {
      for (const [key, element] of inView) if (element) dwell.start(key);
    },
    disconnect: () => observer.disconnect(),
  };
}

/**
 * The tracker of one list: observe its cards, time the ones in view, queue and send their keys.
 * @param {{ sent: Set<string>, send: (items: Array<{ kind: string, id: number }>, options:
 *   { keepalive: boolean }) => unknown, Observer: typeof IntersectionObserver, doc: Document,
 *   timers?: { setTimeout: Function, clearTimeout: Function } }} parts sent: the keys sent this
 *   page load (kept by the caller, so a refresh or a new tracker never sends one twice, Q38)
 * @returns {{ observe: (elements: Iterable<Element>) => void, markSeen: (key: string) => void,
 *   destroy: () => void }}
 */
export function createSeenTracker({ sent, send, Observer, doc, timers = globalThis }) {
  const queue = createQueue({ sent, send, timers });
  const visible = () => doc.visibilityState !== 'hidden';
  const dwell = createDwell({
    sent,
    visible,
    timers,
    onSeen: (key) => {
      if (queue.add(key)) cards.unwatch(key);
    },
  });
  const cards = createWatch({ Observer, dwell });
  // A hidden tab pauses the timers (2 s in a row while visible) and sends what waits.
  function onVisibility() {
    if (visible()) {
      cards.restart();
      return;
    }
    dwell.stopAll();
    if (queue.pending()) queue.flush({ keepalive: true });
  }
  doc.addEventListener('visibilitychange', onVisibility);
  return {
    observe(elements) {
      for (const element of elements) if (!sent.has(keyOf(element))) cards.watch(element);
    },
    markSeen(key) {
      dwell.stop(key);
      queue.add(key);
      queue.flush({ keepalive: !visible() });
    },
    destroy() {
      cards.disconnect();
      dwell.stopAll();
      doc.removeEventListener('visibilitychange', onVisibility);
      if (queue.pending()) queue.flush({ keepalive: true });
    },
  };
}
