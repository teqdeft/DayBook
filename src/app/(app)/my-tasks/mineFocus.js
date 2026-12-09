// Where focus goes on My tasks and the home cards when a row moves (CONTRACT 29, Look and
// accessibility, Focus): after a tick, the next row's title in the old place
// (tickFocus.placeAfterTick); after Mark complete or Reopen, the same button on the next row; after
// an Undo, the row's own box or button once it is back. useMineTick.js plays the moves; these
// helpers read the page.
import { placeAfterTick } from '@/app/(app)/projects/[id]/tickFocus';
import { isShown } from './myTasksMotion';

/** The row a control is in. */
export const rowOf = (el) => el?.closest?.('[data-flip^="mine:"]') ?? null;

/**
 * Where focus goes after Mark complete or Reopen moves the row, read when pressed: the same button
 * on the next row that has one, else the next row's title, else the previous row's, else the
 * list (placeAfterTick).
 * @param {Element | null} button
 * @param {'complete' | 'reopen'} kind
 * @returns {() => HTMLElement | null}
 */
export function nextFocus(button, kind) {
  const row = rowOf(button);
  const list = row?.closest('[data-mine-list]') ?? null;
  const rows = list ? [...list.querySelectorAll('[data-flip^="mine:"]')] : [];
  const same = `[data-mine-action="${kind}"]`;
  const keys = rows
    .slice(rows.indexOf(row) + 1)
    .filter((other) => other.querySelector(same))
    .map((other) => other.getAttribute('data-flip'));
  const place = placeAfterTick(button);
  return () =>
    keys.map((key) => list.querySelector(`[data-flip="${key}"] ${same}`)).find(isShown) ?? place();
}

/** True when focus is in the row, or nowhere (the page): a move then hands it on. */
export function hadFocus(row) {
  const doc = row?.ownerDocument;
  const active = doc?.activeElement;
  return Boolean(row) && (!active || active === doc.body || row.contains(active));
}

/**
 * True when a move back should take the focus to its row: focus is in the row or nowhere, or still
 * where the toast's keyboard Undo put it while the row was away (`focusAt`: the next row's title,
 * TaskUndoProvider's returnFocus).
 * @param {Element | null} row
 * @param {Element | null} [focusAt]
 */
export function takesFocusBack(row, focusAt = null) {
  if (hadFocus(row)) return true;
  return Boolean(focusAt) && focusAt.ownerDocument?.activeElement === focusAt;
}

export const focusOn = (to) =>
  to?.focus?.({ preventScroll: to.getAttribute?.('tabindex') === '-1' });

/** The row's box or button, else its title (an Undo puts focus back there). */
export const controlOf = (row) =>
  row?.querySelector('input[type="checkbox"], [data-mine-action]') ??
  row?.querySelector('[data-mine-title]') ??
  null;
