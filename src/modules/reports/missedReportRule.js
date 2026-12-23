// The missed report rule (CONTRACT 30, item 5), pure: whether a person's report for yesterday is
// still missing while it can be sent, and the words the Today strip, the bell and the Slack DM
// use. Only yesterday can still be open: a report locks at most one calendar day after its date
// (locksAtFor), so an earlier day has always locked before today starts. Everything is company
// time; the callers read the rows (missedReport.js) and pass them in.
import { can } from '@/lib/permissions';
import { addDays, dayjs, formatDayShort, formatTimeAmPm, locksAtFor, workDate } from '@/lib/time';
import { isEditable } from './view';

/** The morning nudge's notification type (CONTRACT 26 row 52; important, like report.reminder). */
export const MISSED_REPORT_TYPE = 'report.missing_yesterday';

/**
 * True when a leave part keeps the person off this morning (CONTRACT 30 Words, Off this morning):
 * a full day or the first half. A second half isn't: the person works the morning.
 * @param {string | null | undefined} part 'full' | 'first_half' | 'second_half'
 * @returns {boolean}
 */
export function offThisMorning(part) {
  return part === 'full' || part === 'first_half';
}

/** True when yesterday was a working day for the person: not a day off, employed, no full leave. */
function workedYesterday(day, yesterday) {
  if (!day || (day.date && day.date !== yesterday)) return false;
  return Boolean(day.isWorkingDay && day.employed) && day.leave?.part !== 'full';
}

/**
 * Yesterday's report of one person when it is still missing and can still be sent (Rules 1 to
 * 7): an active, tracked person with report.self; yesterday a working day for them (a half day
 * counts); checked in yesterday; the report not submitted (no row, or a draft); `now` before the
 * setting's lock for yesterday and, with a row, the row still editable (before its locks_at, or
 * before unlocked_until after an approved edit).
 * @param {{ person: { status?: string, role: string, tracksAttendance?: boolean | number },
 *   today: string, now: import('dayjs').Dayjs | Date, settings: { reportLock: string,
 *   timezone: string }, day: PersonDay | null, checkedIn: boolean,
 *   report: { status: string, locksAt: Date, unlockedUntil?: Date | null } | null }} input
 *   day = the person's PersonDay for yesterday; report = yesterday's daily_reports row or null
 * @returns {{ date: string, locksAt: Date } | null} locksAt = the row's locks_at while `now` is
 *   before it, else its unlocked_until; without a row, the setting's lock
 */
export function missedReportOf({ person, today, now, settings, day, checkedIn, report }) {
  if (person?.status !== 'active' || !person.tracksAttendance || !can(person, 'report.self')) {
    return null;
  }
  const yesterday = addDays(today, -1);
  if (!workedYesterday(day, yesterday) || !checkedIn) return null;
  if (report?.status === 'submitted') return null;
  const at = dayjs(now);
  const settingLock = locksAtFor(yesterday, settings.reportLock, settings.timezone);
  if (!at.isBefore(dayjs(settingLock))) return null;
  if (!report) return { date: yesterday, locksAt: settingLock };
  if (!isEditable(report, at)) return null;
  const stored = at.isBefore(dayjs(report.locksAt)) ? report.locksAt : report.unlockedUntil;
  return { date: yesterday, locksAt: new Date(stored) };
}

/**
 * "Tue, 9 Dec", with the year when it isn't the company's current year ("Thu, 31 Dec 2026" on
 * 1 Jan 2027, the CONTRACT 29 rule).
 * @param {string} date 'YYYY-MM-DD'
 * @param {string} [today] 'YYYY-MM-DD'; without it, no year
 */
export function missedDayWords(date, today) {
  const words = formatDayShort(date);
  const year = String(date).slice(0, 4);
  return !today || year === String(today).slice(0, 4) ? words : `${words} ${year}`;
}

/**
 * The strip's and the bell's words: "Your report for Tue, 9 Dec isn't in. It locks at 12:00
 * PM.", with " on Thu, 11 Dec" when the lock's company date isn't today (an approved edit).
 * @param {{ date: string, locksAt: Date, today: string, tz: string }} input
 * @returns {string}
 */
export function missedReportText({ date, locksAt, today, tz }) {
  const lockDay = workDate(tz, locksAt);
  const on = lockDay === today ? '' : ` on ${missedDayWords(lockDay, today)}`;
  const time = formatTimeAmPm(locksAt, tz);
  return `Your report for ${missedDayWords(date, today)} isn't in. It locks at ${time}${on}.`;
}

/**
 * The report page for that day (the page opens a draft while the day is open).
 * @param {string} date 'YYYY-MM-DD'
 */
export function missedReportHref(date) {
  return `/report?date=${date}`;
}

/**
 * The Slack DM: the date and a link only, never the lock time (a DM may be sent up to 24 hours
 * late) and never report content.
 * @param {{ date: string, origin: string, today?: string }} input origin = env.appOrigin; today
 *   adds the year to a date outside the current year
 * @returns {string}
 */
export function missedReportDmText({ date, origin, today }) {
  const link = `<${origin}${missedReportHref(date)}|Write it now>`;
  return `Your report for ${missedDayWords(date, today)} isn't in yet. ${link}`;
}
