// The year in leave words on the server (CONTRACT 30 Copy, the CONTRACT 29 rule; a review fix after
// O last). Today is Monday 21 December 2026 in India: a request for 1 January 2027 reaches HR's
// bell as "… asked for leave on Fri, 1 Jan 2027", and the person's approved and declined bells,
// Mark leave's bells, its overlap answers, the Leave page's `days` and the person month's changes
// carry the year the same way. A range across the year end keeps both years; this year's days
// stay as they were.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

// Monday 21 December 2026, 10:00 AM in India.
const NOW = '2026-12-21T04:30:00Z';

let neha;
let simran;

async function code(promise) {
  try {
    await promise;
  } catch (error) {
    return { code: error.code, message: error.message };
  }
  return { code: 'OK' };
}

const ask = (fromDate, toDate = fromDate) =>
  attendance.requestLeave({ user: simran, leaveType: 'casual', fromDate, toDate });
const mark = (fromDate, toDate = fromDate, part = 'full') =>
  attendance.createLeave({
    actor: neha,
    userId: simran.id,
    fromDate,
    toDate,
    part,
    paid: true,
    leaveType: 'casual',
    ip: null,
  });
const bellsOf = async (user, type) =>
  (await db('notifications').where({ userId: user.id, type }).orderBy('id')).map(
    (row) => row.title,
  );

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    timezone: 'Asia/Kolkata',
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
    payroll_month_start_day: 1,
  });
  await db('users').update({ status: 'deactivated' });
  neha = await createUser({ name: 'Neha Kapoor', role: 'hr' });
  simran = await createUser({ name: 'Simran Kaur' });
});

beforeEach(async () => {
  setNowForTests(NOW);
  attendance.clearCompanyDayCache();
  for (const table of ['leaveRequests', 'notifications', 'auditLogs', 'leaveEntries']) {
    await db(table).delete();
  }
});

afterAll(() => setNowForTests(null));

describe('a request for next year', () => {
  it("HR's bell and the person's approved bell carry the year", async () => {
    const request = await ask('2027-01-01');
    expect(await bellsOf(neha, 'leave_request.created')).toEqual([
      'Simran Kaur asked for leave on Fri, 1 Jan 2027',
    ]);
    const { entry } = await attendance.approveLeaveRequest({
      actor: neha,
      id: request.id,
      fromDate: '2027-01-01',
      part: 'first_half',
      paid: true,
      leaveType: 'casual',
    });
    expect(await bellsOf(simran, 'leave_request.approved')).toEqual([
      'Leave approved for Fri, 1 Jan 2027, first half',
    ]);
    expect(entry.days).toBe('Fri, 1 Jan 2027');
    const audit = await db('auditLogs').where({ action: 'leave_request.approve' }).first();
    expect(audit).toBeTruthy();
  });

  it('a declined range carries it once, at its end', async () => {
    const request = await ask('2027-01-04', '2027-01-08');
    expect(await bellsOf(neha, 'leave_request.created')).toEqual([
      'Simran Kaur asked for leave on Mon, 4 – Fri, 8 Jan 2027',
    ]);
    await attendance.declineLeaveRequest({ actor: neha, id: request.id, reply: null });
    expect(await bellsOf(simran, 'leave_request.declined')).toEqual([
      'Leave declined for Mon, 4 – Fri, 8 Jan 2027',
    ]);
  });

  it('this year and across the year end read as before', async () => {
    await ask('2026-12-28');
    await ask('2026-12-31', '2027-01-01');
    expect(await bellsOf(neha, 'leave_request.created')).toEqual([
      'Simran Kaur asked for leave on Mon, 28 Dec',
      'Simran Kaur asked for leave on Thu, 31 Dec 2026 – Fri, 1 Jan 2027',
    ]);
  });
});

describe('Mark leave in another year', () => {
  it('its bells, overlap answers and Leave page days carry the year', async () => {
    const entry = await mark('2027-01-04', '2027-01-08');
    expect(entry.days).toBe('Mon, 4 – Fri, 8 Jan 2027');
    expect(await code(mark('2027-01-08'))).toEqual({
      code: 'CONFLICT',
      message: 'Simran Kaur already has leave on Fri, 8 Jan 2027.',
    });
    expect(await code(ask('2027-01-07'))).toEqual({
      code: 'CONFLICT',
      message: 'You already have leave on Thu, 7 Jan 2027.',
    });
    await attendance.updateLeave({
      actor: neha,
      id: entry.id,
      toDate: '2027-01-05',
      reason: 'Back sooner',
    });
    await attendance.deleteLeave({ actor: neha, id: entry.id, reason: 'Not needed' });
    expect(await bellsOf(simran, 'leave.marked')).toEqual([
      'Neha Kapoor marked leave for you: Mon, 4 – Fri, 8 Jan 2027',
    ]);
    expect(await bellsOf(simran, 'leave.changed')).toEqual([
      'Neha Kapoor changed your leave: Mon, 4 – Tue, 5 Jan 2027',
    ]);
    expect(await bellsOf(simran, 'leave.removed')).toEqual([
      'Neha Kapoor removed your leave on Mon, 4 – Tue, 5 Jan 2027',
    ]);
    await mark('2027-01-11');
    const list = await attendance.listLeave({ viewer: neha, month: '2027-01' });
    expect(list.items.map((item) => item.days)).toEqual(['Mon, 11 Jan 2027']);
  });

  it('a past year reads with its year on the Leave page and in the person month', async () => {
    await mark('2025-12-29', '2025-12-31');
    const list = await attendance.listLeave({ viewer: neha, month: '2025-12' });
    expect(list.items.map((item) => item.days)).toEqual(['Mon, 29 – Wed, 31 Dec 2025']);
    const month = await attendance.getPersonMonth({
      viewer: neha,
      userId: simran.id,
      month: '2025-12',
    });
    expect(month.changes.map((change) => change.title)).toEqual([
      'Neha Kapoor marked leave for Mon, 29 – Wed, 31 Dec 2025',
    ]);
    await mark('2026-12-24');
    expect(await bellsOf(simran, 'leave.marked')).toEqual([
      'Neha Kapoor marked leave for you: Mon, 29 – Wed, 31 Dec 2025',
      'Neha Kapoor marked leave for you: Thu, 24 Dec',
    ]);
  });
});
