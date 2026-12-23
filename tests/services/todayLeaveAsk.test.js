// Today's leave requests (CONTRACT 30, L13): loadLeaveAsk answers null for people who don't check
// in (not tracked, a PM without attendance.self), the only Admin and before migration 022; names
// who decides ('hr' for an employee, 'admin' for HR, 'other-admin' for an Admin); turns Sick today
// on and off (a holiday, leave, a check-in, a waiting request covering today, a weekend); carries
// the waiting part into askedToday; leaves out an approved line that "Leave coming up" already
// says; opens the dialog on the next working day past holidays; and loadToday answers it. Leave by
// hours (CONTRACT 32): askedHours for a waiting hours request of today (startsShift when it starts
// the shift) and Sick today off under it (H32).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { loadToday } from '@/app/(app)/today/todayData';
import { loadLeaveAsk } from '@/app/(app)/today/todayLeave';
import { createUser, resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';

const TODAY = '2026-12-10'; // Thu
const NOW = '2026-12-10T04:30:00Z'; // 10:00 in Kolkata
const SATURDAY = '2026-12-12T04:30:00Z';

let simran;
let neha;
let meera;
let ceo;
let pm;
let outside;

async function askFor(user, today = TODAY) {
  const mine = await attendance.getMyToday({ user, ip: null });
  return loadLeaveAsk({ user, today, mine });
}

async function addRequest(user, fields = {}) {
  const [id] = await db('leaveRequests').insert({
    userId: user.id,
    fromDate: TODAY,
    toDate: TODAY,
    part: 'full',
    leaveType: 'casual',
    status: 'waiting',
    createdAt: new Date(NOW),
    ...fields,
  });
  return id;
}

async function addEntry(user, fields = {}) {
  const [id] = await db('leaveEntries').insert({
    userId: user.id,
    fromDate: TODAY,
    toDate: TODAY,
    part: 'full',
    paid: true,
    leaveType: 'casual',
    createdBy: neha.id,
    ...fields,
  });
  return id;
}

/** An approved request whose leave entry HR marked (decided now). */
async function addApproved(user, days) {
  const entryId = await addEntry(user, days);
  return addRequest(user, {
    ...days,
    status: 'approved',
    decidedBy: neha.id,
    decidedAt: new Date(NOW),
    leaveEntryId: entryId,
  });
}

const addHoliday = (date, name = 'Holiday') => db('holidays').insert({ holidayDate: date, name });
const checkIn = (user) =>
  db('attendance').insert({
    userId: user.id,
    workDate: TODAY,
    checkInAt: new Date('2026-12-10T04:00:00Z'),
    location: 'office',
  });

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(NOW);
  neha = await createUser({ name: 'Neha Gupta', role: 'hr' });
  meera = await createUser({ name: 'Meera Pillai', role: 'admin' });
  ceo = await createUser({ name: 'Arvind Menon', role: 'admin', tracksAttendance: false });
  pm = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: true });
  simran = await createUser({ name: 'Simran Kaur' });
  outside = await createUser({ name: 'Kabir Das', tracksAttendance: false });
});

beforeEach(async () => {
  setNowForTests(NOW);
  await db('leaveRequests').del();
  await db('leaveEntries').del();
  await db('holidays').del();
  await db('attendance').del();
});

afterAll(() => {
  setNowForTests(null);
});

describe('loadLeaveAsk: who sees it', () => {
  it('answers null for people who do not check in themselves', async () => {
    expect(await askFor(outside)).toBeNull();
    expect(await askFor(pm)).toBeNull(); // tracks, but a PM has no attendance.self
    expect(await askFor(ceo)).toBeNull();
  });

  it('answers null for the only Admin: nobody else can approve', async () => {
    await db('users').where({ id: ceo.id }).update({ status: 'deactivated' });
    try {
      expect(await askFor(meera)).toBeNull();
    } finally {
      await db('users').where({ id: ceo.id }).update({ status: 'active' });
    }
  });

  it('names who decides: HR for an employee, an Admin for HR, another Admin for an Admin', async () => {
    expect(await askFor(simran)).toEqual({
      today: TODAY,
      approver: 'hr',
      nextDay: '2026-12-11',
      lines: [],
      sickToday: true,
      askedToday: null,
      askedHours: null,
      split: '2:00',
    });
    expect((await askFor(neha)).approver).toBe('admin');
    expect((await askFor(meera)).approver).toBe('other-admin');
  });

  it('answers null before migration 022, and works again once migrated', async () => {
    await rollBackTo(db, '022_leave_requests.js');
    try {
      expect(await askFor(simran)).toBeNull();
    } finally {
      await db.migrate.latest();
    }
    expect((await askFor(simran)).approver).toBe('hr');
  });
});

describe('loadLeaveAsk: Sick today and the asked-today line', () => {
  it('turns Sick today off on a holiday, on leave and after a check-in', async () => {
    await addHoliday(TODAY, 'Founders day');
    expect((await askFor(simran)).sickToday).toBe(false);
    await db('holidays').del();

    const entry = await addEntry(simran, { part: 'second_half' });
    expect((await askFor(simran)).sickToday).toBe(false);
    await db('leaveEntries').where({ id: entry }).del();

    await checkIn(simran);
    expect((await askFor(simran)).sickToday).toBe(false);
  });

  it('turns Sick today off on a weekend', async () => {
    setNowForTests(SATURDAY);
    const ask = await askFor(simran, '2026-12-12');
    expect(ask.sickToday).toBe(false);
    expect(ask.nextDay).toBe('2026-12-14');
  });

  it('shows the asked-today line instead while a waiting request covers today', async () => {
    await addRequest(simran, { part: 'first_half', leaveType: 'sick' });
    const ask = await askFor(simran);
    expect(ask.sickToday).toBe(false);
    expect(ask.askedToday).toBe('first_half');
    expect(ask.lines.map((line) => line.text)).toEqual([
      'Waiting for HR: Leave on Thu, 10 Dec, first half.',
    ]);

    await checkIn(simran); // checked in anyway: the card shows the day instead
    const after = await askFor(simran);
    expect([after.sickToday, after.askedToday]).toEqual([false, null]);
  });

  it('a waiting hours request of today: askedHours, startsShift at the shift start, no Sick today', async () => {
    await addRequest(simran, { part: 'first_half', fromTime: '09:30:00', toTime: '11:30:00' });
    const ask = await askFor(simran);
    expect(ask).toMatchObject({ sickToday: false, askedToday: 'hours' });
    expect(ask.askedHours).toEqual({ fromTime: '09:30', toTime: '11:30', startsShift: true });

    await db('leaveRequests').del();
    await addRequest(simran, { part: 'second_half', fromTime: '16:00:00', toTime: '17:00:00' });
    const later = await askFor(simran);
    expect(later).toMatchObject({ sickToday: false, askedToday: 'hours' });
    expect(later.askedHours).toEqual({ fromTime: '16:00', toTime: '17:00', startsShift: false });

    await checkIn(simran); // checked in anyway: no asked line, and still no Sick today
    const after = await askFor(simran);
    expect([after.sickToday, after.askedToday, after.askedHours]).toEqual([false, null, null]);
  });

  it('ignores a declined or cancelled request for today', async () => {
    await addRequest(simran, { status: 'declined', decidedBy: neha.id, decidedAt: new Date(NOW) });
    await addRequest(simran, { status: 'cancelled', decidedAt: new Date(NOW) });
    const ask = await askFor(simran);
    expect([ask.sickToday, ask.askedToday]).toEqual([true, null]);
    expect(ask.lines.map((line) => line.status)).toEqual(['declined']);
  });
});

describe('loadLeaveAsk: lines and the next working day', () => {
  it('leaves out an approved request whose entry is "Leave coming up"', async () => {
    await addApproved(simran, { fromDate: '2026-12-14', toDate: '2026-12-15' });
    const later = await addApproved(simran, { fromDate: '2026-12-21', toDate: '2026-12-21' });
    const mine = await attendance.getMyToday({ user: simran, ip: null });
    expect(mine.upcoming.leave).toMatchObject({ fromDate: '2026-12-14', toDate: '2026-12-15' });
    const ask = await loadLeaveAsk({ user: simran, today: TODAY, mine });
    expect(ask.lines).toEqual([
      {
        id: later,
        status: 'approved',
        days: 'Mon, 21 Dec',
        text: 'Leave approved for Mon, 21 Dec.',
        cancelLabel: null,
      },
    ]);
  });

  it('opens on the next working day past a run of holidays', async () => {
    await addHoliday('2026-12-11', 'One');
    expect((await askFor(simran)).nextDay).toBe('2026-12-14');
    await addHoliday('2026-12-14', 'Two');
    expect((await askFor(simran)).nextDay).toBe('2026-12-15');
  });
});

describe('loadToday', () => {
  it('answers leaveAsk for a tracked employee', async () => {
    await addRequest(simran, { fromDate: '2026-12-17', toDate: '2026-12-18' });
    const data = await loadToday({ user: simran, ip: null });
    expect(data.leaveAsk).toMatchObject({
      approver: 'hr',
      sickToday: true,
      lines: [
        {
          status: 'waiting',
          text: 'Waiting for HR: Leave on Thu, 17 – Fri, 18 Dec.',
          cancelLabel: 'Cancel your leave request for Thu, 17 – Fri, 18 Dec',
        },
      ],
    });
  });
});
