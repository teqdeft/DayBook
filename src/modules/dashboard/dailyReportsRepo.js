// The Daily reports page's one read of a date's reports (CONTRACT 30, Modules, dashboard):
// read-only, part of the dashboard read model (CONTRACT section 4). One query for the whole day:
// every submitted report with its entries and lines, never a query per person, report or line.
// Deploy before migrate: the 017 columns (a line closed from the suggestions) go through
// readWithTodoColumns, and nothing here reads 022's leave request table.
import { db } from '@/lib/db';
import { readWithTodoColumns } from './todoColumns';

/** The read's cap: one more than the page shows, so it knows the day was cut. */
export const DAY_LINES_LIMIT = 3001;

/**
 * The date's submitted reports, one row per line (an entry without lines comes once, with null
 * line columns), in the reports' own order: report, entry (sort order, id), line (sort order, id).
 * Index `daily_reports (work_date, status)`, then key joins. No GROUP BY.
 * @param {{ date: string, withAdmins?: boolean, limit?: number }} input withAdmins: false leaves
 *   out people whose role is admin now (a PM viewer)
 * @returns {Promise<Array<{ reportId: number, userId: number, name: string,
 *   designation: string | null, avatarUrl: string | null, userStatus: string,
 *   totalMinutes: number, firstSubmittedAt: Date | null, submittedAt: Date | null,
 *   revision: number, entryId: number, minutes: number, projectId: number | null,
 *   projectName: string | null, projectColor: string | null, projectPmId: number | null,
 *   requestId: number | null, requestName: string | null, taskId: number | null,
 *   title: string | null, status: string | null, firstReportedOn: string | null,
 *   projectTaskId: number | null, taskPriority: string | null, taskTitle: string | null,
 *   taskProjectId: number | null, carryClosedAt?: Date | null,
 *   carryClosedReason?: string | null }>>}
 */
export function listDayLines({ date, withAdmins = true, limit = DAY_LINES_LIMIT }) {
  return readWithTodoColumns((withClosed) =>
    db('dailyReports as r')
      .join('users as u', 'u.id', 'r.userId')
      .join('reportEntries as e', 'e.reportId', 'r.id')
      .leftJoin('projects as p', 'p.id', 'e.projectId')
      .leftJoin('projectRequests as pr', 'pr.id', 'e.projectRequestId')
      .leftJoin('reportTasks as t', 't.entryId', 'e.id')
      .leftJoin('projectTasks as pt', 'pt.id', 't.projectTaskId')
      .where('r.workDate', date)
      .where('r.status', 'submitted')
      .modify((query) => {
        if (!withAdmins) query.whereNot('u.role', 'admin');
      })
      .select(
        'r.id as reportId',
        'r.userId',
        'u.name',
        'u.designation',
        'u.avatarUrl',
        'u.status as userStatus',
        'r.totalMinutes',
        'r.firstSubmittedAt',
        'r.submittedAt',
        'r.revision',
        'e.id as entryId',
        'e.minutes',
        'e.projectId',
        'p.name as projectName',
        'p.color as projectColor',
        'p.pmId as projectPmId',
        'e.projectRequestId as requestId',
        'pr.name as requestName',
        't.id as taskId',
        't.title',
        't.status',
        't.firstReportedOn',
        't.projectTaskId',
        'pt.priority as taskPriority',
        'pt.title as taskTitle',
        'pt.projectId as taskProjectId',
        ...(withClosed ? ['t.carryClosedAt', 't.carryClosedReason'] : []),
      )
      .orderBy([
        { column: 'r.id' },
        { column: 'e.sortOrder' },
        { column: 'e.id' },
        { column: 't.sortOrder' },
        { column: 't.id' },
      ])
      .limit(limit),
  );
}
