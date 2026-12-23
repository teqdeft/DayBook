// The year on the lines beside the leave days, through the page loaders (CONTRACT 30 Copy, the
// CONTRACT 29 rule; a review fix after O last). On Monday 4 January 2027 HR's Leave requests card
// writes a tile sent in December as "Sent Tue, 15 Dec 2026 at 10:12" and a request declined then
// as "Declined by you on Wed, 30 Dec 2026"; on Monday 21 December 2026 Today's "Next holiday" for
// New Year reads "Fri, 1 Jan 2027", as the "Leave coming up" line under it does, and the Leave
// and holidays card gets the date and today it writes the same words from.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { loadAttendance } from '@/app/(app)/attendance/attendanceData';
import { loadToday } from '@/app/(app)/today/todayData';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

const DECEMBER = '2026-12-21T04:30:00Z'; // Monday 21 December 2026, 10:00 AM in India
const JANUARY = '2027-01-04T04:30:00Z'; // Monday 4 January 2027, 10:00 AM in India

let neha;
let simran;
let harsh;

function pinNow(now) {
  setNowForTests(now);
  attendance.clearCompanyDayCache();
}

function addRequest(user, fields) {
  return db('leaveRequests').insert({
    userId: user.id,
    fromDate: '2027-01-11',
    toDate: '2027-01-11',
    part: 'full',
    leaveType: 'casual',
    status: 'waiting',
    ...fields,
  });
}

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
  harsh = await createUser({ name: 'Harsh Jain' });
});

beforeEach(async () => {
  for (const table of ['leaveRequests', 'notifications', 'auditLogs', 'leaveEntries', 'holidays']) {
    await db(table).delete();
  }
});

afterAll(() => setNowForTests(null));

describe("HR's Leave requests card in the new year", () => {
  it("gives the Sent and decided days of last year their year; this year's stay as they were", async () => {
    pinNow(JANUARY);
    await addRequest(simran, { createdAt: new Date('2026-12-15T04:42:00Z') });
    await addRequest(harsh, {
      fromDate: '2027-01-12',
      toDate: '2027-01-12',
      createdAt: new Date('2027-01-02T11:50:00Z'),
    });
    await addRequest(harsh, {
      fromDate: '2027-01-13',
      toDate: '2027-01-13',
      createdAt: new Date('2026-12-28T05:00:00Z'),
      status: 'declined',
      decidedBy: neha.id,
      decidedAt: new Date('2026-12-30T06:00:00Z'),
      reply: null,
    });
    const card = (await loadAttendance({ user: neha })).leaveRequests;
    expect(card.pending.map((tile) => [tile.user.name, tile.days, tile.sent])).toEqual([
      ['Simran Kaur', 'Mon, 11 Jan', 'Sent Tue, 15 Dec 2026 at 10:12'],
      ['Harsh Jain', 'Tue, 12 Jan', 'Sent Sat, 2 Jan at 5:20 PM'],
    ]);
    expect(card.handled.map((row) => [row.days, row.line])).toEqual([
      ['Wed, 13 Jan', 'Declined by you on Wed, 30 Dec 2026'],
    ]);
  });
});

describe('Next holiday beside the leave line, in late December', () => {
  it("Today's coming up lines and the Leave and holidays card", async () => {
    pinNow(DECEMBER);
    await attendance.createHoliday({ actor: neha, date: '2027-01-01', name: 'New Year' });
    await attendance.createLeave({
      actor: neha,
      userId: simran.id,
      fromDate: '2027-01-04',
      toDate: '2027-01-04',
      part: 'full',
      paid: true,
      leaveType: 'casual',
      ip: null,
    });
    const today = await loadToday({ user: simran, ip: null });
    expect(today.comingUp).toEqual([
      'Next holiday: New Year, Fri, 1 Jan 2027.',
      'Leave coming up: Mon, 4 Jan 2027.',
    ]);
    const { leave } = await loadAttendance({ user: neha });
    expect(leave).toMatchObject({
      today: '2026-12-21',
      nextHoliday: { date: '2027-01-01', name: 'New Year' },
    });
  });
});
