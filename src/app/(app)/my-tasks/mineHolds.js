// The holds of My tasks (CONTRACT 29, Motion, Holds): a row the viewer just marked done, completed,
// reopened or brought back with Undo is drawn from here until the server's rows agree. A hold is
// `held` while its 600 ms last (the row keeps the place it had, `place`, with its new look and
// its chip crossfading, `chipFrom`), then `moved` (the row is listed by its new state). The tab
// counts change at once and agree with the server's after the refresh. useMineTick.js keeps the
// holds and plays the motion; this file is pure.
import { tabOfRow } from '@/modules/projectTasks/mineKeys';
import { countsAfter, listOrder } from './myTasksView';

/** How long a moved hold may wait for the server to agree (an Undo that failed, a lost row). */
export const FORGET_MS = 15000;

/**
 * The row marked done here, before the refresh: Completed today by the viewer, and the newest done
 * (`doneHere`: when, so myTasksView.doneOrder puts it first in the Completed group, where listMine
 * will list it).
 * @param {object} row
 * @param {{ today: string, viewerId: number | null, at?: number }} who at: Date.now()
 */
export const doneRow = (row, { today, viewerId, at = Date.now() }) => ({
  ...row,
  status: 'done',
  workStatus: null,
  done: { on: today, byId: viewerId ?? null, byName: null },
  doneHere: at,
});

/**
 * The row opened again here, with the work status the status route answered (Pending, None,
 * until the refresh when it isn't known: an untick).
 * @param {object} row
 * @param {object | null} [workStatus]
 */
export const openRow = (row, workStatus = null) => ({
  ...row,
  status: 'open',
  done: null,
  workStatus: workStatus ?? null,
});

/**
 * A new hold.
 * @param {{ kind: 'done' | 'reopen' | 'undo', row: object, before: object,
 *   phase?: 'held' | 'moved', now?: number }} args row: the new state; before: the row as it was
 * @returns {{ id: number, kind: string, phase: string, row: object, before: object,
 *   chipFrom: object | null, at: number }}
 */
export function makeHold({ kind, row, before, phase = 'held', now = 0 }) {
  return { id: Number(row.id), kind, phase, row, before, chipFrom: before, at: now };
}

/** The hold once its row has moved to its new place (no more crossfade on its next mount). */
export const movedHold = (hold, now = hold.at) => ({
  ...hold,
  phase: 'moved',
  chipFrom: null,
  at: now,
});

/** The row a hold draws: its new look, at its old place while it is held. */
export function heldRow(hold) {
  const shown = { ...hold.row, chipFrom: hold.chipFrom ?? null };
  return hold.phase === 'held' ? { ...shown, place: hold.before } : shown;
}

/** One map with a key changed (a new Map, so React sees it). */
export function withHold(holds, hold) {
  const next = new Map(holds);
  next.set(hold.id, hold);
  return next;
}

export function withoutHold(holds, id) {
  if (!holds.has(Number(id))) return holds;
  const next = new Map(holds);
  next.delete(Number(id));
  return next;
}

/**
 * The rows as the page draws them: the server's, with every held row in its place (by listMine's
 * order of its place, so a held row stays where it was even when the refresh already moved it).
 * @param {object[]} rows the server's rows, in order
 * @param {Map<number, object>} holds
 */
export function shownRows(rows, holds) {
  if (!holds.size) return rows;
  const out = rows.filter((row) => !holds.has(Number(row.id)));
  for (const hold of holds.values()) {
    const row = heldRow(hold);
    const at = out.findIndex((other) => listOrder(row, other) < 0);
    out.splice(at === -1 ? out.length : at, 0, row);
  }
  return out;
}

/** The server's row agrees with a moved hold once it has the same status (open or done). */
const agrees = (hold, server) => Boolean(server) && server.status === hold.row.status;

/**
 * The holds once the server's rows come: a moved hold the server agrees with ends (its row is the
 * server's now), and so does one older than FORGET_MS. Held ones wait for their move.
 * @param {Map<number, object>} holds
 * @param {object[]} rows
 * @param {number} [now] Date.now(); left out, no hold is too old (the page settles in render)
 * @returns {Map<number, object>} the same map when nothing ends
 */
export function settleHolds(holds, rows, now) {
  if (!holds.size) return holds;
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  const ends = [...holds.values()].filter(
    (hold) =>
      hold.phase === 'moved' &&
      (agrees(hold, byId.get(hold.id)) || (now !== undefined && now - hold.at >= FORGET_MS)),
  );
  if (!ends.length) return holds;
  const next = new Map(holds);
  for (const hold of ends) next.delete(hold.id);
  return next;
}

/**
 * The tab counts with every hold the server doesn't count yet: the row's tab on the server −1,
 * its new tab +1, All unchanged.
 * @param {Record<string, number>} counts the server's
 * @param {Map<number, object>} holds
 * @param {object[]} rows the server's rows
 */
export function countsWith(counts, holds, rows) {
  if (!holds.size) return counts;
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  let out = counts;
  for (const hold of holds.values()) {
    const server = byId.get(hold.id);
    if (!server) continue;
    const from = tabOfRow(server);
    const to = tabOfRow(hold.row);
    if (from !== to) out = countsAfter(out, { from, to });
  }
  return out;
}
