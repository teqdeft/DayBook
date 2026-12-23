// Leave by hours on the day (CONTRACT 32): the late mark after hours at the start (H17), present
// and worked time without the leave hours on Today, at check-out and in the day list (H20), breaks
// inside the leave hours outside the allowance, no check-in reminder inside the hours, approved
// or waiting (H23, H24), and the HR morning summary's words (H39).
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db, parseJson } from '@/lib/db';
import { localToUtc, setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { carrierPart } from '@/modules/attendance/leaveHours';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23'; // a Wednesday
const HOME_IP = '203.0.113.9';
const at = (clock, date = TODAY) => localToUtc(date, clock, TZ).toDate();
const setClock = (clock) => setNowForTests(at(clock).toISOString());

let hr;

/** Approved leave by hours, stored as the write stores it: the carrier half and both times. */
const hoursLeave = (user, fromTime, toTime, extra = {}) =>
  db('leaveEntries').insert({
    userId: user.id,
    fromDate: TODAY,
    toDate: TODAY,
    part: carrierPart({ fromTime, toTime, split: '14:00' }),
    fromTime,
    toTime,
    paid: true,
    leaveType: 'casual',
    note: 'Bank visit',
    ...extra,
  });

const checkIn = async (user, clock) => {
  setClock(clock);
  return attendance.checkIn({ user, ip: HOME_IP });
};

beforeAll(async () => {
  await resetDatabase();
  hr = await createUser({ name: 'Neha Kapoor', role: 'hr', tracksAttendance: false });
});

beforeEach(async () => {
  for (const table of ['attendanceReminders', 'notifications', 'auditLogs', 'slackOutbox']) {
    await db(table).del();
  }
  for (const table of ['attendanceBreaks', 'leaveRequests', 'attendance', 'leaveEntries']) {
    await db(table).del();
  }
  await db('users').whereNot({ id: hr.id }).update({ status: 'deactivated' });
  await setSettings({
    timezone: TZ,
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
    allow_unverified_office: true,
    wfh_requires_approval: false,
    break_allowance_minutes: 30,
    checkin_reminder_minutes: 30,
  });
  attendance.clearCompanyDayCache();
  setClock('09:00');
});

describe('the late mark after leave hours at the start (H17, H22)', () => {
  it('counts late from the end of the leave, never during it', async () => {
    const early = await createUser({ name: 'Rohit Verma' });
    const late = await createUser({ name: 'Simran Kaur' });
    const plain = await createUser({ name: 'Priya Sharma' });
    await hoursLeave(early, '09:30', '11:30');
    await hoursLeave(late, '09:30', '11:30');
    expect((await checkIn(early, '11:20')).lateMinutes).toBe(0); // inside the leave
    expect((await checkIn(late, '11:40')).lateMinutes).toBe(10);
    expect((await checkIn(plain, '11:40')).lateMinutes).toBe(130); // no leave: from 9:30
  });
});

describe('present and worked time without the leave hours (H20)', () => {
  it('on Today while the hours run, at check-out and in the day list', async () => {
    const simran = await createUser({ name: 'Simran Kaur' });
    await hoursLeave(simran, '14:00', '16:00');
    await checkIn(simran, '09:30');
    setClock('15:00');
    const today = await attendance.getMyToday({ user: simran, ip: HOME_IP });
    expect(today).toMatchObject({ presentMinutes: 270, breakMinutes: 0, workedMinutes: 270 });
    setClock('18:30');
    const out = await attendance.checkOut({ user: simran });
    expect(out).toMatchObject({ presentMinutes: 420, workedMinutes: 420 });
    const items = await attendance.listDay(TODAY, { viewer: hr });
    const item = items.find((entry) => entry.user.id === simran.id);
    expect(item).toMatchObject({ presentMinutes: 420, workedMinutes: 420 });
  });

  it('keeps breaks inside the leave hours out of the allowance', async () => {
    const karan = await createUser({ name: 'Karan Mehta' });
    await hoursLeave(karan, '14:00', '16:00');
    const row = await checkIn(karan, '09:30');
    const base = { userId: karan.id, attendanceId: row.id, workDate: TODAY, endReason: 'self' };
    await db('attendanceBreaks').insert([
      { ...base, startedAt: at('12:00'), endedAt: at('12:45') },
      { ...base, startedAt: at('14:30'), endedAt: at('15:30') },
    ]);
    setClock('17:00');
    const items = await attendance.listDay(TODAY, { viewer: hr });
    const item = items.find((entry) => entry.user.id === karan.id);
    expect(item.breakMinutes).toBe(105); // both breaks, as the Breaks list shows them
    expect(item.overAllowanceMinutes).toBe(15); // 45 outside the leave less the 30 allowed
    expect(item.workedMinutes).toBe(450 - 120 - 45);
  });
});

describe('no check-in reminder inside leave hours (H23, H24)', () => {
  const tick = () => attendance.sendCheckinReminders(TODAY);
  const remindedIds = async () =>
    (await db('attendanceReminders').select('userId')).map((row) => Number(row.userId));

  it('skips approved hours while they run and follows the moved late mark', async () => {
    const plain = await createUser({ name: 'Priya Sharma' });
    const inside = await createUser({ name: 'Simran Kaur' });
    const start = await createUser({ name: 'Rohit Verma' });
    await hoursLeave(inside, '10:00', '12:00');
    await hoursLeave(start, '09:30', '11:30');
    setClock('10:00');
    await tick();
    expect(await remindedIds()).toEqual([plain.id]); // 9:30 + 30; Simran's leave runs
    setClock('10:30');
    await tick();
    expect(await remindedIds()).toEqual([plain.id]);
    setClock('12:00'); // Rohit's late mark moved to 11:30, + 30
    await tick();
    expect((await remindedIds()).sort()).toEqual([plain.id, start.id].sort());
  });

  it('skips a waiting hours request only while its times run', async () => {
    const waiting = await createUser({ name: 'Ankit Rana' });
    const later = await createUser({ name: 'Meera Nair' });
    const ask = (user, fromTime, toTime) =>
      db('leaveRequests').insert({
        userId: user.id,
        fromDate: TODAY,
        toDate: TODAY,
        part: carrierPart({ fromTime, toTime, split: '14:00' }),
        fromTime,
        toTime,
        leaveType: 'casual',
        status: 'waiting',
      });
    await ask(waiting, '10:00', '12:00');
    await ask(later, '14:00', '16:00');
    setClock('10:00');
    await tick();
    expect(await remindedIds()).toEqual([later.id]);
  });
});

describe('the HR morning summary (H39)', () => {
  it('names hours leave with its times, plain, never the type or note', async () => {
    const rohit = await createUser({ name: 'Rohit Verma', slackUserId: 'UHRS1' });
    const simran = await createUser({ name: 'Simran Kaur' });
    await db('users').where({ id: hr.id }).update({ slackUserId: 'UHRS0' });
    await setSettings({
      hr_morning_summary: true,
      hr_summary_at: '10:00',
      slack_enabled: true,
      slack_hr_summary: true,
    });
    await hoursLeave(rohit, '09:30', '11:30');
    await hoursLeave(simran, '14:00', '16:00');
    setClock('10:00');
    expect(await attendance.sendHrMorningSummary(TODAY)).toEqual({ sent: 1 });
    const dm = await db('slackOutbox')
      .where({ relatedType: 'hr_summary', relatedId: hr.id })
      .first();
    const text = parseJson(dm.payload).text;
    expect(text).toContain(
      '*On leave (2):* Rohit Verma, until 11:30 AM, Simran Kaur, 2:00 PM to 4:00 PM',
    );
    expect(text).toContain('*Not checked in (1):* Simran Kaur');
    expect(text).not.toMatch(/casual|Bank visit|\u00a0/);
  });
});
