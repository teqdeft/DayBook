// My leave's queries (CONTRACT 33, Q3, Q8, Q9, Q13, Q47): one person's own leave requests and
// leave entries, and the year of their earliest one. Every read names that person's id, so the
// page can never show another person's rows, and none selects HR's private `note`. Deploy before
// migrate: the requests (migration 022) read through guard022Read and answer nothing before it,
// the entries (018) through guard018Read with the 023 times inside it; a request read is never
// inside a 018 guard (migration022.js).
import { db } from '@/lib/db';
import { readRows, requestRowOf, requestRows } from './leaveAskRepo';
import { guard018Read } from './migration018';
import { guard022Read } from './migration022';
import { read023, timeColumns, withHoursPart } from './migration023';

const ENTRY_COLUMNS = [
  'l.id',
  'l.fromDate',
  'l.toDate',
  'l.part',
  'l.leaveType',
  'l.paid',
  'l.createdAt',
  'l.createdBy',
];

/**
 * The person's requests placed in a window (Q8, Q9): own days overlapping from..to (to null = no
 * end), or linked to one of `entryIds`, or (withWaiting) waiting. requestRows plus the linked
 * entry's `leaveType as entryLeaveType`, `paid as entryPaid`; never `note`. guard022Read: [].
 * @param {{ userId: number, from: string, to: string | null, entryIds: number[],
 *   withWaiting: boolean }} input
 * @returns {Promise<object[]>} requestRowOf rows (hours as part 'hours'), oldest sent first
 */
export async function listRequestsOf({ userId, from, to, entryIds = [], withWaiting = false }) {
  const placed = (query) =>
    query.where((inner) => {
      inner.where((own) => {
        own.where('r.toDate', '>=', from);
        if (to) own.where('r.fromDate', '<=', to);
      });
      if (entryIds.length > 0) inner.orWhereIn('r.leaveEntryId', entryIds);
      if (withWaiting) inner.orWhere('r.status', 'waiting');
    });
  const read = () =>
    readRows(
      (withTimes) =>
        placed(
          requestRows(db, withTimes)
            .select('e.leaveType as entryLeaveType', 'e.paid as entryPaid')
            .where('r.userId', userId),
        )
          .orderBy('r.createdAt', 'asc')
          .orderBy('r.id', 'asc'),
      requestRowOf,
    );
  return guard022Read(read, []);
}

/**
 * The person's leave entries overlapping from..to: id, days, part, times (023), leaveType, paid,
 * createdAt, createdBy and the creator's name; never `note`. guard018Read: [].
 * @param {{ userId: number, from: string, to: string | null }} input to null = no end
 * @returns {Promise<object[]>} part 'hours' with 'HH:mm' times for an hours leave, oldest first
 */
export async function listEntriesOf({ userId, from, to }) {
  const read = async () => {
    const rows = await read023((withTimes) => {
      const query = db('leaveEntries as l')
        .leftJoin('users as c', 'c.id', 'l.createdBy')
        .select([...ENTRY_COLUMNS, 'c.name as createdByName'])
        .select(withTimes ? timeColumns('l') : [])
        .where('l.userId', userId)
        .where('l.toDate', '>=', from)
        .orderBy('l.fromDate', 'asc')
        .orderBy('l.id', 'asc');
      if (to) query.where('l.fromDate', '<=', to);
      return query;
    });
    return rows.map(withHoursPart);
  };
  return guard018Read('calendar', read, () => []);
}

/**
 * Q13: the year of the person's earliest entry or request (two MIN reads; the request one
 * guarded by guard022Read, the entry one by guard018Read).
 * @param {number} userId @returns {Promise<number | null>} null when they have none
 */
export async function firstLeaveYear(userId) {
  const first = (table) => db(table).where({ userId }).min({ firstDay: 'fromDate' }).first();
  const [entry, request] = await Promise.all([
    guard018Read(
      'calendar',
      () => first('leaveEntries'),
      () => null,
    ),
    guard022Read(() => first('leaveRequests'), null),
  ]);
  const days = [entry?.firstDay, request?.firstDay].filter(Boolean).map(String).sort();
  return days.length > 0 ? Number(days[0].slice(0, 4)) : null;
}
