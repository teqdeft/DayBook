// The Attendance page's leave requests (CONTRACT 30, item 1): HR and Admins get the Leave requests
// card (waiting soonest first, the handled ones, the Badge number) and the Everyone table's
// "Asked for leave" line, from the card's list; HR never sees an Admin's request; an Admin sees
// their own without buttons and without it in the count; a PM gets neither, and before
// migration 022 nobody gets the card while the page still loads.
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
const names = (items) => items.map((item) => item.user.name);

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
  it('gives a PM no card and no "Asked for leave" line', async () => {
    const data = await loadAttendance({ user: pm });
    expect(data.leaveRequests).toBeNull();
    expect(data.rows.some((row) => row.whereLine === 'Asked for leave')).toBe(false);
    expect(whereLineOf(data, pooja)).toBeNull();
  });

  it("gives HR the card without an Admin's request, and the line under Not checked in", async () => {
    const data = await loadAttendance({ user: neha });
    const card = data.leaveRequests;
    expect(card.waiting).toBe(2);
    expect(names(card.pending)).toEqual(['Pooja Nair', 'Rahul Verma']);
    expect(card.pending[0]).toMatchObject({
      days: 'Thu, 10 Dec',
      kind: 'Casual leave',
      reason: "My sister's wedding in Pune.",
      sent: 'Sent yesterday at 4:05 PM',
      tag: { label: 'Today', tone: 'blue' },
      own: false,
    });
    expect(card.pending[1]).toMatchObject({ days: 'Fri, 11 Dec', kind: 'Sick leave', tag: null });
    expect(card.handled.map((row) => [row.user.name, row.status, row.line])).toEqual([
      ['Harsh Jain', 'declined', 'Declined by you yesterday: We need you on call that day.'],
    ]);
    expect(card.more).toBe(0);
    expect(card).not.toHaveProperty('askedOn'); // a function never leaves the server data
    expect(whereLineOf(data, pooja)).toBe('Asked for leave');
    expect(whereLineOf(data, rahul)).toBeNull(); // asked for tomorrow, not today
    expect(data.rows.some((row) => row.id === meera.id)).toBe(false);
  });

  it('shows an Admin their own request with its note, outside the count', async () => {
    const card = (await loadAttendance({ user: meera })).leaveRequests;
    expect(card.waiting).toBe(2);
    const own = card.pending.find((tile) => tile.user.id === meera.id);
    expect(own).toMatchObject({
      days: 'Thu, 10 Dec, second half',
      own: true,
      ownNote: 'Your own request. Another Admin decides.',
    });
    const forCeo = (await loadAttendance({ user: ceo })).leaveRequests;
    expect(forCeo.waiting).toBe(3);
    expect(forCeo.pending.find((tile) => tile.user.id === meera.id).own).toBe(false);
  });

  it('leaves the card out before migration 022, and the page still loads', async () => {
    await rollBackTo(db, '022_leave_requests.js');
    try {
      const data = await loadAttendance({ user: neha });
      expect(data.leaveRequests).toBeNull();
      expect(whereLineOf(data, pooja)).toBeNull();
      expect(data.wfh).toBeNull();
    } finally {
      await db.migrate.latest();
    }
  });
});
