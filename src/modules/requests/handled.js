// The handled requests of one kind for one viewer (CONTRACT 33, Q33): decided or cancelled since
// `since` (00:00 company time, HANDLED_DAYS back), newest decided first. Lists without a since
// option (corrections: an 'approved' and a 'rejected' read; edits; projects) read their newest
// `limit` and are cut in code, so the long files reports/editRequests.js and projects/requests.js
// don't change. Work from home: listWfhRequests({ handledSince }), whose pending ones past their
// last day are 'expired' (nobody decided in time). The viewer's own request is never listed.
import { attendance } from '@/modules/attendance';
import { projects } from '@/modules/projects';
import { reports } from '@/modules/reports';
import { users } from '@/modules/users';
import { correctionItem, editItem, leaveItem, projectItem, wfhItem } from './items';
import { KIND_LIMIT, kindsFor } from './kinds';
import { orderHandled } from './order';

/** True for a time at or after `since`. */
const since = (at, from) => Boolean(at) && new Date(at) >= from;

/** Corrections carry the handler's id only: their names in one read. */
async function handlerNames(rows) {
  const ids = [...new Set(rows.map((row) => Number(row.handledBy)).filter(Boolean))];
  const people = await users.findByIds(ids);
  return new Map(people.map((person) => [Number(person.id), person.name]));
}

/** Each kind's read, as RequestItems (before the own and since filters). */
const READS = {
  async leave(viewer, { since: from, tz, limit }) {
    const rows = await attendance.listLeaveForRequests({
      viewer,
      view: 'handled',
      since: from,
      limit,
    });
    return rows.map((row) => leaveItem(row, tz));
  },
  async wfh(viewer, { sinceDay, today, tz }) {
    // Q33: expired ones whose last day is sinceDay or later (and before today).
    const list = await attendance.listWfhRequests({
      viewer,
      handledSince: sinceDay,
      limit: KIND_LIMIT,
    });
    return list.items.map((row) => wfhItem(row, { tz, today }));
  },
  async correction(viewer, { tz, limit }) {
    const read = (status) => attendance.listCorrections({ status, viewer, limit });
    const [approved, rejected] = await Promise.all([read('approved'), read('rejected')]);
    const rows = [...approved.items, ...rejected.items];
    const names = await handlerNames(rows);
    return rows.map((row) => correctionItem(row, tz, names));
  },
  async edit(viewer, { tz, limit }) {
    const page = await reports.pageEditRequestsFor(viewer, { status: 'handled', limit });
    return page.rows.map((row) => editItem(row, tz));
  },
  async project(viewer, { tz, limit }) {
    const rows = await projects.listHandledRequestsFor(viewer, { limit });
    return rows.map((row) => projectItem(row, tz));
  },
};

/**
 * One kind's handled requests since `since` (Q33), newest decided first.
 * @param {string} kind @param {object} viewer
 * @param {{ since: Date, sinceDay: string, today: string, tz: string, limit?: number }} ctx
 *   sinceDay = the company day `since` starts
 * @returns {Promise<object[]>} RequestItems; at most `limit` (default KIND_LIMIT); [] when the
 *   kind isn't the viewer's
 */
export async function handledOf(kind, viewer, ctx) {
  if (!kindsFor(viewer).includes(kind)) return [];
  const limit = Math.min(Math.max(Math.trunc(Number(ctx.limit)) || KIND_LIMIT, 1), KIND_LIMIT);
  const items = await READS[kind](viewer, { ...ctx, limit });
  const handled = items.filter(
    (item) =>
      item.status !== 'waiting' &&
      item.person.id !== Number(viewer.id) &&
      since(item.decidedAt, ctx.since),
  );
  return orderHandled(handled).slice(0, limit);
}
