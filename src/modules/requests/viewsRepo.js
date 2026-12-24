// Queries of request_views (CONTRACT 33, Data, migration 024), the only file that names the table.
// Before 024 every query throws errno 1146 naming `request_views`; views.js guards them
// (migration024.js), never with the 018 guard. Reads go by the unique key (request_type,
// request_id), one query per kind, never joined into the requests' own reads.
import { db } from '@/lib/db';

/** The unique key's order (request_type, request_id, viewer_id); kinds are lowercase ASCII. */
function byKey(a, b) {
  if (a.requestType !== b.requestType) return a.requestType < b.requestType ? -1 : 1;
  return a.requestId - b.requestId || a.viewerId - b.viewerId;
}

/**
 * Inserts views, keeping an existing row's seen_at (the first view's time stays, Q23): knex
 * `.onConflict(...).merge({ seenAt: seen_at })`, which sends `ON DUPLICATE KEY UPDATE seen_at =
 * seen_at` (MySQL and MariaDB use the unique key). The rows go in the unique key's order, so two
 * writers at the same moment (one person's two tabs, two handlers) lock the key in the same order
 * and never deadlock on each other (errno 1213, review r33: 30 of 80 such calls in the items'
 * own order, 0 sorted).
 * @param {Array<{ requestType: string, requestId: number, viewerId: number, seenAt: Date }>} rows
 * @param {import('knex').Knex | import('knex').Knex.Transaction} [trx]
 * @returns {Promise<void>} nothing for []
 */
export async function insertViews(rows, trx = db) {
  if (rows.length === 0) return;
  await trx('requestViews')
    .insert([...rows].sort(byKey))
    .onConflict(['requestType', 'requestId', 'viewerId'])
    .merge({ seenAt: trx.raw('??', ['seen_at']) });
}

/**
 * Every view of these requests with the viewer, earliest first (seen_at, then id).
 * @param {{ requestType: string, requestIds: number[] }} input [] answers [] without a query
 * @param {import('knex').Knex | import('knex').Knex.Transaction} [trx]
 * @returns {Promise<Array<{ requestId: number, viewerId: number, name: string, role: string,
 *   status: string, seenAt: Date }>>}
 */
export async function listViews({ requestType, requestIds }, trx = db) {
  if (requestIds.length === 0) return [];
  const rows = await trx('requestViews as v')
    .join('users as u', 'u.id', 'v.viewerId')
    .select(['v.requestId', 'v.viewerId', 'u.name', 'u.role', 'u.status', 'v.seenAt'])
    .where('v.requestType', requestType)
    .whereIn('v.requestId', requestIds)
    .orderBy('v.seenAt', 'asc')
    .orderBy('v.id', 'asc');
  return rows.map((row) => ({
    ...row,
    requestId: Number(row.requestId),
    viewerId: Number(row.viewerId),
  }));
}
