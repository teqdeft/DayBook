// The person's bells about leave HR marked, changed or removed (CONTRACT 33, Q43 and open point 3;
// a review finding: only the marked link had a test): marked and changed open My leave at the
// entry (`/leave?entry=<id>`); removed leave is gone from My leave, so its bell keeps 1.15's link,
// Today while the leave isn't over, else My log on the month it starts, even if an id is passed;
// a bell with no entry id falls back to the same day link. The title and body pass through.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/modules/notifications', () => ({ notifications: { notify } }));

const { tellPersonOfLeave } = await import('@/modules/attendance/leaveBells');

const TODAY = '2026-11-19';
const COMING = { fromDate: '2026-11-23', toDate: '2026-11-24' };
const PAST = { fromDate: '2026-10-30', toDate: '2026-11-02' };
const TRX = { name: 'trx' };

/** The link of the one bell a call sends, after checking the rest of it. */
async function linkOf(type, { entryId = 17, entry = COMING } = {}) {
  notify.mockClear();
  const input = { person: { id: 5 }, type, title: 'T', body: 'B', entryId, entry, today: TODAY };
  await tellPersonOfLeave(input, TRX);
  expect(notify).toHaveBeenCalledTimes(1);
  const [bell, trx] = notify.mock.calls[0];
  expect(trx).toBe(TRX);
  expect(bell).toMatchObject({ userIds: [5], type, title: 'T', body: 'B' });
  return bell.link;
}

beforeEach(() => notify.mockClear());

describe('tellPersonOfLeave links [Q43]', () => {
  it('marked and changed open My leave at the entry', async () => {
    expect(await linkOf('leave.marked')).toBe('/leave?entry=17');
    expect(await linkOf('leave.changed')).toBe('/leave?entry=17');
    expect(await linkOf('leave.changed', { entry: PAST })).toBe('/leave?entry=17');
  });

  it("removed keeps 1.15's day link, even with an id", async () => {
    expect(await linkOf('leave.removed', { entryId: null })).toBe('/today');
    expect(await linkOf('leave.removed', { entryId: 17 })).toBe('/today');
    expect(await linkOf('leave.removed', { entryId: null, entry: PAST })).toBe(
      '/log?month=2026-10',
    );
    // Leave that ends today isn't over yet.
    const endsToday = { fromDate: '2026-11-18', toDate: TODAY };
    expect(await linkOf('leave.removed', { entryId: null, entry: endsToday })).toBe('/today');
  });

  it('a bell without an entry id falls back to the day link', async () => {
    expect(await linkOf('leave.changed', { entryId: null })).toBe('/today');
    expect(await linkOf('leave.marked', { entryId: null, entry: PAST })).toBe('/log?month=2026-10');
  });
});
