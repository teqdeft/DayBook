// The Attendance page's leave requests (CONTRACT 30, item 1; CONTRACT 33 Q39, Q40): the Leave
// requests card moved to Requests, so HR and Admins get the Requests line's number (the waiting
// requests they may decide: never an Admin's for HR, never their own) and still the Everyone
// table's "Asked for leave" line from the 1.15 list; a PM gets neither, and before migration 022
// the count is 0 while the page still loads.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { loadAttendance } from '@/app/(app)/attendance/attendanceData';
import { createUser, resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';

const TODAY = '2026-12-10'; // Thu
const NOW = '2026-12-10T04:30:00Z'; // 10:00 in Kolkata

let neha;
let meera;
let ceo;
let pm;
let pooja;
let rahul;
let harsh;

function addRequest(user, fields = {}) {
  return db('leaveRequests').insert({
    userId: user.id,
    fromDate: TODAY,
    toDate: TODAY,
    part: 'full',
    leaveType: 'casual',
    status: 'waiting',
    createdAt: new Date('2026-12-09T10:35:00Z'), // yesterday 4:05 PM in Kolkata
    ...fields,
  });
}

const whereLineOf = (data, user) => data.rows.find((row) => row.id === user.id)?.whereLine;

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(NOW);
  neha = await createUser({ name: 'Neha Gupta', role: 'hr' });
  meera = await createUser({ name: 'Meera Pillai', role: 'admin' });
  ceo = await createUser({ name: 'Arvind Menon', role: 'admin', tracksAttendance: false });
  pm = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false });
  pooja = await createUser({ name: 'Pooja Nair' });
  rahul = await createUser({ name: 'Rahul Verma' });
  harsh = await createUser({ name: 'Harsh Jain' });
  await addRequest(pooja, { reason: "My sister's wedding in Pune." });
  await addRequest(rahul, { fromDate: '2026-12-11', toDate: '2026-12-11', leaveType: 'sick' });
  await addRequest(harsh, {
    fromDate: '2026-12-11',
    toDate: '2026-12-11',
    status: 'declined',
    decidedBy: neha.id,
    decidedAt: new Date('2026-12-09T06:05:00Z'),
    reply: 'We need you on call that day.',
  });
  await addRequest(meera, { fromDate: TODAY, toDate: TODAY, part: 'second_half' });
});

afterAll(() => {
  setNowForTests(null);
});

describe('Attendance: leave requests', () => {
  it('gives a PM no line and no "Asked for leave" line', async () => {
    const data = await loadAttendance({ user: pm });
    expect(data.requestsWaiting).toBeNull();
    expect(data.rows.some((row) => row.whereLine === 'Asked for leave')).toBe(false);
    expect(whereLineOf(data, pooja)).toBeNull();
  });

  it("counts HR's waiting requests without an Admin's, and keeps the line under Not checked in", async () => {
    const data = await loadAttendance({ user: neha });
    expect(data.requestsWaiting).toBe(2);
    expect(data).not.toHaveProperty('leaveRequests');
    expect(whereLineOf(data, pooja)).toBe('Asked for leave');
    expect(whereLineOf(data, rahul)).toBeNull(); // asked for tomorrow, not today
    expect(data.rows.some((row) => row.id === meera.id)).toBe(false);
  });

  it("counts an Admin's requests without their own", async () => {
    expect((await loadAttendance({ user: meera })).requestsWaiting).toBe(2);
    expect((await loadAttendance({ user: ceo })).requestsWaiting).toBe(3);
  });

  it('counts no leave before migration 022, and the page still loads', async () => {
    await rollBackTo(db, '022_leave_requests.js');
    try {
      const data = await loadAttendance({ user: neha });
      expect(data.requestsWaiting).toBe(0);
      expect(whereLineOf(data, pooja)).toBeNull();
    } finally {
      await db.migrate.latest();
    }
  });
});
