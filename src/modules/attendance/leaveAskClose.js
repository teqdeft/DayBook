// Mark leave answers the waiting requests it covers (CONTRACT 30, L8). When HR marks leave that
// wholly holds a waiting request of the person (all its days and, for a half-day leave, the same
// half of that day), that request is answered by it: approved, linked to the new entry and
// audited, inside Mark leave's own transaction. Nobody gets an extra bell: Mark leave's own notice
// (leave.marked) is the answer. A request that only partly overlaps the new leave stays waiting
// (the other half of the day, a full day under a half-day leave, or days outside it); its Approve
// then answers the overlap. Before migration 022 the locking read fails with errno 1146 on
// leave_requests; MySQL and MariaDB end only that statement, so the guard answers 0 and Mark
// leave's transaction goes on as in 1.14. Leave by hours (CONTRACT 32 H14): a one-day leave that
// isn't a full day covers a request when the request's window lies inside its own (a first half
// covers 10:00 to 11:00; 9:30 to 11:30 doesn't cover the first half). Approve and Change leave
// never close other requests (L8): only createLeave calls this.
import { nowDate } from '@/lib/time';
import { audit } from '@/modules/audit';
import * as askRepo from './leaveAskRepo';
import { askSnapshot } from './leaveAskRules';
import { leaveWindow, windowInside } from './leaveHours';
import { guard022Read } from './migration022';

/**
 * True when the leave covers the request (H14): a full day (or more) every request inside its
 * days; a half or hours (one day) a request whose window lies inside its window. Windows: full =
 * the shift, first half = shift start to split, second half = split to shift end, hours = from to.
 */
function covers(leave, request, { shiftStart, shiftEnd, split }) {
  if (leave.part === 'full' || leave.fromDate !== leave.toDate) return true;
  const windowOf = (item) => leaveWindow({ leave: item, shiftStart, shiftEnd, split });
  const [outer, inner] = [windowOf(leave), windowOf(request)];
  return Boolean(outer && inner) && windowInside(inner, outer);
}

/**
 * Approves and links the person's waiting requests that the new leave wholly covers: inside
 * fromDate..toDate and, when the leave is a half day or hours, inside its window (H14), locked by
 * askRepo.lockCovered and tested here under that lock. Called only by createLeave, inside its
 * transaction, right after the insert.
 * @param {import('knex').Knex.Transaction} trx Mark leave's transaction
 * @param {{ actor: { id: number }, userId: number, fromDate: string, toDate: string,
 *   part: 'full' | 'first_half' | 'second_half' | 'hours', fromTime?: string | null,
 *   toTime?: string | null, shift: { shiftStart: string, shiftEnd: string, split: string },
 *   entryId: number, ip?: string | null }} input the leave as checked (part 'hours' with its
 *   times); shift = leaveHoursWrite.js shiftFor's
 * @returns {Promise<number>} how many requests it answered (0 before migration 022)
 */
export async function closeCoveredWaiting(trx, { actor, userId, entryId, ip, shift, ...leave }) {
  const { fromDate, toDate } = leave;
  return guard022Read(async () => {
    const found = await askRepo.lockCovered({ userId, fromDate, toDate }, trx);
    const rows = found.filter((request) => covers(leave, request, shift));
    if (rows.length === 0) return 0;
    const at = nowDate();
    const changes = {
      status: 'approved',
      decidedBy: actor.id,
      decidedAt: at,
      leaveEntryId: entryId,
      updatedAt: at,
    };
    await askRepo.updateWaitingMany(
      rows.map((row) => row.id),
      changes,
      trx,
    );
    for (const row of rows) {
      await audit.log(
        {
          actorId: actor.id,
          action: 'leave_request.approve',
          entityType: 'leave_request',
          entityId: row.id,
          before: { status: 'waiting' },
          after: { leaveEntryId: entryId, ...askSnapshot(row) },
          ip,
        },
        trx,
      );
    }
    return rows.length;
  }, 0);
}
