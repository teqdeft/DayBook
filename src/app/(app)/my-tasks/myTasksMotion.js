// The moves of My tasks (CONTRACT 29, Motion): a row that changes group glides there from its old
// rect while the rows between make room, then flashes; when its old or new place is out of view,
// or with reduce motion, a picture of it fades out where it was and it appears in its new place
// with the flash; a row that leaves the tab fades out and the rows below slide up. No movement
// past 150 rows or in a hidden tab (the change shows, the flash stays). DOM only, no React: the
// change comes in as a function, committed with flushSync.
import { flushSync } from 'react-dom';
import { done, flash, play } from '@/lib/motion/animate';
import { cloneForMotion } from '@/lib/motion/clone';
import { flipFrom, measure } from '@/lib/motion/flip';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';
import { DUR, EASE, LIMITS, duration } from '@/lib/motion/tokens';

const ROWS = '[data-flip^="mine:"]';
/** What makes room around a move: the rows, the group headings and the home card's foot. */
export const MOVING = '[data-flip^="mine:"], [data-flip^="mine-group:"], [data-flip="mine-foot"]';

/** Drawn now (not under the hidden table or list). */
export const isShown = (el) => Boolean(el?.isConnected) && el.getClientRects().length > 0;

/** The row of a task as drawn now (the table or the stacked list, whichever shows). */
export function shownRow(root, id) {
  if (!root) return null;
  return [...root.querySelectorAll(`[data-flip="mine:${Number(id)}"]`)].find(isShown) ?? null;
}

const hiddenTab = () => typeof document !== 'undefined' && Boolean(document.hidden);

/**
 * No movement at all: a hidden tab, or more than 150 rows drawn (LIMITS.flipCards). Reduce motion
 * still fades (rowMoves).
 * @param {Element | null} root
 */
export function tooManyRows(root) {
  if (!root || hiddenTab()) return true;
  const rows = [...root.querySelectorAll(ROWS)].filter(isShown);
  return rows.length > LIMITS.flipCards;
}

const moving = (root) => [...root.querySelectorAll(MOVING)];

/** In the window's view (the page scrolls; the list has no scroll box of its own). */
export function onScreen(rect) {
  const height = globalThis.innerHeight ?? 0;
  return Boolean(rect) && rect.height > 0 && rect.bottom > 0 && rect.top < height;
}

/** A group heading that comes with the change fades in. */
const fadeIn = (el) =>
  play(el, [{ opacity: 0 }, { opacity: 1 }], {
    duration: duration('in'),
    easing: EASE.decelerate,
    id: 'mine-enter',
  });

const GHOST_STYLE = {
  position: 'fixed',
  top: '0px',
  left: '0px',
  margin: '0px',
  pointerEvents: 'none',
  zIndex: '90',
  background: 'var(--surface)',
};

/** A copy of a table row in its own table, its cells as wide as they are now. */
function rowPicture(row, doc) {
  const table = doc.createElement('table');
  table.className = row.closest?.('table')?.className ?? '';
  const body = doc.createElement('tbody');
  const copy = cloneForMotion(row);
  const widths = [...row.children].map((cell) =>
    isShown(cell) ? cell.getBoundingClientRect().width : 0,
  );
  [...copy.children].forEach((cell, at) => {
    if (!widths[at]) cell.remove();
    else cell.style.width = `${widths[at]}px`;
  });
  body.append(copy);
  table.append(body);
  return table;
}

/**
 * Ends at once the animations a picture's own CSS starts as it is put in the page: the chip's
 * crossfade and the line's fade in (`chipOut`, `chipIn`, `lineIn`) and the drawn check would
 * otherwise play again, so the old chip ("Pending") showed again as the picture faded. Reading the
 * animations updates the styles first, so the CSS ones are there to end.
 * @param {Element} picture
 */
function settled(picture) {
  for (const node of [picture, ...picture.querySelectorAll('*')]) {
    for (const animation of node.getAnimations?.() ?? []) {
      try {
        animation.finish();
      } catch {
        animation.cancel(); // an endless one (none in a row today)
      }
    }
  }
}

/**
 * A picture of the row where it is now, to fade out once the row has moved (out of view, or
 * reduce motion). Read before the change; it shows the row as it last looked (its own
 * crossfades ended).
 * @param {Element} row
 * @returns {() => void} shows the picture and fades it out
 */
export function ghostOf(row) {
  const doc = row.ownerDocument ?? globalThis.document;
  const rect = row.getBoundingClientRect();
  const picture = row.tagName === 'TR' ? rowPicture(row, doc) : cloneForMotion(row);
  for (const node of [picture, ...picture.querySelectorAll('*')]) {
    node.removeAttribute('data-flip');
    node.removeAttribute('data-task-title');
  }
  return () => {
    if (!doc?.body) return;
    const wrap = doc.createElement('div');
    Object.assign(wrap.style, GHOST_STYLE, {
      width: `${rect.width}px`,
      transform: `translate(${rect.left}px, ${rect.top}px)`,
    });
    wrap.setAttribute('inert', '');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.append(picture);
    doc.body.append(wrap);
    settled(picture);
    const out = play(wrap, [{ opacity: 1 }, { opacity: 0 }], {
      duration: duration('out'),
      easing: EASE.accelerate,
      fill: 'forwards',
      id: 'mine-ghost',
    });
    done(out).then(() => wrap.remove());
  };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The glide from the old rect to the new one (FLIP), then the flash. */
async function glide(row, from, to) {
  row.setAttribute('data-gliding', '');
  const animation = play(
    row,
    [
      { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` },
      { transform: 'none' },
    ],
    { duration: duration('glide'), easing: EASE.standard, id: 'flip' },
  );
  await done(animation);
  row.removeAttribute('data-gliding');
  flash(row);
}

/** No glide: the picture fades out where the row was, the row appears in its place and flashes. */
async function appear(row, { ghost, from }) {
  const seen = onScreen(from);
  if (seen) ghost();
  const delay = seen ? duration('out') : 0;
  play(row, [{ opacity: 0 }, { opacity: 1 }], {
    duration: DUR.fade,
    easing: EASE.out,
    delay,
    fill: 'backwards',
    id: 'mine-appear',
  });
  if (delay) await wait(delay);
  flash(row);
}

/**
 * A row that stays on the tab moves to its new place: measure, commit, then the glide (or the
 * picture and the flash) while the others make room.
 * @param {Element} root the list (`data-mine-list`'s panel or the home card)
 * @param {Element} row the row as drawn now
 * @param {number} id
 * @param {() => void} commit
 * @returns {Promise<void>}
 */
async function moveWithin(root, row, id, commit) {
  const from = row.getBoundingClientRect();
  const ghost = ghostOf(row);
  const first = measure(moving(root));
  flushSync(commit);
  const now = shownRow(root, id);
  flipFrom(first, moving(root), { skip: new Set([`mine:${id}`]), onEnter: fadeIn });
  if (!now) return;
  const to = now.getBoundingClientRect();
  if (!prefersReducedMotion() && onScreen(from) && onScreen(to)) await glide(now, from, to);
  else await appear(now, { ghost, from });
}

/**
 * A row that leaves the tab: it fades out, then the change commits and the rows below slide up.
 * @returns {Promise<void>}
 */
async function leave(root, row, commit) {
  const out = play(row, [{ opacity: 1 }, { opacity: 0 }], {
    duration: duration('out'),
    easing: EASE.accelerate,
    fill: 'forwards',
    id: 'mine-leave',
  });
  await done(out);
  const first = measure(moving(root));
  flushSync(commit);
  out?.cancel(); // the same row drawn again (it stayed mounted) is whole at once
  flipFrom(first, moving(root), { onEnter: fadeIn });
}

/**
 * The move of one row after the viewer's own action (CONTRACT 29, Motion): to its new place on
 * the tab (`stays`), or out of it. With no row drawn, or over 150 rows, or in a hidden tab, the
 * change shows at once and the row flashes where it lands.
 * @param {Element | null} root
 * @param {number} id
 * @param {() => void} commit sets the new state (run inside flushSync)
 * @param {{ stays?: boolean }} [options]
 * @returns {Promise<void>}
 */
export async function moveRow(root, id, commit, { stays = true } = {}) {
  const row = shownRow(root, id);
  if (!row || tooManyRows(root)) {
    flushSync(commit);
    if (stays) flash(shownRow(root, id));
    return;
  }
  if (stays) await moveWithin(root, row, id, commit);
  else await leave(root, row, commit);
}
