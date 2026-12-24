// Seen (CONTRACT 33, Q21 to Q28, Q46 to Q48): a handler who had a waiting request on screen for
// 2 s, or pressed Approve or Decline on it, is stored once (the first time stays). A view is
// stored only for a request the viewer may decide now (waitingOf), anything else is dropped
// without an error, so the answer never tells whether a request exists. Handlers see New and the
// first names of the others who may still decide it; the person sees only that one of their
// approvers has (a role, never a name). Before migration 024 every read answers "off" (`ready:
// false`) and a write stores nothing (requests/migration024.js). No audit row, bell or Slack.
import { logger } from '@/lib/logger';
import { firstNameOf } from '@/lib/text';
import { nowDate, workDate } from '@/lib/time';
import { settings } from '@/modules/settings';
import { ATTENDANCE_KINDS, kindsFor } from './kinds';
import { guard024Read, guard024Write } from './migration024';
import { waitingOf } from './waiting';
import * as viewsRepo from './viewsRepo';

/** Names in Seen by are first names (final.md B); '[PM name]' stays whole (lib/text.js). */
export { firstNameOf };

const DEADLOCK = 1213;
const ATTEMPTS = 3;

/** Now cut to the whole second (DATETIME keeps no fractions on either engine). */
const nowToSecond = () => new Date(Math.floor(nowDate().getTime() / 1000) * 1000);

/** The requests named, deduplicated, by kind (only the viewer's kinds). */
function idsByKind(items, kinds) {
  const byKind = new Map();
  for (const { kind, id } of items ?? []) {
    if (!kinds.includes(kind)) continue;
    if (!byKind.has(kind)) byKind.set(kind, new Set());
    byKind.get(kind).add(Number(id));
  }
  return byKind;
}

/**
 * Q21 to Q23: stores the views the viewer may store (Q22: the ids in waitingOf(kind, viewer), one
 * read per kind named); drops the rest silently.
 * @param {{ viewer: object, items: Array<{ kind: string, id: number }> }} input viewsBody
 * @returns {Promise<{ stored: number }>} 0 before 024; never throws for an id out of scope
 */
export async function recordViews({ viewer, items }) {
  const byKind = idsByKind(items, kindsFor(viewer));
  if (byKind.size === 0) return { stored: 0 };
  const tz = (await settings.getAll()).timezone;
  const ctx = { tz, today: workDate(tz), light: true };
  const seenAt = nowToSecond();
  const rows = [];
  for (const [kind, ids] of byKind) {
    const waiting = new Set((await waitingOf(kind, viewer, ctx)).map((item) => item.id));
    for (const id of ids) {
      if (waiting.has(id))
        rows.push({ requestType: kind, requestId: id, viewerId: viewer.id, seenAt });
    }
  }
  if (rows.length === 0) return { stored: 0 };
  return { stored: (await storeViews(rows)) ? rows.length : 0 };
}

/**
 * One insert of the views (guarded for 024). The rows go in key order (viewsRepo), so writers at
 * the same moment don't deadlock; should InnoDB still pick this insert as a deadlock's victim
 * (errno 1213), it runs again, up to 3 times, and then stores nothing: Seen is a hint (Q21), so
 * the POST answers 200 as for a dropped view, never a 500. One statement, so a rerun is safe, and
 * the first view's time stays either way.
 * @param {object[]} rows
 * @returns {Promise<boolean>} false before 024 or after the last deadlock
 */
async function storeViews(rows) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await guard024Write(() => viewsRepo.insertViews(rows));
    } catch (error) {
      if (error?.errno !== DEADLOCK) throw error;
      if (attempt >= ATTEMPTS) {
        logger.warn({ rows: rows.length }, 'Seen views lost a deadlock three times; not stored');
        return false;
      }
    }
  }
}

/**
 * Q24: true when the person who has a view may still decide the request now: active, the kind is
 * one of theirs, not the requester; an Admin's leave, WFH or correction only Admins; a report edit
 * only Admins or the requester's current manager.
 * @param {{ viewerId: number, role: string, status: string }} view
 * @param {{ kind: string, person: { id: number, role: string, reportsToId: number | null } }} item
 */
export function mayDecideNow(view, item) {
  const person = { role: view.role, status: view.status };
  if (view.status !== 'active' || !kindsFor(person).includes(item.kind)) return false;
  if (Number(view.viewerId) === Number(item.person.id)) return false;
  if (ATTENDANCE_KINDS.includes(item.kind) && item.person.role === 'admin') {
    return view.role === 'admin';
  }
  if (item.kind === 'edit') {
    return view.role === 'admin' || Number(view.viewerId) === Number(item.person.reportsToId);
  }
  return true;
}

/** One kind's views of these requests; null before 024. */
function viewsOf(kind, ids) {
  return guard024Read(() => viewsRepo.listViews({ requestType: kind, requestIds: ids }), null);
}

/**
 * Handlers' New and Seen by for one kind's cards (Q24).
 * @param {{ viewer: object, kind: string, items: object[] }} input RequestItems of `kind`
 * @returns {Promise<{ ready: boolean, byId: Record<number, { mine: boolean,
 *   others: string[] }> }>} others = first names (Q24 filter), earliest first; ready false
 *   before 024; [] items answer ready without a query
 */
export async function seenForHandler({ viewer, kind, items }) {
  if (items.length === 0) return { ready: true, byId: {} };
  const views = await viewsOf(
    kind,
    items.map((item) => item.id),
  );
  if (views === null) return { ready: false, byId: {} };
  const byId = {};
  for (const item of items) {
    const mine = views.filter((view) => view.requestId === item.id);
    byId[item.id] = {
      mine: mine.some((view) => view.viewerId === Number(viewer.id)),
      others: mine
        .filter((view) => view.viewerId !== Number(viewer.id) && mayDecideNow(view, item))
        .map((view) => firstNameOf(view.name)),
    };
  }
  return { ready: true, byId };
}

/**
 * The person's Seen for their waiting leave requests (Q25): the earliest view per request by one
 * of their approvers now (active people only).
 * @param {{ approverIds: number[], ids: number[] }} input getLeavePage's approverIds and the
 *   Waiting rows' request ids
 * @returns {Promise<{ ready: boolean, byId: Record<number, { seenAt: Date }> }>} ready false
 *   before 024; no ids answer ready without a query
 */
export async function seenForPerson({ approverIds, ids }) {
  const requestIds = [...new Set((ids ?? []).map(Number))].filter((id) => id > 0);
  if (requestIds.length === 0) return { ready: true, byId: {} };
  const views = await viewsOf('leave', requestIds);
  if (views === null) return { ready: false, byId: {} };
  const approvers = new Set((approverIds ?? []).map(Number));
  const byId = {};
  for (const view of views) {
    if (byId[view.requestId] || view.status !== 'active') continue;
    if (approvers.has(view.viewerId)) byId[view.requestId] = { seenAt: view.seenAt };
  }
  return { ready: true, byId };
}
