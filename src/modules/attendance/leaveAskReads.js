// The reads of leave requests (CONTRACT 30, item 1): the person's own preview of the days (L10)
// and their requests for Today, HR's card and the badge count, who decides (Today's words), and
// the waiting requests of a date that keep the morning jobs and the check-in reminder quiet (L12).
// Before migration 022 the reads answer null, 0 or empty (guard022Read), and the preview answers
// UPDATE_NEEDED like every leave request route. Leave by hours (CONTRACT 32): requests read as
// part 'hours' with their times (leaveAskRepo.js), the preview carries the shift and the hours,
// and a waiting hours request keeps the check-in reminder quiet only inside its hours (H24).
import { AppError } from '@/lib/errors';
import { can } from '@/lib/permissions';
import { addDays, clockToMinutes } from '@/lib/time';
import { settings } from '@/modules/settings';
import { users } from '@/modules/users';
import * as askRepo from './leaveAskRepo';
import {
  HANDLED_DAYS,
  MINE_DECIDED_DAYS,
  approverOf,
  canAsk,
  checkAskDays,
  offThisMorning,
  toLeaveRequest,
} from './leaveAskRules';
import { previewDays } from './leavePreview';
import { guard022Read, guard022Write } from './migration022';
import { loadRecipientPools, pickWfhApprovers } from './recipients';
import { clockOn, hidesAdmins, todayFor } from './rules';

/** Today shows at most this many of the person's requests. */
const MINE_LIMIT = 10;
/** HR's card shows at most this many. */
const HR_LIMIT = 30;

/**
 * The person who asks, read again (their role and tracking as they are now), once they may ask
 * (L1): FORBIDDEN otherwise.
 * @param {{ id: number } | null} user the signed-in person
 * @returns {Promise<object>} the PublicUser
 * @throws FORBIDDEN "Only people who check in can ask for this."
 */
export async function askerOf(user) {
  const person = user?.id ? await users.findById(user.id) : null;
  if (!canAsk(person)) {
    throw new AppError('FORBIDDEN', { message: 'Only people who check in can ask for this.' });
  }
  return person;
}

/**
 * The person's own preview of the days they ask for (L10, GET /api/leave-requests/preview): every
 * shape check of L2 first (so a long or past range never reaches the calendar), then the working
 * days, the days not counted, whether they checked in today, and the first clash with their leave
 * or a waiting request of theirs; their shift and the hours (CONTRACT 32, as previewDays, "your
 * shift"). It never writes and never locks.
 * @param {{ user: object, fromDate: string, toDate?: string | null, part?: string,
 *   fromTime?: string | null, toTime?: string | null }} input
 * @returns {Promise<{ workingDays: number, split: string, offDays: Array<{ date: string,
 *   why: 'holiday' | 'not_working', name: string | null }>, checkedInToday: boolean,
 *   overlap: { kind: 'leave' | 'request', firstDay: string } | null,
 *   shift: { start: string, end: string, own: boolean }, hours: object | null }>}
 * @throws FORBIDDEN (can't ask), VALIDATION_FAILED (fromDate, toDate, part, fromTime, toTime),
 *   UPDATE_NEEDED
 */
export async function previewMyLeave({ user, fromDate, toDate, part, fromTime, toTime }) {
  const person = await askerOf(user);
  const today = todayFor(await settings.getAll());
  const days = checkAskDays({ fromDate, toDate, part, fromTime, toTime, today });
  const [found, waiting] = await Promise.all([
    previewDays({ person, ...days, self: true }),
    guard022Write(() =>
      askRepo.findOverlappingWaiting({ userId: person.id, ...days }, undefined, { lock: false }),
    ),
  ]);
  const firstOf = (clash) => (clash.fromDate > days.fromDate ? clash.fromDate : days.fromDate);
  let overlap = null;
  if (found.overlap) overlap = { kind: 'leave', firstDay: found.overlap.firstDay };
  else if (waiting) overlap = { kind: 'request', firstDay: firstOf(waiting) };
  const coversToday = days.fromDate <= today && today <= days.toDate;
  return {
    workingDays: found.workingDays,
    split: found.split,
    offDays: found.offDays.map(({ date, why, name }) => ({ date, why, name: name ?? null })),
    checkedInToday: coversToday && found.checkIns.includes(today),
    overlap,
    shift: found.shift,
    hours: found.hours,
  };
}

/**
 * The person's requests for Today (L13): every waiting one, then approved ones whose entry still
 * exists and declined ones decided on one of the last 3 company days (today and the two before),
 * at most 10; never cancelled ones. Someone who can't ask gets none.
 * @param {{ user: object, today?: string }} input today = the company's today
 * @returns {Promise<object[] | null>} LeaveRequest[] (own view); null before migration 022
 */
export async function listMyLeaveRequests({ user, today }) {
  if (!canAsk(user)) return [];
  const current = await settings.getAll();
  const day = today ?? todayFor(current);
  const decidedSince = clockOn(addDays(day, 1 - MINE_DECIDED_DAYS), '00:00', current);
  const rows = await guard022Read(
    () => askRepo.listForPerson({ userId: user.id, decidedSince, limit: MINE_LIMIT }),
    null,
  );
  return rows && rows.map((row) => toLeaveRequest(row));
}

/**
 * HR's Leave requests card (GET /api/leave-requests): waiting requests of people who can ask now,
 * then those handled since `handledSince`; an Admin's only for an Admin. The viewer's own waiting
 * request is listed (the card shows it without buttons) but never counted in `waiting`.
 * @param {{ viewer: object, handledSince?: string, limit?: number }} input handledSince
 *   'YYYY-MM-DD', by default the company's today − 7 (from its midnight)
 * @returns {Promise<{ items: object[], total: number, waiting: number } | null>} items as
 *   LeaveRequest with `user`; total = every matching request; null before migration 022
 */
export async function listLeaveRequests({ viewer, handledSince, limit = HR_LIMIT }) {
  if (!can(viewer, 'attendance.correct')) return { items: [], total: 0, waiting: 0 };
  const current = await settings.getAll();
  const since = handledSince ?? addDays(todayFor(current), -HANDLED_DAYS);
  const where = {
    hideAdmins: hidesAdmins(viewer),
    handledSince: clockOn(since, '00:00', current),
    limit: Math.min(Math.max(Number(limit) || HR_LIMIT, 1), HR_LIMIT),
    viewerId: viewer.id,
  };
  const list = await guard022Read(() => askRepo.listForHr(where), null);
  if (!list) return null;
  return { ...list, items: list.items.map((row) => toLeaveRequest(row, { withUser: true })) };
}

/**
 * Waiting requests the viewer may decide on (the Attendance badge, beside the corrections and
 * WFH requests): never their own, an Admin's only for an Admin, only of people who can ask now,
 * past ones too (a sick day can be approved after it).
 * @param {{ viewer: object }} input
 * @returns {Promise<number>} 0 without attendance.correct and before migration 022
 */
export async function countWaitingLeave({ viewer }) {
  if (!can(viewer, 'attendance.correct')) return 0;
  const where = { exceptUserId: viewer.id, hideAdmins: hidesAdmins(viewer) };
  return guard022Read(() => askRepo.countWaiting(where), 0);
}

/**
 * Who decides on the person's requests, in Today's words (L13): two small reads of the HR people
 * and Admins (the pools the WFH bell uses).
 * @param {{ id: number, role?: string }} user
 * @returns {Promise<'hr' | 'admin' | 'other-admin' | null>} null when nobody can
 */
export async function leaveApproverOf(user) {
  return approverOf(user, pickWfhApprovers(await loadRecipientPools(), user));
}

/**
 * Waiting requests covering a date, of people who can ask now (one query): the morning jobs read
 * them only to stay quiet for people off this morning (hours never are, H24).
 * @param {{ date: string }} input 'YYYY-MM-DD'
 * @returns {Promise<Array<{ userId: number, part: string, fromTime: string | null,
 *   toTime: string | null }>>} part 'hours' with 'HH:mm' times; [] before migration 022
 */
export async function listWaitingLeave({ date }) {
  const rows = await guard022Read(() => askRepo.listWaitingOn(date), []);
  return rows.map(({ userId, part, fromTime = null, toTime = null }) => ({
    userId: Number(userId),
    part,
    fromTime,
    toTime,
  }));
}

/** True while a waiting request keeps the check-in reminder quiet at `at` (L12, H24). */
function quietAt(row, at) {
  if (offThisMorning(row.part)) return true;
  if (row.part !== 'hours' || typeof at !== 'number' || !row.fromTime || !row.toTime) return false;
  return clockToMinutes(row.fromTime) <= at && at < clockToMinutes(row.toTime);
}

/**
 * The people the automatic check-in reminder skips on a date (L12): a waiting full-day or
 * first-half request covers it, a waiting hours request whose hours hold `at` (CONTRACT 32 H24),
 * or a pending work-from-home request does. Ids only.
 * @param {string} date 'YYYY-MM-DD'
 * @param {{ at?: number }} [options] at = minutes after the company's midnight; without it hours
 *   requests never count, so other callers keep 1.15's answer
 * @returns {Promise<Set<number>>}
 */
export async function waitingAskUserIds(date, { at } = {}) {
  const [waiting, wfh] = await Promise.all([
    listWaitingLeave({ date }),
    askRepo.pendingWfhUserIdsOn(date),
  ]);
  const off = waiting.filter((row) => quietAt(row, at)).map((row) => row.userId);
  return new Set([...off, ...wfh]);
}
