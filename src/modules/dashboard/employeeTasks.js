// "Tasks to watch" on the Employee detailed view (artboard 06, build guide 7.5): how many working
// days a task has been in progress and whether it is stuck. Company holidays aren't working days
// (CONTRACT 25); leave doesn't change a task's age. watchLine labels one open line (in progress
// or blocked) the same way for the person page and the Daily reports page (CONTRACT 30).
import { isWorkingDay, workingDaysBetween } from '@/lib/time';
import { plural } from '@/lib/text';
import { attendance } from '@/modules/attendance';

// Tasks in progress this many working days (after the first) are listed even before they are
// stuck, as on the canvas ("In progress 3 days" in grey). Blocked lines are listed at any age.
const WATCH_AFTER_DAYS = 2;

/** How far back (calendar days) the open-lines reads look, for both Tasks to watch cards. */
export const TASK_LOOKBACK_DAYS = 30;

/**
 * Working days a task has been in progress, counting the day it was first reported (the canvas
 * shows "In progress 6 days" for a task first reported on Wed 23 and viewed on Wed 30). Company
 * holidays (`holidays`: a Set or array of dates, optional) aren't working days (CONTRACT 25);
 * leave doesn't change a task's age.
 */
export function daysInProgress(firstReportedOn, today, workingDays, holidays) {
  if (!firstReportedOn || firstReportedOn > today) return 0;
  const first = isWorkingDay(firstReportedOn, workingDays, holidays) ? 1 : 0;
  return workingDaysBetween(firstReportedOn, today, workingDays, holidays) + first;
}

/**
 * Build guide 7.5: a task is stuck when it is still in progress and at least `stuckTaskDays`
 * working days have passed since first_reported_on (the first day itself not counted; company
 * holidays skipped when `holidays` is given, CONTRACT 25).
 */
export function isStuckTask(firstReportedOn, today, workingDays, stuckTaskDays, holidays) {
  if (!firstReportedOn || firstReportedOn > today) return false;
  return workingDaysBetween(firstReportedOn, today, workingDays, holidays) >= stuckTaskDays;
}

/**
 * One open line as both Tasks to watch cards label it (CONTRACT 30): a blocked line reads
 * "Blocked" (red) whatever its age; an in-progress line "In progress N days" (the first day
 * counted), marigold once it is stuck, else neutral. `passed` is the working days since the first
 * report (the first day not counted). Pure.
 * @param {{ id: number, title: string, status: 'in_progress' | 'blocked', firstReportedOn: string,
 *   workDate: string, projectTaskId?: number | null, userId: number, projectId?: number | null,
 *   projectName: string | null, color: string | null }} row a listOpenLines row
 * @param {{ today: string, settings: { workingDays: number[], stuckTaskDays: number } }} ctx
 * @param {Set<string> | string[]} [holidays] company holidays, not working days
 * @returns {{ id, title, status, blocked: boolean, stuck: boolean, days: number, passed: number,
 *   label: string, tone: 'red' | 'marigold' | 'neutral', project: { id, name, color },
 *   projectTaskId: number | null, userId: number, firstReportedOn: string,
 *   lastReportedOn: string }}
 */
export function watchLine(row, ctx, holidays) {
  const { workingDays, stuckTaskDays } = ctx.settings;
  const first = row.firstReportedOn;
  const blocked = row.status === 'blocked';
  const days = daysInProgress(first, ctx.today, workingDays, holidays);
  const stuck = !blocked && isStuckTask(first, ctx.today, workingDays, stuckTaskDays, holidays);
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    blocked,
    stuck,
    days,
    passed: workingDaysBetween(first, ctx.today, workingDays, holidays),
    label: blocked ? 'Blocked' : `In progress ${days} ${plural(days, 'day')}`,
    tone: blocked ? 'red' : stuck ? 'marigold' : 'neutral',
    project: { id: row.projectId ?? null, name: row.projectName, color: row.color },
    projectTaskId: row.projectTaskId ?? null,
    userId: row.userId,
    firstReportedOn: first,
    lastReportedOn: row.workDate,
  };
}

/** The company holidays since the oldest task's first report, as a Set (one query, or none). */
export async function holidaysSince(rows, today) {
  const firsts = rows.map((row) => row.firstReportedOn).filter((date) => date && date <= today);
  if (firsts.length === 0) return new Set();
  const from = firsts.reduce((a, b) => (a < b ? a : b));
  const holidays = await attendance.listHolidaysBetween(from, today);
  return new Set(holidays.map((holiday) => holiday.date));
}

/**
 * "Tasks to watch" on the person page (CONTRACT 30): every open blocked line first, whatever its
 * age, in the read's order (oldest first report first), red "Blocked"; then the in-progress lines
 * as 1.14, listed from min(WATCH_AFTER_DAYS, stuckTaskDays) working days, the stuck ones
 * (stuckTaskDays) flagged marigold, most days first; company holidays skipped (CONTRACT 25).
 * @param {object[]} rows listOpenLines rows, oldest first report first
 * @param {{ today: string, settings: { workingDays: number[], stuckTaskDays: number } }} ctx
 * @param {Set<string> | string[]} [holidays]
 * @returns {{ stuckTaskDays: number, subtitle: string, stuckCount: number, blockedCount: number,
 *   emptyText: string, items: object[] }} items: watchLine without `passed`
 */
export function tasksToWatch(rows, ctx, holidays) {
  const { stuckTaskDays } = ctx.settings;
  const listFrom = Math.min(WATCH_AFTER_DAYS, stuckTaskDays);
  const lines = rows.map((row) => watchLine(row, ctx, holidays));
  const blocked = lines.filter((line) => line.blocked);
  const inProgress = lines
    .filter((line) => !line.blocked && line.passed >= listFrom)
    .sort((a, b) => b.days - a.days || a.id - b.id);
  const days = `${stuckTaskDays} ${plural(stuckTaskDays, 'day')}`;
  const listed = `${listFrom + 1} working days`;
  return {
    stuckTaskDays,
    subtitle: `Blocked first. In progress for ${days} or more are flagged`,
    stuckCount: inProgress.filter((line) => line.stuck).length,
    blockedCount: blocked.length,
    emptyText: `Nothing is blocked, and no task has been in progress for ${listed} or more.`,
    items: [...blocked, ...inProgress].map(({ passed: _passed, ...item }) => item),
  };
}
