// The Daily reports page (CONTRACT 30, Item 4): every submitted report of one date for PMs and
// Admins, Not in yet, and on today Tasks to watch across the team. A fixed number of reads per
// render, never one per person, report or line: 3 for a past date (the day's lines, the tracked
// people, the company day), 4 to 6 for today (the open lines, their holidays, the last working
// day for the empty state). A PM never sees Admins (showsAdmins). The page reads no leave and
// sends nothing anywhere.
import { logger } from '@/lib/logger';
import { addDays } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { isRealDate } from './dailyReportsKeys';
import { DAY_LINES_LIMIT, listDayLines } from './dailyReportsRepo';
import { dailyReportsView } from './dailyReportsView';
import { TASK_LOOKBACK_DAYS, holidaysSince } from './employeeTasks';
import { listOpenLines } from './openLinesRepo';
import * as repo from './repo';
import { loadContext, showsAdmins } from './shared';
import { WATCH_LIMIT } from './watchLines';

/**
 * @typedef {{ id: number, title: string, status: 'done' | 'in_progress' | 'blocked',
 *   extras: string[],
 *   project: { id: number | null, name: string, color: string | null, requested: boolean,
 *     href: string | null },
 *   person: { id: number, name: string, initials: string, avatarUrl: string | null,
 *     href: string },
 *   task: { priority: 'p1' | 'p2' | 'p3', title: string, href: string, label: string } | null
 * }} ReportLineView
 * @typedef {{ key: string, kind: 'person' | 'project', title: string, href: string | null,
 *   person: { id, name, initials, avatarUrl, designation, inactive: boolean } | null,
 *   project: { id, name, color, requested } | null,
 *   total: string, meta: string | null, edited: boolean,
 *   parts: Array<{ key: string, label: { name: string, color: string | null, requested: boolean }
 *     | { name: string, initials: string, avatarUrl: string | null }, hours: string }>,
 *   lines: ReportLineView[], noLines: boolean }} ReportGroupView
 * @typedef {{ id: number, status: 'blocked' | 'in_progress', tag: { label: string, tone: string },
 *   title: string, href: string, meta: string,
 *   person: { id: number, name: string, initials: string, avatarUrl: string | null, href: string,
 *     linked: boolean },
 *   project: { name: string, color: string | null, requested: boolean } }} WatchItem
 * @typedef {{ date: string, today: string, isToday: boolean, isWorkingDay: boolean,
 *   holidayName: string | null,
 *   state: { date: string, group: 'person' | 'project', mine: boolean, blocked: boolean },
 *   canMine: boolean,
 *   links: { prev: string, next: string | null, today: string },
 *   counts: { reports: number, blocked: number, submittedAll: number },
 *   subtitle: string, groups: ReportGroupView[], capped: boolean,
 *   empty: { title: string, body: string, action: { label: string, href: string } | null } | null,
 *   notInYet: { subtitle: string, count: string | null,
 *     items: Array<{ id, name, initials, avatarUrl, href, tag: { label: string,
 *       tone: 'neutral' | 'red' } }>, emptyText: string },
 *   watch: { items: WatchItem[], subtitle: string, countText: string, emptyBody: string,
 *     capped: boolean } | null,
 *   liveText: string }} DailyReportsData
 */

const warned = new Set();

/** One warning per process for each read that was cut (Limits). */
function warnCapped(which, date) {
  if (warned.has(which)) return;
  warned.add(which);
  logger.warn({ date }, `daily reports: the ${which} read was capped`);
}

/** The date the page shows: a real date not after today, else today. */
function shownDate(date, today) {
  return isRealDate(date) && date <= today ? date : today;
}

/** Today's open lines across the team, with their holidays (two reads, or one with no rows). */
async function readWatch(ctx, withAdmins) {
  const rows = await listOpenLines({
    userIds: null,
    since: addDays(ctx.today, -TASK_LOOKBACK_DAYS),
    withAdmins,
    activeOnly: true,
    inProgressBy: addDays(ctx.today, -ctx.settings.stuckTaskDays),
    limit: WATCH_LIMIT + 1,
  });
  const holidays = rows.length ? await holidaysSince(rows, ctx.today) : new Set();
  if (rows.length > WATCH_LIMIT) warnCapped('open lines', ctx.today);
  return { rows, holidays };
}

/**
 * The Daily reports page's data for one date.
 * @param {{ viewer: { id: number, role: string }, date?: string | null,
 *   group?: 'person' | 'project', mine?: boolean, blocked?: boolean }} input the parsed address
 *   (dailyReportsKeys.js); a missing, invalid or future date shows today; My projects holds for
 *   a PM only
 * @returns {Promise<DailyReportsData>}
 */
export async function getDailyReports({ viewer, date, group, mine, blocked }) {
  const ctx = await loadContext();
  const state = {
    date: shownDate(date, ctx.today),
    group: group === 'project' ? 'project' : 'person',
    mine: viewer?.role === 'pm' && mine === true,
    blocked: blocked === true,
  };
  const withAdmins = showsAdmins(viewer);
  const isToday = state.date === ctx.today;
  const [lines, people, day, watch] = await Promise.all([
    listDayLines({ date: state.date, withAdmins }),
    repo.listTrackedPeopleDay(state.date, { withAdmins }),
    attendance.companyDay(state.date),
    isToday ? readWatch(ctx, withAdmins) : null,
  ]);
  const capped = lines.length >= DAY_LINES_LIMIT;
  if (capped) warnCapped('day lines', state.date);
  const previousWorkingDay =
    isToday && lines.length === 0 ? await attendance.lastWorkingDayBefore(ctx.today) : null;
  return dailyReportsView({
    lines,
    people,
    day,
    watch,
    ctx,
    state,
    viewer,
    capped,
    previousWorkingDay,
  });
}
