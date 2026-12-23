// The hours parts of the person's day (CONTRACT 32 H16 to H19) and the leave amounts of one
// counted day (H27, H33), kept apart from calendar.js so it stays under 300 lines. Pure and
// client-safe: it imports only ./leaveHours.js and @/lib/time.
import { clockToMinutes } from '@/lib/time';
import { NO_LEAVE, leaveWindow } from './leaveHours';

const LAST_MINUTE = 23 * 60 + 59;
const ONE_DAY = Object.freeze({ days: 1, minutes: 0 });

/** 'HH:mm' of a clock plus the company's grace, never past 23:59. */
function markAfter(clock, grace) {
  const minutes = Math.min(clockToMinutes(clock) + grace, LAST_MINUTE);
  const pad = (value) => String(value).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** The 1.15 times of a day that is expected (no leave, or a half; calendar.js before 1.15). */
function plainTimes({ part, shift, split, grace, lateAfterShift }) {
  const expectedStart = part === 'first_half' ? split : shift.start;
  const expectedEnd = part === 'second_half' ? split : shift.end;
  const lateMark = part === 'first_half' ? markAfter(split, grace) : lateAfterShift;
  return { expectedStart, expectedEnd, dayEnd: expectedEnd, lateMark };
}

/**
 * The hours parts of a PersonDay (H16 to H19, through `leaveWindow`). For full days and halves it
 * returns today's values (`calendar.js:141-151`) and their leaveMinutes. Hours that start the
 * shift move the expected start to their end and the late mark to that end plus the grace (H17);
 * hours that end the shift (and don't start it) move the expected end and the day end to their
 * start (H19); hours wholly outside the shift change nothing (H11).
 * @param {{ leave: { part: string, fromTime: string | null, toTime: string | null } | null,
 *   shift: { start: string, end: string }, split: string, grace: number, expected: number,
 *   lateAfterShift: string | null }} input grace = lateAfter − officeStart in minutes;
 *   lateAfterShift = `lateMarkFor`'s answer for a normal day
 * @returns {{ leaveMinutes: number, expectedStart: string | null, expectedEnd: string | null,
 *   dayEnd: string, lateMark: string | null }}
 */
export function hoursDay({ leave, shift, split, grace, expected, lateAfterShift }) {
  const window = leaveWindow({ leave, shiftStart: shift.start, shiftEnd: shift.end, split });
  const leaveMinutes = window ? window.minutes : 0;
  if (!(expected > 0)) {
    return {
      leaveMinutes,
      expectedStart: null,
      expectedEnd: null,
      dayEnd: shift.end,
      lateMark: null,
    };
  }
  const times = plainTimes({ part: leave?.part, shift, split, grace, lateAfterShift });
  if (leave?.part !== 'hours' || !window) return { leaveMinutes, ...times };
  const startsShift = window.from === shift.start;
  if (startsShift) {
    times.expectedStart = window.to;
    times.lateMark = markAfter(window.to, grace);
  } else if (window.to === shift.end) {
    times.expectedEnd = window.from;
    times.dayEnd = window.from;
  }
  return { leaveMinutes, ...times };
}

/** The amount one day adds: a counted full day, else a half's or the hours' minutes. */
function amountOf(day, leave) {
  const part = day?.leave?.part;
  if (!part) return NO_LEAVE;
  if (part === 'full') return leave >= 1 ? ONE_DAY : NO_LEAVE;
  if (part !== 'hours' && !(leave > 0)) return NO_LEAVE;
  const minutes = day.leaveMinutes ?? 0;
  return minutes > 0 ? { days: 0, minutes } : NO_LEAVE;
}

/**
 * `dayCounts`' amounts for one day (H27, H33): a full leave day not overruled by a check-in is
 * { days: 1, minutes: 0 }; a half { 0, its minutes }; hours { 0, day.leaveMinutes }; else
 * NO_LEAVE. Paid or unpaid by `day.leave.paid` (no detail: paid). The amounts may be the frozen
 * NO_LEAVE: add them with addAmounts, never in place.
 * @param {{ day: PersonDay, leave: number }} input leave = the day's counted leave fraction
 * @returns {{ leaveAmount: object, leavePaidAmount: object, leaveUnpaidAmount: object }}
 */
export function leaveAmountOf({ day, leave }) {
  const amount = amountOf(day, leave);
  const paid = day?.leave?.paid !== false;
  return {
    leaveAmount: amount,
    leavePaidAmount: paid ? amount : NO_LEAVE,
    leaveUnpaidAmount: paid ? NO_LEAVE : amount,
  };
}
