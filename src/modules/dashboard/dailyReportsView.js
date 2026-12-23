// The Daily reports page's data (CONTRACT 30, Item 4): the date's groups (dailyReportsGroups.js)
// after the filters (My projects, Blocked only) with the pill's count, Not in yet, Tasks to watch
// (today only, watchLines.js), the empty states, the live region's words and every link the page
// writes. Dates outside the company's current year gain their year (dayShortWords). Pure: the
// reads are dailyReports.js's.
import { addDays } from '@/lib/time';
import { initials, plural } from '@/lib/text';
import { dailyReportsHref, dayShortWords } from './dailyReportsKeys';
import {
  blockedCount,
  compareNames,
  mineOnly,
  personGroups,
  projectGroups,
  reportsOf,
} from './dailyReportsGroups';
import { people as peopleWords, reportDue } from './shared';
import { watchList } from './watchLines';

/** The most lines a date shows (the read asks for one more, to know it was cut). */
export const DAY_LINES_SHOWN = 3000;

const TURN_OFF_MINE = "Turn off My projects to see everyone's.";
const count = (n, one, many) => `${n} ${plural(n, one, many)}`;

function notInYetTag(person, due, early) {
  if (!early) return { label: 'Missing', tone: 'red' };
  if (person.reportStatus === 'draft') return { label: 'Draft', tone: 'neutral' };
  return { label: `Due ${due.label}`, tone: 'neutral' };
}

function notInYetEmpty({ people, isToday, day }) {
  if (day?.isWorkingDay === false) {
    const name = day.holiday?.name;
    return `${name ? `Holiday: ${name}.` : 'Not a working day.'} Nobody is expected in.`;
  }
  if (!isToday) return 'Everyone who checked in sent their report.';
  return people.some((person) => person.attendanceId)
    ? 'Everyone who checked in has sent their report.'
    : 'Nobody has checked in yet.';
}

/** Not in yet: checked in on the date, report not submitted (never filtered). */
function notInYetOf({ people: rows, ctx, date, isToday, day }) {
  const people = rows ?? [];
  const due = reportDue(ctx);
  const early = isToday && due.before;
  const items = people
    .filter((person) => person.attendanceId && person.reportStatus !== 'submitted')
    .sort((a, b) => compareNames(a.name, b.name) || a.id - b.id)
    .map((person) => ({
      id: person.id,
      name: person.name,
      initials: initials(person.name),
      avatarUrl: person.avatarUrl ?? null,
      href: `/team/${person.id}`,
      tag: notInYetTag(person, due, early),
    }));
  let subtitle = `Checked in on ${dayShortWords(date, ctx.today)}, no report sent.`;
  if (isToday && early) subtitle = `Checked in, report not sent yet. Due at ${due.label}.`;
  else if (isToday) subtitle = 'Checked in, report not sent.';
  return {
    subtitle: day?.isWorkingDay === false && items.length === 0 ? '' : subtitle,
    count: items.length ? peopleWords(items.length) : null,
    items,
    emptyText: notInYetEmpty({ people, isToday, day }),
  };
}

/** The Reports card's empty state for a date without a report (or with none to show). */
function dayEmpty({ state, today, isToday, day, previousWorkingDay: prev }) {
  if (isToday) {
    const action = prev
      ? {
          label: `Show ${dayShortWords(prev, today)}`,
          href: dailyReportsHref({ ...state, date: prev }, today),
        }
      : null;
    return {
      title: 'No reports in yet today.',
      body: 'Reports come in at the end of the day.',
      action,
    };
  }
  const title = `No reports for ${dayShortWords(state.date, today)}.`;
  if (day?.isWorkingDay === false) {
    const name = day.holiday?.name;
    return { title, body: name ? `Holiday: ${name}.` : 'Not a working day.', action: null };
  }
  return { title, body: 'Nobody submitted a report for this day.', action: null };
}

/** The Reports card's empty state, when no group is left. */
function emptyOf(input) {
  const { state, submittedAll } = input;
  if (submittedAll === 0 || (!state.mine && !state.blocked)) return dayEmpty(input);
  if (state.mine && state.blocked) {
    return { title: 'Nothing blocked on your projects.', body: TURN_OFF_MINE, action: null };
  }
  if (state.mine)
    return { title: 'No reports on your projects.', body: TURN_OFF_MINE, action: null };
  return {
    title: 'Nothing blocked.',
    body: 'No task in these reports is marked Blocked.',
    action: null,
  };
}

/** What the live region says once the viewer's own toolbar press has drawn. */
function liveTextOf(groups, state) {
  if (state.blocked) {
    const shown = groups.reduce((sum, group) => sum + group.lines.length, 0);
    return shown ? `${count(shown, 'blocked task')} shown.` : 'Nothing blocked.';
  }
  if (groups.length === 0) return 'No reports match.';
  return `${count(groups.length, state.group === 'project' ? 'project' : 'report')} shown.`;
}

function watchView(watch, { ctx, viewer, state }) {
  const list = watchList(watch.rows, {
    today: ctx.today,
    settings: ctx.settings,
    holidays: watch.holidays,
    viewerId: viewer?.id ?? null,
    mine: state.mine,
    blocked: state.blocked,
  });
  return {
    items: list.items,
    subtitle: list.subtitle,
    countText: list.total ? count(list.total, 'task') : '',
    emptyBody: list.emptyBody,
    capped: list.capped,
  };
}

function subtitleOf(reports, blocked, state) {
  const mine = state.mine ? ' on your projects' : '';
  return `${count(reports, 'report')}${mine}${blocked ? ` · ${count(blocked, 'blocked task')}` : ''}`;
}

/**
 * @param {{ lines: object[], people: object[], day: { isWorkingDay: boolean,
 *   holiday: { name: string } | null }, watch: { rows: object[], holidays: Set<string> } | null,
 *   ctx: { settings: object, tz: string, now: object, today: string },
 *   state: { date: string, group: 'person' | 'project', mine: boolean, blocked: boolean },
 *   viewer: { id: number, role: string }, capped?: boolean,
 *   previousWorkingDay?: string | null }} input lines: listDayLines rows; people:
 *   listTrackedPeopleDay rows; day: attendance.companyDay(date); watch: listOpenLines rows and
 *   their holidays (today only, else null); capped: the lines read was cut;
 *   previousWorkingDay: today's empty state's button
 * @returns {import('./dailyReports').DailyReportsData}
 */
export function dailyReportsView(input) {
  const { lines, people, day, watch, ctx, viewer, capped, previousWorkingDay } = input;
  const canMine = viewer?.role === 'pm';
  const state = {
    ...input.state,
    mine: Boolean(input.state.mine && canMine),
    blocked: Boolean(input.state.blocked),
  };
  const { date } = state;
  const today = ctx.today;
  const isToday = date === today;
  const reports = reportsOf((lines ?? []).slice(0, DAY_LINES_SHOWN), date, ctx.tz, today);
  const shown = state.mine ? mineOnly(reports, viewer?.id) : reports;
  const blocked = blockedCount(shown);
  const groups =
    state.group === 'project'
      ? projectGroups(shown, { state })
      : personGroups(shown, { state, date, tz: ctx.tz, today });
  const href = (other) => dailyReportsHref({ ...state, date: other }, today);
  const submittedAll = reports.length;
  const emptyInput = { state, today, isToday, day, submittedAll, previousWorkingDay };
  return {
    date,
    today,
    isToday,
    isWorkingDay: day?.isWorkingDay !== false,
    holidayName: day?.holiday?.name ?? null,
    state,
    canMine,
    links: {
      prev: href(addDays(date, -1)),
      next: date < today ? href(addDays(date, 1)) : null,
      today: href(today),
    },
    counts: { reports: shown.length, blocked, submittedAll },
    subtitle: subtitleOf(shown.length, blocked, state),
    groups,
    capped: Boolean(capped),
    empty: groups.length ? null : emptyOf(emptyInput),
    notInYet: notInYetOf({ people, ctx, date, isToday, day }),
    watch: isToday && watch ? watchView(watch, { ctx, viewer, state }) : null,
    liveText: liveTextOf(groups, state),
  };
}
