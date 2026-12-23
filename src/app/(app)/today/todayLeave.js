// Server only (called from todayData.js): Today's leave requests (CONTRACT 30, L13): the "Taking
// leave?" line with the person's requests, Sick today and the asked-today line on the check-in
// card. One indexed read of the person's requests and the approver pools; Sick today and the
// lines use what Today already loads (getMyToday). Nothing shows (null) for people who don't
// check in, the only Admin (nobody else can approve) and before migration 022.
import { can } from '@/lib/permissions';
import { addDays, formatClockShort, normalizeClock } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { settings } from '@/modules/settings';
import { leaveAskLines } from './leaveAskOptions';
import { nextWorkingDay } from './wfhOptions';

// nextWorkingDay looks this far ahead (as todayWfh.js).
const LOOK_AHEAD_DAYS = 14;

/**
 * What Today shows about leave requests (CONTRACT 30, L13). page.js passes the whole answer to
 * `CheckInCard` as `leaveAsk` and spreads it into `<LeaveLinks {...leaveAsk} />`.
 * @typedef {{ today: string, approver: 'hr' | 'admin' | 'other-admin', nextDay: string,
 *   lines: Array<{ id: number, status: 'waiting' | 'approved' | 'declined', days: string,
 *     text: string, cancelLabel: string | null }>,
 *   sickToday: boolean, askedToday: 'full' | 'first_half' | 'second_half' | 'hours' | null,
 *   askedHours: { fromTime: string, toTime: string, startsShift: boolean } | null,
 *   split: string }} LeaveAsk askedHours = a waiting hours request of today (CONTRACT 32)
 */

/**
 * The next working day after today, where the Ask dialog opens. getMyToday already knows the
 * next holiday; the days ahead are read only when that holiday comes before the day found (a run
 * of holidays, rare), so most loads add no query.
 */
async function nextDayAfter(today, workingDays, holiday) {
  const day = nextWorkingDay(today, workingDays, holiday ? new Set([holiday.date]) : new Set());
  if (!holiday || holiday.date > day) return day;
  try {
    const list = await attendance.listHolidaysBetween(
      addDays(today, 1),
      addDays(today, LOOK_AHEAD_DAYS),
    );
    return nextWorkingDay(today, workingDays, new Set(list.map((item) => item.date)));
  } catch {
    return day; // the next holiday alone still gives a day
  }
}

const coversToday = (request, today) => request.fromDate <= today && today <= request.toDate;

/** A waiting hours request's times and whether they start today's shift (CONTRACT 32), or null. */
function askedHoursOf(request, day) {
  if (request?.part !== 'hours' || !request.fromTime || !request.toTime) return null;
  const startsShift =
    Boolean(day.shiftStart) && normalizeClock(request.fromTime) === normalizeClock(day.shiftStart);
  return { fromTime: request.fromTime, toTime: request.toTime, startsShift };
}

/**
 * @param {{ user: object, today: string, mine: object }} input the session user, today's company
 *   date and attendance.getMyToday()
 * @returns {Promise<LeaveAsk | null>} null: nothing shows (the person doesn't check in, has no
 *   approver, or migration 022 is missing)
 */
export async function loadLeaveAsk({ user, today, mine }) {
  if (!user?.tracksAttendance || !can(user, 'attendance.self')) return null;
  const [approver, requests, current] = await Promise.all([
    attendance.leaveApproverOf(user),
    attendance.listMyLeaveRequests({ user, today }),
    settings.getAll(),
  ]);
  if (!approver || !requests) return null;
  const day = mine?.day ?? {};
  const row = mine?.row ?? null;
  const waitingToday = requests.find(
    (request) => request.status === 'waiting' && coversToday(request, today),
  );
  return {
    today,
    approver,
    nextDay: await nextDayAfter(today, current.workingDays ?? [], mine?.upcoming?.holiday),
    lines: leaveAskLines(requests, {
      today,
      tz: current.timezone,
      approver,
      upcomingLeave: mine?.upcoming?.leave ?? null,
    }),
    sickToday: Boolean(day.isWorkingDay && day.employed && !day.leave && !row && !waitingToday),
    askedToday: !row && waitingToday ? waitingToday.part : null,
    askedHours: row ? null : askedHoursOf(waitingToday, day),
    split: day.split ? formatClockShort(day.split) : '',
  };
}
