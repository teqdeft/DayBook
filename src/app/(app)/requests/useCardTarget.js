'use client';
// A bell's link to one card (CONTRACT 33, Q43, Q35): `/requests?type=leave#request-leave-41`.
// Next.js scrolls to a hash only when the element is there as the route commits. A bell opened on
// another page commits Requests' loading skeleton first (loading.js), finds no card there and
// drops the hash, so the card could sit a screen or more below the top and its 2 s Seen dwell
// never started (Q21; review r33). On mount, and when the hash changes, the card the hash names
// is scrolled to the middle of the screen and its title (tabIndex -1) focused without a scroll of
// its own, as My leave's deep link does (Q17). Once per hash: a refresh after a decision never
// scrolls back to it, and a hash that names no card on the page does nothing.
import { useEffect } from 'react';
import { cardIdOf, titleIdOf } from './requestCards';

/** '#request-leave-41' to 'leave-41'; null for any other hash. */
export function cardKeyOfHash(hash) {
  const match = /^#request-([a-z]+-\d+)$/.exec(String(hash ?? ''));
  return match ? match[1] : null;
}

/**
 * Scrolls the card the hash names to the middle and focuses its title (no scroll of its own).
 * @param {string} hash location.hash
 * @param {Document} doc
 * @returns {boolean} true when that card is on the page
 */
export function showCardOfHash(hash, doc) {
  const key = cardKeyOfHash(hash);
  const card = key ? doc.getElementById(cardIdOf(key)) : null;
  if (!card) return false;
  card.scrollIntoView({ block: 'center' });
  doc.getElementById(titleIdOf(key))?.focus({ preventScroll: true });
  return true;
}

/**
 * The list's hash handling: showCardOfHash once per hash, on mount and on hashchange.
 * @param {{ win?: Window, doc?: Document }} [parts] tests pass their own
 * @returns {() => void} stop listening
 */
export function watchCardHash({ win = window, doc = document } = {}) {
  let shown = null;
  const show = () => {
    const { hash } = win.location;
    if (hash === shown) return;
    shown = hash;
    showCardOfHash(hash, doc);
  };
  show();
  win.addEventListener('hashchange', show);
  return () => win.removeEventListener('hashchange', show);
}

/** For RequestsList: watches the hash while the cards are on the page. */
export function useCardTarget() {
  useEffect(() => watchCardHash(), []);
}
