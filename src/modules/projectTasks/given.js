// Given by me (CONTRACT 29, Mine and Given by me): the tasks the viewer created whose person is
// someone else or Anyone, on projects the viewer can manage now (an Admin any project, a PM the
// ones whose pm_id they hold), open (Active and On hold projects) or completed in a period (any
// project status). Served by the (created_by, status, done_at) index of migration 021 (before it,
// by the created_by foreign key's own index). Also the one check of who has My tasks at all, so
// mine.js and workStatus.js share it without importing each other.
import { db } from '@/lib/db';
import { can } from '@/lib/permissions';

/**
 * The viewer's id when My tasks is theirs (an active PM or Admin: project.manage), else null.
 * @param {object | null | undefined} viewer
 * @returns {number | null}
 */
export function myTasksViewerId(viewer) {
  if (!viewer || (viewer.status && viewer.status !== 'active')) return null;
  if (!can(viewer, 'project.manage')) return null;
  const id = Number(viewer.id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** The viewer's created tasks for someone else or Anyone, on projects they can manage now. */
function givenQuery(viewer, trx) {
  const userId = Number(viewer.id);
  const query = trx('projectTasks as pt')
    .join('projects as p', 'p.id', 'pt.projectId')
    .where('pt.createdBy', userId)
    .where((who) => who.whereNull('pt.assigneeId').orWhere('pt.assigneeId', '<>', userId));
  // An Admin manages every project; a PM only the ones whose pm_id they hold now.
  return viewer.role === 'admin' ? query : query.where('p.pmId', userId);
}

/**
 * Given by me, open: `pt.status = 'open'` on Active and On hold projects. Callers add the columns.
 * @param {object} viewer an active PM or Admin (myTasksViewerId)
 * @param {import('knex').Knex} [trx]
 * @returns {import('knex').Knex.QueryBuilder}
 */
export function givenOpenQuery(viewer, trx = db) {
  return givenQuery(viewer, trx)
    .where('pt.status', 'open')
    .whereIn('p.status', ['active', 'on_hold']);
}

/**
 * Given by me, completed: `pt.status = 'done'` and `done_at >= start` (no bound for All time), on
 * any project status (a Completed project's tasks read only).
 * @param {object} viewer an active PM or Admin (myTasksViewerId)
 * @param {Date | null} start the period's start (minePeriod.js periodStart), null for All time
 * @param {import('knex').Knex} [trx]
 * @returns {import('knex').Knex.QueryBuilder}
 */
export function givenDoneQuery(viewer, start, trx = db) {
  const query = givenQuery(viewer, trx).where('pt.status', 'done');
  return start ? query.where('pt.doneAt', '>=', start) : query;
}
