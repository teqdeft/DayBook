// The words and tones of a task's status chip (CONTRACT 29, Board cards and the Table): one table
// for every chip, the Status sort order, and the task window's source line. A done task says
// "Completed" (green, with a check); an open task its work status. Pure and browser-safe.
import { formatDayShort } from '@/lib/time';

/** The work status's chip, by `workStatus.status`. Pending is muted text in rows. */
export const WORK_STATUS_LOOK = {
  pending: { word: 'Pending', tone: 'neutral' },
  in_progress: { word: 'In progress', tone: 'primary' },
  blocked: { word: 'Blocked', tone: 'red' },
  done: { word: 'Reported done', tone: 'marigold' },
};

/** A done task's chip (project_tasks.status 'done'). */
export const COMPLETED_LOOK = { word: 'Completed', tone: 'green' };

/** The Status sort and group order: Blocked, In progress, Pending, Reported done, Completed. */
export const STATUS_RANK = { blocked: 0, in_progress: 1, pending: 2, done: 3, completed: 4 };

/**
 * The look of a task: Completed when it is done, else its work status (Pending without one).
 * @param {{ status: 'open' | 'done', workStatus?: { status: string } | null }} task
 * @returns {{ word: string, tone: string }}
 */
export function lookOf(task) {
  if (task?.status === 'done') return COMPLETED_LOOK;
  return WORK_STATUS_LOOK[task?.workStatus?.status] ?? WORK_STATUS_LOOK.pending;
}

/**
 * A task's place in STATUS_RANK.
 * @param {{ status: 'open' | 'done', workStatus?: { status: string } | null }} task
 * @returns {number}
 */
export function rankOf(task) {
  if (task?.status === 'done') return STATUS_RANK.completed;
  return STATUS_RANK[task?.workStatus?.status] ?? STATUS_RANK.pending;
}

/**
 * "Mon, 7 Dec", with the year when it isn't today's year ("Fri, 5 Dec 2025").
 * @param {string} date 'YYYY-MM-DD'
 * @param {string} [today] 'YYYY-MM-DD', the company's date; without it, no year
 * @returns {string}
 */
export function statusDay(date, today) {
  const words = formatDayShort(date);
  const year = String(date).slice(0, 4);
  return !today || year === String(today).slice(0, 4) ? words : `${words} ${year}`;
}

/**
 * The line under the task window's Status: who said it and when, as far as the viewer may see.
 * "Set by Simran Kaur on Mon, 7 Dec" ("Set by you on …"), "From Simran Kaur's report for Mon,
 * 7 Dec" ("From your report for …"), "From a daily report" when the source is hidden; null for
 * Pending never set.
 * @param {{ status: string, source: 'none' | 'hand' | 'report', on: string | null,
 *   byId: number | null, byName: string | null } | null} workStatus
 * @param {{ viewerId?: number, formatDay?: (date: string) => string }} [options] formatDay:
 *   statusDay with the company's today, for the year
 * @returns {string | null}
 */
export function sourceLine(workStatus, { viewerId, formatDay = formatDayShort } = {}) {
  if (!workStatus) return null;
  const { source, on, byId, byName } = workStatus;
  const mine = byId !== null && byId !== undefined && Number(byId) === Number(viewerId);
  if (source === 'hand') {
    if (!on || (!mine && !byName)) return null;
    return `Set by ${mine ? 'you' : byName} on ${formatDay(on)}`;
  }
  if (source === 'report') {
    if (!on || (!mine && !byName)) return 'From a daily report';
    return mine
      ? `From your report for ${formatDay(on)}`
      : `From ${byName}'s report for ${formatDay(on)}`;
  }
  return null;
}

/**
 * The line under the task window's "Completed" tag: "Sat, 5 Dec by Arvind Menon" ("by you"; "Fri,
 * 5 Dec 2025 by …" outside the company's year; the day alone when nobody is named).
 * @param {{ on: string, byId: number | null, byName: string | null } | null} done
 * @param {{ viewerId?: number | null, today?: string }} [options]
 * @returns {string | null}
 */
export function doneLine(done, { viewerId = null, today } = {}) {
  if (!done?.on) return null;
  const day = statusDay(done.on, today);
  const mine =
    done.byId !== null && done.byId !== undefined && Number(done.byId) === Number(viewerId);
  if (mine) return `${day} by you`;
  return done.byName ? `${day} by ${done.byName}` : day;
}

/**
 * The Table's line under an open task's title: its work status and the day it was said, "Blocked ·
 * Thu, 19 Nov"; null for Pending, a done task, or a day the viewer may not see.
 * @param {{ status: 'open' | 'done', workStatus?: { status: string, on: string | null } | null }}
 *   task
 * @param {string} [today] the company's date, for the year
 * @returns {{ word: string, tone: string, text: string } | null}
 */
export function statusLine(task, today) {
  const status = task?.workStatus?.status;
  if (task?.status === 'done' || !status || status === 'pending' || !task.workStatus.on)
    return null;
  const look = lookOf(task);
  return { ...look, text: `${look.word} · ${statusDay(task.workStatus.on, today)}` };
}
