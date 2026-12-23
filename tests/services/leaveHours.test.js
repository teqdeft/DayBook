// Leave by hours end to end on the services (CONTRACT 32, Tests, Service): Mark leave stores the
// carrier half with the times and reads back 'hours'; each fold; full days and halves store null
// times (H8); one leave per day whatever the parts (H12); a change to a half or a full day clears
// the times and a change of one time keeps the other (H6); the preview's shift for every part, its
// hours, hours: null without times and 0 working days on a holiday (H15); ask, approve unchanged and
// changed (H29's three bodies), decline and cancel with the times in the audit; approve closes no
// other request; Mark leave's closeCoveredWaiting for H14's examples; one hours leave and one hours
// request through every public reader (H10), the PM's without type or pay; a second waiting
// request on the day of a waiting hours request (H13); hours on two days (H1); the new-request
// bell (H31); Sick today under a waiting hours request (H32); the audit reasons in plain form and
// the bells with U+00A0 (H41); waitingAskUserIds at 9:45 (H24); a check-in at 11:35 with g = 15
// and g = 0 (H17); dayTime and the break allowance (H20); before 023 an hours save is 503. With
// LS-B's readers: the month totals, the "leave" filter, the person month (amounts, the Absent
// tone, the changes), the month Excel's columns (H33 to H36), the HR morning summary's two forms
// (H39), the check-in reminder around the leave hours (H23) and the break fixes' answer (H20).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { loadMorning, morningFacts } from '@/modules/attendance/hrSummaryData';
import { morningMessage } from '@/modules/attendance/hrSummaryText';
import { resetMigration023WarningForTests } from '@/modules/attendance/migration023';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';

const NB = '\u00a0';
const NOW = '2026-12-10T04:00:00Z'; // Thursday 10 December 2026, 9:30 AM in India
const TODAY = '2026-12-10';
const WED = '2026-12-09';
const MON = '2026-12-14';
const TUE = '2026-12-15';
const TZ = 'Asia/Kolkata';
const at = (clock, date = TODAY) => new Date(`${date}T${clock}:00+05:30`);
const hours = (fromTime, toTime) => ({ part: 'hours', fromTime, toTime });
const KIND = { paid: true, leaveType: 'casual' };

let neha;
let harsh;
let simran;
let aman;
let pm;

const mark = (user, fields) =>
  attendance.createLeave({ actor: neha, userId: user.id, fromDate: MON, ...KIND, ...fields });
const ask = (user, fields) =>
  attendance.requestLeave({ user, fromDate: MON, leaveType: 'casual', ...fields });
const approve = (id, fields) =>
  attendance.approveLeaveRequest({ actor: neha, id, fromDate: MON, ...KIND, ...fields });
const stored = (table, id) => db(table).where({ id }).first('part', 'fromTime', 'toTime');
const bodyOf = async (user, type) =>
  (await db('notifications').where({ userId: user.id, type }).orderBy('id', 'desc').first())?.body;

async function code(promise) {
  try {
    await promise;
  } catch (error) {
    return { code: error.code, message: error.message, fields: error.fields };
  }
  return { code: 'OK' };
}

async function addRow(user, date, clock, lateMinutes) {
  await db('attendance').insert({
    userId: user.id,
    workDate: date,
    checkInAt: at(clock, date),
    checkOutAt: at('18:30', date),
    location: 'office',
    officeVerified: true,
    lateMinutes,
    isWorkingDay: true,
    checkoutStatus: 'checked_out',
    source: 'self',
  });
}

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
    wfh_requires_approval: false,
  });
  neha = await createUser({ name: 'Neha Kapoor', role: 'hr' });
  await createUser({ name: 'Arvind Menon', role: 'admin', tracksAttendance: false });
  pm = await createUser({ name: 'Pat Manager', role: 'pm', tracksAttendance: false });
  harsh = await createUser({ name: 'Harsh Vardhan' });
  simran = await createUser({ name: 'Simran Kaur' });
  aman = await createUser({ name: 'Aman Singh', shiftStart: '11:00', shiftEnd: '20:00' });
});

beforeEach(async () => {
  setNowForTests(NOW);
  await setSettings({ late_after: '09:30' });
  attendance.clearCompanyDayCache();
  for (const table of [
    'notifications',
    'auditLogs',
    'attendanceBreaks',
    'attendanceReminders',
    'attendance',
    'holidays',
    'leaveRequests',
    'leaveEntries',
  ]) {
    await db(table).delete();
  }
});

afterAll(() => setNowForTests(null));

describe('Mark leave with hours', () => {
  it('stores the carrier half and both times, reads back hours, tells the person', async () => {
    const entry = await mark(harsh, hours('09:30', '11:30'));
    expect(entry).toMatchObject({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
    expect(entry.entryAmount).toEqual({ days: 0, minutes: 120 });
    expect(await stored('leaveEntries', entry.id)).toEqual({
      part: 'first_half',
      fromTime: '09:30:00',
      toTime: '11:30:00',
    });
    const later = await mark(harsh, { fromDate: TUE, ...hours('14:00', '16:00') });
    expect((await stored('leaveEntries', later.id)).part).toBe('second_half');
    const bell = await db('notifications').where({ type: 'leave.marked' }).orderBy('id').first();
    expect(bell.title).toBe(
      `Neha Kapoor marked leave for you: Mon, 14 Dec, 9:30${NB}AM to 11:30${NB}AM`,
    );
    const [audit] = await db('auditLogs').where({ action: 'leave.create' }).orderBy('id');
    expect(JSON.parse(audit.after)).toMatchObject(hours('09:30', '11:30'));
  });

  it('folds a whole half or day (H7) and stores null times for full days and halves (H8)', async () => {
    const first = await mark(harsh, hours('09:30', '14:00'));
    const second = await mark(simran, hours('14:00', '18:30'));
    const full = await mark(aman, hours('11:00', '20:00'));
    expect([first.part, second.part, full.part]).toEqual(['first_half', 'second_half', 'full']);
    const half = await mark(harsh, {
      fromDate: TUE,
      part: 'second_half',
      fromTime: '09:30',
      toTime: '11:30',
    });
    for (const id of [first.id, second.id, full.id, half.id]) {
      expect(await stored('leaveEntries', id)).toMatchObject({ fromTime: null, toTime: null });
    }
  });

  it('one leave per person per day, whatever the parts and times (H12)', async () => {
    await mark(harsh, hours('09:30', '11:30'));
    for (const fields of [{ part: 'second_half' }, hours('14:00', '16:00'), { part: 'full' }]) {
      expect(await code(mark(harsh, fields))).toMatchObject({
        code: 'CONFLICT',
        message: 'Harsh Vardhan already has leave on Mon, 14 Dec.',
      });
    }
  });

  it('a change to a half or a full day clears the times; one time changed keeps the other', async () => {
    const entry = await mark(harsh, hours('09:30', '11:30'));
    const longer = await attendance.updateLeave({
      actor: neha,
      id: entry.id,
      toTime: '12:00',
      reason: 'Longer',
    });
    expect(longer).toMatchObject(hours('09:30', '12:00'));
    await attendance.updateLeave({ actor: neha, id: entry.id, part: 'first_half', reason: 'Half' });
    expect(await stored('leaveEntries', entry.id)).toEqual({
      part: 'first_half',
      fromTime: null,
      toTime: null,
    });
    const again = await attendance.updateLeave({
      actor: neha,
      id: entry.id,
      ...hours('16:00', '18:30'),
      reason: 'Evening',
    });
    expect(again.part).toBe('hours');
    await attendance.updateLeave({ actor: neha, id: entry.id, part: 'full', reason: 'All day' });
    expect(await stored('leaveEntries', entry.id)).toEqual({
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    expect(
      await code(
        attendance.updateLeave({
          actor: neha,
          id: entry.id,
          ...hours('08:00', '11:30'),
          reason: 'Came at eight',
        }),
      ),
    ).toMatchObject({
      fields: { fromTime: `Pick a start within office hours, 9:30${NB}AM to 6:30${NB}PM.` },
    });
  });

  it('writes the audit reasons in plain form (H41)', async () => {
    await addRow(harsh, WED, '11:20', 110);
    await mark(harsh, { fromDate: WED, ...hours('09:30', '11:30') });
    expect(await db('attendance').where({ userId: harsh.id }).first('lateMinutes')).toEqual({
      lateMinutes: 0,
    });
    const [audit] = await db('auditLogs').where({ action: 'attendance.day_rules' });
    expect(audit.reason).toBe('Leave marked: Wed, 9 Dec, 9:30 AM to 11:30 AM');
  });
});

describe('the preview', () => {
  const preview = (user, fields) =>
    attendance.previewLeave({ actor: neha, userId: user.id, fromDate: MON, ...fields });
  const OFFICE = { start: '09:30', end: '18:30', own: false };

  it('carries the shift for every part, the hours once both times pass, else hours: null', async () => {
    for (const part of ['full', 'first_half', 'second_half', 'hours']) {
      expect(await preview(harsh, { part })).toMatchObject({ shift: OFFICE, hours: null });
    }
    expect((await preview(harsh, { part: 'hours' })).workingDays).toBe(1);
    expect(await preview(harsh, hours('09:30', '11:30'))).toMatchObject({
      workingDays: 1,
      hours: {
        fromTime: '09:30',
        toTime: '11:30',
        minutes: 120,
        folded: null,
        lateMark: '11:30',
        dayEnd: null,
      },
    });
    expect(await preview(harsh, hours('09:30', '14:00'))).toMatchObject({
      workingDays: 0.5,
      hours: { folded: 'first_half', minutes: 270 },
    });
    expect((await preview(aman, { part: 'full' })).shift).toEqual({
      start: '11:00',
      end: '20:00',
      own: true,
    });
    expect(await code(preview(aman, hours('09:30', '11:30')))).toMatchObject({
      code: 'VALIDATION_FAILED',
      fields: { fromTime: `Pick a start within Aman's shift, 11:00${NB}AM to 8:00${NB}PM.` },
    });
  });

  it('an hours preview on a holiday has no working days (H15)', async () => {
    await db('holidays').insert({ holidayDate: MON, name: 'Founders Day' });
    expect(await preview(harsh, hours('09:30', '11:30'))).toMatchObject({ workingDays: 0 });
    expect(await code(mark(harsh, hours('09:30', '11:30')))).toMatchObject({
      message: 'No working days in these dates.',
    });
  });
});

describe('requests with hours', () => {
  it('ask stores the carrier and times, tells HR the days with U+00A0 (H31), one per day (H13)', async () => {
    const request = await ask(simran, { ...hours('14:00', '16:00'), reason: 'Bank visit' });
    expect(request).toMatchObject({
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
      status: 'waiting',
    });
    expect(await stored('leaveRequests', request.id)).toEqual({
      part: 'second_half',
      fromTime: '14:00:00',
      toTime: '16:00:00',
    });
    const bell = await db('notifications').where({ userId: neha.id }).first();
    expect(bell.title).toBe(
      `Simran Kaur asked for leave on Mon, 14 Dec, 2:00${NB}PM to 4:00${NB}PM`,
    );
    expect(JSON.stringify(bell)).not.toMatch(/Bank|casual/i);
    expect(await code(ask(simran, { part: 'first_half' }))).toMatchObject({
      code: 'REQUEST_ALREADY_PENDING',
    });
    expect(await code(ask(simran, { toDate: TUE, ...hours('09:30', '11:30') }))).toMatchObject({
      fields: { part: 'Hours are for one day. Pick the same first and last day.' },
    });
  });

  it("approve: H29's three bodies, the times in the audit, a plain reason (H41)", async () => {
    const same = await ask(simran, hours('14:00', '16:00'));
    await approve(same.id, hours('14:00', '16:00'));
    expect(await bodyOf(simran, 'leave_request.approved')).toBe('Casual, paid.');
    const later = await ask(simran, { fromDate: TUE, ...hours('14:00', '16:00') });
    await approve(later.id, { fromDate: TUE, ...hours('14:30', '16:00') });
    expect(await bodyOf(simran, 'leave_request.approved')).toBe(
      'Casual, paid. The hours differ from your request.',
    );
    const halfDay = await ask(harsh, hours('09:30', '11:30'));
    await approve(halfDay.id, { part: 'first_half' });
    expect(await bodyOf(harsh, 'leave_request.approved')).toBe(
      'Casual, paid. The hours differ from your request.',
    );
    const moved = await ask(harsh, { fromDate: TUE, ...hours('09:30', '11:30') });
    await approve(moved.id, { fromDate: '2026-12-16', ...hours('09:30', '11:30') });
    expect(await bodyOf(harsh, 'leave_request.approved')).toBe(
      'Casual, paid. The days differ from your request.',
    );
    const audit = await db('auditLogs')
      .where({ action: 'leave_request.approve' })
      .orderBy('id')
      .first();
    expect(JSON.parse(audit.after)).toMatchObject(hours('14:00', '16:00'));

    await addRow(aman, TODAY, '12:20', 50);
    const today = await ask(aman, { fromDate: TODAY, ...hours('11:00', '13:00') });
    await approve(today.id, { fromDate: TODAY, ...hours('11:00', '13:00') });
    const [rules] = await db('auditLogs').where({ action: 'attendance.day_rules' });
    expect(rules.reason).toBe('Leave approved: Thu, 10 Dec, 11:00 AM to 1:00 PM');
  });

  it('decline and cancel keep the times in the audit; approve closes no other request', async () => {
    const declined = await ask(simran, hours('14:00', '16:00'));
    await attendance.declineLeaveRequest({ actor: neha, id: declined.id });
    const cancelled = await ask(simran, { fromDate: TUE, ...hours('09:30', '11:30') });
    await attendance.cancelLeaveRequest({ user: simran, id: cancelled.id });
    for (const action of ['leave_request.decline', 'leave_request.cancel']) {
      const audit = await db('auditLogs').where({ action }).first();
      expect(JSON.parse(audit.after), action).toMatchObject({
        part: 'hours',
        fromTime: expect.any(String),
      });
    }
    // Approve never closes another request (H14): one it would cover is refused, not answered.
    const first = await ask(harsh, hours('09:30', '11:30'));
    const second = await ask(harsh, { fromDate: TUE, part: 'full' });
    expect(await code(approve(first.id, { toDate: TUE, part: 'full' }))).toMatchObject({
      code: 'CONFLICT',
      message: 'Harsh also asked for leave on Tue, 15 Dec. Decide that request first.',
    });
    await approve(first.id, { part: 'full' });
    expect((await db('leaveRequests').where({ id: second.id }).first()).status).toBe('waiting');
  });

  it("Mark leave closes the waiting requests it covers (H14's examples)", async () => {
    const cases = [
      [{ part: 'full' }, hours('09:30', '11:30'), 'approved'],
      [{ part: 'first_half' }, hours('09:30', '11:30'), 'approved'],
      [hours('09:30', '11:30'), { part: 'first_half' }, 'waiting'],
      [hours('09:30', '12:00'), hours('10:00', '11:00'), 'approved'],
      [hours('12:00', '16:00'), hours('14:30', '15:30'), 'approved'],
      [hours('12:00', '16:00'), hours('15:30', '17:00'), 'waiting'],
    ];
    for (const [entry, request, status] of cases) {
      await db('leaveRequests').delete();
      await db('leaveEntries').delete();
      const asked = await ask(simran, request);
      await mark(simran, entry);
      const row = await db('leaveRequests').where({ id: asked.id }).first();
      expect(row.status, JSON.stringify([entry, request])).toBe(status);
    }
  });

  it('Sick today under a waiting hours request of today answers the overlap refusal (H32)', async () => {
    await ask(simran, { fromDate: TODAY, ...hours('14:00', '16:00') });
    expect(await code(attendance.sickToday({ user: simran }))).toMatchObject({
      code: 'REQUEST_ALREADY_PENDING',
    });
  });
});

describe('every reader shows hours (H10, H39)', () => {
  it('one hours leave and one hours request, read back everywhere', async () => {
    const entry = await mark(harsh, hours('09:30', '11:30'));
    await ask(simran, { fromDate: TUE, ...hours('14:00', '16:00') });
    const times = hours('09:30', '11:30');
    const [onLeave] = await attendance.listOnLeave(MON, { viewer: neha });
    expect(onLeave).toMatchObject({ ...times, leaveType: 'casual', paid: true });
    const [forPm] = await attendance.listOnLeave(MON, { viewer: pm });
    expect(forPm).toMatchObject(times);
    expect(forPm).not.toHaveProperty('leaveType');
    expect(forPm).not.toHaveProperty('paid');
    const [upcoming] = await attendance.listUpcomingLeave({ viewer: pm, from: TODAY, to: TUE });
    expect(upcoming).toMatchObject(times);
    expect((await attendance.getMyLeave({ user: harsh, from: TODAY, to: TUE }))[0]).toMatchObject(
      times,
    );
    expect(
      (await attendance.listLeave({ viewer: neha, from: MON, to: MON })).items[0],
    ).toMatchObject({
      ...times,
      amount: { days: 0, minutes: 120 },
    });
    const calendar = await attendance.loadCalendar({ from: MON, to: MON, userIds: [harsh.id] });
    expect(calendar.dayFor(harsh, MON).leave).toMatchObject({ id: entry.id, ...times });
    const request = hours('14:00', '16:00');
    expect((await attendance.listMyLeaveRequests({ user: simran, today: TODAY }))[0]).toMatchObject(
      request,
    );
    expect((await attendance.listLeaveRequests({ viewer: neha })).items[0]).toMatchObject(request);
    expect(await attendance.listWaitingLeave({ date: TUE })).toEqual([
      { userId: simran.id, ...request },
    ]);
  });

  it('waitingAskUserIds counts a waiting hours request only inside its hours (H24)', async () => {
    await ask(simran, { fromDate: TODAY, ...hours('09:30', '11:30') });
    await ask(harsh, { fromDate: TODAY, ...hours('14:00', '16:00') });
    expect([...(await attendance.waitingAskUserIds(TODAY, { at: 9 * 60 + 45 }))]).toEqual([
      simran.id,
    ]);
    expect([...(await attendance.waitingAskUserIds(TODAY, { at: 15 * 60 }))]).toEqual([harsh.id]);
    expect([...(await attendance.waitingAskUserIds(TODAY, { at: 16 * 60 }))]).toEqual([]);
    expect([...(await attendance.waitingAskUserIds(TODAY))]).toEqual([]);
  });
});

describe('the day with hours', () => {
  it('a check-in at 11:35 after leave 9:30 to 11:30: g = 15 not late, g = 0 five minutes (H17)', async () => {
    await mark(harsh, { fromDate: TODAY, ...hours('09:30', '11:30') });
    await mark(simran, { fromDate: TODAY, ...hours('09:30', '11:30') });
    setNowForTests(at('11:35').toISOString());
    await setSettings({ late_after: '09:45' });
    expect((await attendance.checkIn({ user: harsh, ip: null, location: 'wfh' })).lateMinutes).toBe(
      0,
    );
    await setSettings({ late_after: '09:30' });
    expect(
      (await attendance.checkIn({ user: simran, ip: null, location: 'wfh' })).lateMinutes,
    ).toBe(5);
  });

  it("dayTime: present 7h, breaks 1h, worked 6h; breaks inside the leave don't use the allowance (H20)", async () => {
    const leave = { id: 1, ...hours('14:00', '16:00') };
    const settings = {
      timezone: TZ,
      workingDays: [1, 2, 3, 4, 5],
      officeStart: '09:30',
      officeEnd: '18:30',
      lateAfter: '09:30',
    };
    const day = attendance.personDay({
      date: MON,
      person: { id: harsh.id, tracksAttendance: true },
      settings,
      leave,
    });
    const row = { checkInAt: at('09:30', MON), checkOutAt: at('18:30', MON), workDate: MON };
    const lunch = { startedAt: at('13:00', MON), endedAt: at('14:00', MON) };
    const away = { startedAt: at('14:00', MON), endedAt: at('16:00', MON) };
    expect(
      attendance.dayTime({ row, breaks: [lunch], day, at: at('19:00', MON), tz: TZ }),
    ).toMatchObject({
      presentMinutes: 420,
      breakMinutes: 60,
      workedMinutes: 360,
      leaveMinutes: 120,
    });
    expect(
      attendance.dayTime({ row, breaks: [lunch, away], day, at: at('19:00', MON), tz: TZ }),
    ).toMatchObject({
      breakMinutes: 180,
      allowanceBreakMinutes: 60,
    });
  });
});

describe("LS-B's readers with hours", () => {
  const MONTH = '2026-12';

  it('month totals, the leave filter, the person month and the Excel columns (H33 to H36)', async () => {
    // Harsh: Tue 1 and Wed 2 Dec, Thu 3 Dec 9:30 to 12:30 without a check-in, Mon 14 Dec 2h ahead.
    await mark(harsh, { fromDate: '2026-12-01', toDate: '2026-12-02', part: 'full' });
    await mark(harsh, { fromDate: '2026-12-03', ...hours('09:30', '12:30') });
    await mark(harsh, hours('09:30', '11:30'));
    await mark(simran, { fromDate: '2026-12-08', ...hours('14:00', '16:00'), paid: false });
    const month = await attendance.getMonth({ viewer: neha, month: MONTH });
    const of = (user) => month.people.find((person) => person.user.id === user.id);
    expect(of(harsh).leave).toEqual({
      paid: { days: 2, minutes: 180 },
      unpaid: { days: 0, minutes: 0 },
      total: { days: 2, minutes: 180 },
      planned: { days: 0, minutes: 120 },
    });
    expect(attendance.formatAmount(of(harsh).leave.total)).toBe('2 days, 3h');
    expect(of(simran).leave.unpaid).toEqual({ days: 0, minutes: 120 });
    expect(month.totals).toMatchObject({
      leave: { days: 2, minutes: 300 },
      unpaidLeave: { days: 0, minutes: 120 },
    });
    const filtered = await attendance.getMonth({ viewer: neha, month: MONTH, filter: 'leave' });
    const names = filtered.people.map((person) => person.user.name).sort();
    expect(names).toEqual(['Harsh Vardhan', 'Simran Kaur']);

    const person = await attendance.getPersonMonth({
      viewer: neha,
      userId: harsh.id,
      month: MONTH,
    });
    expect(person.totals.leave.total).toEqual({ days: 2, minutes: 180 });
    expect(person.tones['2026-12-03']).toBe('missing'); // an hours day without a check-in (H27)
    expect(person.tones['2026-12-01']).toBe('leave');
    expect(JSON.stringify(person.changes)).toContain(`9:30${NB}AM to 12:30${NB}PM`);

    const [summary] = (await attendance.exportMonth({ viewer: neha, month: MONTH })).sheets;
    const headers = summary.columns.map((column) => column.header);
    expect(headers.slice(-3)).toEqual([
      'Paid leave (hours)',
      'Unpaid leave (hours)',
      'Planned leave (hours)',
    ]);
    for (const header of ['Paid leave', 'Unpaid leave', 'Planned leave']) {
      expect(headers).toContain(`${header} (whole days)`);
      expect(headers).not.toContain(`${header} days`);
    }
    const row = summary.rows.find((item) => item.name === 'Harsh Vardhan');
    expect(row).toMatchObject({ paidDays: 2, paidHours: 3, unpaidDays: 0, plannedHours: 2 });
    expect(summary.rows.find((item) => item.name === 'Simran Kaur')).toMatchObject({
      unpaidDays: 0,
      unpaidHours: 2,
    });
  });

  it("the HR morning summary's two hours forms, plain spaces, no type or pay (H39)", async () => {
    await mark(harsh, { fromDate: TODAY, ...hours('09:30', '11:30') });
    await mark(simran, { fromDate: TODAY, ...hours('14:00', '16:00') });
    setNowForTests(at('10:00').toISOString());
    const facts = morningFacts(await loadMorning(TODAY), neha, { corrections: 0, wfh: 0 });
    const { slack } = morningMessage(facts, { origin: 'https://daybook.test' });
    expect(slack).toContain('Harsh Vardhan, until 11:30 AM');
    expect(slack).toContain('Simran Kaur, 2:00 PM to 4:00 PM');
    expect(slack).not.toMatch(/casual|paid|\u00a0/i);
  });

  it('the check-in reminder waits for the end of the leave hours (H23)', async () => {
    await setSettings({ checkin_reminder_minutes: 15 });
    await mark(harsh, { fromDate: TODAY, ...hours('09:30', '11:30') });
    const reminded = async (clock) => {
      setNowForTests(at(clock).toISOString());
      await attendance.sendCheckinReminders(TODAY);
      const rows = await db('attendanceReminders').where({ kind: 'check_in' }).select('userId');
      return rows.map((item) => Number(item.userId));
    };
    const early = await reminded('10:00');
    expect(early).toContain(Number(simran.id));
    expect(early).not.toContain(Number(harsh.id));
    expect(await reminded('11:40')).not.toContain(Number(harsh.id));
    expect(await reminded('11:45')).toContain(Number(harsh.id));
  });

  it("breaks inside the leave hours don't use the allowance (H20, break fixes)", async () => {
    await setSettings({ break_allowance_minutes: 60 });
    await addRow(harsh, WED, '09:30', 0);
    const row = await db('attendance').where({ userId: harsh.id, workDate: WED }).first('id');
    await mark(harsh, { fromDate: WED, ...hours('14:00', '16:00') });
    for (const [from, to] of [
      ['13:00', '14:00'],
      ['14:00', '16:00'],
    ]) {
      await db('attendanceBreaks').insert({
        userId: harsh.id,
        attendanceId: row.id,
        workDate: WED,
        startedAt: at(from, WED),
        endedAt: at(to, WED),
        endReason: 'self',
      });
    }
    const totals = await attendance.breakTotalsIn({ userId: harsh.id, workDate: WED });
    expect(totals).toMatchObject({ total: 60, overAllowanceMinutes: 0, crossed: false });
    const list = await attendance.listBreaksForRow({ viewer: neha, attendanceId: row.id });
    expect(list).toMatchObject({ breakMinutes: 180, overAllowanceMinutes: 0 });
  });
});

describe('before migration 023 (deploy before migrate)', { timeout: 60_000 }, () => {
  it('an hours save is 503; a full day saves; the preview still answers', async () => {
    resetMigration023WarningForTests();
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    await rollBackTo(db, '023_leave_hours.js');
    try {
      expect(await code(mark(harsh, hours('09:30', '11:30')))).toMatchObject({
        code: 'UPDATE_NEEDED',
        message: 'This needs the latest database update. Ask an Admin.',
      });
      expect(await code(ask(simran, hours('14:00', '16:00')))).toMatchObject({
        code: 'UPDATE_NEEDED',
      });
      expect(await mark(harsh, { part: 'full' })).toMatchObject({ part: 'full', fromTime: null });
      const preview = await attendance.previewLeave({
        actor: neha,
        userId: simran.id,
        fromDate: MON,
        ...hours('09:30', '11:30'),
      });
      expect(preview.hours).toMatchObject({ minutes: 120 });
      expect(await db('leaveEntries').count({ n: '*' }).first()).toEqual({ n: 1 });
    } finally {
      warn.mockRestore();
      await db.migrate.latest();
    }
  });
});
