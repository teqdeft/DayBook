// HR and Admins decide on leave requests (CONTRACT 30, item 1, L7, L9, L11). Approve takes HR's
// days, part, type, pay and note (the Mark leave dialog, prefilled from the request) and creates
// the leave entry through Mark leave's own insert (leave.js insertLeaveIn: the same overlap check,
// day rules and leave.create audit), then marks the request approved and linked to the entry, in
// one transaction; the person gets one bell, never HR's note. Decline takes an optional reply the
// person sees. Never on one's own request; an Admin's only for an Admin; a request whose person
// can't ask now (left, stopped tracking, became a PM) looks missing. Leave by hours (CONTRACT 32
// H29): HR's times are checked against the person's shift and stored with the carrier half, the
// notice says when only the hours differ, and an approval never closes other requests (H14).
import { AppError } from '@/lib/errors';
import { can } from '@/lib/permissions';
import { nowDate } from '@/lib/time';
import { audit } from '@/modules/audit';
import { notifications } from '@/modules/notifications';
import { settings } from '@/modules/settings';
import { afterCalendarWrite } from './calendarEffects';
import { checkNoOverlap, checkWorkingDays, insertLeaveIn } from './leave';
import * as askRepo from './leaveAskRepo';
import {
  approvedNotice,
  askSnapshot,
  canAsk,
  checkReply,
  declinedNotice,
  leaveRequestLink,
  toLeaveRequest,
} from './leaveAskRules';
import { checkLeaveHours, shiftFor } from './leaveHoursWrite';
import { getLeaveEntry } from './leaveList';
import { checkLeaveDays, checkLeaveDetails, checkLeavePerson, leaveDaysText } from './leaveRules';
import { guard018Write } from './migration018';
import { guard022Write } from './migration022';
import * as repo from './repo';
import { nowToSecond, showsAttendanceOf, todayFor } from './rules';
import { formatDayRange } from './wording';

const REPEATABLE = { isolationLevel: 'repeatable read' };

function goneError() {
  return new AppError('NOT_FOUND', { message: 'That request no longer exists.' });
}

/** FORBIDDEN without attendance.correct (the routes check it too). */
function checkDecider(actor) {
  if (!can(actor, 'attendance.correct')) throw new AppError('FORBIDDEN');
}

/**
 * The request (read without a lock) once the actor may decide on it (L7 step 3): missing, an
 * Admin's for a non-Admin, or one whose person can't ask now looks missing; their own is
 * FORBIDDEN; a decided one REQUEST_ALREADY_HANDLED.
 */
async function decidable({ actor, id }) {
  const row = await guard022Write(() => askRepo.findRequest(id));
  const person = row && {
    id: row.userId,
    role: row.userRole,
    status: row.userStatus,
    tracksAttendance: row.userTracksAttendance,
  };
  if (!row || !showsAttendanceOf(actor, person) || !canAsk(person)) throw goneError();
  if (Number(row.userId) === Number(actor.id)) {
    throw new AppError('FORBIDDEN', { message: "You can't handle your own request." });
  }
  if (row.status !== 'waiting') throw new AppError('REQUEST_ALREADY_HANDLED');
  return row;
}

/** The request locked inside the transaction, still waiting. */
async function lockWaiting(id, trx) {
  const locked = await askRepo.lockRequest(id, trx);
  if (!locked) throw goneError();
  if (locked.status !== 'waiting') throw new AppError('REQUEST_ALREADY_HANDLED');
  return locked;
}

/** CONFLICT when another waiting request of the person shares HR's days (L7). */
async function checkOtherRequest({ id, person, days, today }, trx) {
  const where = { userId: person.id, ...days, excludeId: id };
  const other = await askRepo.findOverlappingWaiting(where, trx);
  if (!other) return;
  const first = other.fromDate > days.fromDate ? other.fromDate : days.fromDate;
  const firstName = String(person.name ?? '').split(' ')[0];
  const day = formatDayRange(first, first, today);
  const message = `${firstName} also asked for leave on ${day}. Decide that request first.`;
  throw new AppError('CONFLICT', { message, fields: { fromDate: message } });
}

/** Marks the request approved and linked, audited (days and part only), and tells the person. */
async function markApproved({ actor, locked, entry, entryId, ip, today }, trx) {
  const at = nowDate();
  const changes = {
    status: 'approved',
    decidedBy: actor.id,
    decidedAt: at,
    leaveEntryId: entryId,
    updatedAt: at,
  };
  if ((await askRepo.updateRequestStatus(locked.id, changes, trx)) === 0) {
    throw new AppError('REQUEST_ALREADY_HANDLED');
  }
  await audit.log(
    {
      actorId: actor.id,
      action: 'leave_request.approve',
      entityType: 'leave_request',
      entityId: locked.id,
      before: { status: 'waiting' },
      after: { leaveEntryId: entryId, ...askSnapshot(entry) },
      ip,
    },
    trx,
  );
  const notice = approvedNotice({ request: locked, entry, today });
  const link = leaveRequestLink(locked.id);
  const userIds = [locked.userId];
  await notifications.notify({ userIds, type: 'leave_request.approved', ...notice, link }, trx);
}

/**
 * HR or an Admin approves a waiting request with their own days, part, times, type, pay and note
 * (POST /api/leave-requests/:id/approve). HR may pick past days (a sick day approved later).
 * @param {{ actor: object, id: number, fromDate: string, toDate?: string | null, part?: string,
 *   fromTime?: string | null, toTime?: string | null, paid?: boolean, leaveType?: string,
 *   note?: string | null, ip?: string | null }} input
 * @returns {Promise<{ request: object, entry: object }>} the LeaveRequest (with `user`) and the
 *   new LeaveEntry as the actor sees it
 * @throws FORBIDDEN (no attendance.correct, their own), NOT_FOUND, REQUEST_ALREADY_HANDLED,
 *   CONFLICT (their leave, another waiting request, not tracked), VALIDATION_FAILED,
 *   UPDATE_NEEDED
 */
export async function approveLeaveRequest({ actor, id, ip, ...values }) {
  checkDecider(actor);
  const checked = checkLeaveDays(values);
  const extra = checkLeaveDetails(values);
  const asked = await decidable({ actor, id });
  const person = await checkLeavePerson({ actor, userId: asked.userId });
  const current = await settings.getAll();
  const shift = shiftFor({ person, settings: current, self: false });
  const days = checkLeaveHours(checked, shift);
  await checkWorkingDays(person, days);
  const today = todayFor(current);
  const since = nowToSecond();
  const reason = `Leave approved: ${leaveDaysText(days, today, { plain: true })}`;
  const scopes = [
    { userIds: [person.id], from: days.fromDate, to: days.toDate, reason, actorId: actor.id },
  ];
  const entryId = await guard018Write('calendar', () =>
    guard022Write(() =>
      repo.transaction(async (trx) => {
        const locked = await lockWaiting(id, trx);
        await checkNoOverlap({ person, ...days, today }, trx);
        await checkOtherRequest({ id, person, days, today }, trx);
        const input = { actor, person, days, extra, scopes, ip, tell: false, today, shift };
        const newId = await insertLeaveIn(trx, input);
        const entry = { ...days, ...extra };
        await markApproved({ actor, locked, entry, entryId: newId, ip, today }, trx);
        return newId;
      }, REPEATABLE),
    ),
  );
  await afterCalendarWrite({ scopes, since });
  const [row, entry] = await Promise.all([
    askRepo.findRequest(id),
    getLeaveEntry(entryId, { viewer: actor }),
  ]);
  return { request: toLeaveRequest(row, { withUser: true }), entry };
}

/**
 * HR or an Admin declines a waiting request, with an optional reply the person sees
 * (POST /api/leave-requests/:id/decline). The audit keeps the days, never the reply.
 * @param {{ actor: object, id: number, reply?: string | null, ip?: string | null }} input
 * @returns {Promise<object>} the LeaveRequest (with `user`)
 * @throws FORBIDDEN, NOT_FOUND, REQUEST_ALREADY_HANDLED, VALIDATION_FAILED (reply), UPDATE_NEEDED
 */
export async function declineLeaveRequest({ actor, id, reply, ip }) {
  checkDecider(actor);
  const text = checkReply(reply);
  await decidable({ actor, id });
  const today = todayFor(await settings.getAll());
  await guard022Write(() =>
    repo.transaction(async (trx) => {
      const locked = await lockWaiting(id, trx);
      const at = nowDate();
      const changes = {
        status: 'declined',
        decidedBy: actor.id,
        decidedAt: at,
        reply: text,
        updatedAt: at,
      };
      if ((await askRepo.updateRequestStatus(id, changes, trx)) === 0) {
        throw new AppError('REQUEST_ALREADY_HANDLED');
      }
      await audit.log(
        {
          actorId: actor.id,
          action: 'leave_request.decline',
          entityType: 'leave_request',
          entityId: id,
          before: { status: 'waiting' },
          after: askSnapshot(locked),
          ip,
        },
        trx,
      );
      const notice = declinedNotice({ request: { ...locked, reply: text }, today });
      const userIds = [locked.userId];
      await notifications.notify(
        { userIds, type: 'leave_request.declined', ...notice, link: leaveRequestLink(id) },
        trx,
      );
    }),
  );
  return toLeaveRequest(await askRepo.findRequest(id), { withUser: true });
}
