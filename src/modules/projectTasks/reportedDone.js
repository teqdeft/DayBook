// The reported-done notice (CONTRACT 29, The reported-done notice): when an open task's work status
// becomes done, by the Status control or by a report submit, the task's creator and the project's
// PM hear about it, each only while active and able to manage the project; never the person who
// made the change or the person behind the new status; one row per person, with the link that fits
// them. Sent only on a transition worked out in the same transaction. Nothing to Slack or AI.
//
// The report submit's hook: submitReport calls watchReportedDone before its lines are written and
// sendReportedDone after the submit is recorded, both inside its transaction (reports → projectTasks
// is the allowed import direction; the report.submitted event runs after the commit, so it isn't
// used).
import { logger } from '@/lib/logger';
import { notifications } from '@/modules/notifications';
import { projects } from '@/modules/projects';
import * as repo from './repo';
import { reportedDoneLink, reportedDoneText } from './reportedDoneCopy';
import { toId, toTask } from './shared';
// A cycle by design: workStatus.js sends this notice from setWorkStatus; both use the other only
// inside functions.
import { workStatusMap } from './workStatus';

// A lost deadlock or lock wait ends the transaction: the submit has to see them (and retry).
const TRANSACTION_GONE = new Set([1213, 1205]);

/**
 * The people to tell: the creator and the project's PM, deduplicated, each active and able to
 * manage the project now, never the actor or the person behind the new status.
 * @returns {Promise<object[]>} person rows `{ id, name, role, status }`
 */
async function recipientsOf({ task, project, effective, actor }, trx) {
  const skip = new Set([toId(actor?.id), toId(effective?.byId)]);
  const ids = [...new Set([toId(task.createdBy), toId(project.pmId)])].filter(
    (id) => id && !skip.has(id),
  );
  if (ids.length === 0) return [];
  const people = await repo.findPeople(ids, trx);
  // canManage reads the role and the status now (project.manage needs an active user).
  return people.filter((person) => projects.canManage(person, project));
}

/**
 * One reported-done notice for a task whose work status just became done: the creator and the PM
 * who can still manage the project, never the actor, each with their own link (the creator's when
 * the creator is also the PM). Inside the caller's transaction.
 * @param {{ task: { id: number, projectId: number, title: string, assigneeId: number | null,
 *   createdBy: number | null }, project: { id: number, name: string, pmId: number | null },
 *   effective: { byId: number | null, byName: string | null }, actor: object,
 *   trx: import('knex').Knex.Transaction }} args effective: the work status after the change
 * @returns {Promise<string[]>} the full names the notice reached
 */
export async function noticeReportedDone({ task, project, effective, actor, trx }) {
  const people = await recipientsOf({ task, project, effective, actor }, trx);
  if (people.length === 0) return [];
  const name = effective?.byName ?? actor?.name ?? '';
  const { title, body } = reportedDoneText({
    name,
    taskTitle: task.title,
    projectName: project.name,
  });
  const byLink = new Map();
  for (const person of people) {
    const link = reportedDoneLink({ task, recipientId: person.id });
    byLink.set(link, [...(byLink.get(link) ?? []), person.id]);
  }
  for (const [link, userIds] of byLink) {
    await notifications.notify(
      { userIds, type: 'project_task.reported_done', title, body, link },
      trx,
    );
  }
  return people.map((person) => person.name);
}

/** The task ids this report's lines link now, plus the ones the submit sends. */
async function linkedIds({ reportId, entries }, trx) {
  const rows = await trx('reportTasks as t')
    .join('reportEntries as e', 'e.id', 't.entryId')
    .where('e.reportId', reportId)
    .whereNotNull('t.projectTaskId')
    .distinct('t.projectTaskId');
  const sent = (entries ?? []).flatMap((entry) =>
    (entry?.tasks ?? []).map((line) => line?.projectTaskId),
  );
  return [...new Set([...rows.map((row) => row.projectTaskId), ...sent].map(toId))].filter(Boolean);
}

/** Logs a failed notice step and lets the submit go on, except when the transaction is gone. */
function keepGoing(error, reportId) {
  if (TRANSACTION_GONE.has(error?.errno)) throw error;
  logger.warn({ err: error, reportId }, 'reported-done notice failed');
}

/**
 * Before a submit writes its lines: the tasks it may change, with their work status now (the
 * report is still a draft, or holds its last submit).
 * @param {{ reportId: number, entries?: object[], trx: import('knex').Knex.Transaction }} args
 * @returns {Promise<{ ids: number[], before?: Map<number, { status: string,
 *   taskStatus: 'open' | 'done' }>, reportId?: number }>} `{ ids: [] }` with no further query
 *   when no line is linked
 */
export async function watchReportedDone({ reportId, entries, trx }) {
  try {
    const ids = await linkedIds({ reportId, entries }, trx);
    if (ids.length === 0) return { ids: [] };
    return { ids, before: await workStatusMap(ids, trx), reportId };
  } catch (error) {
    keepGoing(error, reportId);
    return { ids: [] };
  }
}

/** The watched tasks whose status went from not done to done by the submitter's own line. */
function newlyDone(watch, after, actor) {
  return watch.ids.filter((id) => {
    const now = after.get(id);
    if (!now || now.taskStatus !== 'open' || now.status !== 'done') return false;
    if (watch.before?.get(id)?.status === 'done') return false;
    return now.source === 'report' && Number(now.byId) === Number(actor.id);
  });
}

/**
 * After the submit is recorded: the notice for each watched open task whose work status went from
 * not done to done and now comes from the submitter's own line (named after the submitter, who is
 * never a recipient). A Done brought back by an unlink or someone else's older line changes the
 * chip quietly.
 * @param {{ watch: { ids: number[], before?: Map<number, object>, reportId?: number },
 *   actor: object,
 *   trx: import('knex').Knex.Transaction }} args
 * @returns {Promise<number>} how many notices were sent (one per task)
 */
export async function sendReportedDone({ watch, actor, trx }) {
  if (!watch?.ids?.length) return 0;
  try {
    const after = await workStatusMap(watch.ids, trx);
    let sent = 0;
    for (const id of newlyDone(watch, after, actor)) {
      const task = toTask(await repo.findById(id, trx));
      const project = task ? await projects.findById(task.projectId) : null;
      if (!project) continue;
      const effective = after.get(id);
      const told = await noticeReportedDone({ task, project, effective, actor, trx });
      if (told.length > 0) sent += 1;
    }
    return sent;
  } catch (error) {
    keepGoing(error, watch.reportId);
    return 0;
  }
}
