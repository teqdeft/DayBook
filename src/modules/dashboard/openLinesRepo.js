// The one open-lines read (CONTRACT 30, Modules) for the person page's and the Daily reports
// page's Tasks to watch. Read-only, part of the dashboard read model (CONTRACT section 4): one
// query for one person or the whole team, never a query per person. It replaces 1.14's
// repo.listOpenTasks, which knew only the carry and the close; an open line now also ends when a
// later submitted line replaces it (same title or same linked task, the suggestions' rule) or when
// its linked task is completed.
import { AppError } from '@/lib/errors';
import { db } from '@/lib/db';
import { readWithTodoColumns } from './todoColumns';

/** The most person ids one read takes. */
export const OPEN_LINES_MAX_IDS = 1000;

/**
 * The person ids to read: null for everyone, else the positive whole ids (deduplicated). Throws
 * VALIDATION_FAILED past OPEN_LINES_MAX_IDS (a programming error).
 * @param {unknown} userIds
 * @returns {number[] | null}
 */
function idsOf(userIds) {
  if (userIds === null || userIds === undefined) return null;
  const ids = [
    ...new Set((Array.isArray(userIds) ? userIds : []).map(Number).filter((id) => id > 0)),
  ].filter(Number.isInteger);
  if (ids.length > OPEN_LINES_MAX_IDS) {
    throw new AppError('VALIDATION_FAILED', {
      message: `Read open lines for up to ${OPEN_LINES_MAX_IDS} people at a time.`,
    });
  }
  return ids;
}

/** A later submitted line of the same person carried from this one (the line moved on). */
function carriedLater() {
  return db('reportTasks as t2')
    .join('reportEntries as e2', 'e2.id', 't2.entryId')
    .join('dailyReports as r2', 'r2.id', 'e2.reportId')
    .whereRaw('t2.carried_from_task_id = t.id')
    .where('r2.status', 'submitted')
    .select(db.raw('1'));
}

/**
 * A later submitted line of the same person, on the same project (or project request), with the
 * same title (any case, outer spaces) or the same linked task: it replaces this one, as the
 * suggestions drop a line once it is typed again. `NULL = NULL` is never true, so a project entry
 * never matches a request entry.
 */
function replacedLater() {
  return db('reportTasks as t3')
    .join('reportEntries as e3', 'e3.id', 't3.entryId')
    .join('dailyReports as r3', 'r3.id', 'e3.reportId')
    .whereRaw('r3.user_id = r.user_id')
    .where('r3.status', 'submitted')
    .whereRaw('r3.work_date > r.work_date')
    .whereRaw('(e3.project_id = e.project_id OR e3.project_request_id = e.project_request_id)')
    .whereRaw(
      '(LOWER(TRIM(t3.title)) = LOWER(TRIM(t.title)) OR ' +
        '(t.project_task_id IS NOT NULL AND t3.project_task_id = t.project_task_id))',
    )
    .select(db.raw('1'));
}

/**
 * Open lines (CONTRACT 30 Words): the latest submitted version of a report task line says
 * In progress or Blocked, reported on or after `since`, not closed from the suggestions (017),
 * not replaced by a later submitted line of the same person on the same project (or request)
 * with the same title or the same linked task, and, when it links a task, that task is open.
 * Oldest first report first, then the latest version's day, then the line id.
 * @param {{ userIds?: number[] | null, since: string, withAdmins?: boolean,
 *   activeOnly?: boolean, inProgressBy?: string | null, limit?: number | null }} input
 *   `userIds`: null for everyone, else 1 to 1,000 ids (none valid: [] with no query);
 *   `withAdmins: false` leaves Admins' lines out (a PM viewer); `activeOnly` keeps active people;
 *   `inProgressBy` keeps every blocked line and the in-progress lines first reported on or
 *   before that day; `limit` caps the rows (null: none).
 * @returns {Promise<Array<{ id, title, status: 'in_progress' | 'blocked', firstReportedOn,
 *   workDate, projectTaskId: number | null, userId, userName, avatarUrl,
 *   projectId: number | null, requestId: number | null, projectName, color,
 *   projectPmId: number | null }>>}
 */
export async function listOpenLines({
  userIds = null,
  since,
  withAdmins = true,
  activeOnly = false,
  inProgressBy = null,
  limit = null,
}) {
  const ids = idsOf(userIds);
  if (ids && ids.length === 0) return [];
  return readWithTodoColumns((withClosed) =>
    db('reportTasks as t')
      .join('reportEntries as e', 'e.id', 't.entryId')
      .join('dailyReports as r', 'r.id', 'e.reportId')
      .join('users as u', 'u.id', 'r.userId')
      .leftJoin('projects as p', 'p.id', 'e.projectId')
      .leftJoin('projectRequests as pr', 'pr.id', 'e.projectRequestId')
      .leftJoin('projectTasks as pt', 'pt.id', 't.projectTaskId')
      .modify((q) => {
        if (ids) q.whereIn('r.userId', ids);
        if (!withAdmins) q.whereNot('u.role', 'admin');
        if (activeOnly) q.where('u.status', 'active');
        if (inProgressBy) {
          q.where((w) =>
            w.where('t.status', 'blocked').orWhere('t.firstReportedOn', '<=', inProgressBy),
          );
        }
        if (withClosed) q.whereNull('t.carryClosedAt');
        if (limit) q.limit(limit);
      })
      .where('r.status', 'submitted')
      .whereIn('t.status', ['in_progress', 'blocked'])
      .where('r.workDate', '>=', since)
      .where((w) => w.whereNull('t.projectTaskId').orWhere('pt.status', 'open'))
      .whereNotExists(carriedLater())
      .whereNotExists(replacedLater())
      .select(
        't.id',
        't.title',
        't.status',
        't.firstReportedOn',
        't.projectTaskId',
        'r.workDate',
        'r.userId',
        'u.name as userName',
        'u.avatarUrl',
        'e.projectId',
        'e.projectRequestId as requestId',
        'p.pmId as projectPmId',
        db.raw('COALESCE(p.name, pr.name) as project_name'),
        'p.color',
      )
      .orderBy([{ column: 't.firstReportedOn' }, { column: 'r.workDate' }, { column: 't.id' }]),
  );
}
