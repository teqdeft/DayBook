// The task notices (CONTRACT 29, The reported-done notice; CONTRACT 30, The blocked notice): when
// an open task's work status becomes done or blocked, by the Status control or by a report submit,
// the task's creator and the project's PM hear about it, each only while active and able to manage
// the project; never the person who made the change or the person behind the new status; one row
// per person, with the link that fits them. Sent only on a transition worked out in the same
// transaction. Nothing to Slack or AI.
//
// The report submit's hook: submitReport calls watchReportedDone before its lines are written and
// sendReportedDone after the submit is recorded, both inside its transaction (reports → projectTasks
// is the allowed import direction; the report.submitted event runs after the commit, so it isn't
// used). Both keep their 1.14 names and handle both notices with the same before and after maps.
import { logger } from '@/lib/logger';
import { notifications } from '@/modules/notifications';
import { projects } from '@/modules/projects';
import * as repo from './repo';
import { blockedLink, blockedText, reportedDoneLink, reportedDoneText } from './reportedDoneCopy';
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

// Each notice's type, words and link (CONTRACT 29, 30), by the work status it tells about.
const KINDS = {
  done: { type: 'project_task.reported_done', text: reportedDoneText, link: reportedDoneLink },
  blocked: { type: 'project_task.blocked', text: blockedText, link: blockedLink },
};

/**
 * One notice of `kind` for a task whose work status just became done or blocked: the creator and
 * the PM who can still manage the project, never the actor, each with their own link (the
 * creator's when the creator is also the PM). Inside the caller's transaction.
 * @param {'done' | 'blocked'} kind
 * @returns {Promise<string[]>} the full names the notice reached
 */
async function noticeOf(kind, { task, project, effective, actor, trx }) {
  const { type, text, link: linkOf } = KINDS[kind];
  const people = await recipientsOf({ task, project, effective, actor }, trx);
  if (people.length === 0) return [];
  const name = effective?.byName ?? actor?.name ?? '';
  const { title, body } = text({ name, taskTitle: task.title, projectName: project.name });
  const byLink = new Map();
  for (const person of people) {
    const link = linkOf({ task, recipientId: person.id });
    byLink.set(link, [...(byLink.get(link) ?? []), person.id]);
  }
  for (const [link, userIds] of byLink) {
    await notifications.notify({ userIds, type, title, body, link }, trx);
  }
  return people.map((person) => person.name);
}

/**
 * The reported-done notice for a task whose work status just became done (CONTRACT 29).
 * @param {{ task: { id: number, projectId: number, title: string, assigneeId: number | null,
 *   createdBy: number | null }, project: { id: number, name: string, pmId: number | null },
 *   effective: { byId: number | null, byName: string | null }, actor: object,
 *   trx: import('knex').Knex.Transaction }} args effective: the work status after the change
 * @returns {Promise<string[]>} the full names the notice reached
 */
export function noticeReportedDone(args) {
  return noticeOf('done', args);
}

/**
 * The blocked notice for a task whose work status just became blocked (CONTRACT 30): "Simran
 * Kaur says a task is blocked", to the same people as the reported-done notice, on the Blocked
 * tab.
 * @param {{ task: { id: number, projectId: number, title: string, assigneeId: number | null,
 *   createdBy: number | null }, project: { id: number, name: string, pmId: number | null },
 *   effective: { byId: number | null, byName: string | null }, actor: object,
 *   trx: import('knex').Knex.Transaction }} args effective: the work status after the change
 * @returns {Promise<string[]>} the full names the notice reached
 */
export function noticeBlocked(args) {
  return noticeOf('blocked', args);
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

/**
 * The watched tasks whose work status went from anything else to `status` by the submitter's own
 * line (open tasks only).
 */
function newlyBecame(status, watch, after, actor) {
  return watch.ids.filter((id) => {
    const now = after.get(id);
    if (!now || now.taskStatus !== 'open' || now.status !== status) return false;
    if (watch.before?.get(id)?.status === status) return false;
    return now.source === 'report' && Number(now.byId) === Number(actor.id);
  });
}

/** One task's notice of `kind` after a submit: 1 when it reached someone, else 0. */
async function sendOne(kind, id, effective, actor, trx) {
  const task = toTask(await repo.findById(id, trx));
  const project = task ? await projects.findById(task.projectId) : null;
  if (!project) return 0;
  const told = await noticeOf(kind, { task, project, effective, actor, trx });
  return told.length > 0 ? 1 : 0;
}

/**
 * After the submit is recorded: for each watched open task whose work status went from not done
 * to done, or from not blocked to blocked, and now comes from the submitter's own line, the
 * reported-done or the blocked notice (named after the submitter, who is never a recipient). A
 * status brought back by an unlink or someone else's older line changes the chip quietly.
 * @param {{ watch: { ids: number[], before?: Map<number, object>, reportId?: number },
 *   actor: object,
 *   trx: import('knex').Knex.Transaction }} args
 * @returns {Promise<number>} how many notices were sent (one per task, both kinds)
 */
export async function sendReportedDone({ watch, actor, trx }) {
  if (!watch?.ids?.length) return 0;
  try {
    const after = await workStatusMap(watch.ids, trx);
    const changes = Object.keys(KINDS).flatMap((kind) =>
      newlyBecame(kind, watch, after, actor).map((id) => [kind, id]),
    );
    let sent = 0;
    for (const [kind, id] of changes) {
      sent += await sendOne(kind, id, after.get(id), actor, trx);
    }
    return sent;
  } catch (error) {
    keepGoing(error, watch.reportId);
    return 0;
  }
}
