// Daybook 1.15 (CONTRACT 30, 32): leave requests, so HR's Leave requests card on Attendance has
// three waiting ("3 waiting") and one handled, and the people's Today shows their lines:
// - Pooja Iyer asked yesterday for casual leave on Thursday and Friday next week (waiting).
// - Rahul Jain asked yesterday for a sick day on the next working day (waiting).
// - Harsh Vardhan asked for casual leave on Friday next week; Neha Gupta declined it yesterday,
//   with a reply.
// - Harsh Vardhan asked yesterday for leave by hours on the next working day, 2:00 to 4:00 PM
//   (waiting), stored as the app stores it: the carrier half and both times (CONTRACT 32 H9).
// The end-to-end specs never sign in as them or count them on Attendance, and no request covers
// today, a holiday or a leave day, so today's numbers stay. Nothing is approved, so no leave entry
// is linked. No bell or audit rows: a reseed tells no one.
//
// The rows go in only once migration 022 is in: the seed also runs on a database before it, where
// the insert fails with "no such table" naming leave_requests (errno 1146, the app's own guard,
// attendance/migration022.js) and the seed goes on without them.
import { addDays, isWorkingDay, weekRange } from '@/lib/time';
import { isMissing022 } from '@/modules/attendance/migration022';
import { storedHours } from './hrTools.js';

/**
 * The requests, in id order. `nextWeek` is [first, last] ISO weekday (Monday = 1) of next week;
 * `nextWorkingDay` asks for the working day after today. `sent` and `declined.at` are
 * [working-day offset, clock]; `hours` asks for leave by hours on that one day.
 */
export const LEAVE_REQUESTS = [
  {
    key: 'pooja',
    nextWeek: [4, 5],
    leaveType: 'casual',
    reason: "My sister's wedding in Pune. I'm back at work on Monday.",
    sent: [1, '17:20'],
  },
  {
    key: 'rahul',
    nextWorkingDay: true,
    leaveType: 'sick',
    reason: 'A small surgery on my wrist. The doctor says to rest that day.',
    sent: [1, '19:05'],
  },
  {
    key: 'harsh',
    nextWeek: [5, 5],
    leaveType: 'casual',
    reason: 'A family function in Nagpur.',
    sent: [3, '10:15'],
    declined: {
      by: 'neha',
      at: [1, '11:35'],
      reply:
        'The app goes to the store that day and we need you on call. Could you take the Monday after?',
    },
  },
  {
    key: 'harsh',
    nextWorkingDay: true,
    hours: { fromTime: '14:00', toTime: '16:00' },
    leaveType: 'casual',
    reason: 'Bank visit to sign my home loan papers.',
    sent: [1, '18:20'],
  },
];

const REASON_MAX = 500;
const REPLY_MAX = 300;

function fail(message) {
  throw new Error(`Demo leave requests: ${message}`);
}

/** The first and last day a request asks for. */
function daysOf(spec, { today, workingDays, holidays }) {
  if (spec.nextWorkingDay) {
    let day = addDays(today, 1);
    while (!isWorkingDay(day, workingDays, holidays)) day = addDays(day, 1);
    return [day, day];
  }
  const monday = addDays(weekRange(today).from, 7);
  return spec.nextWeek.map((weekday) => addDays(monday, weekday - 1));
}

/** The person, checked: an active employee who tracks attendance (HR decides). */
function personOf(ctx, key) {
  const person = ctx.users.get(key);
  if (person?.status !== 'active' || person.role !== 'employee' || !person.tracksAttendance) {
    fail(`${key} is not an active employee who checks in`);
  }
  return person;
}

/** Checks the days: after today, working days (no holiday), no leave entry of the person. */
function checkDays(ctx, spec, person, [fromDate, toDate]) {
  const { today, workingDays, holidays } = ctx;
  if (fromDate <= today || toDate < fromDate) fail(`${spec.key}'s days are wrong`);
  for (const day of [fromDate, toDate]) {
    if (!isWorkingDay(day, workingDays, holidays)) fail(`${spec.key} asks for a day off (${day})`);
  }
  const overlaps = ctx.hrRows.leave.some(
    (entry) => entry.userId === person.id && entry.fromDate <= toDate && entry.toDate >= fromDate,
  );
  if (overlaps) fail(`${spec.key} already has leave on those days`);
}

/** The decision columns of a declined request (all null while it waits). */
function decisionOf(ctx, spec, sentAt) {
  if (!spec.declined) return { status: 'waiting', decidedBy: null, decidedAt: null, reply: null };
  const { by, at, reply } = spec.declined;
  const decider = ctx.users.get(by);
  if (decider?.role !== 'hr' || decider.status !== 'active' || by === spec.key) {
    fail(`${by} can't decide ${spec.key}'s request`);
  }
  const decidedAt = ctx.when(...at);
  if (decidedAt <= sentAt) fail(`${spec.key}'s request is decided before it was sent`);
  if (reply.length > REPLY_MAX) fail(`the reply to ${spec.key} is too long`);
  return { status: 'declined', decidedBy: decider.id, decidedAt, reply };
}

/**
 * leave_requests rows (ids 1..n), checked.
 * @param {{ today: string, workingDays: number[], when: (offset: number, clock: string) => Date,
 *   users: Map<string, object>, hrRows: { holidays: Array<{ holidayDate: string }>,
 *   leave: Array<{ userId: number, fromDate: string, toDate: string }> } }} ctx today: the
 *   company's date now; hrRows: from hrTools.js buildHrRows
 * @returns {object[]}
 */
export function buildLeaveRequests(ctx) {
  const holidays = ctx.hrRows.holidays.map((row) => row.holidayDate);
  const days = { ...ctx, holidays };
  return LEAVE_REQUESTS.map((spec, i) => {
    const person = personOf(ctx, spec.key);
    const [fromDate, toDate] = daysOf(spec, days);
    checkDays(days, spec, person, [fromDate, toDate]);
    if (spec.reason.length > REASON_MAX) fail(`${spec.key}'s reason is too long`);
    const sentAt = ctx.when(...spec.sent);
    const decision = decisionOf(ctx, spec, sentAt);
    return {
      id: i + 1,
      userId: person.id,
      fromDate,
      toDate,
      ...(spec.hours ? storedHours(person, spec.hours) : { part: 'full' }),
      leaveType: spec.leaveType,
      reason: spec.reason,
      ...decision,
      leaveEntryId: null,
      createdAt: sentAt,
      updatedAt: decision.decidedAt ?? sentAt,
    };
  });
}

/**
 * Writes the requests. Before migration 022 the table is missing (errno 1146 naming
 * leave_requests, the app's own guard): nothing is written and the seed goes on. Safe in the
 * seed's transaction: both servers roll back only the failed statement.
 * @param {import('knex').Knex.Transaction} trx
 * @param {ReturnType<typeof buildLeaveRequests>} rows
 * @returns {Promise<number>} how many were written (0 before 022)
 */
export async function insertLeaveRequests(trx, rows) {
  try {
    await trx('leaveRequests').insert(rows);
    return rows.length;
  } catch (error) {
    if (isMissing022(error)) return 0;
    throw error;
  }
}
