// The work status (CONTRACT 29, The work status rule, Privacy of the source and Who may set it):
// where the work on an open task stands, from the status set by hand and the latest counted report
// line (workStatusReads.js reads them, workStatusRule.js compares them), as each viewer may see it;
// the Status control's write (a new Done or Blocked tells the creator and the PM, CONTRACT 29 and
// 30); Reopen's In progress; and the home cards' Reported done count. One value per task for every
// viewer; what a viewer may see of its source is cut here.
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { can } from '@/lib/permissions';
import { nowDate } from '@/lib/time';
import { audit } from '@/modules/audit';
import { projects } from '@/modules/projects';
import { settings } from '@/modules/settings';
import { givenOpenQuery, myTasksViewerId } from './given';
import { guard021Write, updateNeededError } from './migration021';
import { noticeBlocked, noticeReportedDone } from './reportedDone';
import * as repo from './repo';
import { withDeadlockRetry } from './retry';
import { projectTaskWorkStatusSchema } from './schemas';
import { mayOpenTask, parseInput, toId, toTask } from './shared';
import { handOfRow, idsOf, readLatestLines, readTaskRows } from './workStatusReads';
import {
  mayChangeWorkStatus,
  viewOfWorkStatus,
  workStatusLocked,
  workStatusOf,
} from './workStatusRule';

export { readHand, readLatestLines } from './workStatusReads';

/** The most Given by me open tasks countReportedDone reads (as listMine's open part). */
const COUNT_LIMIT = 2000;

/** The company's time zone (settings.timezone), for a hand status's day. */
export async function companyTimeZone() {
  const { timezone } = await settings.getAll();
  return timezone || 'UTC';
}

/**
 * The effective work status of any tasks, with whether migration 021 has run and the rows read
 * (their stored hand columns, for the audit line).
 * @param {number[]} taskIds
 * @param {import('knex').Knex} [trx]
 * @returns {Promise<{ ready: boolean, map: Map<number, object>, rows: object[] }>}
 */
export async function effectiveMap(taskIds, trx = db) {
  const ids = idsOf(taskIds);
  const { ready, rows } = await readTaskRows(ids, trx);
  const map = new Map();
  if (rows.length === 0) return { ready, map, rows };
  const lines = await readLatestLines(
    rows.map((row) => row.id),
    trx,
  );
  for (const row of rows) {
    const id = Number(row.id);
    const effective = workStatusOf({ hand: handOfRow(row), line: lines.get(id) ?? null });
    map.set(id, { ...effective, taskStatus: row.status });
  }
  return { ready, map, rows };
}

/**
 * The effective work status of any tasks (internal: setWorkStatus, Reopen and the notice).
 * @param {number[]} taskIds
 * @param {import('knex').Knex.Transaction} [trx]
 * @returns {Promise<Map<number, { status: string, source: 'none' | 'hand' | 'report',
 *   at: Date | null, byId: number | null, byName: string | null, workDate: string | null,
 *   taskStatus: 'open' | 'done' }>>} unknown tasks are left out
 */
export async function workStatusMap(taskIds, trx = db) {
  return (await effectiveMap(taskIds, trx)).map;
}

/**
 * The work status of open tasks as this viewer may see it (the privacy cut: a viewer without
 * team.view gets only the word of someone else's report line). Callers pass tasks the viewer may
 * see; done and unknown tasks are left out.
 * @param {{ viewer: object, taskIds: number[] }} args
 * @returns {Promise<Record<number, { status: string, source: 'none' | 'hand' | 'report',
 *   on: string | null, byId: number | null, byName: string | null }>>} WorkStatusView per task
 */
export async function workStatusFor({ viewer, taskIds }) {
  const ids = idsOf(taskIds);
  if (!viewer || ids.length === 0) return {};
  const [map, timeZone] = await Promise.all([workStatusMap(ids), companyTimeZone()]);
  const views = {};
  for (const [id, effective] of map) {
    if (effective.taskStatus === 'open')
      views[id] = viewOfWorkStatus(viewer, effective, { timeZone });
  }
  return views;
}

/** An effective work status as the viewer may see it; null for a done or unknown task. */
function viewFor(viewer, effective, timeZone) {
  if (!effective || effective.taskStatus !== 'open') return null;
  return viewOfWorkStatus(viewer, effective, { timeZone });
}

/**
 * One task's work status for the viewer, read in the caller's transaction (the status route's
 * answer, CONTRACT 29 The answer).
 * @param {object} viewer
 * @param {number} taskId
 * @param {import('knex').Knex.Transaction} [trx]
 * @returns {Promise<object | null>} a WorkStatusView, null when the task is done or unknown
 */
export async function workStatusViewOf(viewer, taskId, trx = db) {
  const map = await workStatusMap([taskId], trx);
  return viewFor(viewer, map.get(Number(taskId)), await companyTimeZone());
}

/**
 * Reopen (CONTRACT 29, Mark done, Mark complete, Reopen and Undo): after the status update, when
 * 021 has run and the reopened task reads Reported done, a second UPDATE sets In progress by the
 * manager, so the task doesn't read Reported done again at once. Never through guard021Write:
 * before 021 nothing more is written.
 * @param {{ user: object, taskId: number, at: Date }} args
 * @param {import('knex').Knex.Transaction} trx
 * @returns {Promise<'in_progress' | null>} the hand status written, or null
 */
export async function reopenWorkStatus({ user, taskId, at }, trx) {
  const { ready, map } = await effectiveMap([taskId], trx);
  if (!ready || map.get(Number(taskId))?.status !== 'done') return null;
  await repo.update(
    taskId,
    { workStatus: 'in_progress', workStatusAt: at, workStatusBy: user.id },
    trx,
  );
  return 'in_progress';
}

function notFound() {
  return new AppError('NOT_FOUND', { message: "We couldn't find that task." });
}

/** 403 for someone who may not change this task's status (two messages, Every message). */
function mayNotChange(task) {
  const message = task.assigneeId
    ? "Only the person this task is for, the project's PM or an Admin can change its status."
    : "Only the project's PM or an Admin can change the status of a task for anyone.";
  return new AppError('FORBIDDEN', { message });
}

/** 409 for a state that stops every change (checked after who may act). */
function lockedError(locked) {
  if (locked === 'completed') {
    return new AppError('TASK_COMPLETED', {
      status: 409,
      message: "This task is already completed, so its status can't change.",
    });
  }
  return new AppError('PROJECT_NOT_ACTIVE', {
    message: "This project is completed, so task statuses can't change.",
  });
}

/** Steps 1 to 4: the locked task and its project, when this user may change its status now. */
async function lockForChange(user, id, trx) {
  const taskId = toId(id);
  const locked = taskId ? await repo.lockById(taskId, trx) : null;
  const task = locked ? toTask(await repo.findById(taskId, trx)) : null;
  const project = task ? await projects.findById(task.projectId) : null;
  if (!project || !(await mayOpenTask(user, task))) throw notFound();
  const isMember = await repo.isMember(project.id, user.id, trx);
  if (!mayChangeWorkStatus({ viewer: user, task, project, isMember })) throw mayNotChange(task);
  const state = workStatusLocked({ task, project });
  if (state) throw lockedError(state);
  return { task, project };
}

/**
 * The notice a real change sends: the reported-done notice for a new Done, the blocked notice for
 * a new Blocked (CONTRACT 29, 30); nothing for Pending or In progress.
 * @returns {Promise<string[]>} the full names the notice reached
 */
function tellChange({ status, before, ...args }) {
  if (status === 'done' && before?.status !== 'done') return noticeReportedDone(args);
  if (status === 'blocked' && before?.status !== 'blocked') return noticeBlocked(args);
  return Promise.resolve([]);
}

/**
 * Sets a task's work status by hand (POST /api/project-tasks/[id]/work-status): the task's person
 * (a member, any role) or a manager of the project; not on a done task or a Completed project.
 * Writes no report line, draft or to-do line; nothing to Slack. A new Done tells the creator and
 * the PM (the reported-done notice), and so does a new Blocked (the blocked notice, CONTRACT 30).
 * @param {{ user: object, id: number, status: 'pending' | 'in_progress' | 'blocked' | 'done',
 *   ip?: string | null }} args
 * @returns {Promise<{ id: number, status: 'open', workStatus: object, changed: boolean,
 *   toldNames: string[] }>} workStatus: the WorkStatusView after the change; changed false (and
 *   nothing written) when the task already had that status; toldNames: who the Done or Blocked
 *   notice reached
 * @throws VALIDATION_FAILED, NOT_FOUND "We couldn't find that task.", FORBIDDEN (two messages),
 *   TASK_COMPLETED (409), PROJECT_NOT_ACTIVE (409), CONFLICT (409, a deadlock after 3 tries),
 *   UPDATE_NEEDED (503, before migration 021)
 */
export async function setWorkStatus({ user, id, status, ip = null }) {
  const values = parseInput(projectTaskWorkStatusSchema, { status });
  const timeZone = await companyTimeZone();
  return withDeadlockRetry(async (trx) => {
    const { task, project } = await lockForChange(user, id, trx);
    const { ready, map, rows } = await effectiveMap([task.id], trx);
    if (!ready) throw updateNeededError();
    const before = map.get(task.id);
    const answer = (effective, changed, toldNames) => ({
      id: task.id,
      status: 'open',
      workStatus: viewFor(user, effective, timeZone),
      changed,
      toldNames,
    });
    if (before?.status === values.status) return answer(before, false, []);
    const at = nowDate();
    const hand = { workStatus: values.status, workStatusAt: at, workStatusBy: user.id };
    await guard021Write(() =>
      repo.update(task.id, { ...hand, updatedBy: user.id, updatedAt: at }, trx),
    );
    await audit.log(
      {
        actorId: user.id,
        action: 'project_task.work_status',
        entityType: 'project_task',
        entityId: task.id,
        before: { workStatus: rows[0]?.workStatus ?? null },
        after: { workStatus: values.status },
        ip,
      },
      trx,
    );
    const after = (await workStatusMap([task.id], trx)).get(task.id);
    const toldNames = await tellChange({
      status: values.status,
      before,
      task,
      project,
      effective: after,
      actor: user,
      trx,
    });
    return answer(after, true, toldNames);
  });
}

/**
 * How many of the viewer's Given by me open tasks are Reported done (the home cards' "Reported
 * done (n)" link): queries 1 to 3 of listMine for Given by me, with thin columns.
 * @param {{ viewer: object }} args
 * @returns {Promise<number>} 0 for anyone without My tasks (not an active PM or Admin)
 */
export async function countReportedDone({ viewer }) {
  if (!myTasksViewerId(viewer) || !can(viewer, 'project.manage')) return 0;
  const rows = await givenOpenQuery(viewer).select('pt.id').limit(COUNT_LIMIT);
  if (rows.length === 0) return 0;
  const map = await workStatusMap(rows.map((row) => row.id));
  let total = 0;
  for (const effective of map.values()) {
    if (effective.taskStatus === 'open' && effective.status === 'done') total += 1;
  }
  return total;
}
