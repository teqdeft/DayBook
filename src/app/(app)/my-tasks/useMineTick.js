'use client';
// The viewer's own changes on My tasks and the home cards (CONTRACT 29, Motion, Holds): a tick,
// Mark complete, Reopen, an untick and Undo. The row takes its new look at once (the check draws,
// the chip crossfades, "Completed 8 Dec by you" fades in) and keeps its place for 600 ms
// (`LIMITS.tickWait`, even when the refresh already moved it); then it glides to its new group,
// or leaves a tab that no longer holds it (myTasksMotion.js). The toast's Undo (or an untick while
// it shows) within the wait puts it back where it is; one after it moves it back. Any other untick
// is a Reopen: placed by the answer's work status, with "Reopened.". The tab counts change at once,
// and after a change in the task window (TASK_STATUS_CHANGED) the counts of the next refresh
// crossfade. Focus after a move (mineFocus.js): the next row's title in the old place
// (tickFocus.placeAfterTick), or after Mark complete and Reopen the same button on the next row;
// read when pressed; after an Undo, the row's box once it is back.
import { useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { useToast } from '@/components/ToastProvider';
import { LIMITS } from '@/lib/motion/tokens';
import { placeAfterTick } from '@/app/(app)/projects/[id]/tickFocus';
import {
  FORGET_MS,
  countsWith,
  doneRow,
  makeHold,
  movedHold,
  openRow,
  settleHolds,
  shownRows,
  withHold,
  withoutHold,
} from './mineHolds';
import { controlOf, focusOn, hadFocus, takesFocusBack } from './mineFocus';
import { moveRow, shownRow } from './myTasksMotion';
import { tabRows } from './myTasksView';
import { useHeard, useLive } from './useMineHeard';

export { hadFocus, nextFocus, rowOf } from './mineFocus';

/** A row as the server would send it (without what a hold draws). */
function plain(row) {
  const copy = { ...row };
  delete copy.place;
  delete copy.chipFrom;
  delete copy.doneHere;
  return copy;
}

// ---- the moves; `ctx` is { live, put, setHolds, setFresh } (live: a ref the actions read when
// they run)

const now = (ctx) => ctx.live.current;
const rootOf = (ctx) => now(ctx).rootRef?.current ?? null;

/** The row's new state is on the list's tab (a home card lists open rows only). */
function staysOn(ctx, row) {
  const { tab } = now(ctx);
  return tab ? tabRows([row], tab).length > 0 : row.status !== 'done';
}

function clearWait(ctx, id) {
  clearTimeout(now(ctx).timers.get(id));
  now(ctx).timers.delete(id);
}

/** A moved hold the server never agrees with ends after FORGET_MS. */
function forgetLater(ctx, hold) {
  setTimeout(
    () =>
      ctx.setHolds((holds) => (holds.get(hold.id) === hold ? withoutHold(holds, hold.id) : holds)),
    FORGET_MS,
  );
}

/**
 * The 600 ms are over: the glide to the new group, or the leave. A refresh that came during the
 * wait already lists the row as it is now, so the hold ends there and the row moves to the
 * server's place (it would otherwise wait for the next refresh, or FORGET_MS).
 */
function land(ctx, id, focusTo) {
  now(ctx).timers.delete(id);
  const hold = now(ctx).holds.get(id);
  if (!hold || hold.phase !== 'held') return;
  const focus = hadFocus(shownRow(rootOf(ctx), id));
  const moved = movedHold(hold, Date.now());
  forgetLater(ctx, moved);
  const commit = () =>
    ctx.put((holds) =>
      holds.get(id) === hold ? settleHolds(withHold(holds, moved), now(ctx).rows) : holds,
    );
  moveRow(rootOf(ctx), id, commit, { stays: staysOn(ctx, hold.row) }).catch(() => {});
  if (focus) queueMicrotask(() => focusOn(focusTo?.()));
}

/** A new hold: the new look at once, the move after the wait. */
function startHold(ctx, hold, focusTo) {
  clearWait(ctx, hold.id);
  if (hold.kind === 'done') now(ctx).befores.set(hold.id, { before: hold.before, at: Date.now() });
  ctx.put((holds) => withHold(holds, hold));
  const timer = setTimeout(() => land(ctx, hold.id, focusTo), LIMITS.tickWait);
  now(ctx).timers.set(hold.id, timer);
}

/** The row as it was before the viewer's own done (within FORGET_MS), or null. */
function beforeDone(ctx, id) {
  const hold = now(ctx).holds.get(id);
  if (hold?.kind === 'done') return hold.before;
  const kept = now(ctx).befores.get(id);
  return kept && Date.now() - kept.at < FORGET_MS ? kept.before : null;
}

/**
 * The Undo of the viewer's own done (the toast's, or an untick while it shows): back in place, or
 * a move back. False: not ours. `focusAt`: where the toast's keyboard Undo put the focus while the
 * row was away (the row's box takes it back, mineFocus.takesFocusBack).
 */
function moveBack(ctx, id, { focusAt = null } = {}) {
  const before = beforeDone(ctx, id);
  const hold = now(ctx).holds.get(id);
  const listed = Boolean(hold) || now(ctx).rows.some((row) => Number(row.id) === id);
  if (!before || !listed) return false; // not this list's (another view since)
  clearWait(ctx, id);
  now(ctx).befores.delete(id);
  const current = hold?.row ?? now(ctx).rows.find((row) => Number(row.id) === id) ?? before;
  const undo = makeHold({
    kind: 'undo',
    row: before,
    before: current,
    phase: 'moved',
    now: Date.now(),
  });
  if (hold?.phase === 'held') {
    forgetLater(ctx, undo);
    ctx.put((holds) => withHold(holds, undo)); // in place: the chip crossfades back
    return true;
  }
  const moved = movedHold(undo, undo.at);
  forgetLater(ctx, moved);
  const focus = takesFocusBack(shownRow(rootOf(ctx), id), focusAt);
  moveRow(rootOf(ctx), id, () => ctx.put((holds) => withHold(holds, moved)), {
    stays: staysOn(ctx, before),
  })
    .catch(() => {})
    .finally(() => focus && focusOn(controlOf(shownRow(rootOf(ctx), id))));
  return true;
}

/** A save that failed: the row goes back to the server's state. */
function saveFailed(ctx, id) {
  clearWait(ctx, id);
  now(ctx).befores.delete(id);
  const hold = now(ctx).holds.get(id);
  if (!hold) return;
  const drop = () => ctx.put((holds) => withoutHold(holds, id));
  if (hold.phase === 'held') drop();
  else moveRow(rootOf(ctx), id, drop, { stays: true }).catch(() => {});
}

// ---- the actions the rows and their buttons call

const who = (ctx) => ({ today: now(ctx).today, viewerId: now(ctx).viewerId });
const titleOf = (ctx, id) => shownRow(rootOf(ctx), id)?.querySelector('[data-mine-title]') ?? null;

/**
 * An untick that isn't the toast's Undo is a Reopen (CONTRACT 29, Tick, Mark complete, Reopen and
 * Undo): once the server has it, the row takes the answer's work status (TaskCheck's `saved`
 * resolves the status route's answer) and "Reopened." shows; a row still held keeps its old place
 * for its 600 ms. A failed save leaves it as it was (TaskCheck's error toast and box).
 */
function reopenOnAnswer(ctx, base, saved, focusTo) {
  const id = Number(base.id);
  Promise.resolve(saved).then((answer) => {
    if (answer === false) return;
    const held = now(ctx).holds.get(id);
    const place = held?.phase === 'held' ? held.before : base;
    now(ctx).befores.delete(id);
    const row = openRow(base, answer?.workStatus ?? null);
    startHold(
      ctx,
      { ...makeHold({ kind: 'reopen', row, before: place }), chipFrom: base },
      focusTo,
    );
    now(ctx).toast?.({ title: 'Reopened.' });
  });
}

/**
 * TaskCheck's onChange: a tick holds the row done; an untick that is the toast's Undo (`undo`)
 * puts it back as it was; any other untick is a Reopen.
 */
function tickRow(ctx, row, next, saved, { el, undo = false } = {}) {
  const base = plain(row);
  const id = Number(base.id);
  if (!next && undo && moveBack(ctx, id)) return;
  const focusTo = placeAfterTick(el ?? null);
  if (!next && !undo) {
    reopenOnAnswer(ctx, base, saved, focusTo);
    return;
  }
  const hold = next
    ? makeHold({ kind: 'done', row: doneRow(base, who(ctx)), before: base })
    : makeHold({ kind: 'reopen', row: openRow(base), before: base });
  startHold(ctx, hold, focusTo);
  Promise.resolve(saved).then((ok) => ok === false && saveFailed(ctx, id));
}

/** After Mark complete's or Reopen's answer: the hold, and focus on the row's title meanwhile. */
function afterAnswer(ctx, hold, focusTo) {
  flushSync(() => startHold(ctx, hold, focusTo));
  focusOn(titleOf(ctx, hold.id));
}

function makeActions(ctx) {
  return {
    tick: (row, next, saved, options) => tickRow(ctx, row, next, saved, options),
    marked: (row, { focusTo } = {}) => {
      const base = plain(row);
      afterAnswer(
        ctx,
        makeHold({ kind: 'done', row: doneRow(base, who(ctx)), before: base }),
        focusTo,
      );
    },
    reopened: (row, workStatus, { focusTo } = {}) => {
      const base = plain(row);
      afterAnswer(
        ctx,
        makeHold({ kind: 'reopen', row: openRow(base, workStatus), before: base }),
        focusTo,
      );
    },
    heard: (taskId, options) => moveBack(ctx, Number(taskId), options),
    // a change in the task window: the counts of the next refresh crossfade
    expectCounts: () => ctx.setFresh(true),
  };
}

/**
 * @param {{ rows: object[], counts?: Record<string, number> | null, tab?: string | null,
 *   today: string, viewerId: number | null,
 *   rootRef: import('react').RefObject<HTMLElement | null> }} args rows: the server's, in
 *   listMine's order; tab: the list's tab (null on a home card, which lists open rows only);
 *   scope: the data's view, project and period (a new one drops the holds)
 * @returns {{ rows: object[], counts: Record<string, number> | null, stamp: number,
 *   tick: Function, marked: Function, reopened: Function }} rows: as drawn (a held row keeps its
 *   place); counts: the tabs' with the holds; stamp: changes with every own change, and with the
 *   refresh after a change in the task window (the counts crossfade)
 */
export function useMineTick({
  rows,
  counts = null,
  tab = null,
  today,
  viewerId,
  rootRef,
  scope = '',
}) {
  const [holds, setHolds] = useState(() => new Map());
  const [stamp, setStamp] = useState(0);
  const [fresh, setFresh] = useState(false); // a window change waits for its refresh
  const [seen, setSeen] = useState({ rows, scope });
  if (seen.scope !== scope) {
    setSeen({ rows, scope });
    if (holds.size) setHolds(new Map()); // another view, project or period: its own rows only
    if (fresh) setFresh(false);
  } else if (seen.rows !== rows) {
    setSeen({ rows, scope });
    const settled = settleHolds(holds, rows);
    if (settled !== holds) setHolds(settled);
    if (fresh) {
      setFresh(false);
      setStamp((n) => n + 1);
    }
  }
  const toast = useToast();
  const live = useLive({ holds, rows, tab, today, viewerId, rootRef, toast });
  const actions = useMemo(() => {
    const put = (change) => {
      setHolds(change);
      setStamp((n) => n + 1);
    };
    return makeActions({ live, put, setHolds, setFresh });
  }, [live]);
  useHeard(live, actions);
  const shown = useMemo(() => shownRows(rows, holds), [rows, holds]);
  const shownCounts = useMemo(
    () => (counts ? countsWith(counts, holds, rows) : null),
    [counts, holds, rows],
  );
  return { rows: shown, counts: shownCounts, stamp, ...actions };
}
