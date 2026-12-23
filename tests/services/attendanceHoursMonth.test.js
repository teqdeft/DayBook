// Leave by hours over the month and on the boards (CONTRACT 32): the short-day limit less the
// leave (H18), amounts as whole days plus minutes and the "2 days, 3h" total (H33 to H35), the
// month Excel's columns (H36), the day Excel, My log, the team board tag (H44) and the history's
// present time (H20), with the times only for a PM (H39).
import ExcelJS from 'exceljs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { localToUtc, setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { dashboard } from '@/modules/dashboard';
import { carrierPart, formatAmount } from '@/modules/attendance/leaveHours';
import { reports } from '@/modules/reports';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23'; // a Wednesday; the period is 26 Nov to 25 Dec
const FROM = '2026-11-26';
const TO = '2026-12-25';
const MON = '2026-12-14';
const TUE = '2026-12-15';
const WED = '2026-12-16';
const THU = '2026-12-17';
const at = (date, clock) => localToUtc(date, clock, TZ).toDate();
const setClock = (clock) => setNowForTests(at(TODAY, clock).toISOString());

let hr;
let pm;
let vishal; // two full days of leave
let simran; // 9:30 to 11:30 on Wednesday, then 6 hours worked: not short (480 - 120)
let karan; // 2:00 to 3:00 on Thursday, 6h 30m worked: short (480 - 60)

const leave = (user, date, extra) =>
  db('leaveEntries').insert({
    userId: user.id,
    fromDate: date,
    toDate: date,
    paid: true,
    leaveType: 'casual',
    note: 'Bank visit',
    ...extra,
  });
const hoursLeave = (user, date, fromTime, toTime) =>
  leave(user, date, { part: carrierPart({ fromTime, toTime, split: '14:00' }), fromTime, toTime });
const addRow = (user, date, from, to) =>
  db('attendance').insert({
    userId: user.id,
    workDate: date,
    checkInAt: at(date, from),
    checkOutAt: to ? at(date, to) : null,
    location: 'office',
    officeVerified: true,
    lateMinutes: 0,
    isWorkingDay: true,
    checkoutStatus: to ? 'checked_out' : 'open',
    source: 'self',
  });

beforeAll(async () => {
  await resetDatabase();
  hr = await createUser({ name: 'Neha Kapoor', role: 'hr', tracksAttendance: false });
  pm = await createUser({ name: 'Pam Mehta', role: 'pm', tracksAttendance: false });
  vishal = await createUser({ name: 'Vishal Saini', email: 'vishal@example.com' });
  simran = await createUser({ name: 'Simran Kaur', email: 'simran@example.com' });
  karan = await createUser({ name: 'Karan Mehta', email: 'karan@example.com' });
  await setSettings({
    timezone: TZ,
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
    payroll_month_start_day: 26,
  });
});

beforeEach(async () => {
  await db('attendance').del();
  await db('leaveEntries').del();
  await leave(vishal, MON, { part: 'full' });
  await leave(vishal, TUE, { part: 'full' });
  await hoursLeave(simran, WED, '09:30', '11:30');
  await addRow(simran, WED, '11:30', '17:30');
  await hoursLeave(karan, THU, '14:00', '15:00');
  await addRow(karan, THU, '09:30', '17:00');
  attendance.clearCompanyDayCache();
  setClock('12:00');
});

const personOf = (summary, user) => summary.people.find((item) => item.user.id === user.id);
const dayOf = (person, date) => person.days.find((item) => item.date === date);

describe('the month (H18, H33 to H35)', () => {
  it('lowers the short-day limit by the leave minutes', async () => {
    const range = { from: FROM, to: TO, viewer: hr, withDays: true };
    const summary = await attendance.summarizeRange(range);
    expect(dayOf(personOf(summary, simran), WED)).toMatchObject({ workedMinutes: 360 });
    expect(dayOf(personOf(summary, simran), WED).marks.shortDay).toBe(false); // 360, not under
    expect(dayOf(personOf(summary, karan), THU)).toMatchObject({ workedMinutes: 390 });
    expect(dayOf(personOf(summary, karan), THU).marks.shortDay).toBe(true); // under 420
  });

  it('counts whole days and minutes apart, and totals them as "2 days, 3h"', async () => {
    const month = await attendance.getMonth({ viewer: hr });
    const people = Object.fromEntries(month.people.map((item) => [item.user.id, item.leave]));
    expect(people[vishal.id].total).toEqual({ days: 2, minutes: 0 });
    expect(people[simran.id]).toMatchObject({ paid: { days: 0, minutes: 120 } });
    expect(people[karan.id].total).toEqual({ days: 0, minutes: 60 });
    expect(month.totals.leave).toEqual({ days: 2, minutes: 180 });
    expect(formatAmount(month.totals.leave)).toBe('2 days, 3h');
    expect(month.totals.unpaidLeave).toEqual({ days: 0, minutes: 0 });
  });

  it("counts today's hours before a check-in in My log, as the month does (H35)", async () => {
    setClock('09:30');
    const before = await reports.getMonthLog({ user: vishal });
    await hoursLeave(vishal, TODAY, '14:00', '16:00');
    const log = await reports.getMonthLog({ user: vishal });
    const month = await attendance.getMonth({ viewer: hr });
    expect(log.attendance.leaveAmount).toEqual({ days: 2, minutes: 120 });
    expect(log.attendance.leaveAmount).toEqual(personOf(month, vishal).leave.total);
    // Today isn't counted as a working day until the check-in (H37).
    expect(log.kpis.workingDays).toBe(before.kpis.workingDays);
    expect(log.attendance.leave).toBe(before.attendance.leave);
  });
});

describe('the Excel files (H36, H41)', () => {
  async function bookOf(response) {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await response.arrayBuffer());
    return book;
  }
  const headersOf = (sheet) => sheet.getRow(1).values.slice(1);

  it('keeps the leave day columns in place and adds the three hours columns at the end', async () => {
    const book = await bookOf(await attendance.exportMonthResponse({ viewer: hr }));
    const [people, days] = book.worksheets;
    const headers = headersOf(people);
    expect(headers.slice(9, 11)).toEqual(['Paid leave (whole days)', 'Unpaid leave (whole days)']);
    expect(headers.slice(-4)).toEqual([
      'Planned leave (whole days)',
      'Paid leave (hours)',
      'Unpaid leave (hours)',
      'Planned leave (hours)',
    ]);
    const column = (name) => headers.indexOf(name) + 1;
    const rowOf = (user) => {
      let found = null;
      people.eachRow((row) => {
        if (row.getCell(1).value === user.name) found = row;
      });
      return found;
    };
    expect(rowOf(vishal).getCell(column('Paid leave (whole days)')).value).toBe(2);
    expect(rowOf(vishal).getCell(column('Paid leave (hours)')).value).toBe(0);
    expect(rowOf(simran).getCell(column('Paid leave (whole days)')).value).toBe(0);
    expect(rowOf(simran).getCell(column('Paid leave (hours)')).value).toBe(2);
    expect(rowOf(karan).getCell(column('Paid leave (hours)')).value).toBe(1);
    expect(people.getColumn(column('Paid leave (hours)')).numFmt).toBe('0.00');
    const dayHeaders = headersOf(days);
    const leaveColumn = dayHeaders.indexOf('Leave') + 1;
    const leaveCells = [];
    days.eachRow((row) => {
      if (row.getCell(1).value === simran.name) leaveCells.push(row.getCell(leaveColumn).value);
    });
    expect(leaveCells).toContain('9:30 AM to 11:30 AM'); // plain spaces in Excel
  });

  it('writes the times in the day download, with the type and pay for HR', async () => {
    const { sheets } = await attendance.exportDay(WED, { viewer: hr });
    const row = sheets[0].rows.find((item) => item.name === simran.name);
    expect(row.leave).toBe('9:30 AM to 11:30 AM, casual, paid');
  });

  it('gives My log the times and the amount, never the note', async () => {
    const log = await reports.getMonthLog({ user: simran });
    const day = log.days.find((item) => item.date === WED);
    expect(day.leave).toEqual({
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
      paid: true,
      leaveType: 'casual',
    });
    expect(log.attendance.leaveAmount).toEqual({ days: 0, minutes: 120 });
    expect(JSON.stringify(log)).not.toContain('Bank visit');
    const [sheet] = reports.monthLogWorkbook(log).sheets;
    const excel = sheet.rows.find((item) => item.date === WED);
    expect(excel.leave).toBe('9:30 AM to 11:30 AM, casual, paid');
  });
});

describe("today's board and history (H20, H39, H44)", () => {
  const NBSP = '\u00a0';
  const rowsOf = (board) => board.groups.flatMap((group) => group.rows);

  it('tags a checked-in row while the hours run, and the off row of hours at the start', async () => {
    await hoursLeave(simran, TODAY, '14:00', '16:00');
    await addRow(simran, TODAY, '09:30', null);
    await hoursLeave(karan, TODAY, '09:30', '11:30');
    setClock('10:00');
    const morning = rowsOf(await dashboard.getTeamToday({ viewer: pm }));
    const off = morning.find((row) => row.id === karan.id);
    expect(off).toMatchObject({ group: 'off', leaveTag: null });
    expect(off.offTag).toEqual({ label: `On leave until 11:30${NBSP}AM`, tone: 'teal' });
    expect(morning.find((row) => row.id === simran.id).leaveTag).toBeNull();
    setClock('14:30');
    const board = await dashboard.getTeamToday({ viewer: pm });
    const during = rowsOf(board).find((row) => row.id === simran.id);
    expect(during.group).toBe('office');
    expect(during.leaveTag).toEqual({ label: `On leave until 4:00${NBSP}PM`, tone: 'teal' });
    expect(JSON.stringify(board)).not.toMatch(/casual|Bank visit|paid/i);
    setClock('16:00');
    const after = rowsOf(await dashboard.getTeamToday({ viewer: pm }));
    expect(after.find((row) => row.id === simran.id).leaveTag).toBeNull();
  });

  it('takes the leave hours out of the history present time', async () => {
    await hoursLeave(simran, TODAY, '14:00', '16:00');
    await addRow(simran, TODAY, '09:30', null);
    setClock('14:30');
    const detail = await dashboard.getEmployeeDetail({ userId: simran.id, viewer: pm });
    const today = detail.history.find((row) => row.date === TODAY);
    expect(today.presentMinutes).toBe(270); // 9:30 to 2:30 less 2:00 to 2:30
    const wed = detail.history.find((row) => row.date === WED);
    expect(wed.presentMinutes).toBe(360);
    expect(JSON.stringify(detail.history)).not.toMatch(/casual|Bank visit/);
    await hoursLeave(karan, TODAY, '09:30', '11:30');
    setClock('10:00');
    const off = await dashboard.getEmployeeDetail({ userId: karan.id, viewer: pm });
    expect(off.history.find((row) => row.date === TODAY)).toMatchObject({
      where: 'on_leave',
      whereNote: `9:30${NBSP}AM to 11:30${NBSP}AM`,
      presentMinutes: null,
    });
  });
});
