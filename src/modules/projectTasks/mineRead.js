// The reads and rows of My tasks (CONTRACT 29, Mine and Given by me, and Query cost): the open part
// read whole (query 1), the completed part counted by project (query 4) and its newest 200 rows
// (query 5), the project filter's check (query 7), and the MineRow shape. mine.js holds the views'
// rules and puts these together; given.js holds Given by me's.
import { db } from '@/lib/db';
import { initials } from '@/lib/text';
import { workDate } from '@/lib/time';
import { guardPlanRead } from '@/modules/projectPlan/migrationGuard';
import { projects } from '@/modules/projects';
import { ORDER } from './repo';

/** The most rows a My tasks tab shows; the newest this many Completed rows are read. */
export const MINE_LIMIT = 200;

/** The most open rows one view reads (CONTRACT 29, Limits; `openCapped` past it). */
export const OPEN_SAFETY_LIMIT = 2000;

const COLUMNS = [
  'pt.id',
  'pt.projectId',
  'pt.title',
  'pt.priority',
  'pt.status',
  'pt.assigneeId',
  'pt.createdAt',
  'p.name as projectName',
  'p.color as projectColor',
  'p.status as projectStatus',
  'p.pmId as projectPmId',
];

// Given by me rows carry the person (one LEFT JOIN users, one LEFT JOIN project_members).
const PERSON_COLUMNS = [
  'a.name as assigneeName',
  'a.avatarUrl as assigneeAvatarUrl',
  'a.status as assigneeStatus',
  'a.role as assigneeRole',
  'am.userId as assigneeMemberId',
];

const DONE_COLUMNS = ['pt.doneAt', 'pt.doneBy', 'du.name as doneByName'];

/** The view's query with its columns: the person for Given by me, who completed it when done. */
function withColumns(query, { given, done }) {
  query.select(COLUMNS);
  if (given) {
    query
      .leftJoin('users as a', 'a.id', 'pt.assigneeId')
      .leftJoin('projectMembers as am', (join) =>
        join.on('am.projectId', 'pt.projectId').andOn('am.userId', 'pt.assigneeId'),
      )
      .select(PERSON_COLUMNS);
  }
  if (done) query.leftJoin('users as du', 'du.id', 'pt.doneBy').select(DONE_COLUMNS);
  return query;
}

/** A read with the plan columns, and without them (and their order) before migration 015. */
function planRead(base, order) {
  return guardPlanRead(
    () => order(base().select('pt.phase', 'pt.dueDate'), true),
    async () => (await order(base(), false)).map((row) => ({ ...row, phase: null, dueDate: null })),
  );
}

/**
 * Query 1: the open part, whole up to 2,000 rows (one more read to know it was cut), by due date
 * (none last), then P1 to P3, then oldest.
 * @param {() => import('knex').Knex.QueryBuilder} openQuery the view's open rule
 * @param {{ given: boolean }} options
 * @returns {Promise<{ rows: object[], capped: boolean }>}
 */
export async function readOpen(openQuery, { given }) {
  const base = () => withColumns(openQuery(), { given, done: false }).limit(OPEN_SAFETY_LIMIT + 1);
  const read = await planRead(base, (query, dated) =>
    dated
      ? query.orderByRaw('pt.due_date IS NULL').orderBy('pt.dueDate', 'asc').orderBy(ORDER)
      : query.orderBy(ORDER),
  );
  return { rows: read.slice(0, OPEN_SAFETY_LIMIT), capped: read.length > OPEN_SAFETY_LIMIT };
}

/**
 * Query 4: the completed part counted by project (exact; also the projects for the select).
 * Portable: it selects only its GROUP BY columns and an aggregate.
 * @param {import('knex').Knex.QueryBuilder} doneQuery the view's completed rule and period
 * @returns {Promise<Array<{ id: number, name: string, color: string, status: string,
 *   total: number }>>}
 */
export async function countDone(doneQuery) {
  const rows = await doneQuery
    .groupBy('pt.projectId', 'p.name', 'p.color', 'p.status')
    .select('pt.projectId', 'p.name as projectName', 'p.color as projectColor')
    .select('p.status as projectStatus')
    .count({ total: '*' });
  return rows.map((row) => ({
    id: Number(row.projectId),
    name: row.projectName,
    color: row.projectColor,
    status: row.projectStatus,
    total: Number(row.total),
  }));
}

/**
 * Query 5: the newest 200 completed rows (one more read for `completedMore`), newest done_at
 * first, then the id descending.
 * @param {() => import('knex').Knex.QueryBuilder} doneQuery the view's completed rule, period and
 *   project filter
 * @param {{ given: boolean }} options
 * @returns {Promise<{ rows: object[], more: boolean }>}
 */
export async function readDone(doneQuery, { given }) {
  const base = () => withColumns(doneQuery(), { given, done: true }).limit(MINE_LIMIT + 1);
  const read = await planRead(base, (query) =>
    query.orderBy([
      { column: 'pt.doneAt', order: 'desc' },
      { column: 'pt.id', order: 'desc' },
    ]),
  );
  return { rows: read.slice(0, MINE_LIMIT), more: read.length > MINE_LIMIT };
}

/**
 * Query 7: the project the address names, when the view may hold it (Mine: an Admin any project,
 * others one whose pm_id they hold or where they are a member; Given by me: an Admin any project,
 * a PM one whose pm_id they hold). One small query by primary key.
 * @param {object} viewer an active PM or Admin
 * @param {'mine' | 'given'} view
 * @param {number | null} projectId
 * @returns {Promise<{ id: number, name: string, color: string, status: string } | null>} null:
 *   All projects
 */
export async function heldProject(viewer, view, projectId) {
  const id = Number(projectId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const member =
    'EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ?)';
  const row = await db('projects as p')
    .where('p.id', id)
    .first(
      'p.id',
      'p.name',
      'p.color',
      'p.status',
      'p.pmId',
      db.raw(`${member} as is_member`, [viewer.id]),
    );
  if (!row) return null;
  const holds =
    viewer.role === 'admin' ||
    Number(row.pmId) === Number(viewer.id) ||
    (view === 'mine' && Number(row.isMember) === 1);
  return holds
    ? { id: Number(row.id), name: row.name, color: row.color, status: row.status }
    : null;
}

/**
 * Where a Given by me row's person stands: deactivated, taken off the project, or null. The
 * project's `pm_id` counts only with the role PM (CONTRACT 29, Words: an employee or HR holder is
 * on the team only as a member).
 */
function awayOf(row) {
  if (row.assigneeStatus !== 'active') return 'deactivated';
  const holdsPm = Number(row.projectPmId) === Number(row.assigneeId) && row.assigneeRole === 'pm';
  const onTeam = Boolean(row.assigneeMemberId) || holdsPm || row.assigneeRole === 'admin';
  return onTeam ? null : 'off_project';
}

/** A Given by me row's person, or null for Anyone. */
function assigneeOf(row) {
  if (!row.assigneeId) return null;
  return {
    id: Number(row.assigneeId),
    name: row.assigneeName ?? '',
    initials: initials(row.assigneeName ?? ''),
    avatarUrl: row.assigneeAvatarUrl ?? null,
    away: awayOf(row),
  };
}

/**
 * A read row as a MineRow (mine.js has its typedef).
 * @param {object} viewer
 * @param {object} row an open or completed read row
 * @param {{ given: boolean, workStatus: object | null, timeZone: string }} options workStatus:
 *   the WorkStatusView of an open row (null on a done row)
 * @returns {object} MineRow
 */
export function toMineRow(viewer, row, { given, workStatus, timeZone }) {
  const createdAt = row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt;
  const done = row.status === 'done';
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    priority: row.priority,
    status: row.status,
    phase: row.phase ?? null,
    dueDate: row.dueDate ?? null,
    createdAt: createdAt ?? null,
    project: {
      id: row.projectId,
      name: row.projectName,
      color: row.projectColor,
      status: row.projectStatus,
    },
    canManage: projects.canManage(viewer, { id: row.projectId, pmId: row.projectPmId }),
    assigneeId: row.assigneeId ?? null,
    assignee: given ? assigneeOf(row) : null,
    workStatus: done ? null : workStatus,
    done:
      done && row.doneAt
        ? {
            on: workDate(timeZone, row.doneAt),
            byId: row.doneBy ?? null,
            byName: row.doneByName ?? null,
          }
        : null,
  };
}

/**
 * The projects for the select: every project with an open row or a completed row in the period
 * (before the project filter), plus the chosen one even with no rows, A to Z.
 * @param {object[]} openRows read rows
 * @param {Array<{ id: number, name: string, status: string }>} doneProjects countDone's
 * @param {{ id: number, name: string, status: string } | null} chosen
 * @returns {Array<{ id: number, name: string, status: string }>}
 */
export function projectsOf(openRows, doneProjects, chosen) {
  const byId = new Map();
  const add = ({ id, name, status }) => byId.set(Number(id), { id: Number(id), name, status });
  for (const row of openRows) {
    add({ id: row.projectId, name: row.projectName, status: row.projectStatus });
  }
  for (const project of doneProjects) add(project);
  if (chosen) add(chosen);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}
