// The work status rule (CONTRACT 29, Rules): where the work on an open task stands, worked out from
// the status set by hand (project_tasks.work_status, migration 021) and the latest counted report
// line, plus who may set it and what a viewer may see of its source. Pure and browser-safe: the SQL
// in workStatus.js reads the rows and the line time, the comparing happens here.
import { can } from '@/lib/permissions';
import { dayjs, workDate } from '@/lib/time';

/** The four work statuses, in the Status control's order (their one home; schemas.js imports it). */
export const WORK_STATUSES = ['pending', 'in_progress', 'blocked', 'done'];

const NONE = Object.freeze({
  status: 'pending',
  source: 'none',
  at: null,
  byId: null,
  byName: null,
  workDate: null,
});

/** A moment (a Date, or a UTC string or number) as milliseconds, or null. */
function instant(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = value instanceof Date ? value.getTime() : dayjs.utc(value).valueOf();
  return Number.isFinite(ms) ? ms : null;
}

/** A positive whole id, or null. */
function idOf(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const isActive = (user) => Boolean(user) && (!user.status || user.status === 'active');

/** projects.canManage without the server import: active, project.manage, Admin or the pm_id. */
function managesProject(viewer, project) {
  if (!project || !can(viewer, 'project.manage')) return false;
  return viewer.role === 'admin' || idOf(project.pmId) === idOf(viewer.id);
}

/**
 * Rule step 1: whether a hand status counts now. Its setter must still speak for the task: the
 * task's person, an Admin, or the holder of the project's pm_id with role PM. A status left by an
 * earlier person or by a PM taken off the project reads as never set.
 * @param {{ hand: { status: string, at: Date | string, byId: number } | null,
 *   task: { assigneeId: number | null }, project: { pmId: number | null },
 *   setterRole: string | null }} args setterRole: the setter's role now
 * @returns {boolean}
 */
export function handCounts({ hand, task, project, setterRole }) {
  if (!hand || !WORK_STATUSES.includes(hand.status)) return false;
  const setter = idOf(hand.byId);
  if (!setter) return false;
  if (setter === idOf(task?.assigneeId)) return true;
  if (setterRole === 'admin') return true;
  return setterRole === 'pm' && setter === idOf(project?.pmId);
}

/**
 * A counted line's time, the same formula as the SQL: when its status or link was last saved, at
 * least the report's first submit, capped at its last submit.
 * `LEAST(GREATEST(COALESCE(first, submitted), COALESCE(updated, submitted)), submitted)`
 * @param {{ firstSubmittedAt?: Date | string | null, submittedAt: Date | string | null,
 *   updatedAt?: Date | string | null }} times UTC
 * @returns {Date | null} null without a submit time (as the SQL's NULL)
 */
export function lineTimeOf({ firstSubmittedAt, submittedAt, updatedAt }) {
  const submitted = instant(submittedAt);
  if (submitted === null) return null;
  const first = instant(firstSubmittedAt) ?? submitted;
  const updated = instant(updatedAt) ?? submitted;
  return new Date(Math.min(Math.max(first, updated), submitted));
}

/**
 * Rule steps 3 and 4: the hand status when there is one and it is as new as the line or newer (ties
 * go to the hand status), else the line's status, else pending.
 * @param {{ hand?: { status: string, at: Date | string, byId: number, byName?: string | null }
 *   | null, line?: { status: string, at: Date | string | null, byId: number,
 *   byName?: string | null, workDate: string } | null }} args a hand that counts (handCounts) and
 *   the latest counted line whose author counts
 * @returns {{ status: string, source: 'none' | 'hand' | 'report', at: Date | string | null,
 *   byId: number | null, byName: string | null, workDate: string | null }}
 */
export function workStatusOf({ hand = null, line = null } = {}) {
  const handAt = hand ? instant(hand.at) : null;
  const lineAt = line ? instant(line.at) : null;
  const handWins = hand && (!line || lineAt === null || (handAt !== null && handAt >= lineAt));
  if (handWins) {
    return {
      status: hand.status,
      source: 'hand',
      at: hand.at ?? null,
      byId: idOf(hand.byId),
      byName: hand.byName ?? null,
      workDate: null,
    };
  }
  if (line) {
    return {
      status: line.status,
      source: 'report',
      at: line.at ?? null,
      byId: idOf(line.byId),
      byName: line.byName ?? null,
      workDate: line.workDate ?? null,
    };
  }
  return { ...NONE };
}

/**
 * Who may set a task's work status (the state comes from workStatusLocked): an active viewer who
 * manages the project (Anyone tasks too), or the task's person who is a member of the project, in
 * any role. It ignores the task's and the project's status.
 * @param {{ viewer: object, task: { assigneeId: number | null },
 *   project: { pmId: number | null }, isMember: boolean }} args isMember: the viewer has a
 *   project_members row on the task's project
 * @returns {boolean}
 */
export function mayChangeWorkStatus({ viewer, task, project, isMember }) {
  if (!isActive(viewer) || !task) return false;
  if (managesProject(viewer, project)) return true;
  const person = idOf(task.assigneeId);
  return person !== null && person === idOf(viewer.id) && isMember === true;
}

/**
 * Whether the task's state stops any work status change.
 * @param {{ task: { status: string }, project: { status: string } }} args
 * @returns {'completed' | 'project_completed' | null} On hold is fine
 */
export function workStatusLocked({ task, project }) {
  if (task?.status === 'done') return 'completed';
  if (project?.status === 'completed') return 'project_completed';
  return null;
}

/**
 * Both: the viewer may change it and nothing stops it (TaskDetails.canSetWorkStatus and the UI;
 * the route checks the two parts in order).
 * @param {{ viewer: object, task: object, project: object, isMember: boolean }} args
 * @returns {boolean}
 */
export function canSetWorkStatus(args) {
  return mayChangeWorkStatus(args) && !workStatusLocked(args);
}

/**
 * The privacy cut (Privacy of the source): a viewer without team.view sees only the word when it
 * comes from someone else's report line; hand statuses and the viewer's own lines show who and
 * when to everyone who can see the task.
 * @param {object} viewer
 * @param {ReturnType<typeof workStatusOf> | null} effective
 * @param {{ timeZone?: string }} [options] the company's (settings.timezone), for a hand status's
 *   day
 * @returns {{ status: string, source: 'none' | 'hand' | 'report', on: string | null,
 *   byId: number | null, byName: string | null } | null} null without a work status (a done task)
 */
export function viewOfWorkStatus(viewer, effective, { timeZone } = {}) {
  if (!effective) return null;
  const { status, source } = effective;
  if (source === 'hand' || source === 'report') {
    const byId = idOf(effective.byId);
    const own = byId !== null && byId === idOf(viewer?.id);
    const hidden = source === 'report' && !own && !can(viewer, 'team.view');
    if (hidden) return { status, source, on: null, byId: null, byName: null };
    return {
      status,
      source,
      on: dayOf(effective, timeZone),
      byId,
      byName: effective.byName ?? null,
    };
  }
  return { status: status ?? 'pending', source: 'none', on: null, byId: null, byName: null };
}

/** The day a status was said: the company date of a hand status, the report's day of a line. */
function dayOf(effective, timeZone) {
  if (effective.source === 'report') return effective.workDate ?? null;
  const at = instant(effective.at);
  return at === null ? null : workDate(timeZone || 'UTC', new Date(at));
}
