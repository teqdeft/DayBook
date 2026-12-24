// Request counts for the sidebar badge and Overview's Pending requests card (CONTRACT 33, Q41,
// Q42), moved from repo.js (countNavBadges, countHandledRequests) and renamed. Read-only, one
// SELECT of subqueries each, no GROUP BY (safe under ONLY_FULL_GROUP_BY). Leave requests are not
// here: they are their own guarded count beside these (migration 022, attendance.countWaitingLeave
// and countHandledLeave), never inside the SELECT.
import { db } from '@/lib/db';

/** A subquery that counts nothing. */
const zero = () => db.raw('0');

/**
 * Pending report edit requests in scope: never `selfId`'s own; a PM's only from the people who
 * report to them (`edits` = their id), an Admin's all (`edits` = 'all').
 */
function waitingEdits(edits, selfId) {
  if (edits === false) return zero();
  return db('reportEditRequests as r')
    .count('*')
    .where('r.status', 'pending')
    .modify((q) => {
      if (selfId) q.whereNot('r.requestedBy', selfId);
      if (edits !== 'all') {
        q.whereExists(
          db('users as u').select(db.raw('1')).whereRaw('u.id = r.requested_by').where({
            'u.reportsToId': edits,
          }),
        );
      }
    });
}

/** Pending attendance requests (corrections, WFH): not the viewer's own, an Admin's only for Admins. */
function pendingOf(table, alias, { selfId, withAdmins }) {
  return db(`${table} as ${alias}`)
    .count('*')
    .where(`${alias}.status`, 'pending')
    .modify((q) => {
      if (selfId) q.whereNot(`${alias}.userId`, selfId);
      if (!withAdmins) {
        q.whereNotExists(
          db(`users as ${alias}u`)
            .select(db.raw('1'))
            .whereRaw(`${alias}u.id = ${alias}.user_id`)
            .where(`${alias}u.role`, 'admin'),
        );
      }
    });
}

/**
 * Waiting counts in one SELECT (as countNavBadges): the `corrections` flag counts corrections
 * and WFH, each in its own number (as before). New in 1.16: `selfId` also drops the viewer's own
 * project requests (nobody sees their own on Requests).
 * @param {{ edits: false | 'all' | number, projects: boolean, corrections: boolean,
 *   selfId?: number, withAdmins?: boolean, wfhFrom?: string }} scope
 *   `edits`: false, 'all' (Admin) or the PM's user id (requests from people who report to them);
 *   `wfhFrom`: WFH requests whose last day is that day (today, 'YYYY-MM-DD') or later;
 *   `selfId`: the viewer, whose own requests never count; `withAdmins: false` leaves out Admins'
 *   correction and WFH requests (their attendance)
 * @returns {Promise<{ edits: number, projects: number, corrections: number, wfh: number }>}
 */
export async function countWaiting({
  edits,
  projects,
  corrections,
  selfId,
  withAdmins = true,
  wfhFrom,
}) {
  const people = { selfId, withAdmins };
  const projectsQuery = projects
    ? db('projectRequests')
        .count('*')
        .where('status', 'pending')
        .modify((q) => {
          if (selfId) q.whereNot('requestedBy', selfId);
        })
    : zero();
  const row = await db
    .select({
      edits: waitingEdits(edits, selfId),
      projects: projectsQuery,
      corrections: corrections ? pendingOf('attendanceCorrections', 'c', people) : zero(),
      wfh: corrections
        ? pendingOf('wfhRequests', 'w', people).modify((q) => {
            if (wfhFrom) q.where('w.toDate', '>=', wfhFrom);
          })
        : zero(),
    })
    .first();
  return {
    edits: Number(row?.edits ?? 0),
    projects: Number(row?.projects ?? 0),
    corrections: Number(row?.corrections ?? 0),
    wfh: Number(row?.wfh ?? 0),
  };
}

/** Created since `since` and no longer pending. */
const handledSince = (table, alias, since) =>
  db(`${table} as ${alias}`)
    .count('*')
    .whereNot(`${alias}.status`, 'pending')
    .where(`${alias}.createdAt`, '>=', since);

/** Ids of the users matching `where` (a subquery). */
const usersWhere = (where) => db('users').select('id').where(where);

/**
 * Handled since `since` (as countHandledRequests): report edit, project, attendance correction
 * and (new) WFH requests created since `since` (a Date) and already handled, in the scope the
 * viewer sees them while pending (the "Pending requests" bar). Parts not asked for count as 0.
 * @param {Date} since
 * @param {{ edits: false | 'all' | number, projects: boolean, corrections: boolean,
 *   selfId?: number, withAdmins?: boolean }} scope as countWaiting: `selfId` drops the viewer's
 *   own requests (1.16: of every kind, as the waiting counts); `withAdmins: false` leaves out
 *   Admins' correction and WFH requests
 * @returns {Promise<{ editsHandled: number, projectsHandled: number, correctionsHandled: number,
 *   wfhHandled: number }>}
 */
export async function countHandled(
  since,
  { edits, projects, corrections, selfId, withAdmins = true },
) {
  const editsQuery =
    edits === false
      ? zero()
      : handledSince('reportEditRequests', 'r', since).modify((q) => {
          if (selfId) q.whereNot('r.requestedBy', selfId);
          if (edits !== 'all') q.whereIn('r.requestedBy', usersWhere({ reportsToId: edits }));
        });
  const attendanceOf = (table, alias) =>
    handledSince(table, alias, since).modify((q) => {
      if (selfId) q.whereNot(`${alias}.userId`, selfId);
      if (!withAdmins) q.whereNotIn(`${alias}.userId`, usersWhere({ role: 'admin' }));
    });
  const projectsQuery = handledSince('projectRequests', 'p', since).modify((q) => {
    if (selfId) q.whereNot('p.requestedBy', selfId);
  });
  const row = await db
    .select({
      editsHandled: editsQuery,
      projectsHandled: projects ? projectsQuery : zero(),
      correctionsHandled: corrections ? attendanceOf('attendanceCorrections', 'c') : zero(),
      wfhHandled: corrections ? attendanceOf('wfhRequests', 'w') : zero(),
    })
    .first();
  return {
    editsHandled: Number(row?.editsHandled ?? 0),
    projectsHandled: Number(row?.projectsHandled ?? 0),
    correctionsHandled: Number(row?.correctionsHandled ?? 0),
    wfhHandled: Number(row?.wfhHandled ?? 0),
  };
}
