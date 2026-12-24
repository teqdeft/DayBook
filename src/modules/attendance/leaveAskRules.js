// The rules of a leave request (CONTRACT 30, item 1, L1 to L3, L6, L11), pure: who may ask, the
// days a person may ask for (today or later, within a year, up to a year at a time, a half day on
// one day only), the type and the reason, who decides (the words Today uses), and the words of the
// three notices. The approvers' notice names the person and the dates only, never the type or the
// reason: both can be health data, and a desktop push shows the title and body on a lock screen.
import { validationError } from '@/lib/errors';
import { can } from '@/lib/permissions';
import { initials } from '@/lib/text';
import { dayjs } from '@/lib/time';
import { LEAVE_PARTS, LEAVE_TYPES } from './calendar';
import { HOURS_ONE_DAY, PART_MESSAGE } from './leaveHours';
import { leaveDaysText, leaveKindText } from './leaveRules';

/** The longest reason (and Sick today note) a person may write. */
export const ASK_REASON_MAX = 500;
/** The longest reply HR may give with a decline. */
export const REPLY_MAX = 300;
/** A request starts at most this many days after today. */
export const ASK_AHEAD_DAYS = 365;
/** A request covers at most this many days, first and last included. */
export const ASK_MAX_DAYS = 366;
/** Today shows decided requests for this many company days (today and the two before). */
export const MINE_DECIDED_DAYS = 3;
/** HR's card shows requests handled from this many days before today (the WFH card's 7). */
export const HANDLED_DAYS = 7;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const validDate = (value) =>
  typeof value === 'string' && DATE_RE.test(value) && dayjs(value, 'YYYY-MM-DD', true).isValid();

function fieldError(field, message) {
  return validationError({ [field]: message }, message);
}

/**
 * The days of a request (L2, shape checks 1 to 8, in that order), before any calendar read; as
 * checkLeaveDays, hours are for one day (CONTRACT 32 H1) and pass their times on, which the
 * callers then check with the person's shift (leaveHoursWrite.js checkLeaveHours).
 * @param {{ fromDate: string, toDate?: string | null, part?: string | null,
 *   fromTime?: string | null, toTime?: string | null, today: string }} input today = the
 *   company's today 'YYYY-MM-DD'
 * @returns {{ fromDate: string, toDate: string, part: 'full' | 'first_half' | 'second_half' |
 *   'hours', fromTime: string | null, toTime: string | null }} times null unless hours
 * @throws VALIDATION_FAILED on fromDate, toDate or part
 */
export function checkAskDays({ fromDate, toDate, part, fromTime, toTime, today }) {
  if (!validDate(fromDate)) throw fieldError('fromDate', 'Pick the first day.');
  const last = toDate || fromDate;
  if (!validDate(last)) throw fieldError('toDate', 'Pick the last day.');
  if (last < fromDate) throw fieldError('toDate', "The last day can't be before the first day.");
  if (fromDate < today) throw fieldError('fromDate', 'Pick today or a later day.');
  if (dayjs(fromDate).diff(dayjs(today), 'day') > ASK_AHEAD_DAYS) {
    throw fieldError('fromDate', 'Pick a day within the next year.');
  }
  if (dayjs(last).diff(dayjs(fromDate), 'day') + 1 > ASK_MAX_DAYS) {
    throw fieldError('toDate', 'Ask for up to a year at a time.');
  }
  const kind = part ?? 'full';
  if (!LEAVE_PARTS.includes(kind)) throw fieldError('part', PART_MESSAGE);
  const hours = kind === 'hours';
  if (hours && last !== fromDate) throw fieldError('part', HOURS_ONE_DAY);
  if (kind !== 'full' && last !== fromDate) {
    throw fieldError('part', 'Half days are for one day. Pick the same first and last day.');
  }
  const times = { fromTime: (hours && fromTime) || null, toTime: (hours && toTime) || null };
  return { fromDate, toDate: last, part: kind, ...times };
}

/**
 * The type and the reason of a request (L3): the type from the list, the reason trimmed (blank is
 * null) and at most 500 characters. `field` names the reason's field ('note' for Sick today).
 * @param {{ leaveType?: string, reason?: string | null, field?: 'reason' | 'note' }} input
 * @returns {{ leaveType: 'casual' | 'sick' | 'other', reason: string | null }}
 * @throws VALIDATION_FAILED on leaveType or the reason's field
 */
export function checkAskDetails({ leaveType, reason, field = 'reason' }) {
  if (!LEAVE_TYPES.includes(leaveType)) {
    throw fieldError('leaveType', 'Pick casual, sick or other.');
  }
  const text = reason === null || reason === undefined ? '' : String(reason).trim();
  if (text.length > ASK_REASON_MAX) {
    throw fieldError(field, `Keep the ${field} to ${ASK_REASON_MAX} characters or fewer.`);
  }
  return { leaveType, reason: text || null };
}

/**
 * HR's decline reply (L9): trimmed, blank is null, at most 300 characters.
 * @param {string | null | undefined} reply
 * @returns {string | null}
 * @throws VALIDATION_FAILED on reply
 */
export function checkReply(reply) {
  const text = reply === null || reply === undefined ? '' : String(reply).trim();
  if (text.length > REPLY_MAX) {
    throw fieldError('reply', `Keep the reply to ${REPLY_MAX} characters or fewer.`);
  }
  return text || null;
}

/**
 * True when the person may ask for leave (L1, Words "Leave request"): active, tracks attendance
 * and has attendance.self by role (so never a PM).
 * @param {{ role?: string, status?: string, tracksAttendance?: boolean | number } | null} user
 */
export function canAsk(user) {
  if (!user || (user.status ?? 'active') !== 'active') return false;
  return Boolean(user.tracksAttendance) && can(user, 'attendance.self');
}

/**
 * Who decides on the person's requests, in Today's words (Words, Approver words): 'other-admin'
 * for an Admin's own request, 'hr' when every approver is an HR person, else 'admin' (an HR
 * person's request, or an employee's when the company has no HR person); null when nobody can.
 * @param {{ role?: string }} user the person who asks
 * @param {Array<{ role?: string }>} approvers pickWfhApprovers(pools, user)
 * @returns {'hr' | 'admin' | 'other-admin' | null}
 */
export function approverOf(user, approvers) {
  if (!approvers || approvers.length === 0) return null;
  if (user?.role === 'admin') return 'other-admin';
  return approvers.every((person) => person.role === 'hr') ? 'hr' : 'admin';
}

/**
 * The approvers' notice (leave_request.created, L6): the person's name and the dates only.
 * @param {{ user: { name: string }, days: { fromDate: string, toDate: string, part: string },
 *   today?: string }} input today = the company's date (days in another year gain their year)
 * @returns {{ title: string, body: null }}
 */
export function askNotice({ user, days, today }) {
  return { title: `${user.name} asked for leave on ${leaveDaysText(days, today)}`, body: null };
}

/**
 * How HR's entry differs from the request (H29): 'same', 'hours' or 'days'. My leave's Asked line
 * says the same (CONTRACT 33, Q7).
 * @param {{ fromDate: string, toDate: string, part: string, fromTime?: string | null,
 *   toTime?: string | null }} request
 * @param {{ fromDate: string, toDate: string, part: string, fromTime?: string | null,
 *   toTime?: string | null }} entry
 * @returns {'same' | 'hours' | 'days'}
 */
export function differenceOf(request, entry) {
  if (request.fromDate !== entry.fromDate || request.toDate !== entry.toDate) return 'days';
  const time = (value) => (value ? String(value).slice(0, 5) : null);
  if (request.part === entry.part) {
    const sameTimes =
      time(request.fromTime) === time(entry.fromTime) &&
      time(request.toTime) === time(entry.toTime);
    return request.part !== 'hours' || sameTimes ? 'same' : 'hours';
  }
  return request.part === 'hours' || entry.part === 'hours' ? 'hours' : 'days';
}

/**
 * The person's notice when HR approves (leave_request.approved, L11): the entry's days, and its
 * type and pay (never HR's note); it says so when HR changed the days or the part, and, on the
 * same dates, when only the times differ or the part changed to or from Hours (CONTRACT 32 H29).
 * @param {{ request: { fromDate: string, toDate: string, part: string, fromTime?: string | null,
 *   toTime?: string | null }, entry: { fromDate: string, toDate: string, part: string,
 *   fromTime?: string | null, toTime?: string | null, leaveType: string, paid: boolean },
 *   today?: string }} input today = the company's date (as askNotice)
 * @returns {{ title: string, body: string }}
 */
export function approvedNotice({ request, entry, today }) {
  const kind = leaveKindText(entry);
  const differs = differenceOf(request, entry);
  const BODIES = {
    same: kind,
    hours: `${kind} The hours differ from your request.`,
    days: `${kind} The days differ from your request.`,
  };
  return { title: `Leave approved for ${leaveDaysText(entry, today)}`, body: BODIES[differs] };
}

/**
 * The person's notice when HR declines (leave_request.declined, L11): the asked days, HR's reply.
 * @param {{ request: { fromDate: string, toDate: string, part: string,
 *   reply?: string | null }, today?: string }} input today = the company's date (as askNotice)
 * @returns {{ title: string, body: string | null }}
 */
export function declinedNotice({ request, today }) {
  const title = `Leave declined for ${leaveDaysText(request, today)}`;
  return { title, body: request.reply ?? null };
}

/**
 * Where the approved and declined notices open (CONTRACT 33, Q43): My leave at that request.
 * @param {number} id the request's id
 * @returns {string} '/leave?request=<id>'
 */
export function leaveRequestLink(id) {
  return `/leave?request=${id}`;
}

/**
 * What the audit keeps of a request: its days, part and times (null unless hours, CONTRACT 32),
 * never the type, reason or reply.
 */
export function askSnapshot(row) {
  const hours = row.part === 'hours';
  const fromTime = hours ? (row.fromTime ?? null) : null;
  const toTime = hours ? (row.toTime ?? null) : null;
  return { fromDate: row.fromDate, toDate: row.toDate, part: row.part, fromTime, toTime };
}

/** True for the parts that make someone off this morning ('full', 'first_half'; Words). */
export function offThisMorning(part) {
  return part === 'full' || part === 'first_half';
}

/**
 * A request as the API shows it (LeaveRequest): the person's own view, or HR's with `withUser`
 * (the person who asked). Never the linked entry's pay or note.
 * @param {object} row leaveAskRepo.findRequest() and the lists
 * @param {{ withUser?: boolean }} [options]
 * @returns {{ id: number, fromDate: string, toDate: string, part: string,
 *   fromTime: string | null, toTime: string | null, leaveType: string, reason: string | null,
 *   status: string, createdAt: Date, decidedAt: Date | null,
 *   decidedBy: { id: number, name: string } | null, reply: string | null,
 *   entry: { id: number, fromDate: string, toDate: string, part: string,
 *   fromTime: string | null, toTime: string | null } | null,
 *   user?: { id, name, initials, designation, role, status, avatarUrl } }} part 'hours' with
 *   'HH:mm' times (CONTRACT 32), else null times
 */
export function toLeaveRequest(row, { withUser = false } = {}) {
  const request = {
    id: row.id,
    fromDate: row.fromDate,
    toDate: row.toDate,
    part: row.part,
    fromTime: row.fromTime ?? null,
    toTime: row.toTime ?? null,
    leaveType: row.leaveType,
    reason: row.reason ?? null,
    status: row.status,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt ?? null,
    decidedBy: row.decidedBy ? { id: row.decidedBy, name: row.deciderName ?? null } : null,
    reply: row.reply ?? null,
    entry: row.entryId
      ? {
          id: row.entryId,
          fromDate: row.entryFromDate,
          toDate: row.entryToDate,
          part: row.entryPart,
          fromTime: row.entryFromTime ?? null,
          toTime: row.entryToTime ?? null,
        }
      : null,
  };
  if (!withUser) return request;
  const user = {
    id: row.userId,
    name: row.userName,
    initials: initials(row.userName),
    designation: row.userDesignation ?? '',
    role: row.userRole,
    status: row.userStatus,
    avatarUrl: row.userAvatarUrl ?? null,
  };
  return { ...request, user };
}
