// The due bell's one read (CONTRACT 30, Query cost, Due job): every open task assigned to an
// active person, due today or earlier, on an Active or On hold project, with its project and its
// person, in one query (no query per person). Read only.
import { db } from '@/lib/db';
import { guardPlanRead } from '@/modules/projectPlan/migrationGuard';

/** The most due rows one run uses; the read asks for one more to know it was cut. */
export const DUE_SAFETY_LIMIT = 5000;

// Whether the task's person is a member of its project (the Today rule and the Mine rule).
const IS_MEMBER =
  'CASE WHEN EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = pt.project_id ' +
  'AND m.user_id = pt.assignee_id) THEN 1 ELSE 0 END AS is_member';

// By person first (the cap drops whole people), then oldest due date, P1 to P3, oldest created.
const ORDER = [
  { column: 'pt.assigneeId', order: 'asc' },
  { column: 'pt.dueDate', order: 'asc' },
  { column: 'pt.priority', order: 'asc' },
  { column: 'pt.createdAt', order: 'asc' },
  { column: 'pt.id', order: 'asc' },
];

/** A read row as the due bell uses it, the person's fields gathered. */
function toDueRow(row) {
  return {
    id: Number(row.id),
    title: row.title,
    priority: row.priority,
    dueDate: row.dueDate,
    createdAt: row.createdAt,
    projectId: Number(row.projectId),
    projectName: row.projectName,
    projectStatus: row.projectStatus,
    pmId: row.pmId === null || row.pmId === undefined ? null : Number(row.pmId),
    isMember: Number(row.isMember) === 1 ? 1 : 0,
    person: {
      id: Number(row.personId),
      name: row.personName,
      role: row.personRole,
      status: row.personStatus,
      tracksAttendance: Boolean(row.personTracksAttendance),
      joinedOn: row.personJoinedOn ?? null,
    },
  };
}

/**
 * Open tasks assigned to an active person, due on or before `today`, on Active or On hold
 * projects (Anyone tasks have no person and never count), ordered by person, then oldest due
 * date, P1 to P3, oldest created. One query; [] before migration 015 (no due dates).
 * @param {string} today the company's date, 'YYYY-MM-DD'
 * @param {{ limit?: number }} [options] how many rows to read (DUE_SAFETY_LIMIT + 1)
 * @param {import('knex').Knex} [trx]
 * @returns {Promise<Array<{ id, title, priority, dueDate, createdAt, projectId, projectName,
 *   projectStatus, pmId: number | null, isMember: 0 | 1, person: { id, name, role, status,
 *   tracksAttendance: boolean, joinedOn: string | null } }>>}
 */
export function listDueAssigned(today, { limit = DUE_SAFETY_LIMIT + 1 } = {}, trx = db) {
  return guardPlanRead(
    async () => {
      const rows = await trx('projectTasks as pt')
        .join('projects as p', 'p.id', 'pt.projectId')
        .join('users as a', 'a.id', 'pt.assigneeId')
        .where('pt.status', 'open')
        .where('pt.dueDate', '<=', today)
        .whereIn('p.status', ['active', 'on_hold'])
        .where('a.status', 'active')
        .select(
          'pt.id',
          'pt.title',
          'pt.priority',
          'pt.dueDate',
          'pt.createdAt',
          'pt.projectId',
          'p.name as projectName',
          'p.status as projectStatus',
          'p.pmId',
          'a.id as personId',
          'a.name as personName',
          'a.role as personRole',
          'a.status as personStatus',
          'a.tracksAttendance as personTracksAttendance',
          'a.joinedOn as personJoinedOn',
          trx.raw(IS_MEMBER),
        )
        .orderBy(ORDER)
        .limit(limit);
      return rows.map(toDueRow);
    },
    () => [],
  );
}
