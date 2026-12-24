// The person's bells about leave HR marked, changed or removed (CONTRACT 25, item 9; the types
// leave.marked, leave.changed and leave.removed are unchanged). Since CONTRACT 33 (Q43, open point
// 3) a marked or changed leave opens My leave at that leave; removed leave is gone from My leave,
// so its bell keeps 1.15's link. Never HR's note: the callers pass the title and body.
import { notifications } from '@/modules/notifications';

/** 1.15's link: Today while the leave isn't over, else My log on the month it starts. */
function dayLink(entry, today) {
  return entry.toDate >= today ? '/today' : `/log?month=${entry.fromDate.slice(0, 7)}`;
}

/**
 * The person's bell about leave HR marked, changed or removed (CONTRACT 25 types, unchanged).
 * @param {{ person: { id: number }, type: 'leave.marked' | 'leave.changed' | 'leave.removed',
 *   title: string, body: string | null, entryId: number | null, entry: { fromDate: string,
 *   toDate: string }, today: string }} input today = the company's date
 * @param {import('knex').Knex.Transaction} [trx] the write's transaction
 * @returns {Promise<void>} link `/leave?entry=<entryId>` for marked and changed; removed keeps
 *   1.15's `/today` or `/log?month=`
 */
export async function tellPersonOfLeave({ person, type, title, body, entryId, entry, today }, trx) {
  const link =
    type !== 'leave.removed' && entryId ? `/leave?entry=${entryId}` : dayLink(entry, today);
  await notifications.notify({ userIds: [person.id], type, title, body, link }, trx);
}
