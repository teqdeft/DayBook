// Where the focus goes after a decision on Requests (CONTRACT 33, Q36): once the decided card has
// left the list (the refresh takes it away), to the next card's title, else the previous card's,
// else the empty state (`id="requests-empty"`). The action components (LeaveRequestActions,
// WfhRequestActions, CorrectionActions, ReportEditActions) call focusAfterDecision with their
// card's key. It reads the DOM order of `[data-request-key]` and works on any document-like
// object, so it is unit tested without a browser.
import { titleIdOf } from './requestCards';

/** The empty state's id (RequestsView), the last place the focus can go. */
export const EMPTY_ID = 'requests-empty';

/** How long a decision waits for its card to go (the refresh), at most. */
const WAIT_MS = 5000;

/** The keys of the cards, in DOM order. */
function keysOf(doc) {
  return Array.from(doc.querySelectorAll('[data-request-key]'), (card) =>
    card.getAttribute('data-request-key'),
  );
}

/** The keys to try once `key` is gone: the next cards first, then the previous ones, nearest first. */
function neighboursOf(key, keys) {
  const index = keys.indexOf(key);
  if (index < 0) return keys;
  return [...keys.slice(index + 1), ...keys.slice(0, index).reverse()];
}

/** The first of `keys` whose title is still there, as an id; else the empty state's. */
function firstPresent(keys, doc) {
  const key = keys.find((candidate) => doc.getElementById(titleIdOf(candidate)));
  return key ? titleIdOf(key) : EMPTY_ID;
}

/**
 * Q36: the id to focus once `key`'s card leaves: the next card's title, else the previous one's,
 * else 'requests-empty'. Reads the DOM order of [data-request-key].
 * @param {string} key the decided card's `data-request-key` ('leave-41')
 * @param {Document} [doc]
 * @returns {string}
 */
export function focusTargetAfter(key, doc = document) {
  const keys = keysOf(doc);
  return firstPresent(
    neighboursOf(key, keys).filter((candidate) => candidate !== key),
    doc,
  );
}

/** True when the person moved the focus somewhere else while the card went away. */
function movedOn(doc, card) {
  const focused = doc.activeElement;
  return Boolean(focused && focused !== doc.body && !card.contains(focused));
}

/**
 * Moves focus there once the card is gone (MutationObserver on the list, at most 5 s), unless
 * the person moved focus elsewhere meanwhile (the 1.15 check, `LeaveRequestActions.jsx:27-28`).
 * The neighbours are read now, while the card is still in the list.
 * @param {string} key @param {Document} [doc] @returns {() => void} stop
 */
export function focusAfterDecision(key, doc = document) {
  const card = doc.querySelector(`[data-request-key="${key}"]`);
  const Observer = globalThis.MutationObserver;
  if (!card || !Observer) return () => {};
  const neighbours = neighboursOf(key, keysOf(doc)).filter((candidate) => candidate !== key);
  let observer = null;
  let timer = null;
  const stop = () => {
    observer?.disconnect();
    observer = null;
    clearTimeout(timer);
  };
  const check = () => {
    if (card.isConnected) return;
    stop();
    if (movedOn(doc, card)) return;
    doc.getElementById(firstPresent(neighbours, doc))?.focus();
  };
  observer = new Observer(check);
  observer.observe(card.closest?.('[data-request-list]') ?? doc.body, {
    childList: true,
    subtree: true,
  });
  timer = setTimeout(stop, WAIT_MS);
  return stop;
}
