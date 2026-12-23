// Pure attendance rules shared by the service files: late minutes, present and worked time, and
// the "where" status a row shows. No database access here. lateMarkFor() and whereOf() live in
// calendar.js (client-safe, the person's day) and are re-exported here. dayTime() is a day's
// present, break and worked time without its leave hours (CONTRACT 32 H20): every reader of a
// day's time goes through it.
import { env } from '@/lib/env';
import {
  addDays,
  dayjs,
  isWorkingDay,
  lateMinutesFor,
  localToUtc,
  minutesBetween,
  now,
  workDate as localDate,
} from '@/lib/time';
import { lateMarkFor, lateMinutesForDay, whereOf } from './calendar';
import { leaveWindow } from './leaveHours';

export { lateMarkFor, whereOf };

/**
 * Late minutes for a check-in (guide 7.2.4): whole minutes after the late mark (lateMarkFor():
 * late_after, or the person's own shift start plus the company's grace); 0 on a day that is not a
 * working day. With `day` (the person's day, CONTRACT 25) the mark is `day.lateMark`: none on a
 * holiday or full-day leave, the split plus the grace on first-half leave.
 * @param {{ checkInAt: Date, workDate: string, shiftStart?: string | null,
 *   settings: { lateAfter: string, officeStart?: string, timezone: string,
 *   workingDays: number[] }, day?: PersonDay }} input
 * @returns {number}
 */
export function computeLateMinutes({ checkInAt, workDate, shiftStart, settings, day }) {
  if (day) return lateMinutesForDay({ checkInAt, day, settings });
  return lateMinutesFor({
    checkInAt,
    date: workDate,
    lateAfter: lateMarkFor({ shiftStart, settings }),
    tz: settings.timezone,
    workingDays: settings.workingDays,
  });
}

/**
 * True when the date is one of the company's working days: `day.isWorkingDay` with the person's
 * day (holidays count as not working, CONTRACT 25), else the weekday rule.
 * @param {string} date
 * @param {{ workingDays: number[] }} settings
 * @param {PersonDay} [day]
 */
export function workingDayFlag(date, settings, day) {
  if (day) return day.isWorkingDay;
  return isWorkingDay(date, settings.workingDays);
}

/**
 * The present window of a row: check-in to check-out, or to `at` (default now) for an open row,
 * never past the end of its work date. null when present time counts 0 (no check-in, or a row
 * marked missing: nobody knows when the person left).
 * @param {{ checkInAt: Date | string | null, checkOutAt?: Date | string | null,
 *   checkoutStatus?: string, workDate?: string } | null | undefined} row
 * @param {Date | string | import('dayjs').Dayjs} [at]
 * @param {string} [tz] company time zone (defaults to DEFAULT_TIMEZONE)
 * @returns {{ from: import('dayjs').Dayjs, to: import('dayjs').Dayjs } | null}
 */
export function presentWindow(row, at, tz = env.DEFAULT_TIMEZONE) {
  if (!row?.checkInAt) return null;
  const from = dayjs(row.checkInAt);
  if (row.checkOutAt) return { from, to: dayjs(row.checkOutAt) };
  if (row.checkoutStatus === 'missing') return null;
  let to = dayjs(at ?? now());
  if (row.workDate) {
    const dayEnd = localToUtc(addDays(row.workDate, 1), '00:00', tz);
    if (dayEnd.isBefore(to)) to = dayEnd;
  }
  return { from, to };
}

/**
 * Present time in whole minutes: check-out (or `at`, default now) minus check-in. A row that was
 * marked missing counts 0 (nobody knows when the person left). An open row from an earlier day
 * counts up to the end of its work date, never into the next day.
 * @param {{ checkInAt: Date | string | null, checkOutAt?: Date | string | null,
 *   checkoutStatus?: string, workDate?: string } | null | undefined} row
 * @param {Date | string | import('dayjs').Dayjs} [at]
 * @param {string} [tz] company time zone (defaults to DEFAULT_TIMEZONE)
 * @returns {number}
 */
export function presentMinutes(row, at, tz = env.DEFAULT_TIMEZONE) {
  const window = presentWindow(row, at, tz);
  return window ? minutesBetween(window.from, window.to) : 0;
}

/**
 * Break time inside the present window, in whole minutes (CONTRACT 15): each break
 * [startedAt, endedAt ?? at] clipped to the window of presentWindow(), overlapping breaks counted
 * once. A break before check-in or after check-out counts only the part inside; a missing
 * check-out counts 0.
 * @param {Array<{ startedAt: Date | string, endedAt?: Date | string | null }>} breaks
 * @param {object | null | undefined} row AttendanceRow
 * @param {Date | string | import('dayjs').Dayjs} [at] default now
 * @param {string} [tz] company time zone (defaults to DEFAULT_TIMEZONE)
 * @returns {number}
 */
export function breakMinutesWithin(breaks, row, at, tz = env.DEFAULT_TIMEZONE) {
  const window = presentWindow(row, at, tz);
  if (!window || !breaks?.length) return 0;
  return Math.floor(unionMs(breakSpans(breaks, window, at)) / 60000);
}

/** Each break as [from, to] ms clipped to the window (an open one runs to `at`), by start. */
function breakSpans(breaks, window, at) {
  const end = dayjs(at ?? now()).valueOf();
  return (breaks ?? [])
    .map((item) => [
      Math.max(dayjs(item.startedAt).valueOf(), window.from.valueOf()),
      Math.min(item.endedAt ? dayjs(item.endedAt).valueOf() : end, window.to.valueOf()),
    ])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
}

/** The ms that sorted spans cover, overlaps counted once. */
function unionMs(spans) {
  let total = 0;
  let reached = -Infinity;
  for (const [from, to] of spans) {
    const start = Math.max(from, reached);
    if (to > start) total += to - start;
    reached = Math.max(reached, to);
  }
  return total;
}

/** The ms of a span inside [from, to]. */
const overlapMs = ([from, to], span) =>
  Math.max(0, Math.min(to, span[1]) - Math.max(from, span[0]));

/**
 * The day's leave hours as [from, to] ms (CONTRACT 32 H20): the window of an hours leave clipped
 * to the shift (leaveWindow, H11) on the day's date, else null. Full days and halves give null:
 * their numbers stay 1.15's (H37).
 * @param {PersonDay | null | undefined} day
 * @param {string} tz
 * @returns {[number, number] | null}
 */
export function leaveHoursSpan(day, tz) {
  if (day?.leave?.part !== 'hours') return null;
  const { shiftStart, shiftEnd, split } = day;
  const window = leaveWindow({ leave: day.leave, shiftStart, shiftEnd, split });
  if (!window) return null;
  const at = (clock) => localToUtc(day.date, clock, tz).valueOf();
  return [at(window.from), at(window.to)];
}

/**
 * Present, break, worked and leave minutes of one row (CONTRACT 32 H20). Leave hours inside the
 * present window are neither present nor worked; breaks keep their own minutes.
 * `allowanceBreakMinutes` is the break minutes outside the day's leave window (`leaveWindow`), the
 * ones that use the break allowance (`breakTotalsIn`, `overAllowance`, the break fixes, HR's "over"
 * list). Only an hours leave changes the numbers; full days and halves keep today's (H37). Pure.
 * @param {{ row: object | null, breaks: object[], day: PersonDay, at: Date, tz: string }} input
 *   breaks as `breakMinutesWithin` takes them; at = now, for an open row or break
 * @returns {{ presentMinutes: number, breakMinutes: number, workedMinutes: number,
 *   leaveMinutes: number, allowanceBreakMinutes: number }} all 0 without a row; without leave
 *   they equal today's `presentMinutes`, `breakMinutesWithin` and `workedMinutes`; leaveMinutes =
 *   the leave minutes inside the present window
 */
export function dayTime({ row, breaks, day, at, tz = env.DEFAULT_TIMEZONE }) {
  const when = at ?? now();
  const present = presentWindow(row, when, tz);
  const leave = present ? leaveHoursSpan(day, tz) : null;
  const presentSpan = present ? [present.from.valueOf(), present.to.valueOf()] : null;
  const leaveMs = leave ? overlapMs(presentSpan, leave) : 0;
  const breakMinutes = breakMinutesWithin(breaks, row, when, tz);
  if (leaveMs === 0) {
    const presentMinutesNow = presentMinutes(row, when, tz);
    return {
      presentMinutes: presentMinutesNow,
      breakMinutes,
      workedMinutes: Math.max(0, presentMinutesNow - breakMinutes),
      leaveMinutes: 0,
      allowanceBreakMinutes: breakMinutes,
    };
  }
  const spans = breakSpans(breaks, present, when);
  const inLeave = spans.map((span) => clip(span, leave)).filter(([from, to]) => to > from);
  const outside = unionMs(spans) - unionMs(inLeave);
  const presentLeft = Math.floor(Math.max(0, presentSpan[1] - presentSpan[0] - leaveMs) / 60000);
  const allowanceBreakMinutes = Math.floor(outside / 60000);
  return {
    presentMinutes: presentLeft,
    breakMinutes,
    workedMinutes: Math.max(0, presentLeft - allowanceBreakMinutes),
    leaveMinutes: Math.floor(leaveMs / 60000),
    allowanceBreakMinutes,
  };
}

/** A span cut to [from, to] (empty when they don't meet). */
const clip = (span, [from, to]) => [Math.max(span[0], from), Math.min(span[1], to)];

/**
 * Worked time in whole minutes: present time minus breaks, never below 0 (CONTRACT 15).
 * @param {object | null | undefined} row AttendanceRow
 * @param {Array<{ startedAt: Date | string, endedAt?: Date | string | null }>} breaks
 * @param {Date | string | import('dayjs').Dayjs} [at] default now
 * @param {string} [tz] company time zone (defaults to DEFAULT_TIMEZONE)
 * @returns {number}
 */
export function workedMinutes(row, breaks, at, tz = env.DEFAULT_TIMEZONE) {
  const when = at ?? now();
  return Math.max(0, presentMinutes(row, when, tz) - breakMinutesWithin(breaks, row, when, tz));
}

/**
 * When a break still open from an earlier day ends: the row's check-out when it is after the
 * break's start, else the break's own start (it then counts 0).
 * @param {{ startedAt: Date | string }} item BreakRow
 * @param {{ checkOutAt?: Date | string | null } | null | undefined} row AttendanceRow
 * @returns {Date}
 */
export function forgottenBreakEnd(item, row) {
  const start = dayjs(item.startedAt);
  const out = row?.checkOutAt ? dayjs(row.checkOutAt) : null;
  return (out && out.isAfter(start) ? out : start).toDate();
}

/**
 * True when the row is checked in and not checked out. A closed row is 'checked_out', 'auto'
 * (auto check-out, CONTRACT 19), 'missing' or 'corrected'.
 * @param {{ checkOutAt?: Date | string | null, checkoutStatus?: string } | null | undefined} row
 */
export function isOpenRow(row) {
  return Boolean(row) && !row.checkOutAt && row.checkoutStatus === 'open';
}

/**
 * True when a viewer must not see Admins' attendance (company rule): everyone but an Admin. No
 * viewer is a system read (the worker, a person's own pages), which sees everyone.
 * @param {{ role?: string } | null | undefined} viewer the signed-in person
 */
export function hidesAdmins(viewer) {
  return Boolean(viewer) && viewer.role !== 'admin';
}

/**
 * True when a viewer may see this person's attendance: an Admin's is shown to Admins only.
 * @param {{ role?: string } | null | undefined} viewer see hidesAdmins()
 * @param {{ role?: string } | null | undefined} person
 */
export function showsAttendanceOf(viewer, person) {
  return !(hidesAdmins(viewer) && person?.role === 'admin');
}

/**
 * Now as a Date cut to the whole second: DATETIME columns keep no fractions (MySQL rounds,
 * MariaDB truncates), so a break and the timer it stops are saved at the same moment.
 */
export function nowToSecond() {
  return now().startOf('second').toDate();
}

/** Today's work date in the company time zone. */
export function todayFor(settings) {
  return localDate(settings.timezone);
}

/** A local clock time on a work date as a UTC Date. */
export function clockOn(date, clock, settings) {
  return localToUtc(date, clock, settings.timezone).toDate();
}
