// The Attendance page's Requests line (CONTRACT 33, Q39, Q41): the work-from-home card moved to
// Requests, and HR and Admins get one number instead, the Requests badge's (getNavBadges): the
// pending requests from today on, never their own, an Admin's only for Admins; a decided request
// or one whose days are over isn't counted; a PM gets no line, and the page carries no card data.
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { loadAttendance } from '@/app/(app)/attendance/attendanceData';
import { createUser, resetDatabase } from '../helpers/db.js';

const NOW = '2026-10-13T04:42:00Z'; // Tuesday 13 October, 10:12 in India

let hr;
let hr2;
let ceo;
let ceo2;
let pm;
let vishal;
let karan;

const ask = (user, fromDate, toDate, reason = 'Plumber visit in the morning') =>
  attendance.requestWfh({ user, fromDate, toDate, reason });

const lineFor = async (user) => (await loadAttendance({ user })).requestsWaiting;

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(NOW);
  hr = await createUser({ name: 'Neha Gupta', role: 'hr' });
  hr2 = await createUser({ name: 'Sunita Rao', role: 'hr' });
  ceo = await createUser({ name: 'Ravi Kapoor', role: 'admin' });
  ceo2 = await createUser({ name: 'Anil Shah', role: 'admin' });
  pm = await createUser({ name: 'Priya Menon', role: 'pm', tracksAttendance: false });
  vishal = await createUser({ name: 'Vishal Saini' });
  karan = await createUser({ name: 'Karan Mehta' });
});

describe('Attendance: the Requests line', () => {
  it('says 0 while nothing waits, and the page has no request cards', async () => {
    const data = await loadAttendance({ user: hr });
    expect(data.requestsWaiting).toBe(0);
    for (const key of ['wfh', 'leaveRequests', 'corrections']) expect(data).not.toHaveProperty(key);
    expect(await lineFor(ceo)).toBe(0);
  });

  it("counts the pending requests for HR without an Admin's or their own", async () => {
    await ask(vishal, '2026-10-14', '2026-10-16');
    await ask(karan, '2026-10-13', null, 'Waiting for a delivery');
    await ask(hr2, '2026-10-20');
    await ask(ceo2, '2026-10-15');
    expect(await lineFor(hr)).toBe(3);
    expect(await lineFor(hr2)).toBe(2);
  });

  it('counts every request for Admins but their own', async () => {
    expect(await lineFor(ceo)).toBe(4);
    expect(await lineFor(ceo2)).toBe(3);
  });

  it('leaves out decided requests and those whose days are over', async () => {
    await db('wfhRequests').insert({
      userId: karan.id,
      fromDate: '2026-10-08',
      toDate: '2026-10-09',
      reason: 'Nobody looked',
      status: 'pending',
      createdAt: new Date('2026-10-01T04:00:00Z'),
    });
    expect(await lineFor(hr)).toBe(3);
    const vishals = await db('wfhRequests').where({ userId: vishal.id, status: 'pending' });
    await attendance.approveWfh({ actor: ceo, id: vishals[0].id });
    expect(await lineFor(hr)).toBe(2);
  });

  it('gives PMs no line: they see Attendance read-only', async () => {
    expect(await lineFor(pm)).toBeNull();
  });
});
