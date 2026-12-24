// Queries of leave requests (CONTRACT 30, item 1, table leave_requests of migration 022). Before
// that migration every query here throws errno 1146 naming the table; the services guard them
// (migration022.js), never with the 018 guard. A waiting request counts only while its person can
// still ask (active, tracking, not a PM: "can ask now"); otherwise it is hidden, not cancelled, and
// counts again once they can ask again. Handled requests show whatever the person's state. Leave
// by hours (CONTRACT 32): every read names the times of migration 023 through read023 (without
// them before it) and gives a request, and its linked entry, as part 'hours' with 'HH:mm' times,
// never the stored carrier half (H10); every insert writes both times (write023).
import { db } from '@/lib/db';
import { partOfRow } from './leaveHours';
import { read023, timeColumns, withHoursPart, withoutTimes, write023 } from './migration023';

const COLUMNS = [
  'id',
  'userId',
  'fromDate',
  'toDate',
  'part',
  'leaveType',
  'reason',
  'status',
  'decidedBy',
  'decidedAt',
  'reply',
  'leaveEntryId',
  'createdAt',
];

/** The request columns, with the two times once migration 023 has run (`withTimes`). */
const columnsOf = (withTimes, alias = '') => {
  const columns = alias ? COLUMNS.map((column) => `${alias}.${column}`) : COLUMNS;
  return withTimes ? [...columns, ...timeColumns(alias)] : columns;
};

/** A row of requestRows as the modules above see it: the request's and the entry's hours. */
export function requestRowOf(row) {
  if (!row?.entryId) return withHoursPart(row);
  const { entryPart: part, entryFromDate: fromDate, entryToDate: toDate } = row;
  const entry = partOfRow({
    part,
    fromDate,
    toDate,
    fromTime: row.entryFromTime,
    toTime: row.entryToTime,
  });
  const times = { entryFromTime: entry.fromTime, entryToTime: entry.toTime };
  return { ...withHoursPart(row), entryPart: entry.part, ...times };
}

/** Runs a read with the times (read023), each row as partOfRow reads it (`shape`). */
export async function readRows(run, shape = withHoursPart) {
  const found = await read023(run);
  return Array.isArray(found) ? found.map(shape) : shape(found);
}

/** Requests with their person, who decided, and the linked leave entry (while it exists). */
export function requestRows(trx, withTimes) {
  return trx('leaveRequests as r')
    .join('users as u', 'u.id', 'r.userId')
    .leftJoin('users as d', 'd.id', 'r.decidedBy')
    .leftJoin('leaveEntries as e', 'e.id', 'r.leaveEntryId')
    .select([
      ...columnsOf(withTimes, 'r'),
      'u.name as userName',
      'u.designation as userDesignation',
      'u.role as userRole',
      'u.status as userStatus',
      'u.tracksAttendance as userTracksAttendance',
      'u.avatarUrl as userAvatarUrl',
      'd.name as deciderName',
      'e.id as entryId',
      'e.fromDate as entryFromDate',
      'e.toDate as entryToDate',
      'e.part as entryPart',
      ...(withTimes ? timeColumns('e', 'entry') : []),
    ]);
}

/** Keeps the people who can ask now (Words, Leave request); `u` is the person who asked. */
export function canAskNow(query) {
  return query.where('u.status', 'active').where('u.tracksAttendance', 1).whereNot('u.role', 'pm');
}

/**
 * Adds a request; `row` carries the stored part and both times (leaveHoursWrite.js storedRow),
 * written once 023 has run (UPDATE_NEEDED for hours before it).
 * @returns {Promise<number>} the new request's id
 */
export async function insertRequest(row, trx) {
  const [id] = await write023(
    (withTimes) => trx('leaveRequests').insert(withTimes ? row : withoutTimes(row)),
    { hours: Boolean(row.fromTime) },
  );
  return id;
}

/** One request with its people and entry (see requestRows), or undefined. */
export function findRequest(id, trx = db) {
  return readRows(
    (withTimes) => requestRows(trx, withTimes).where('r.id', id).first(),
    requestRowOf,
  );
}

/** The bare request row, locked for the change that follows (no join). */
export function lockRequest(id, trx) {
  return readRows((withTimes) =>
    trx('leaveRequests').select(columnsOf(withTimes)).where({ id }).first().forUpdate(),
  );
}

/**
 * The person's first waiting request sharing a day with fromDate..toDate (other than
 * `excludeId`). Locked by default: inside a REPEATABLE READ transaction the scan of the
 * (user_id, status, from_date) key also locks the gap a second request would go into, so two
 * requests sent at once can't both pass. The person's own preview reads it without a lock.
 */
export function findOverlappingWaiting(
  { userId, fromDate, toDate, excludeId },
  trx = db,
  { lock = true } = {},
) {
  return readRows((withTimes) => {
    const query = trx('leaveRequests')
      .select(columnsOf(withTimes))
      .where({ userId, status: 'waiting' })
      .where('fromDate', '<=', toDate)
      .where('toDate', '>=', fromDate)
      .orderBy('fromDate', 'asc')
      .orderBy('id', 'asc')
      .first();
    if (excludeId) query.whereNot({ id: excludeId });
    return lock ? query.forUpdate() : query;
  });
}

/** Changes a request that is still waiting; 0 when it no longer was. */
export function updateRequestStatus(id, changes, trx) {
  return trx('leaveRequests').where({ id, status: 'waiting' }).update(changes);
}

/**
 * The person's waiting requests inside a new leave's fromDate..toDate, locked, with their parts
 * and times (Mark leave's covered requests, L8, CONTRACT 32 H14): no part filter, the caller keeps
 * the covered ones with `windowInside` under the same lock (leaveAskClose.js).
 * @param {{ userId: number, fromDate: string, toDate: string }} input the new leave
 * @returns {Promise<Array<{ id, fromDate, toDate, part, fromTime, toTime }>>}
 */
export function lockCovered({ userId, fromDate, toDate }, trx) {
  return readRows((withTimes) =>
    trx('leaveRequests')
      .select(['id', 'fromDate', 'toDate', 'part', ...(withTimes ? timeColumns() : [])])
      .where({ userId, status: 'waiting' })
      .where('fromDate', '>=', fromDate)
      .where('toDate', '<=', toDate)
      .orderBy('fromDate', 'asc')
      .orderBy('id', 'asc')
      .forUpdate(),
  );
}

/** Marks these waiting requests with `changes` (those no longer waiting are left as they are). */
export function updateWaitingMany(ids, changes, trx) {
  return trx('leaveRequests').whereIn('id', ids).where('status', 'waiting').update(changes);
}

/**
 * The person's requests for Today: every waiting one (soonest first), then approved ones whose
 * entry still exists and declined ones, decided from `decidedSince` on (newest first). Never
 * cancelled ones.
 * @param {{ userId: number, decidedSince: Date, limit: number }} input
 */
export function listForPerson({ userId, decidedSince, limit }) {
  return readRows(
    (withTimes) => personRows(requestRows(db, withTimes), { userId, decidedSince, limit }),
    requestRowOf,
  );
}

/** listForPerson's filter and order. */
const personRows = (query, { userId, decidedSince, limit }) =>
  query
    .where('r.userId', userId)
    .where((inner) =>
      inner
        .where('r.status', 'waiting')
        .orWhere((done) =>
          done
            .where('r.decidedAt', '>=', decidedSince)
            .where((kind) =>
              kind
                .where('r.status', 'declined')
                .orWhere((ok) => ok.where('r.status', 'approved').whereNotNull('e.id')),
            ),
        ),
    )
    .orderByRaw("CASE r.status WHEN 'waiting' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END")
    .orderByRaw("CASE WHEN r.status = 'waiting' THEN r.from_date END")
    .orderBy('r.decidedAt', 'desc')
    .orderBy('r.id', 'desc')
    .limit(limit);

/** HR's card filter: waiting ones of people who can ask now, and those handled since `at`. */
function hrWhere(query, { hideAdmins, handledSince }) {
  if (hideAdmins) query.whereNot('u.role', 'admin');
  return query.where((inner) =>
    inner
      .where((open) => canAskNow(open.where('r.status', 'waiting')))
      .orWhere((done) =>
        done.whereNot('r.status', 'waiting').where('r.decidedAt', '>=', handledSince),
      ),
  );
}

/**
 * HR's card (two reads): waiting requests first (soonest first day, then oldest sent), then those
 * handled since `handledSince`, most recently decided first. `waiting` counts the waiting ones
 * the viewer may decide on (never their own).
 * @param {{ hideAdmins: boolean, handledSince: Date, limit: number, viewerId: number }} input
 * @returns {Promise<{ items: object[], total: number, waiting: number }>}
 */
export async function listForHr({ hideAdmins, handledSince, limit, viewerId }) {
  const where = { hideAdmins, handledSince };
  const counted = hrWhere(db('leaveRequests as r').join('users as u', 'u.id', 'r.userId'), where)
    .select(
      db.raw('COUNT(*) AS total'),
      db.raw(
        "SUM(CASE WHEN r.status = 'waiting' AND r.user_id <> ? THEN 1 ELSE 0 END) AS waiting",
        [viewerId ?? 0],
      ),
    )
    .first();
  const [items, counts] = await Promise.all([
    readRows(
      (withTimes) =>
        hrWhere(requestRows(db, withTimes), where)
          .orderByRaw("CASE WHEN r.status = 'waiting' THEN 0 ELSE 1 END")
          .orderByRaw("CASE WHEN r.status = 'waiting' THEN r.from_date END")
          .orderByRaw("CASE WHEN r.status = 'waiting' THEN r.created_at END")
          .orderBy('r.decidedAt', 'desc')
          .orderBy('r.id', 'desc')
          .limit(limit),
      requestRowOf,
    ),
    counted,
  ]);
  return { items, total: Number(counts?.total ?? 0), waiting: Number(counts?.waiting ?? 0) };
}

/**
 * Waiting requests of people who can ask now (the badge): never `exceptUserId`'s own, and no
 * Admin's with `hideAdmins`.
 * @returns {Promise<number>}
 */
export async function countWaiting({ exceptUserId, hideAdmins }) {
  const query = canAskNow(
    db('leaveRequests as r').join('users as u', 'u.id', 'r.userId').where('r.status', 'waiting'),
  );
  if (exceptUserId) query.whereNot('r.userId', exceptUserId);
  if (hideAdmins) query.whereNot('u.role', 'admin');
  const row = await query.count({ n: '*' }).first();
  return Number(row?.n ?? 0);
}

/**
 * Waiting requests covering `date` of people who can ask now, one query.
 * @param {string} date 'YYYY-MM-DD'
 * @returns {Promise<Array<{ userId: number, fromDate: string, toDate: string, part: string,
 *   fromTime: string | null, toTime: string | null }>>} part 'hours' with 'HH:mm' times
 */
export function listWaitingOn(date) {
  return readRows((withTimes) =>
    canAskNow(
      db('leaveRequests as r')
        .join('users as u', 'u.id', 'r.userId')
        .select(['r.userId', 'r.fromDate', 'r.toDate', 'r.part'])
        .select(withTimes ? timeColumns('r') : [])
        .where('r.status', 'waiting')
        .where('r.fromDate', '<=', date)
        .where('r.toDate', '>=', date),
    )
      .orderBy('r.userId', 'asc')
      .orderBy('r.id', 'asc'),
  );
}

/**
 * The people with a pending work-from-home request covering `date`, one query.
 * @param {string} date 'YYYY-MM-DD'
 * @returns {Promise<number[]>}
 */
export async function pendingWfhUserIdsOn(date) {
  const rows = await db('wfhRequests')
    .distinct('userId')
    .where({ status: 'pending' })
    .where('fromDate', '<=', date)
    .where('toDate', '>=', date);
  return rows.map((row) => Number(row.userId));
}
