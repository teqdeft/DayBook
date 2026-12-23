// The Daily reports page's groups (CONTRACT 30, Item 4, What a date shows; Groups and order;
// Filters): listDayLines rows as reports with entries and lines, then By person (people A to Z)
// or By project (projects A to Z, requested projects last), each group's lines Blocked, In
// progress, Done, then the report's order. Lines keep their author's status; hours stay per entry
// (on the person's or the project's head), never per line; a planned entry shows "no hours".
// Dates outside the company's current year (`today`) gain their year. Pure: dailyReportsView.js
// puts the page together.
import { formatDuration, formatTimeAmPm, workDate } from '@/lib/time';
import { initials } from '@/lib/text';
import { dayShortWords } from './dailyReportsKeys';
import { closedNoteOf } from './history';
import { people as peopleWords } from './shared';

const RANK = { blocked: 0, in_progress: 1, done: 2 };
const PRIORITIES = ['p1', 'p2', 'p3'];

/** A to Z by name, any case or accent, the way people read a list. */
export const compareNames = (a, b) =>
  String(a ?? '').localeCompare(String(b ?? ''), 'en', { sensitivity: 'base' });
const byPerson = (a, b) => compareNames(a.name, b.name) || a.userId - b.userId;
const rankOf = (status) => RANK[status] ?? 3;

function projectOf(row) {
  if (row.projectId) {
    return {
      key: `p${row.projectId}`,
      id: row.projectId,
      name: row.projectName ?? '',
      color: row.projectColor ?? null,
      requested: false,
      href: `/projects/${row.projectId}`,
      pmId: row.projectPmId ?? null,
    };
  }
  const name = row.requestName ?? '';
  return {
    key: `r${row.requestId}`,
    id: null,
    name,
    color: null,
    requested: true,
    href: null,
    pmId: null,
  };
}

/** The linked priority task, when it still exists. */
function taskOf(row) {
  if (!row.projectTaskId || !row.taskProjectId) return null;
  const priority = PRIORITIES.includes(row.taskPriority) ? row.taskPriority : 'p3';
  return {
    priority,
    title: row.taskTitle,
    href: `/projects/${row.taskProjectId}?task=${row.projectTaskId}`,
    label: `Open the ${priority.toUpperCase()} task ${row.taskTitle}`,
  };
}

/** "First reported Mon, 8 Dec" for an open line carried from an earlier day; the closed note. */
function extrasOf(row, { date, tz, today }) {
  const extras = [];
  if (row.status !== 'done' && row.firstReportedOn && row.firstReportedOn < date) {
    extras.push(`First reported ${dayShortWords(row.firstReportedOn, today)}`);
  }
  const closed = closedNoteOf(row, tz, today);
  if (closed) extras.push(closed);
  return extras;
}

function newReport(row) {
  return {
    id: row.reportId,
    userId: row.userId,
    name: row.name ?? '',
    designation: row.designation ?? '',
    avatarUrl: row.avatarUrl ?? null,
    inactive: row.userStatus !== 'active',
    totalMinutes: Number(row.totalMinutes) || 0,
    submittedAt: row.firstSubmittedAt ?? row.submittedAt ?? null,
    revision: Number(row.revision) || 0,
    entries: [],
    lineCount: 0,
  };
}

/**
 * listDayLines rows (one per line, an entry without lines once) as reports with their entries
 * and lines, in the read's order. A blank title (only spaces) is left out.
 * @param {object[]} rows
 * @param {string} date the page's date
 * @param {string} tz
 * @param {string} [today] the company's date, for the year rule (without it, no year)
 */
export function reportsOf(rows, date, tz, today) {
  const reports = new Map();
  const entries = new Map();
  for (const row of rows) {
    if (!reports.has(row.reportId)) reports.set(row.reportId, newReport(row));
    const report = reports.get(row.reportId);
    if (!entries.has(row.entryId)) {
      const minutes = Number(row.minutes) || 0;
      const entry = { id: row.entryId, minutes, project: projectOf(row), lines: [] };
      entries.set(row.entryId, entry);
      report.entries.push(entry);
    }
    if (!row.taskId || !String(row.title ?? '').trim()) continue;
    report.lineCount += 1;
    entries.get(row.entryId).lines.push({
      id: row.taskId,
      title: row.title,
      status: row.status,
      order: report.lineCount,
      extras: extrasOf(row, { date, tz, today }),
      task: taskOf(row),
    });
  }
  for (const entry of entries.values()) {
    entry.planned = entry.minutes <= 0 && !entry.lines.some((line) => line.status === 'done');
  }
  return [...reports.values()];
}

/** My projects: only entries on projects whose PM is the viewer now; people left without go. */
export function mineOnly(reports, viewerId) {
  const mine = (entry) => entry.project.pmId != null && entry.project.pmId === viewerId;
  return reports
    .map((report) => ({ ...report, entries: report.entries.filter(mine) }))
    .filter((report) => report.entries.length > 0);
}

/** The blocked lines of these reports (the pill's number). */
export function blockedCount(reports) {
  let total = 0;
  for (const report of reports) {
    for (const entry of report.entries) {
      total += entry.lines.filter((line) => line.status === 'blocked').length;
    }
  }
  return total;
}

const hoursOf = (entry) => (entry.planned ? 'no hours' : formatDuration(entry.minutes));
const keepLine = (state) => (item) => !state.blocked || item.line.status === 'blocked';

function personOf(report) {
  return {
    id: report.userId,
    name: report.name,
    initials: initials(report.name),
    avatarUrl: report.avatarUrl,
    href: `/team/${report.userId}`,
  };
}

function lineView({ line, entry, report }) {
  const { id, name, color, requested, href } = entry.project;
  return {
    id: line.id,
    title: line.title,
    status: line.status,
    extras: line.extras,
    project: { id, name, color, requested, href },
    person: personOf(report),
    task: line.task,
  };
}

/** "Submitted 6:42 PM", or "Submitted Wed, 10 Dec, 9:40 AM" when sent on another day. */
function submittedWords(at, { date, tz, today }) {
  if (!at) return null;
  const day = workDate(tz, at);
  const time = formatTimeAmPm(at, tz);
  return day === date ? `Submitted ${time}` : `Submitted ${dayShortWords(day, today)}, ${time}`;
}

function personGroup(report, kept, { state, date, tz, today, all }) {
  const { id, name, initials: short, avatarUrl, href } = personOf(report);
  const { designation, inactive } = report;
  return {
    key: `report-${report.id}`,
    kind: 'person',
    title: name,
    href,
    person: { id, name, initials: short, avatarUrl, designation, inactive },
    project: null,
    total: formatDuration(report.totalMinutes),
    meta: submittedWords(report.submittedAt, { date, tz, today }),
    edited: report.revision > 1,
    parts: report.entries.map((entry) => {
      const { name: label, color, requested } = entry.project;
      return {
        key: `entry-${entry.id}`,
        label: { name: label, color, requested },
        hours: hoursOf(entry),
      };
    }),
    lines: kept.map(lineView),
    noLines: all.length === 0 && !state.mine && !state.blocked,
  };
}

/**
 * By person: one group per report, people A to Z, lines Blocked, In progress, Done.
 * @param {object[]} reports reportsOf
 * @param {{ state: object, date: string, tz: string, today?: string }} options today: the
 *   company's date, for the year rule
 */
export function personGroups(reports, { state, date, tz, today }) {
  const byRank = (a, b) =>
    rankOf(a.line.status) - rankOf(b.line.status) || a.line.order - b.line.order;
  return [...reports].sort(byPerson).flatMap((report) => {
    const all = report.entries.flatMap((entry) =>
      entry.lines.map((line) => ({ line, entry, report })),
    );
    const kept = all.filter(keepLine(state)).sort(byRank);
    if (state.blocked && kept.length === 0) return [];
    return [personGroup(report, kept, { state, date, tz, today, all })];
  });
}

function projectGroup({ project, minutes, parts, kept }) {
  const { id, name, color, requested, href, key } = project;
  const people = new Set(parts.map((part) => part.report.userId)).size;
  return {
    key: `project-${key}`,
    kind: 'project',
    title: requested ? `${name} (requested)` : name,
    href,
    person: null,
    project: { id, name, color, requested },
    total: formatDuration(minutes),
    meta: peopleWords(people),
    edited: false,
    parts: [...parts]
      .sort((a, b) => byPerson(a.report, b.report))
      .map(({ report, entry }) => {
        const { name: who, initials: short, avatarUrl } = personOf(report);
        const label = { name: who, initials: short, avatarUrl };
        return { key: `entry-${entry.id}`, label, hours: hoursOf(entry) };
      }),
    lines: kept.map(lineView),
    noLines: false,
  };
}

/** By project: one group per project with an entry that day, A to Z, requested ones last. */
export function projectGroups(reports, { state }) {
  const groups = new Map();
  for (const report of reports) {
    for (const entry of report.entries) {
      const key = entry.project.key;
      if (!groups.has(key)) {
        groups.set(key, { project: entry.project, minutes: 0, parts: [], lines: [] });
      }
      const group = groups.get(key);
      group.minutes += entry.minutes;
      group.parts.push({ report, entry });
      group.lines.push(...entry.lines.map((line) => ({ line, entry, report })));
    }
  }
  const byLine = (a, b) =>
    rankOf(a.line.status) - rankOf(b.line.status) ||
    byPerson(a.report, b.report) ||
    a.line.order - b.line.order;
  const byProject = (a, b) =>
    Number(a.project.requested) - Number(b.project.requested) ||
    compareNames(a.project.name, b.project.name) ||
    a.project.key.localeCompare(b.project.key);
  return [...groups.values()]
    .filter((group) => group.minutes > 0 || group.lines.length > 0)
    .map((group) => ({ ...group, kept: group.lines.filter(keepLine(state)).sort(byLine) }))
    .filter((group) => !state.blocked || group.kept.length > 0)
    .sort(byProject)
    .map(projectGroup);
}
