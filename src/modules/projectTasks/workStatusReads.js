// The two reads behind every work status (CONTRACT 29, The work status rule and Query cost): the
// status set by hand, by primary key (query 2), and the latest counted report line whose author may
// speak for the task now, with its line time (query 3). workStatus.js re-exports readHand and
// readLatestLines and combines them with workStatusRule.js. No access check: callers pass tasks
// the viewer may see (or none at all, for the reported-done notice).
//
// Deploy before migrate: the 021 columns are read only here, in their own query through
// guard021Read, so a missing column never reaches the 015 guard's fallback (map.md T1).
import { db } from '@/lib/db';
import { dayjs } from '@/lib/time';
import { guard021Read } from './migration021';
import { countedLines } from './updates';
import { handCounts } from './workStatusRule';

/** The latest-line read takes this many ids at a time (CONTRACT 29, Limits). */
export const LINE_CHUNK = 500;

/** A positive whole id, or null. */
function toId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** The ids as unique positive ids. */
export function idsOf(taskIds) {
  return [...new Set((taskIds ?? []).map(toId).filter(Boolean))];
}

/** A DATETIME as a Date (mysql2 gives Dates; a computed one may come as a UTC string). */
function toDate(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const parsed = dayjs.utc(value);
  return parsed.isValid() ? parsed.toDate() : null;
}

// ---------- query 2: the hand statuses ----------

const TASK_COLUMNS = ['pt.id', 'pt.status', 'pt.projectId', 'pt.assigneeId', 'p.pmId'];
const HAND_COLUMNS = [
  'pt.workStatus',
  'pt.workStatusAt',
  'pt.workStatusBy',
  'u.name as setterName',
  'u.role as setterRole',
];

/**
 * The tasks' rows with their hand columns, by primary key; before migration 021 the same rows
 * without them (`ready: false`).
 * @param {number[]} ids unique positive ids
 * @param {import('knex').Knex} trx
 * @returns {Promise<{ ready: boolean, rows: object[] }>}
 */
export async function readTaskRows(ids, trx = db) {
  const base = () =>
    trx('projectTasks as pt').join('projects as p', 'p.id', 'pt.projectId').select(TASK_COLUMNS);
  if (ids.length === 0) {
    // Nothing to read; one empty probe still says whether 021 has run (workStatusReady).
    return guard021Read(
      async () => {
        await trx('projectTasks').select('workStatus').whereRaw('1 = 0');
        return { ready: true, rows: [] };
      },
      () => ({ ready: false, rows: [] }),
    );
  }
  return guard021Read(
    async () => ({
      ready: true,
      rows: await base()
        .leftJoin('users as u', 'u.id', 'pt.workStatusBy')
        .select(HAND_COLUMNS)
        .whereIn('pt.id', ids),
    }),
    async () => ({ ready: false, rows: await base().whereIn('pt.id', ids) }),
  );
}

/**
 * A task row's hand status when it counts now (rule step 1), else null.
 * @param {object} row a readTaskRows row
 * @returns {{ status: string, at: Date, byId: number, byName: string | null } | null}
 */
export function handOfRow(row) {
  if (!row?.workStatus) return null;
  const hand = {
    status: row.workStatus,
    at: toDate(row.workStatusAt),
    byId: toId(row.workStatusBy),
    byName: row.setterName ?? null,
  };
  const counts = handCounts({
    hand,
    task: { assigneeId: row.assigneeId ?? null },
    project: { pmId: row.pmId ?? null },
    setterRole: row.setterRole ?? null,
  });
  return counts && hand.at ? hand : null;
}

/**
 * The hand statuses of these tasks that count now (rule step 1), in one query by primary key
 * (joined to projects for pm_id and to users for the setter's name and role).
 * @param {number[]} taskIds
 * @param {import('knex').Knex.Transaction} [trx]
 * @returns {Promise<{ ready: boolean, byId: Map<number, { status: string, at: Date,
 *   byId: number, byName: string | null }> }>} ready false before migration 021 (and then no
 *   hand statuses)
 */
export async function readHand(taskIds, trx = db) {
  const { ready, rows } = await readTaskRows(idsOf(taskIds), trx);
  const byId = new Map();
  for (const row of rows) {
    const hand = handOfRow(row);
    if (hand) byId.set(Number(row.id), hand);
  }
  return { ready, byId };
}

// ---------- query 3: the latest counted line whose author counts ----------

/** The line time (The work status rule, step 2): its status or link save, capped at the last submit. */
const LINE_AT =
  'LEAST(GREATEST(COALESCE(dr.first_submitted_at, dr.submitted_at), ' +
  'COALESCE(rt.updated_at, dr.submitted_at)), dr.submitted_at)';

/**
 * The author may speak for the task now: its person; for an Anyone task a member of the project;
 * or an Admin. In both the grouped part and the outer query, so the last day is one whose line
 * counts.
 */
function authorCounts({ dr, ptk, u }) {
  return (
    `(${dr}.user_id = ${ptk}.assignee_id OR (${ptk}.assignee_id IS NULL AND EXISTS ` +
    `(SELECT 1 FROM project_members pmx WHERE pmx.project_id = ${ptk}.project_id ` +
    `AND pmx.user_id = ${dr}.user_id)) OR ${u}.role = 'admin')`
  );
}

/** The counted lines of these tasks whose author counts, with the task and the author joined. */
function countingLines(trx, ids, alias) {
  return countedLines(trx, ids, null, alias)
    .join(`projectTasks as ${alias.ptk}`, `${alias.ptk}.id`, `${alias.rt}.projectTaskId`)
    .join(`users as ${alias.u}`, `${alias.u}.id`, `${alias.dr}.userId`)
    .whereRaw(authorCounts(alias));
}

const NEWEST_FIRST = [
  { column: 'dr.workDate', order: 'desc' },
  { column: 'dr.submittedAt', order: 'desc' },
  { column: 'rt.id', order: 'desc' },
];

/** One grouped read of up to 500 tasks' lines on their latest counted day, newest first. */
function latestLinesOf(ids, trx) {
  const inner = { rt: 'lt', re: 'le', dr: 'ld', ptk: 'lptk', u: 'lu' };
  const outer = { rt: 'rt', re: 're', dr: 'dr', ptk: 'ptk', u: 'u' };
  // Portable grouped part: only its GROUP BY column and an aggregate (ONLY_FULL_GROUP_BY).
  const lastDays = countingLines(trx, ids, inner)
    .groupBy('lt.projectTaskId')
    .select('lt.projectTaskId')
    .max({ lastDate: 'ld.workDate' })
    .as('last');
  return countingLines(trx, ids, outer)
    .join(lastDays, (join) =>
      join.on('last.projectTaskId', 'rt.projectTaskId').andOn('last.lastDate', 'dr.workDate'),
    )
    .select(
      'rt.projectTaskId',
      'rt.status',
      'dr.userId',
      'u.name as userName',
      'dr.workDate',
      trx.raw(`${LINE_AT} as line_at`),
    )
    .orderBy(NEWEST_FIRST);
}

/**
 * The latest counted line per task whose author may speak for it now (rule step 2), newest by the
 * report's day, then its submit time, then the line; one grouped query per 500 ids.
 * @param {number[]} taskIds
 * @param {import('knex').Knex.Transaction} [trx]
 * @returns {Promise<Map<number, { status: 'in_progress' | 'blocked' | 'done', at: Date | null,
 *   byId: number, byName: string | null, workDate: string }>>} at: the line time; tasks without
 *   such a line are left out
 */
export async function readLatestLines(taskIds, trx = db) {
  const ids = idsOf(taskIds);
  const latest = new Map();
  for (let start = 0; start < ids.length; start += LINE_CHUNK) {
    for (const row of await latestLinesOf(ids.slice(start, start + LINE_CHUNK), trx)) {
      const id = Number(row.projectTaskId);
      if (latest.has(id)) continue;
      latest.set(id, {
        status: row.status,
        at: toDate(row.lineAt),
        byId: toId(row.userId),
        byName: row.userName ?? null,
        workDate: row.workDate,
      });
    }
  }
  return latest;
}
