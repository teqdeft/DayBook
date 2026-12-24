// Requests' leave (CONTRACT 33, Q31 to Q33, Q42): attendance.listLeaveForRequests reads the waiting
// requests and those decided or cancelled since a time as separate reads, so 31 handled requests
// never push a waiting one out of its list; never the viewer's own, an Admin's only for an Admin,
// waiting ones only of people who can ask now; nothing without attendance.correct.
// attendance.countHandledLeave counts the handled ones in the same scope (Overview's bar). Before
// migration 022 both answer [] or 0 and nothing throws.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { resetMigration022WarningForTests } from '@/modules/attendance/migration022';
import { resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import { NOW, addLeave, at, clearRequests, makePeople } from './requestsKit.js';

const SINCE = at('2026-11-23', '00:00');

let p;

const idsOf = (rows) => rows.map((row) => row.id);
const waitingFor = (viewer, limit) =>
  attendance.listLeaveForRequests({ viewer, view: 'waiting', limit });
const handledFor = (viewer, since = SINCE, limit) =>
  attendance.listLeaveForRequests({ viewer, view: 'handled', since, limit });

/** Decided by Anjali at `when` (approved unless `status` says otherwise). */
const decided = (when, status = 'approved', by = p.anjali) => ({
  status,
  decidedBy: by.id,
  decidedAt: when,
});

beforeAll(async () => {
  await resetDatabase();
  p = await makePeople();
});

beforeEach(async () => {
  setNowForTests(NOW);
  await clearRequests();
});

afterAll(() => setNowForTests(null));

describe('waiting and handled are separate reads [Q31, Q32, Q33]', () => {
  it("keeps a waiting request when 31 were handled, never the viewer's own", async () => {
    const waiting = await addLeave(p.harsh, '2026-12-28');
    const own = await addLeave(p.neha, '2026-12-29');
    const handled = [];
    for (let day = 1; day <= 31; day += 1) {
      const date = `2026-12-${String(day).padStart(2, '0')}`;
      handled.push(await addLeave(p.rahul, date, decided(at('2026-12-22', '10:00'))));
    }
    expect(idsOf(await waitingFor(p.neha))).toEqual([waiting]);
    expect(idsOf(await waitingFor(p.anjali))).toEqual([waiting, own]);
    const answer = await handledFor(p.neha);
    expect(answer).toHaveLength(31);
    expect(idsOf(answer).sort((a, b) => a - b)).toEqual(handled);
    // A limit caps one view, never the other.
    expect(await handledFor(p.neha, SINCE, 5)).toHaveLength(5);
    expect(idsOf(await waitingFor(p.neha, 1))).toEqual([waiting]);
  });

  it('orders waiting by first day then oldest sent, handled by newest decided first', async () => {
    const later = await addLeave(p.pooja, '2026-12-31');
    const sooner = await addLeave(p.rahul, '2026-12-24', { createdAt: at('2026-12-22', '19:05') });
    const soonerOlder = await addLeave(p.harsh, '2026-12-24');
    const first = await addLeave(p.harsh, '2026-12-01', decided(at('2026-12-01', '09:00')));
    const declined = await addLeave(p.rahul, '2027-01-04', {
      ...decided(at('2026-12-22', '11:35'), 'declined', p.neha),
      reply: 'Year-end release',
    });
    const cancelled = await addLeave(p.pooja, '2026-12-14', {
      ...decided(at('2026-12-11', '10:30'), 'cancelled', p.pooja),
    });
    expect(idsOf(await waitingFor(p.anjali))).toEqual([soonerOlder, sooner, later]);
    const handled = await handledFor(p.anjali);
    expect(idsOf(handled)).toEqual([declined, cancelled, first]);
    expect(handled[0]).toMatchObject({
      status: 'declined',
      reply: 'Year-end release',
      decidedBy: { id: p.neha.id, name: 'Neha Gupta' },
      user: { id: p.rahul.id, name: 'Rahul Menon' },
    });
    expect(handled[0]).not.toHaveProperty('note');
  });

  it("reaches 00:00 on the given day and not a minute before; an Admin's only for Admins", async () => {
    const edge = await addLeave(p.harsh, '2026-11-30', decided(SINCE));
    await addLeave(p.harsh, '2026-11-27', decided(at('2026-11-22', '23:59')));
    const admins = await addLeave(
      p.meera,
      '2026-12-10',
      decided(at('2026-12-09', '10:00'), 'approved', p.vikram),
    );
    expect(idsOf(await handledFor(p.neha))).toEqual([edge]);
    expect(idsOf(await handledFor(p.vikram))).toEqual([admins, edge]);
    expect(idsOf(await handledFor(p.meera))).toEqual([edge]);
  });

  it('lists waiting requests only of people who can ask now, and nothing without attendance.correct', async () => {
    const harsh = await addLeave(p.harsh, '2026-12-28');
    await addLeave(p.riya, '2026-12-28'); // a PM doesn't check in: can't ask now
    expect(idsOf(await waitingFor(p.meera))).toEqual([harsh]);
    expect(await waitingFor(p.riya)).toEqual([]);
    expect(await waitingFor(p.harsh)).toEqual([]);
    expect(await handledFor(p.riya)).toEqual([]);
    // Handled needs its since.
    expect(await attendance.listLeaveForRequests({ viewer: p.neha, view: 'handled' })).toEqual([]);
  });
});

describe('countHandledLeave [Q42]', () => {
  it('counts what was decided or cancelled since the time, in the same scope', async () => {
    await addLeave(p.harsh, '2026-12-01', decided(at('2026-12-01', '09:00')));
    await addLeave(p.rahul, '2026-12-02', decided(at('2026-12-02', '09:00'), 'declined'));
    await addLeave(p.pooja, '2026-12-03', decided(at('2026-12-02', '10:00'), 'cancelled', p.pooja));
    await addLeave(p.harsh, '2026-11-02', decided(at('2026-11-02', '09:00'))); // before since
    await addLeave(p.neha, '2026-12-04', decided(at('2026-12-03', '09:00'), 'approved', p.meera));
    await addLeave(p.meera, '2026-12-05', decided(at('2026-12-04', '09:00'), 'approved', p.vikram));
    await addLeave(p.harsh, '2026-12-28'); // waiting
    const since = at('2026-12-01', '00:00');
    expect(await attendance.countHandledLeave({ viewer: p.neha, since })).toBe(3);
    expect(await attendance.countHandledLeave({ viewer: p.anjali, since })).toBe(4);
    expect(await attendance.countHandledLeave({ viewer: p.vikram, since })).toBe(5);
    expect(await attendance.countHandledLeave({ viewer: p.riya, since })).toBe(0);
    expect(await attendance.countHandledLeave({ viewer: p.neha })).toBe(0);
  });
});

describe('before migration 022 [Q31]', () => {
  it('answers [] and 0, and nothing throws', async () => {
    await rollBackTo(db, '022_leave_requests.js');
    resetMigration022WarningForTests();
    try {
      expect(await waitingFor(p.neha)).toEqual([]);
      expect(await handledFor(p.neha)).toEqual([]);
      expect(await attendance.countHandledLeave({ viewer: p.meera, since: SINCE })).toBe(0);
    } finally {
      await db.migrate.latest();
    }
  });
});
