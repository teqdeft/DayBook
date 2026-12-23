// What the task window's Status shows (CONTRACT 29, Task window: the Status control), as plain
// values: the green "Completed" tag and its line on a done task; four toggle buttons when the
// viewer may set the work status (the server's `canSetWorkStatus`, and migration 021 is in); else
// the chip alone (read only). Under it the source ("Set by …", "From …'s report for …", "From a
// daily report"), "Waiting for the PM or an Admin to complete it." for a viewer who can't complete
// it, the hint for the task's person who isn't a manager, and the Anyone line for a member. Also
// the toasts' words. Pure and safe in the browser; TaskWindowStatus.jsx draws it.
import { WORK_STATUSES } from '@/modules/projectTasks/workStatusRule';
import { doneLine, sourceLine, statusDay, WORK_STATUS_LOOK } from './workStatusLook';

export const WAITING_LINE = 'Waiting for the PM or an Admin to complete it.';
export const HINT_LINE =
  "Pick Done when it's finished. A ticked to-do counts only when you submit your daily report.";
export const ANYONE_LINE = 'For a task for anyone, your daily report sets the status.';

/** The four buttons, in order: the status they set and their word ("Done" sets Reported done). */
export const STATUS_BUTTONS = WORK_STATUSES.map((status) => ({
  status,
  word: status === 'done' ? 'Done' : WORK_STATUS_LOOK[status].word,
}));

/** True when the viewer is the task's person (in `member` and `today` the person is the viewer). */
function isPerson(task, { viewerId, mode }) {
  const person = task?.assignee ?? null;
  if (!person) return false;
  if (viewerId !== null && viewerId !== undefined) return Number(person.id) === Number(viewerId);
  return mode === 'member' || mode === 'today';
}

/**
 * The source line of a work status as the rail words it ("Set by you on Mon, 7 Dec", "From Simran
 * Kaur's report for Fri, 5 Dec 2025"), or null; after a press it crossfades from the one before.
 * @param {object | null} workStatus
 * @param {{ viewerId?: number | null, today?: string }} [args]
 * @returns {string | null}
 */
export function sourceOf(workStatus, { viewerId = null, today } = {}) {
  return sourceLine(workStatus ?? null, { viewerId, formatDay: (date) => statusDay(date, today) });
}

/**
 * The Status item of the rail.
 * @param {object} task TaskDetails (`status`, `assignee`, `canManage`, `workStatus`,
 *   `workStatusReady`, `canSetWorkStatus`, `done`)
 * @param {{ mode: string, viewerId?: number | null, today?: string,
 *   workStatus?: object | null }} args workStatus: the one to show instead of the task's (the
 *   answer of a save, until the window's details load again)
 * @returns {{ kind: 'completed', line: string | null } | { kind: 'buttons' | 'read-only',
 *   current: string, workStatus: object | null, lines: string[] }}
 */
export function statusPart(task, { mode, viewerId = null, today, workStatus } = {}) {
  if (task?.status === 'done') {
    return { kind: 'completed', line: doneLine(task.done, { viewerId, today }) };
  }
  const shown = workStatus === undefined ? (task?.workStatus ?? null) : workStatus;
  const current = shown?.status ?? 'pending';
  const set = Boolean(task?.canSetWorkStatus && task?.workStatusReady);
  const manager = Boolean(task?.canManage);
  const lines = [sourceOf(shown, { viewerId, today })];
  if (current === 'done' && !manager) lines.push(WAITING_LINE);
  if (set && !manager && current !== 'done' && isPerson(task, { viewerId, mode })) {
    lines.push(HINT_LINE);
  }
  const member = mode === 'member' || mode === 'today';
  if (!set && !manager && !task?.assignee && member) lines.push(ANYONE_LINE);
  return {
    kind: set ? 'buttons' : 'read-only',
    current,
    workStatus: shown,
    lines: lines.filter(Boolean),
  };
}

/**
 * The body of "Reported as done." and of "Status changed to Blocked." (CONTRACT 30): "Riya Kapoor
 * gets a notification.", "Riya Kapoor and Arvind Menon get a notification."; null when nobody was
 * told.
 * @param {string[]} [names] the full names the notice reached
 * @returns {string | null}
 */
export function toldBody(names) {
  const told = (names ?? []).filter(Boolean);
  if (told.length === 0) return null;
  if (told.length === 1) return `${told[0]} gets a notification.`;
  const list = `${told.slice(0, -1).join(', ')} and ${told.at(-1)}`;
  return `${list} get a notification.`;
}

/**
 * The toast after a status was set: "Status changed to In progress."; for Done "Reported as done."
 * and for Blocked "Status changed to Blocked." with who was told (CONTRACT 29, 30).
 * @param {string} status the work status set
 * @param {string[]} [toldNames]
 * @returns {{ title: string, body?: string }}
 */
export function statusToast(status, toldNames) {
  const title =
    status === 'done'
      ? 'Reported as done.'
      : `Status changed to ${WORK_STATUS_LOOK[status]?.word ?? 'Pending'}.`;
  if (status !== 'done' && status !== 'blocked') return { title };
  const body = toldBody(toldNames);
  return body ? { title, body } : { title };
}
