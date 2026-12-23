// A day's time without its leave hours (rules.dayTime, CONTRACT 32 H20) and the period's leave
// amounts (monthLeave.js, H33 to H36). Pure, no database.
import { describe, expect, it } from 'vitest';
import { personDay } from '@/modules/attendance/calendar';
import { formatAmount } from '@/modules/attendance/leaveHours';
import { companyLeave, leaveCells, personLeave } from '@/modules/attendance/monthLeave';
import {
  breakMinutesWithin,
  dayTime,
  presentMinutes,
  workedMinutes,
} from '@/modules/attendance/rules';

const TZ = 'Asia/Kolkata';
const DATE = '2026-12-23'; // a Wednesday
const SETTINGS = {
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: '09:30',
};
const PERSON = { id: 7, role: 'employee', tracksAttendance: true };
const at = (clock, date = DATE) => new Date(`${date}T${clock}:00+05:30`);
const dayWith = (leave, date = DATE) =>
  personDay({ date, person: PERSON, settings: SETTINGS, leave });
const row = (from, to = null, extra = {}) => ({
  workDate: DATE,
  checkInAt: at(from),
  checkOutAt: to ? at(to) : null,
  checkoutStatus: to ? 'checked_out' : 'open',
  ...extra,
});
const brk = (from, to = null) => ({ startedAt: at(from), endedAt: to ? at(to) : null });
const hours = (fromTime, toTime) => ({ id: 1, part: 'hours', fromTime, toTime, paid: true });

describe('dayTime (H20)', () => {
  it('equals the 1.15 numbers without leave', () => {
    const r = row('09:30', '18:30');
    const breaks = [brk('13:00', '13:45')];
    expect(dayTime({ row: r, breaks, day: dayWith(null), at: at('19:00'), tz: TZ })).toEqual({
      presentMinutes: presentMinutes(r, at('19:00'), TZ),
      breakMinutes: breakMinutesWithin(breaks, r, at('19:00'), TZ),
      workedMinutes: workedMinutes(r, breaks, at('19:00'), TZ),
      leaveMinutes: 0,
      allowanceBreakMinutes: 45,
    });
  });

  it('keeps a half day the same (H37)', () => {
    const r = row('14:00', '18:30');
    const time = dayTime({
      row: r,
      breaks: [],
      day: dayWith({ id: 2, part: 'first_half' }),
      tz: TZ,
    });
    expect(time).toMatchObject({ presentMinutes: 270, workedMinutes: 270, leaveMinutes: 0 });
  });

  it('takes leave hours in the middle out of present and worked time', () => {
    const r = row('09:30', '18:30');
    const time = dayTime({ row: r, breaks: [], day: dayWith(hours('14:00', '16:00')), tz: TZ });
    expect(time).toEqual({
      presentMinutes: 420,
      breakMinutes: 0,
      workedMinutes: 420,
      leaveMinutes: 120,
      allowanceBreakMinutes: 0,
    });
  });

  it('counts only the leave minutes inside the present window (early check-in)', () => {
    const r = row('11:20', '18:30');
    const time = dayTime({ row: r, breaks: [], day: dayWith(hours('09:30', '11:30')), tz: TZ });
    expect(time).toMatchObject({ presentMinutes: 420, workedMinutes: 420, leaveMinutes: 10 });
  });

  it('keeps breaks inside the leave hours out of the allowance', () => {
    const r = row('09:30', '18:30');
    const breaks = [brk('12:00', '12:30'), brk('13:45', '14:15'), brk('15:00', '15:30')];
    const time = dayTime({ row: r, breaks, day: dayWith(hours('14:00', '16:00')), tz: TZ });
    expect(time.breakMinutes).toBe(90); // the break's own minutes stay for the Breaks list
    expect(time.allowanceBreakMinutes).toBe(45); // 12:00 to 12:30 and 13:45 to 14:00
    expect(time.workedMinutes).toBe(420 - 45);
  });

  it('runs an open row up to now, less the leave so far', () => {
    const r = row('09:30');
    const time = dayTime({
      row: r,
      breaks: [brk('14:30')],
      day: dayWith(hours('14:00', '16:00')),
      at: at('15:00'),
      tz: TZ,
    });
    expect(time).toMatchObject({ presentMinutes: 270, leaveMinutes: 60, allowanceBreakMinutes: 0 });
  });

  it('gives 0 for a missing check-out and without a row', () => {
    const missing = { ...row('09:30'), checkoutStatus: 'missing' };
    const day = dayWith(hours('14:00', '16:00'));
    expect(dayTime({ row: missing, breaks: [], day, at: at('19:00'), tz: TZ }).presentMinutes).toBe(
      0,
    );
    expect(dayTime({ row: null, breaks: [], day, at: at('19:00'), tz: TZ })).toMatchObject({
      presentMinutes: 0,
      workedMinutes: 0,
      leaveMinutes: 0,
    });
  });
});

describe('monthLeave (H33 to H36)', () => {
  const counts = (paid, unpaid) => ({
    counts: { leavePaidAmount: paid, leaveUnpaidAmount: unpaid },
  });
  const amount = (days, minutes) => ({ days, minutes });

  it('adds days and minutes apart, never turning minutes into days', () => {
    const soFar = [
      counts(amount(1, 0), amount(0, 0)),
      counts(amount(1, 0), amount(0, 0)),
      counts(amount(0, 120), amount(0, 0)),
      counts(amount(0, 0), amount(0, 60)),
      counts(amount(0, 540), amount(0, 0)), // 9 hours of leave by hours: still minutes
    ];
    const leave = personLeave({ soFar, later: [] });
    expect(leave.paid).toEqual(amount(2, 660));
    expect(leave.unpaid).toEqual(amount(0, 60));
    expect(leave.total).toEqual(amount(2, 720));
    expect(leave.planned).toEqual(amount(0, 0));
  });

  it('plans the later working days: a full day, a half and leave by hours', () => {
    const later = [
      { day: dayWith({ id: 3, part: 'full' }, '2026-12-28') },
      { day: dayWith({ id: 4, part: 'second_half' }, '2026-12-29') },
      { day: dayWith(hours('09:30', '11:30'), '2026-12-30') },
    ];
    expect(personLeave({ soFar: [], later }).planned).toEqual(amount(1, 270 + 120));
  });

  it('totals the company as "2 days, 3h"', () => {
    const people = [
      { leave: { total: amount(1, 60), unpaid: amount(0, 60) } },
      { leave: { total: amount(1, 120), unpaid: amount(1, 0) } },
    ];
    const totals = companyLeave(people);
    expect(totals).toEqual({ leave: amount(2, 180), unpaidLeave: amount(1, 60) });
    expect(formatAmount(totals.leave)).toBe('2 days, 3h');
  });

  it('fills the whole days and hours cells of the People sheet', () => {
    expect(
      leaveCells({ paid: amount(2, 150), unpaid: amount(0, 270), planned: amount(1, 0) }),
    ).toEqual({
      paidDays: 2,
      unpaidDays: 0,
      plannedDays: 1,
      paidHours: 2.5,
      unpaidHours: 4.5,
      plannedHours: 0,
    });
  });
});
