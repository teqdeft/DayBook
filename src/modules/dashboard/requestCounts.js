// What waits for a viewer, per kind of request (CONTRACT 33, Q41, Q42): the sidebar's one badge on
// Requests and Overview's Pending requests card count the same five kinds in the same scope as
// the Requests page lists them (never the viewer's own; an Admin's attendance requests only for
// Admins; WFH from today on; leave only of people who can ask now). One SELECT for four kinds
// (requestCountsRepo.js) plus the guarded leave count beside it, never inside it: before
// migration 022 leave is 0 and the rest stays.
import { logger } from '@/lib/logger';
import { can } from '@/lib/permissions';
import { workDate } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { settings } from '@/modules/settings';
import * as countsRepo from './requestCountsRepo';

const NONE = Object.freeze({ leave: 0, wfh: 0, corrections: 0, edits: 0, projects: 0 });

/** Report edits: an Admin's are everyone's, a PM's their people's ('all' or their id). */
function editsScope(viewer) {
  if (!can(viewer, 'report.approve_edit')) return false;
  return viewer.role === 'admin' ? 'all' : viewer.id;
}

/** The viewer's scope for the counts (requestCountsRepo's keys). */
function scopeOf(viewer) {
  return {
    edits: editsScope(viewer),
    projects: can(viewer, 'project_request.handle'),
    corrections: can(viewer, 'attendance.correct'),
    selfId: viewer?.id,
    withAdmins: viewer?.role === 'admin',
  };
}

/** True when the scope counts nothing (an employee, someone deactivated, nobody). */
const isEmpty = (scope) => scope.edits === false && !scope.projects && !scope.corrections;

/**
 * A leave count that can't take the other counts with it: a failure is logged and counts 0 (the
 * shell shows no badges at all when getNavBadges throws).
 */
async function safeLeave(read, viewer) {
  try {
    return Number(await read()) || 0;
  } catch (error) {
    logger.warn({ err: error, userId: viewer?.id }, 'requests: could not count leave requests');
    return 0;
  }
}

/**
 * The viewer's waiting requests per kind (Q41): one SELECT (requestCountsRepo.countWaiting) plus
 * the guarded waiting leave count beside it (attendance.countWaitingLeave).
 * @param {object | null} viewer
 * @returns {Promise<{ leave: number, wfh: number, corrections: number, edits: number,
 *   projects: number }>} zeros for kinds the viewer lacks
 */
export async function waitingCounts(viewer) {
  const scope = viewer ? scopeOf(viewer) : null;
  if (!scope || isEmpty(scope)) return { ...NONE };
  // Settings are cached in-process, so the company day costs no query on a page load.
  const wfhFrom = scope.corrections ? workDate((await settings.getAll()).timezone) : undefined;
  const [counts, leave] = await Promise.all([
    countsRepo.countWaiting({ ...scope, wfhFrom }),
    scope.corrections ? safeLeave(() => attendance.countWaitingLeave({ viewer }), viewer) : 0,
  ]);
  const { edits, projects, corrections, wfh } = counts;
  return { leave, wfh, corrections, edits, projects };
}

/**
 * Handled since `since` per kind in the same scope (Q42's bar): edits, projects, corrections and
 * WFH created since then and no longer pending; leave decided or cancelled since then
 * (attendance.countHandledLeave, guarded).
 * @param {object | null} viewer
 * @param {Date} since
 * @returns {Promise<{ leave: number, wfh: number, corrections: number, edits: number,
 *   projects: number }>}
 */
export async function handledCounts(viewer, since) {
  const scope = viewer ? scopeOf(viewer) : null;
  if (!scope || isEmpty(scope)) return { ...NONE };
  const [counts, leave] = await Promise.all([
    countsRepo.countHandled(since, scope),
    scope.corrections
      ? safeLeave(() => attendance.countHandledLeave({ viewer, since }), viewer)
      : 0,
  ]);
  return {
    leave,
    wfh: counts.wfhHandled,
    corrections: counts.correctionsHandled,
    edits: counts.editsHandled,
    projects: counts.projectsHandled,
  };
}
