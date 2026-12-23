// Today's day words (CONTRACT 25, items 6 and 9), pure: the holiday or leave notice under the top
// bar, the This week bar labels and the "coming up" lines under the help links. The person sees
// their own leave type and pay and who marked it, never HR's note (getMyToday never has it).
// Leave by hours (CONTRACT 32): its times, and the middle's third line (H43).
import { formatClockShort, normalizeClock } from '@/lib/time';
import { MIDDLE_NOTE } from '@/app/(app)/attendance/leaveHoursForm';
import { LEAVE_TYPE_LABELS } from '@/modules/attendance/calendar';
import { clockText, hoursText } from '@/modules/attendance/leaveHours';
import { formatDayRange } from '@/modules/attendance/wording';

/**
 * The This week bar label for a past or current day without hours: "Holiday" on a holiday,
 * "Leave" on full-day leave, else null.
 * @param {PersonDay} day
 * @returns {'Holiday' | 'Leave' | null}
 */
export function weekDayLabel(day) {
  if (day?.holiday && day.weekday) return 'Holiday';
  if (day?.leave?.part === 'full') return 'Leave';
  return null;
}

/** "Casual leave, paid. Marked by Neha Kapoor." (the type and pay are the person's own). */
function leaveLine(leave, markedBy) {
  if (!leave?.leaveType) return null;
  const type = LEAVE_TYPE_LABELS[leave.leaveType] ?? LEAVE_TYPE_LABELS.other;
  const pay = leave.paid === false ? 'unpaid' : 'paid';
  const who = markedBy ? ` Marked by ${markedBy}.` : '';
  return `${type} leave, ${pay}.${who}`;
}

/**
 * Hours today (CONTRACT 32): "You're on leave today until 11:30 AM." when they start the shift,
 * else "You're on leave today from 2:00 PM to 4:00 PM."; hours in the middle of the shift (not
 * at either end) add the third line (H43).
 */
function hoursNotice(day, more) {
  const { fromTime, toTime } = day.leave;
  const at = (a, b) => Boolean(a && b) && normalizeClock(a) === normalizeClock(b);
  const starts = at(fromTime, day.shiftStart);
  const middle = !starts && !at(toTime, day.shiftEnd);
  const text = starts
    ? `You're on leave today until ${clockText(toTime)}.`
    : `You're on leave today from ${hoursText({ fromTime, toTime })}.`;
  return { text, more, note: middle ? MIDDLE_NOTE : null };
}

/**
 * Today's notice (TodayDayNotice), or null on an ordinary day:
 * - a holiday: "Today is a holiday: Guru Nanak Jayanti. Check in only if you're working.";
 * - full-day leave: "You're on leave today. Check in only if you're working.";
 * - first half: "You're on leave for the first half of today, until 2:00.";
 * - second half: "You're on leave for the second half of today, from 2:00.";
 * - hours: as hoursNotice;
 * leave with a muted second line "Casual leave, paid. Marked by Neha Kapoor.", and `note` the
 * third (hours in the middle of the shift), else null.
 * @param {PersonDay | null} day getMyToday().day (with the person's own leave type and pay)
 * @param {{ todayLeave?: { markedBy?: { name: string | null } } | null } | null} upcoming
 * @returns {{ text: string, more: string | null, note: string | null } | null}
 */
export function dayNotice(day, upcoming) {
  if (!day) return null;
  if (day.holiday && day.weekday) {
    return {
      text: `Today is a holiday: ${day.holiday.name}. Check in only if you're working.`,
      more: null,
      note: null,
    };
  }
  const leave = day.leave;
  if (!leave) return null;
  const more = leaveLine(leave, upcoming?.todayLeave?.markedBy?.name ?? null);
  if (leave.part === 'hours') return hoursNotice(day, more);
  const split = formatClockShort(day.split);
  if (leave.part === 'first_half') {
    return {
      text: `You're on leave for the first half of today, until ${split}.`,
      more,
      note: null,
    };
  }
  if (leave.part === 'second_half') {
    return {
      text: `You're on leave for the second half of today, from ${split}.`,
      more,
      note: null,
    };
  }
  return { text: "You're on leave today. Check in only if you're working.", more, note: null };
}

/**
 * The muted lines under the help links: "Next holiday: Guru Nanak Jayanti, Tue, 24 Nov." (one
 * within 14 days) and "Leave coming up: Mon, 23 – Wed, 25 Nov." (the next own leave starting
 * tomorrow to 14 days ahead; ", first half" for a half day, ", 9:30 AM to 11:30 AM" for hours).
 * Each day gains its year when it isn't today's ("Next holiday: New Year, Fri, 1 Jan 2027.").
 * @param {{ upcoming: { leave: object | null, holiday: { date: string, name: string } | null },
 *   today?: string }} input today = the company's date (getMyToday's)
 * @returns {string[]}
 */
export function comingUpLines({ upcoming, today }) {
  const lines = [];
  if (upcoming?.holiday) {
    const { date, name } = upcoming.holiday;
    lines.push(`Next holiday: ${name}, ${formatDayRange(date, date, today)}.`);
  }
  const leave = upcoming?.leave;
  if (leave) {
    let part = leave.part === 'full' ? '' : `, ${leave.partLabel.toLowerCase()}`;
    if (leave.part === 'hours') part = `, ${hoursText(leave)}`;
    const days = formatDayRange(leave.fromDate, leave.toDate, today);
    lines.push(`Leave coming up: ${days}${part}.`);
  }
  return lines;
}
