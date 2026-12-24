// Leave requests on the Requests page (CONTRACT 33, Q31 to Q33, Q42), exported through
// leaveAskExports.js: the waiting ones of people who can ask now, or those decided or cancelled
// since a time, as separate reads (leaveAskPageRepo.js); never the viewer's own; an Admin's only
// for an Admin. The 1.15 listLeaveRequests (both together, 30) stays for the Everyone table's
// "Asked for leave" line. Before migration 022 every read answers [] or 0 (guard022Read).
import { can } from '@/lib/permissions';
import * as pageRepo from './leaveAskPageRepo';
import { toLeaveRequest } from './leaveAskRules';
import { guard022Read } from './migration022';
import { hidesAdmins } from './rules';

/** The most of one view (the §7 list limit). */
const MAX_LIMIT = 100;

/** The viewer's scope: never their own, no Admin's unless they are an Admin. */
const scopeOf = (viewer) => ({ exceptUserId: viewer.id, hideAdmins: hidesAdmins(viewer) });

/**
 * Requests' leave (Q31 to Q33): waiting requests of people who can ask now, or those decided or
 * cancelled since `since`; never the viewer's own; an Admin's only for an Admin.
 * @param {{ viewer: object, view: 'waiting' | 'handled', since?: Date, limit?: number }} input
 *   limit 1 to 100 (default 100); since required for 'handled'
 * @returns {Promise<object[]>} toLeaveRequest(row, { withUser: true }) items; waiting soonest
 *   first day then oldest sent, handled newest decided first; [] without attendance.correct or
 *   before 022
 */
export async function listLeaveForRequests({ viewer, view, since, limit = MAX_LIMIT }) {
  if (!can(viewer, 'attendance.correct')) return [];
  if (view === 'handled' && !(since instanceof Date)) return [];
  const where = {
    ...scopeOf(viewer),
    limit: Math.min(Math.max(Math.trunc(Number(limit)) || MAX_LIMIT, 1), MAX_LIMIT),
  };
  const rows = await guard022Read(
    () =>
      view === 'handled'
        ? pageRepo.listHandledForRequests({ ...where, since })
        : pageRepo.listWaitingForRequests(where),
    [],
  );
  return rows.map((row) => toLeaveRequest(row, { withUser: true }));
}

/**
 * Leave requests decided or cancelled since `since` in Requests' scope (the Overview bar, Q42).
 * @param {{ viewer: object, since: Date }} input
 * @returns {Promise<number>} 0 without attendance.correct and before 022
 */
export async function countHandledLeave({ viewer, since }) {
  if (!can(viewer, 'attendance.correct') || !(since instanceof Date)) return 0;
  return guard022Read(() => pageRepo.countHandledSince({ ...scopeOf(viewer), since }), 0);
}
