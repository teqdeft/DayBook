// Queries of leave requests for the Requests page (CONTRACT 33, Q31 to Q33, table of migration
// 022): the waiting ones and those decided or cancelled since a time, as separate reads, so a
// month of handled requests never pushes a waiting one out of its list. Built on leaveAskRepo.js's
// requestRows, canAskNow, readRows and requestRowOf (the times of 023 through read023). Before
// 022 every query throws errno 1146 naming the table; leaveAskPage.js guards them (guard022Read).
import { db } from '@/lib/db';
import { canAskNow, readRows, requestRowOf, requestRows } from './leaveAskRepo';

/** The scope every read shares: never `exceptUserId`'s own, no Admin's with `hideAdmins`. */
function scoped(query, { exceptUserId, hideAdmins }) {
  if (exceptUserId) query.whereNot('r.userId', exceptUserId);
  if (hideAdmins) query.whereNot('u.role', 'admin');
  return query;
}

/**
 * Waiting requests of people who can ask now, soonest first day first, then oldest sent.
 * @param {{ exceptUserId: number, hideAdmins: boolean, limit: number }} input
 * @returns {Promise<object[]>} requestRowOf rows (hours as part 'hours')
 */
export function listWaitingForRequests({ exceptUserId, hideAdmins, limit }) {
  return readRows(
    (withTimes) =>
      scoped(canAskNow(requestRows(db, withTimes).where('r.status', 'waiting')), {
        exceptUserId,
        hideAdmins,
      })
        .orderBy('r.fromDate', 'asc')
        .orderBy('r.createdAt', 'asc')
        .orderBy('r.id', 'asc')
        .limit(limit),
    requestRowOf,
  );
}

/** Decided or cancelled at or after `since` (whatever the person's state now). */
const handledSince = (query, since) =>
  query.whereNot('r.status', 'waiting').where('r.decidedAt', '>=', since);

/**
 * Requests decided or cancelled since `since`, most recently decided first.
 * @param {{ exceptUserId: number, hideAdmins: boolean, since: Date, limit: number }} input
 * @returns {Promise<object[]>} requestRowOf rows (hours as part 'hours')
 */
export function listHandledForRequests({ exceptUserId, hideAdmins, since, limit }) {
  return readRows(
    (withTimes) =>
      scoped(handledSince(requestRows(db, withTimes), since), { exceptUserId, hideAdmins })
        .orderBy('r.decidedAt', 'desc')
        .orderBy('r.id', 'desc')
        .limit(limit),
    requestRowOf,
  );
}

/**
 * How many requests were decided or cancelled since `since` in the same scope (Overview's bar).
 * @param {{ exceptUserId: number, hideAdmins: boolean, since: Date }} input
 * @returns {Promise<number>}
 */
export async function countHandledSince({ exceptUserId, hideAdmins, since }) {
  const query = handledSince(
    db('leaveRequests as r').join('users as u', 'u.id', 'r.userId'),
    since,
  );
  const row = await scoped(query, { exceptUserId, hideAdmins }).count({ n: '*' }).first();
  return Number(row?.n ?? 0);
}
