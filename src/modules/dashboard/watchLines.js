// Tasks to watch across the team, on the Daily reports page (CONTRACT 30, Item 4, Tasks to watch
// across the team). The rows are T's listOpenLines read for everyone; each one goes through
// watchLine (employeeTasks.js), so the tags and day counts match the person page exactly. Kept:
// every open blocked line and the stuck in-progress ones; then My projects and Blocked only.
// Blocked lines first, then the stuck ones, each band oldest first. The tag and day counts are
// worked out once per status and first day, not per row: the page redraws every minute and up to
// 500 rows share about 30 first days (CONTRACT 30, Query cost: the minute pages stay cheap). Pure.
import { initials, plural } from '@/lib/text';
import { dayShortWords } from './dailyReportsKeys';
import { watchLine } from './employeeTasks';

/** The most rows the card shows (the read asks for one more, to know it was cut). */
export const WATCH_LIMIT = 500;

/** How many rows show before "Show N more". */
export const WATCH_SHOWN = 8;

/**
 * "Reported Tue, 9 Dec", or "Reported Mon, 1 Dec to Tue, 9 Dec" when the days differ; a day in
 * another year than `today` gains its year ("Reported Sun, 28 Dec 2025 to Fri, 2 Jan").
 * @param {string} first 'YYYY-MM-DD'
 * @param {string} [last] 'YYYY-MM-DD'
 * @param {string} [today] the company's date; without it, no year
 */
export function reportedMeta(first, last, today) {
  const day = (date) => dayShortWords(date, today);
  if (!last || first === last) return `Reported ${day(first ?? last)}`;
  return `Reported ${day(first)} to ${day(last)}`;
}

/**
 * watchLine's flags and tag for a row, kept per status and first day (watchLine reads nothing
 * else of the row for these four): rows that share both get the same answer, so each pair walks
 * its working days once per render, never once per row.
 */
function lineLook(ctx, holidays) {
  const seen = new Map();
  return (row) => {
    const key = `${row.status}|${row.firstReportedOn}`;
    if (!seen.has(key)) {
      const { blocked, stuck, label, tone } = watchLine(row, ctx, holidays);
      seen.set(key, { blocked, stuck, label, tone });
    }
    return seen.get(key);
  };
}

/** Oldest first report first, then the latest version's day, then the line id. */
function oldestFirst(a, b) {
  return (
    String(a.row.firstReportedOn).localeCompare(String(b.row.firstReportedOn)) ||
    String(a.row.workDate).localeCompare(String(b.row.workDate)) ||
    a.row.id - b.row.id
  );
}

/** One kept line as the card draws it. */
function itemOf({ row, line }, today) {
  const personHref = `/team/${row.userId}`;
  const taskId = row.projectTaskId ?? null;
  const taskHref = taskId && row.projectId ? `/projects/${row.projectId}?task=${taskId}` : null;
  const requested = !row.projectId && Boolean(row.requestId);
  return {
    id: row.id,
    status: row.status,
    tag: { label: line.label, tone: line.tone },
    title: row.title,
    href: taskHref ?? personHref,
    meta: reportedMeta(row.firstReportedOn, row.workDate, today),
    person: {
      id: row.userId,
      name: row.userName,
      initials: initials(row.userName),
      avatarUrl: row.avatarUrl ?? null,
      href: personHref,
      // the title already links to the person's page: no second link to one place in a row
      linked: Boolean(taskHref),
    },
    project: {
      name: row.projectName ?? '',
      color: requested ? null : (row.color ?? null),
      requested,
    },
  };
}

/**
 * @param {Array<{ id: number, title: string, status: 'in_progress' | 'blocked',
 *   firstReportedOn: string, workDate: string, projectTaskId: number | null, userId: number,
 *   userName: string, avatarUrl: string | null, projectId: number | null,
 *   requestId: number | null, projectName: string | null, color: string | null,
 *   projectPmId: number | null }>} rows listOpenLines rows (at most WATCH_LIMIT + 1)
 * @param {{ today: string, settings: { workingDays: number[], stuckTaskDays: number },
 *   holidays?: Set<string> | string[], viewerId?: number | null, mine?: boolean,
 *   blocked?: boolean }} options mine: only lines on projects whose PM is the viewer;
 *   blocked: only blocked lines
 * @returns {{ items: Array<{ id: number, status: 'blocked' | 'in_progress',
 *   tag: { label: string, tone: string }, title: string, href: string, meta: string,
 *   person: { id: number, name: string, initials: string, avatarUrl: string | null,
 *     href: string, linked: boolean },
 *   project: { name: string, color: string | null, requested: boolean } }>,
 *   total: number, subtitle: string, emptyBody: string, capped: boolean }}
 */
export function watchList(
  rows,
  { today, settings, holidays, viewerId = null, mine = false, blocked = false },
) {
  const list = rows ?? [];
  const look = lineLook({ today, settings }, holidays);
  const kept = list
    .slice(0, WATCH_LIMIT)
    .filter((row) => String(row.title ?? '').trim())
    .map((row) => ({ row, line: look(row) }))
    .filter(({ line }) => line.blocked || line.stuck)
    .filter(({ row }) => !mine || (row.projectPmId != null && row.projectPmId === viewerId))
    .filter(({ line }) => !blocked || line.blocked)
    .sort((a, b) => Number(b.line.blocked) - Number(a.line.blocked) || oldestFirst(a, b));
  const days = settings.stuckTaskDays;
  const rule = `in progress for ${days} ${plural(days, 'day')} or more`;
  return {
    items: kept.map((item) => itemOf(item, today)),
    total: kept.length,
    subtitle: `Blocked first, then ${rule}. Oldest first.`,
    emptyBody: `Nothing is blocked, and no task has been ${rule}.`,
    capped: list.length > WATCH_LIMIT,
  };
}
