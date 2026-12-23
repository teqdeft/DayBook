// The morning nudge's one read of daily_reports (CONTRACT 30, item 5): many people's report rows
// for one day in one query, by the unique (user_id, work_date) key. The status and the lock times
// only: never the content.
import { db } from '@/lib/db';

/**
 * The report rows of these people for one day.
 * @param {number[]} userIds
 * @param {string} workDate 'YYYY-MM-DD'
 * @param {import('knex').Knex} [trx]
 * @returns {Promise<Array<{ userId: number, status: 'draft' | 'submitted', locksAt: Date,
 *   unlockedUntil: Date | null }>>} people without a row are left out; nothing is read when
 *   `userIds` is empty
 */
export async function listDayReports(userIds, workDate, trx = db) {
  const ids = [...new Set((userIds ?? []).map(Number))].filter(
    (id) => Number.isInteger(id) && id > 0,
  );
  if (ids.length === 0) return [];
  return trx('dailyReports')
    .whereIn('userId', ids)
    .where({ workDate })
    .select('userId', 'status', 'locksAt', 'unlockedUntil');
}
