// HR and Admins decide on leave requests (CONTRACT 30, item 1, L7 to L9, L11): approve creates
// the entry through Mark leave's own insert (day rules ran, leave.create audited, one
// leave_request.approved bell, no leave.marked); HR changes type, dates, part and pay ("The days
// differ"); a failure after the insert rolls everything back; overlap with an entry and with
// another waiting request; own, an Admin's, a deactivated person's, a PM's or an untracked
// person's request; already handled; decline with and without a reply (never in the audit); HR's
// card and badge; Mark leave over a waiting request it covers (a half day only the same half), over
// part of one (other days, the other half, a full day under a half day), and without 022.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { resetMigration022WarningForTests } from '@/modules/attendance/migration022';
import { resetMigration023WarningForTests } from '@/modules/attendance/migration023';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';

// A failure after the insert: the approved bell throws while `failApproved.on` is set.
const failApproved = vi.hoisted(() => ({ on: false }));
vi.mock('@/modules/notifications', async (importOriginal) => {
  const original = await importOriginal();
  const notify = async (input, trx) => {
    if (failApproved.on && input.type === 'leave_request.approved') throw new Error('boom');
    return original.notifications.notify(input, trx);
  };
  return { ...original, notifications: { ...original.notifications, notify } };
});

// Thursday 10 December 2026, 9:00 AM in India.
const NOW = '2026-12-10T03:30:00Z';
const TODAY = '2026-12-10';
const MON = '2026-12-14';
const TUE = '2026-12-15';
const WED = '2026-12-16';
const at = (clock, date = TODAY) => new Date(`${date}T${clock}:00+05:30`);

let neha;
let anjali;
let ceo;
let meera;
let simran;
let rahul;

async function code(promise) {
  try {
    await promise;
  } catch (error) {
    return { code: error.code, message: error.message, fields: error.fields };
  }
  return { code: 'OK' };
}

const ask = (user, input) =>
  attendance.requestLeave({ user, leaveType: 'casual', fromDate: MON, ...input });
const approve = (actor, id, input = {}) =>
  attendance.approveLeaveRequest({
    actor,
    id,
    fromDate: MON,
    part: 'full',
    paid: true,
    leaveType: 'casual',
    ...input,
  });
const card = (viewer) => attendance.listLeaveRequests({ viewer });
const ids = (list) => list.items.map((item) => item.id);
const gone = { code: 'NOT_FOUND', message: 'That request no longer exists.' };

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    timezone: 'Asia/Kolkata',
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
  });
  await db('users').update({ status: 'deactivated' });
  neha = await createUser({ name: 'Neha Kapoor', role: 'hr' });
  anjali = await createUser({ name: 'Anjali Rao', role: 'hr' });
  ceo = await createUser({ name: 'Ravi Admin', role: 'admin', tracksAttendance: false });
  meera = await createUser({ name: 'Meera Nair', role: 'admin' });
  simran = await createUser({ name: 'Simran Kaur' });
  rahul = await createUser({ name: 'Rahul Verma' });
});

beforeEach(async () => {
  setNowForTests(NOW);
  attendance.clearCompanyDayCache();
  for (const table of [
    'leaveRequests',
    'notifications',
    'auditLogs',
    'attendance',
    'leaveEntries',
    'wfhRequests',
  ]) {
    await db(table).delete();
  }
  await db('users')
    .whereIn('id', [simran.id, rahul.id])
    .update({ role: 'employee', status: 'active', tracksAttendance: true });
});

afterAll(() => setNowForTests(null));

describe('approve (L7, L11)', () => {
  it('marks the leave as Mark leave does, links it, and tells the person once', async () => {
    const request = await ask(simran, { fromDate: TODAY, part: 'first_half', reason: 'Dentist' });
    // She came in at 13:45, before the split: late until the first half is leave.
    await db('attendance').insert({
      userId: simran.id,
      workDate: TODAY,
      checkInAt: at('13:45'),
      location: 'office',
      officeVerified: true,
      lateMinutes: 255,
      isWorkingDay: true,
      checkoutStatus: 'open',
      source: 'self',
    });
    await db('notifications').delete();
    const result = await approve(neha, request.id, { fromDate: TODAY, part: 'first_half' });
    expect(result.request).toMatchObject({
      id: request.id,
      status: 'approved',
      decidedBy: { id: neha.id, name: 'Neha Kapoor' },
      entry: { id: result.entry.id, fromDate: TODAY, toDate: TODAY, part: 'first_half' },
      user: { id: simran.id, name: 'Simran Kaur' },
    });
    expect(result.entry).toMatchObject({ fromDate: TODAY, part: 'first_half', paid: true });
    expect((await db('attendance').where({ userId: simran.id }).first()).lateMinutes).toBe(0);
    const actions = (await db('auditLogs').orderBy('id')).map((row) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining(['leave.create', 'attendance.day_rules', 'leave_request.approve']),
    );
    const audit = await db('auditLogs').where({ action: 'leave_request.approve' }).first();
    expect(JSON.parse(audit.after)).toEqual({
      leaveEntryId: result.entry.id,
      fromDate: TODAY,
      toDate: TODAY,
      part: 'first_half',
      fromTime: null,
      toTime: null,
    });
    expect(audit.after).not.toMatch(/casual|Dentist/);
    const bells = await db('notifications');
    expect(bells).toHaveLength(1);
    expect(bells[0]).toMatchObject({
      userId: simran.id,
      type: 'leave_request.approved',
      title: 'Leave approved for Thu, 10 Dec, first half',
      body: 'Casual, paid.',
      link: `/leave?request=${request.id}`,
    });
  });

  it('takes HR’s own type, days, part and pay; the person hears the days differ', async () => {
    const request = await ask(simran, { toDate: WED, reason: 'Trip' });
    const { entry } = await approve(neha, request.id, {
      toDate: TUE,
      paid: false,
      leaveType: 'other',
      note: 'Payroll: one unpaid day',
    });
    expect(entry).toMatchObject({ fromDate: MON, toDate: TUE, paid: false, leaveType: 'other' });
    const bell = await db('notifications').where({ type: 'leave_request.approved' }).first();
    expect(bell).toMatchObject({
      title: 'Leave approved for Mon, 14 – Tue, 15 Dec',
      body: 'Other, unpaid. The days differ from your request.',
    });
    expect(JSON.stringify(bell)).not.toContain('Payroll');
    const mine = await attendance.listMyLeaveRequests({ user: simran });
    expect(mine[0]).toMatchObject({ status: 'approved', entry: { toDate: TUE } });
    expect(JSON.stringify(mine)).not.toMatch(/Payroll|unpaid|"paid"/);
  });

  it('rolls back the entry, the status and the audits when a later step fails', async () => {
    const request = await ask(simran, {});
    failApproved.on = true;
    try {
      expect((await code(approve(neha, request.id))).message).toBe('boom');
    } finally {
      failApproved.on = false;
    }
    expect(await db('leaveEntries').count({ n: '*' }).first()).toEqual({ n: 0 });
    expect((await db('leaveRequests').where({ id: request.id }).first()).status).toBe('waiting');
    expect(
      await db('auditLogs').whereIn('action', ['leave.create', 'leave_request.approve']),
    ).toEqual([]);
  });

  it('refuses an overlap with their leave or with another waiting request', async () => {
    const first = await ask(simran, { toDate: TUE });
    await attendance.createLeave({ actor: neha, userId: simran.id, fromDate: WED, part: 'full' });
    expect(await code(approve(neha, first.id, { toDate: WED }))).toEqual({
      code: 'CONFLICT',
      message: 'Simran Kaur already has leave on Wed, 16 Dec.',
      fields: { fromDate: 'Simran Kaur already has leave on Wed, 16 Dec.' },
    });
    const later = await ask(rahul, { fromDate: '2026-12-21' });
    await ask(rahul, { fromDate: '2026-12-23' });
    const message = 'Rahul also asked for leave on Wed, 23 Dec. Decide that request first.';
    expect(
      await code(approve(neha, later.id, { fromDate: '2026-12-21', toDate: '2026-12-23' })),
    ).toEqual({ code: 'CONFLICT', message, fields: { fromDate: message } });
    expect(await db('leaveEntries').where({ userId: rahul.id })).toEqual([]);
  });

  it('own, an Admin’s for HR, and a decided one', async () => {
    const own = await ask(neha, {});
    expect(await code(approve(neha, own.id))).toMatchObject({
      code: 'FORBIDDEN',
      message: "You can't handle your own request.",
    });
    expect(await code(attendance.declineLeaveRequest({ actor: neha, id: own.id }))).toMatchObject({
      code: 'FORBIDDEN',
    });
    expect((await approve(anjali, own.id)).request.status).toBe('approved');
    const admins = await ask(meera, {});
    expect(await code(approve(neha, admins.id))).toMatchObject(gone);
    expect(ids(await card(neha))).not.toContain(admins.id);
    expect(ids(await card(ceo))).toContain(admins.id);
    await attendance.declineLeaveRequest({ actor: ceo, id: admins.id });
    expect(await code(approve(ceo, admins.id))).toEqual({
      code: 'REQUEST_ALREADY_HANDLED',
      message: 'This request was already decided or cancelled.',
      fields: undefined,
    });
    expect(await code(approve(neha, 999999))).toMatchObject(gone);
  });

  it('a person who left, became a PM or stopped tracking: off the card and badge, NOT_FOUND', async () => {
    const request = await ask(simran, {});
    expect(await attendance.countWaitingLeave({ viewer: neha })).toBe(1);
    for (const change of [{ status: 'deactivated' }, { role: 'pm' }, { tracksAttendance: false }]) {
      await db('users').where({ id: simran.id }).update(change);
      expect(ids(await card(neha))).toEqual([]);
      expect(await attendance.countWaitingLeave({ viewer: neha })).toBe(0);
      expect(await code(approve(neha, request.id))).toMatchObject(gone);
      expect(
        await code(attendance.declineLeaveRequest({ actor: neha, id: request.id })),
      ).toMatchObject(gone);
      await db('users')
        .where({ id: simran.id })
        .update({ status: 'active', role: 'employee', tracksAttendance: true });
    }
    // Able to ask again: it counts again, never cancelled.
    expect(await attendance.countWaitingLeave({ viewer: neha })).toBe(1);
  });
});

describe('decline (L9) and the card', () => {
  it('with and without a reply; the reply reaches the person, never the audit', async () => {
    const first = await ask(simran, { reason: 'Wedding' });
    const declined = await attendance.declineLeaveRequest({
      actor: neha,
      id: first.id,
      reply: '  Team offsite that week.  ',
    });
    expect(declined).toMatchObject({ status: 'declined', reply: 'Team offsite that week.' });
    const bell = await db('notifications').where({ type: 'leave_request.declined' }).first();
    expect(bell).toMatchObject({
      userId: simran.id,
      title: 'Leave declined for Mon, 14 Dec',
      body: 'Team offsite that week.',
      link: `/leave?request=${first.id}`,
    });
    const audit = await db('auditLogs').where({ action: 'leave_request.decline' }).first();
    expect(JSON.parse(audit.after)).toEqual({
      fromDate: MON,
      toDate: MON,
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    expect(`${audit.before}${audit.after}`).not.toMatch(/offsite|Wedding|casual/);
    const second = await ask(simran, { fromDate: TUE });
    expect((await attendance.declineLeaveRequest({ actor: neha, id: second.id })).reply).toBeNull();
    expect(
      await code(
        attendance.declineLeaveRequest({ actor: neha, id: second.id, reply: 'x'.repeat(301) }),
      ),
    ).toMatchObject({ fields: { reply: 'Keep the reply to 300 characters or fewer.' } });
  });

  it('lists waiting first (soonest), then handled in the last 7 days; counts what the viewer may decide', async () => {
    setNowForTests('2026-12-01T06:00:00Z');
    const old = await ask(rahul, { fromDate: '2026-12-02' });
    await attendance.declineLeaveRequest({ actor: neha, id: old.id });
    setNowForTests(NOW);
    const later = await ask(simran, { fromDate: WED });
    const sooner = await ask(rahul, { fromDate: MON });
    const own = await ask(neha, { fromDate: TUE });
    const handled = await ask(simran, { fromDate: '2026-12-21' });
    await attendance.declineLeaveRequest({ actor: neha, id: handled.id });
    const list = await card(neha);
    expect(ids(list)).toEqual([sooner.id, own.id, later.id, handled.id]);
    expect(list).toMatchObject({ total: 4, waiting: 2 });
    expect(list.items[0].user).toMatchObject({ id: rahul.id, name: 'Rahul Verma', initials: 'RV' });
    expect(await attendance.countWaitingLeave({ viewer: neha })).toBe(2);
    expect(await attendance.countWaitingLeave({ viewer: anjali })).toBe(3);
    expect(await attendance.listLeaveRequests({ viewer: simran })).toEqual({
      items: [],
      total: 0,
      waiting: 0,
    });
  });
});

describe('Mark leave answers covered requests (L8)', () => {
  it('a request inside the new leave is approved and linked, with one bell', async () => {
    const covered = await ask(simran, { fromDate: TUE });
    const partly = await ask(simran, { fromDate: '2026-12-17', toDate: '2026-12-18' });
    await db('notifications').delete();
    const entry = await attendance.createLeave({
      actor: neha,
      userId: simran.id,
      fromDate: MON,
      toDate: '2026-12-17',
      part: 'full',
    });
    const row = await db('leaveRequests').where({ id: covered.id }).first();
    expect(row).toMatchObject({ status: 'approved', decidedBy: neha.id, leaveEntryId: entry.id });
    expect((await db('leaveRequests').where({ id: partly.id }).first()).status).toBe('waiting');
    const audit = await db('auditLogs').where({ action: 'leave_request.approve' });
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0].after)).toEqual({
      leaveEntryId: entry.id,
      fromDate: TUE,
      toDate: TUE,
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    const bells = await db('notifications');
    expect(bells.map((bell) => bell.type)).toEqual(['leave.marked']);
  });

  it('a half-day leave answers only a request for that same half of that day', async () => {
    const otherHalf = await ask(simran, { part: 'second_half' });
    const fullDay = await ask(rahul);
    const sameHalf = await ask(simran, { fromDate: TUE, part: 'first_half' });
    const mark = (person, fromDate) =>
      attendance.createLeave({ actor: neha, userId: person.id, fromDate, part: 'first_half' });
    await mark(simran, MON);
    await mark(rahul, MON);
    const tuesday = await mark(simran, TUE);
    const status = async (id) =>
      db('leaveRequests').where({ id }).first('status', 'leaveEntryId', 'decidedBy');
    const waiting = { status: 'waiting', leaveEntryId: null, decidedBy: null };
    expect(await status(otherHalf.id)).toEqual(waiting);
    expect(await status(fullDay.id)).toEqual(waiting);
    expect(await status(sameHalf.id)).toEqual({
      status: 'approved',
      leaveEntryId: tuesday.id,
      decidedBy: neha.id,
    });
    expect(await db('auditLogs').where({ action: 'leave_request.approve' })).toHaveLength(1);
    const hr = await card(neha);
    expect(hr.waiting).toBe(2);
    expect(hr.items.filter((item) => item.status === 'waiting').map((item) => item.id)).toEqual(
      expect.arrayContaining([otherHalf.id, fullDay.id]),
    );
  });

  it('a full-day leave answers a half-day request inside its days', async () => {
    const half = await ask(simran, { fromDate: TUE, part: 'second_half' });
    const entry = await attendance.createLeave({
      actor: neha,
      userId: simran.id,
      fromDate: MON,
      toDate: TUE,
      part: 'full',
    });
    const row = await db('leaveRequests').where({ id: half.id }).first();
    expect(row).toMatchObject({ status: 'approved', leaveEntryId: entry.id });
  });

  it('works as in 1.14 with migration 022 rolled down (one warning each for 022 and 023)', async () => {
    // Rolling 022 down takes 023 (CONTRACT 32) down first: its guard warns once too.
    resetMigration022WarningForTests();
    resetMigration023WarningForTests();
    const warn = vi.spyOn(logger, 'warn');
    await rollBackTo(db, '022_leave_requests.js');
    try {
      const entry = await attendance.createLeave({
        actor: neha,
        userId: simran.id,
        fromDate: MON,
        part: 'full',
      });
      expect(entry).toMatchObject({ fromDate: MON, toDate: MON });
      await attendance.createLeave({ actor: neha, userId: rahul.id, fromDate: MON, part: 'full' });
    } finally {
      await db.migrate.latest();
      vi.restoreAllMocks();
    }
    const warnings = warn.mock.calls.filter(([message]) => /1\.15 database update/.test(message));
    expect(warnings.map(([message]) => /leave by hours/.test(message)).sort()).toEqual([
      false,
      true,
    ]);
    expect(await db('leaveEntries').count({ n: '*' }).first()).toEqual({ n: 2 });
  });
});
