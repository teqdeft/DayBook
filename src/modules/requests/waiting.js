// The waiting requests of one kind for one viewer (CONTRACT 33, Q31, Q32), each through its own
// module's service, as RequestItems: leave (attendance.listLeaveForRequests: people who can ask
// now, an Admin's only for Admins), work from home whose last day is today or later
// (listWfhRequests), corrections (listCorrections), report edits (the viewer's people, Admins
// everyone) and new projects (every handler). The viewer's own request of any kind is left out
// here, so nobody sees their own on Requests (project requests had no own filter before).
import { attendance } from '@/modules/attendance';
import { projects } from '@/modules/projects';
import { reports } from '@/modules/reports';
import { users } from '@/modules/users';
import { correctionItem, editItem, leaveItem, projectItem, wfhItem } from './items';
import { KIND_LIMIT, kindsFor } from './kinds';

export { dayOf } from './items';
export { orderWaiting } from './order';

/** The requesters' managers now (one read), for the edits' Seen by rule (Q24). */
async function managersOf(rows) {
  const ids = [...new Set(rows.map((row) => Number(row.requester?.id)).filter(Boolean))];
  const people = await users.findByIds(ids);
  return new Map(people.map((person) => [Number(person.id), person.reportsToId ?? null]));
}

/**
 * Project requests: the page's read adds `hasEntries` (one small query each, needed by Decline);
 * a Seen check (`light`) reads the list without it.
 */
async function pendingProjects(viewer, light) {
  if (!light) return projects.listPendingRequestsFor(viewer);
  return (await projects.listRequests({ user: viewer, status: 'pending', limit: KIND_LIMIT })).rows;
}

/** Each kind's read, as RequestItems (before the own filter). */
const READS = {
  async leave(viewer, { tz }) {
    const rows = await attendance.listLeaveForRequests({ viewer, view: 'waiting' });
    return rows.map((row) => leaveItem(row, tz));
  },
  async wfh(viewer, { tz, today }) {
    // handledSince = today keeps the pending ones whose last day is today or later (Q32).
    const list = await attendance.listWfhRequests({
      viewer,
      status: 'pending',
      handledSince: today,
      limit: KIND_LIMIT,
    });
    return list.items.map((row) => wfhItem(row, { tz, today }));
  },
  async correction(viewer, { tz }) {
    const list = await attendance.listCorrections({ status: 'pending', viewer, limit: KIND_LIMIT });
    return list.items.map((row) => correctionItem(row, tz));
  },
  async edit(viewer, { tz, light }) {
    const rows = await reports.listPendingEditRequestsFor(viewer);
    const managers = light ? new Map() : await managersOf(rows);
    return rows.map((row) => editItem(row, tz, managers.get(Number(row.requester?.id))));
  },
  async project(viewer, { tz, light }) {
    return (await pendingProjects(viewer, light)).map((row) => projectItem(row, tz));
  },
};

/**
 * One kind's waiting requests for the viewer (Q31, Q32), the viewer's own left out.
 * @param {string} kind @param {object} viewer
 * @param {{ today: string, tz: string, light?: boolean }} ctx the company's day and zone; `light`
 *   (the Seen check) skips what only the page needs (projects' hasEntries, edits' managers)
 * @returns {Promise<object[]>} RequestItems in their read's order; [] when the kind isn't the
 *   viewer's; at most KIND_LIMIT
 */
export async function waitingOf(kind, viewer, ctx) {
  if (!kindsFor(viewer).includes(kind)) return [];
  const items = await READS[kind](viewer, ctx);
  return items
    .filter((item) => item.status === 'waiting' && item.person.id !== Number(viewer.id))
    .slice(0, KIND_LIMIT);
}
