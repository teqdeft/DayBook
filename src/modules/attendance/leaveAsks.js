// A person asks for leave (CONTRACT 30, item 1, L1 to L6, L9): a request for days of their own
// choosing, Sick today (today, full day, sick, the server's date), and cancelling a request while
// it waits. The overlap checks lock the gaps a second request would use (REPEATABLE READ, the
// Mark leave and WFH pattern), so two quick taps make one row. The approvers get one bell with the
// person's name and the dates only; nothing goes to Slack. Before migration 022 every write
// answers UPDATE_NEEDED (guard022Write, inside the 018 guard). Leave by hours (CONTRACT 32 H28):
// the times are checked against the person's own shift ("your shift", leaveHoursWrite.js) and the
// request stores its carrier half and both times (H9); an hours request before 023 answers
// UPDATE_NEEDED too.
import { AppError } from '@/lib/errors';
import { nowDate } from '@/lib/time';
import { audit } from '@/modules/audit';
import { notifications } from '@/modules/notifications';
import { settings } from '@/modules/settings';
import { getDay } from './calendarReads';
import * as writeRepo from './calendarWriteRepo';
import { checkWorkingDays } from './leave';
import * as askRepo from './leaveAskRepo';
import {
  askNotice,
  askSnapshot,
  checkAskDays,
  checkAskDetails,
  toLeaveRequest,
} from './leaveAskRules';
import { askerOf } from './leaveAskReads';
import { checkLeaveHours, shiftFor, storedRow } from './leaveHoursWrite';
import { guard018Write } from './migration018';
import { guard022Write } from './migration022';
import { loadRecipientPools, pickWfhApprovers } from './recipients';
import * as repo from './repo';
import { todayFor } from './rules';
import { formatDayRange } from './wording';

const REPEATABLE = { isolationLevel: 'repeatable read' };

/** The people who decide (L1): CONFLICT when nobody else can (the only Admin). */
async function approversOf(person) {
  const approvers = pickWfhApprovers(await loadRecipientPools(), person);
  if (approvers.length === 0) {
    throw new AppError('CONFLICT', { message: 'No one else can approve your leave yet.' });
  }
  return approvers;
}

/** An overlap answer on First day, naming the first day both share (its year outside today's). */
function clashError(code, words, clash, { fromDate, today }) {
  const first = clash.fromDate > fromDate ? clash.fromDate : fromDate;
  const message = `${words} ${formatDayRange(first, first, today)}.`;
  return new AppError(code, { message, fields: { fromDate: message } });
}

/** The request in the person's own view, after a write. */
async function ownRequest(id) {
  return toLeaveRequest(await askRepo.findRequest(id));
}

/**
 * L4: in one REPEATABLE READ transaction, the person's leave and waiting requests over the days
 * (both locking, before the insert), the insert, the audit (days, part and times only) and the
 * bell to the approvers (L6). days = checked (part 'hours' with its times); the row stores the
 * carrier half (storedRow with `shift`, H9). today = the company's date (the words' year).
 */
async function sendRequest({ person, approvers, days, details, ip, today, shift }) {
  const at = nowDate();
  const { fromDate, toDate } = days;
  const stored = { fromDate, toDate, ...storedRow(days, shift) };
  const record = { userId: person.id, ...stored, ...details, status: 'waiting' };
  const id = await guard018Write('calendar', () =>
    guard022Write(() =>
      repo.transaction(async (trx) => {
        const where = { userId: person.id, fromDate, toDate };
        const leave = await writeRepo.findOverlappingLeave(where, trx, { forUpdate: true });
        const asked = { ...days, today };
        if (leave) throw clashError('CONFLICT', 'You already have leave on', leave, asked);
        const waiting = await askRepo.findOverlappingWaiting(where, trx);
        if (waiting) {
          throw clashError(
            'REQUEST_ALREADY_PENDING',
            'You already asked for leave on',
            waiting,
            asked,
          );
        }
        const newId = await askRepo.insertRequest({ ...record, createdAt: at, updatedAt: at }, trx);
        await audit.log(
          {
            actorId: person.id,
            action: 'leave_request.create',
            entityType: 'leave_request',
            entityId: newId,
            after: askSnapshot(days),
            ip,
          },
          trx,
        );
        const notice = askNotice({ user: person, days, today });
        const userIds = approvers.map((approver) => approver.id);
        const link = `/requests?type=leave#request-leave-${newId}`;
        await notifications.notify(
          { userIds, type: 'leave_request.created', ...notice, link },
          trx,
        );
        return newId;
      }, REPEATABLE),
    ),
  );
  return ownRequest(id);
}

/**
 * A person asks for leave (POST /api/leave-requests).
 * @param {{ user: object, fromDate: string, toDate?: string | null, part?: string,
 *   fromTime?: string | null, toTime?: string | null, leaveType: 'casual' | 'sick' | 'other',
 *   reason?: string | null, ip?: string | null }} input
 * @returns {Promise<object>} the LeaveRequest (own view)
 * @throws FORBIDDEN (can't ask), CONFLICT (no approver, overlaps their leave),
 *   VALIDATION_FAILED (L2, L3, H1 to H6, no working days), REQUEST_ALREADY_PENDING,
 *   UPDATE_NEEDED
 */
export async function requestLeave({ user, leaveType, reason, ip, ...asked }) {
  const person = await askerOf(user);
  const approvers = await approversOf(person);
  const current = await settings.getAll();
  const today = todayFor(current);
  const shift = shiftFor({ person, settings: current, self: true });
  const days = checkLeaveHours(checkAskDays({ ...asked, today }), shift);
  const details = checkAskDetails({ leaveType, reason });
  await checkWorkingDays(person, days);
  return sendRequest({ person, approvers, days, details, ip, today, shift });
}

/**
 * Sick today (L5, POST /api/leave-requests/sick-today): a request for the company's today, full
 * day, sick, with the note as its reason. The server picks the date, so a page left open over
 * midnight asks for the new day.
 * @param {{ user: object, note?: string | null, ip?: string | null }} input
 * @returns {Promise<object>} the LeaveRequest (own view)
 * @throws FORBIDDEN, CONFLICT (no approver; on leave today; checked in today; leave overlap),
 *   VALIDATION_FAILED ("Today isn't a working day for you.", the note), REQUEST_ALREADY_PENDING,
 *   UPDATE_NEEDED
 */
export async function sickToday({ user, note, ip }) {
  const person = await askerOf(user);
  const approvers = await approversOf(person);
  const details = checkAskDetails({ leaveType: 'sick', reason: note, field: 'note' });
  const current = await settings.getAll();
  const today = todayFor(current);
  const [day, row] = await Promise.all([
    getDay({ person, date: today }),
    repo.findByUserAndDate(person.id, today),
  ]);
  if (!(day.isWorkingDay && day.employed)) {
    throw new AppError('VALIDATION_FAILED', { message: "Today isn't a working day for you." });
  }
  if (day.leave) throw new AppError('CONFLICT', { message: "You're already on leave today." });
  if (row) {
    const message =
      "You've checked in today. To go home sick, ask for the second half or for hours.";
    throw new AppError('CONFLICT', { message });
  }
  const days = { fromDate: today, toDate: today, part: 'full', fromTime: null, toTime: null };
  const shift = shiftFor({ person, settings: current, self: true });
  return sendRequest({ person, approvers, days, details, ip, today, shift });
}

/**
 * The person cancels their own request while it waits (L9). Nobody is told; HR's card lists it
 * as cancelled. After a decision there is nothing to cancel: HR changes or removes leave.
 * @param {{ user: { id: number }, id: number, ip?: string | null }} input
 * @returns {Promise<object>} the LeaveRequest (own view), status 'cancelled'
 * @throws NOT_FOUND "That request no longer exists." (missing or someone else's),
 *   REQUEST_ALREADY_HANDLED, UPDATE_NEEDED
 */
export async function cancelLeaveRequest({ user, id, ip }) {
  await guard022Write(() =>
    repo.transaction(async (trx) => {
      const row = await askRepo.lockRequest(id, trx);
      if (!row || Number(row.userId) !== Number(user?.id)) {
        throw new AppError('NOT_FOUND', { message: 'That request no longer exists.' });
      }
      if (row.status !== 'waiting') throw new AppError('REQUEST_ALREADY_HANDLED');
      const at = nowDate();
      const changes = { status: 'cancelled', decidedBy: user.id, decidedAt: at, updatedAt: at };
      if ((await askRepo.updateRequestStatus(id, changes, trx)) === 0) {
        throw new AppError('REQUEST_ALREADY_HANDLED');
      }
      await audit.log(
        {
          actorId: user.id,
          action: 'leave_request.cancel',
          entityType: 'leave_request',
          entityId: id,
          before: { status: 'waiting' },
          after: askSnapshot(row),
          ip,
        },
        trx,
      );
    }),
  );
  return ownRequest(id);
}
