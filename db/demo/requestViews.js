// Daybook 1.16 (CONTRACT 33, Data): who has seen the waiting requests, so Requests shows New and
// "Seen by" and My leave shows "Seen by HR" on the demo day:
// - Neha Gupta (HR) saw Harsh's hours request today at 10:12, and Pooja's and Rahul's leave
//   requests and both waiting corrections at 9:20.
// - Meera Pillai (Admin) saw Rahul's leave request at 9:40 and the newer waiting report edit
//   (Ankit's) at 10:20.
// - Anjali Bose (HR) saw the three waiting leave requests and both waiting corrections at 11:00.
// Nobody saw the older report edit (Vishal's) or the project request, so they keep New. The demo
// has no waiting work from home request. A view is never before its request was sent: one sent
// after the time above (Rohit's correction, sent at 10:15) is seen five minutes after it came.
// No bell or audit rows: a view writes neither.
//
// The rows go in only once migration 024 is in: the seed also runs on a database before it, where
// the insert fails with "no such table" naming request_views (errno 1146, the app's own guard,
// requests/migration024.js) and the seed goes on without them.
import { isMissing024 } from '@/modules/requests/migration024';

/** A view that would come before its request is moved to five minutes after it was sent. */
const AFTER_SENT_MS = 5 * 60 * 1000;

/** The time of a view: the given clock today, never before the request was sent. */
function seenAtOf(ctx, clock, request) {
  const at = ctx.when(0, clock);
  const sent = new Date(request.createdAt).getTime();
  return at.getTime() > sent ? at : new Date(sent + AFTER_SENT_MS);
}

/** The person's waiting leave request (each demo person has at most one). */
function waitingLeaveOf(ctx, leaveRequests, key) {
  const person = ctx.users.get(key);
  const request = leaveRequests.find((row) => row.userId === person.id && row.status === 'waiting');
  if (!request) throw new Error(`Demo data: ${key} has no waiting leave request`);
  return request;
}

/**
 * The views, in the order above.
 * @param {{ users: Map<string, { id: number }>, when: (offset: number, clock: string) => Date }} ctx
 * @param {{ leaveRequests: object[], editRequests: object[], corrections: object[] }} rows the
 *   demo's built requests (leave requests: buildLeaveRequests)
 * @returns {Array<{ requestType: string, requestId: number, viewerId: number, seenAt: Date }>}
 */
export function buildRequestViews(ctx, { leaveRequests, editRequests, corrections }) {
  const [pooja, rahul, harsh] = ['pooja', 'rahul', 'harsh'].map((key) =>
    waitingLeaveOf(ctx, leaveRequests, key),
  );
  const waitingFixes = corrections.filter((row) => row.status === 'pending');
  const [newerEdit] = editRequests
    .filter((row) => row.status === 'pending')
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const view = (who, kind, request, clock) => ({
    requestType: kind,
    requestId: request.id,
    viewerId: ctx.users.get(who).id,
    seenAt: seenAtOf(ctx, clock, request),
  });
  return [
    view('neha', 'leave', harsh, '10:12'),
    view('neha', 'leave', pooja, '09:20'),
    view('neha', 'leave', rahul, '09:20'),
    ...waitingFixes.map((row) => view('neha', 'correction', row, '09:20')),
    view('meera', 'leave', rahul, '09:40'),
    view('meera', 'edit', newerEdit, '10:20'),
    ...[pooja, rahul, harsh].map((row) => view('anjali', 'leave', row, '11:00')),
    ...waitingFixes.map((row) => view('anjali', 'correction', row, '11:00')),
  ];
}

/**
 * Writes the views. Before migration 024 the table is missing (errno 1146 naming request_views,
 * the app's own guard): nothing is written and the seed goes on. Safe in the seed's transaction:
 * both servers roll back only the failed statement.
 * @param {import('knex').Knex.Transaction} trx
 * @param {ReturnType<typeof buildRequestViews>} rows
 * @returns {Promise<number>} how many were written (0 before 024)
 */
export async function insertRequestViews(trx, rows) {
  try {
    await trx('requestViews').insert(rows);
    return rows.length;
  } catch (error) {
    if (isMissing024(error)) return 0;
    throw error;
  }
}
