// The morning nudge for yesterday's missing report (CONTRACT 30, item 5): Today's strip
// (missedReportFor) and the missing-report-nudge job's bell and Slack DM (sendMissedReportNudges).
// The rule itself is in missedReportRule.js. Both read only what the rule needs, in grouped or key
// reads: never a query per person, never report content.
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { can } from '@/lib/permissions';
import { addDays, dayjs, locksAtFor, now } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { notifications } from '@/modules/notifications';
import { settings } from '@/modules/settings';
import { slack } from '@/modules/slack';
import { users } from '@/modules/users';
import { listDayReports } from './missedRepo';
import {
  MISSED_REPORT_TYPE,
  missedDayWords,
  missedReportDmText,
  missedReportHref,
  missedReportOf,
  missedReportText,
  offThisMorning,
} from './missedReportRule';
import * as repo from './repo';

/** True for someone the rule can hold for: active, tracked, writes reports (never a PM). */
function writesReports(person) {
  return (
    person?.status === 'active' && Boolean(person.tracksAttendance) && can(person, 'report.self')
  );
}

/**
 * Today's missed-report strip for `user` (CONTRACT 30, Today strip), or null. Nothing is read
 * unless the person writes reports and tracks, it is before the setting's lock for yesterday and
 * yesterday was a company working day; then yesterday's attendance and report rows, by their
 * unique keys, in parallel.
 * @param {{ user: object, today: string, day?: PersonDay | null }} input day = the person's
 *   PersonDay for yesterday (Today's week calendar has it); read when missing
 * @returns {Promise<{ date: string, locksAt: Date, text: string, href: string,
 *   hiddenText: string } | null>} hiddenText = ": your report for Tue, 9 Dec", after the
 *   button's visible words
 */
export async function missedReportFor({ user, today, day = null }) {
  if (!writesReports(user)) return null;
  const current = await settings.getAll();
  const yesterday = addDays(today, -1);
  const at = now();
  if (!at.isBefore(dayjs(locksAtFor(yesterday, current.reportLock, current.timezone)))) {
    return null;
  }
  const workingDay = day ? day.isWorkingDay : (await attendance.companyDay(yesterday)).isWorkingDay;
  if (!workingDay) return null;
  const [row, report, personDay] = await Promise.all([
    attendance.getForUserOnDate(user.id, yesterday),
    repo.findByUserAndDate(user.id, yesterday),
    day ?? attendance.getDay({ person: user, date: yesterday }),
  ]);
  const missed = missedReportOf({
    person: user,
    today,
    now: at,
    settings: current,
    day: personDay,
    checkedIn: Boolean(row),
    report: report ?? null,
  });
  if (!missed) return null;
  return {
    ...missed,
    text: missedReportText({ ...missed, today, tz: current.timezone }),
    href: missedReportHref(missed.date),
    hiddenText: `: your report for ${missedDayWords(missed.date, today)}`,
  };
}

/**
 * The people who checked in yesterday and may be nudged: active, tracked, with report.self.
 * @returns {Promise<object[]>} PublicUsers
 */
async function checkedInYesterday(yesterday) {
  const rows = await attendance.listForDate(yesterday);
  const ids = [...new Set((rows ?? []).map((row) => Number(row.userId)).filter(Boolean))];
  if (ids.length === 0) return [];
  return (await users.findByIds(ids)).filter(writesReports);
}

/**
 * The bell and DM of each person the rule holds for and who isn't off this morning (approved or
 * waiting leave today, full day or first half).
 */
function nudgesFor({ people, reports, calendar, waiting, today, current }) {
  const yesterday = addDays(today, -1);
  const waitingOff = new Set(
    (waiting ?? []).filter((item) => offThisMorning(item.part)).map((item) => Number(item.userId)),
  );
  const at = now();
  const items = [];
  const dms = [];
  for (const person of people) {
    const missed = missedReportOf({
      person,
      today,
      now: at,
      settings: current,
      day: calendar.dayFor(person, yesterday),
      checkedIn: true,
      report: reports.get(Number(person.id)) ?? null,
    });
    if (!missed) continue;
    if (waitingOff.has(Number(person.id))) continue;
    if (offThisMorning(calendar.dayFor(person, today).leave?.part)) continue;
    const title = missedReportText({ ...missed, today, tz: current.timezone });
    items.push({
      userId: person.id,
      type: MISSED_REPORT_TYPE,
      title,
      link: missedReportHref(missed.date),
    });
    dms.push({
      slackUserId: person.slackUserId,
      text: missedReportDmText({ date: missed.date, origin: env.appOrigin, today }),
      relatedType: 'report_missing',
      relatedId: person.id,
    });
  }
  return { items, dms };
}

/**
 * The morning bell (and, with the company's slack_remind on, a Slack DM holding only the date and
 * a link) to each person whose report for yesterday is still missing (the missing-report-nudge
 * job, once a working morning through runOnce). Grouped reads only: yesterday's attendance rows,
 * the people, their report rows, then, only when someone is left, the calendar of yesterday and
 * today and today's waiting leave asks. Every bell and DM is written in one transaction: everyone
 * is told, or on an error no one.
 * @param {string} today company date 'YYYY-MM-DD'
 * @returns {Promise<{ nudged: number, dms: number }>}
 */
export async function sendMissedReportNudges(today) {
  const yesterday = addDays(today, -1);
  const writers = await checkedInYesterday(yesterday);
  if (writers.length === 0) return { nudged: 0, dms: 0 };
  const reports = new Map(
    (
      await listDayReports(
        writers.map((person) => person.id),
        yesterday,
      )
    ).map((row) => [Number(row.userId), row]),
  );
  const people = writers.filter((person) => reports.get(Number(person.id))?.status !== 'submitted');
  if (people.length === 0) return { nudged: 0, dms: 0 };
  const userIds = people.map((person) => person.id);
  const [current, calendar, waiting] = await Promise.all([
    settings.getAll(),
    attendance.loadCalendar({ from: yesterday, to: today, userIds, withWfh: false }),
    attendance.listWaitingLeave({ date: today }),
  ]);
  const { items, dms } = nudgesFor({ people, reports, calendar, waiting, today, current });
  if (items.length === 0) return { nudged: 0, dms: 0 };
  let queued = 0;
  await db.transaction(async (trx) => {
    await notifications.notifyEach(items, trx);
    queued = await slack.queueDms(dms, { settingKey: 'slackRemind' }, trx);
  });
  return { nudged: items.length, dms: queued };
}
