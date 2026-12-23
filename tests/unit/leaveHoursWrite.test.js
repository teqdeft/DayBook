// Leave by hours on the server, pure (CONTRACT 32, H1 to H9, H33 to H36): leaveHoursWrite.js's
// shiftFor with and without an own shift and for the person themselves; checkLeaveHours throws on
// each field in H6's order and gives null times for the other parts (H8); storedRow and
// storedLeave store the carrier half with the times (H9); mergedDays and sameLeaveDays; the
// preview's shift and hours. And monthLeave.js: personLeave, companyLeave and leaveCells for a full
// day, a half and hours, paid and unpaid, planned.
import { describe, expect, it } from 'vitest';
import { dayCounts, personDay } from '@/modules/attendance/calendar';
import {
  checkLeaveHours,
  hoursAnswer,
  mergedDays,
  sameLeaveDays,
  shiftAnswer,
  shiftFor,
  storedLeave,
  storedRow,
} from '@/modules/attendance/leaveHoursWrite';
import { companyLeave, leaveCells, personLeave } from '@/modules/attendance/monthLeave';

const NB = '\u00a0';
const DAY = '2026-12-14'; // Monday
const SETTINGS = {
  timezone: 'Asia/Kolkata',
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: '09:30',
};
const HARSH = { id: 7, name: 'Harsh Vardhan', role: 'employee', tracksAttendance: true };
const AMAN = { ...HARSH, id: 8, name: 'Aman Singh', shiftStart: '11:00', shiftEnd: '20:00' };
const OFFICE = shiftFor({ person: HARSH, settings: SETTINGS, self: false });
const hours = (fromTime, toTime, more = {}) => ({
  fromDate: DAY,
  toDate: DAY,
  part: 'hours',
  fromTime,
  toTime,
  ...more,
});

/** The VALIDATION_FAILED fields of a failed check, or 'OK'. */
function failure(run) {
  try {
    run();
  } catch (error) {
    return { code: error.code, fields: error.fields, message: error.message };
  }
  return 'OK';
}

const field = (name, message) => ({
  code: 'VALIDATION_FAILED',
  fields: { [name]: message },
  message,
});

describe('shiftFor', () => {
  it('office hours without an own shift, for HR and for the person', () => {
    expect(OFFICE).toEqual({
      shiftStart: '09:30',
      shiftEnd: '18:30',
      split: '14:00',
      own: false,
      whose: 'office hours',
    });
    expect(shiftFor({ person: HARSH, settings: SETTINGS, self: true }).whose).toBe('office hours');
  });

  it('an own shift: "Aman\'s shift" for HR, "your shift" for the person, its own split', () => {
    expect(shiftFor({ person: AMAN, settings: SETTINGS, self: false })).toEqual({
      shiftStart: '11:00',
      shiftEnd: '20:00',
      split: '15:30',
      own: true,
      whose: "Aman's shift",
    });
    expect(shiftFor({ person: AMAN, settings: SETTINGS, self: true }).whose).toBe('your shift');
    expect(shiftAnswer(shiftFor({ person: AMAN, settings: SETTINGS, self: true }))).toEqual({
      start: '11:00',
      end: '20:00',
      own: true,
    });
  });
});

describe('checkLeaveHours', () => {
  it('throws on each field in H6 order', () => {
    const check = (leave, shift = OFFICE) => failure(() => checkLeaveHours(leave, shift));
    expect(check(hours(null, null))).toEqual(field('fromTime', 'Pick when the leave starts.'));
    expect(check(hours('09:30', null))).toEqual(field('toTime', 'Pick when the leave ends.'));
    expect(check(hours('09:45', '11:30'))).toEqual(
      field('fromTime', 'Pick a time on the hour or half hour.'),
    );
    expect(check(hours('08:00', '11:30'))).toEqual(
      field('fromTime', `Pick a start within office hours, 9:30${NB}AM to 6:30${NB}PM.`),
    );
    expect(check(hours('09:30', '19:00'))).toEqual(
      field('toTime', `Pick an end within office hours, 9:30${NB}AM to 6:30${NB}PM.`),
    );
    expect(check(hours('11:30', '10:00'))).toEqual(
      field('toTime', 'The leave must end after it starts.'),
    );
    expect(check(hours('09:30', '11:30', { toDate: '2026-12-15' }))).toEqual(
      field('part', 'Hours are for one day. Pick the same first and last day.'),
    );
    const aman = shiftFor({ person: AMAN, settings: SETTINGS, self: false });
    expect(check(hours('09:30', '11:30'), aman)).toEqual(
      field('fromTime', `Pick a start within Aman's shift, 11:00${NB}AM to 8:00${NB}PM.`),
    );
  });

  it('gives hours with their times, folds a whole half or day (H7), null times otherwise (H8)', () => {
    expect(checkLeaveHours(hours('09:30', '11:30'), OFFICE)).toEqual({
      ...hours('09:30', '11:30'),
      folded: false,
    });
    expect(checkLeaveHours(hours('09:30', '14:00'), OFFICE)).toMatchObject({
      part: 'first_half',
      fromTime: null,
      toTime: null,
      folded: true,
    });
    expect(checkLeaveHours(hours('09:30', '18:30'), OFFICE)).toMatchObject({ part: 'full' });
    for (const part of ['full', 'first_half', 'second_half']) {
      expect(checkLeaveHours({ ...hours('09:30', '11:30'), part }, OFFICE)).toEqual({
        fromDate: DAY,
        toDate: DAY,
        part,
        fromTime: null,
        toTime: null,
        folded: false,
      });
    }
  });
});

describe('what a write stores (H9)', () => {
  it('storedRow: the carrier half with the times; other parts null times', () => {
    expect(storedRow(hours('09:30', '11:30'), OFFICE)).toEqual({
      part: 'first_half',
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(storedRow(hours('14:00', '16:00'), OFFICE)).toEqual({
      part: 'second_half',
      fromTime: '14:00',
      toTime: '16:00',
    });
    expect(storedRow({ part: 'full', fromTime: '09:30', toTime: '11:30' }, OFFICE)).toEqual({
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    expect(storedRow({ part: 'second_half' }, OFFICE)).toEqual({
      part: 'second_half',
      fromTime: null,
      toTime: null,
    });
  });

  it('storedLeave: the days, the stored part and times, the pay, type and note', () => {
    const leave = { ...hours('16:00', '18:30'), paid: false, leaveType: 'sick', note: 'Doctor' };
    expect(storedLeave(leave, OFFICE)).toEqual({
      fromDate: DAY,
      toDate: DAY,
      part: 'second_half',
      fromTime: '16:00',
      toTime: '18:30',
      paid: false,
      leaveType: 'sick',
      note: 'Doctor',
    });
  });

  it('mergedDays keeps a time left out and clears a null; sameLeaveDays compares the times', () => {
    const entry = hours('09:30', '11:30');
    expect(mergedDays(entry, { toTime: '12:00' })).toEqual(hours('09:30', '12:00'));
    expect(mergedDays(entry, { part: 'first_half', fromTime: null, toTime: null })).toMatchObject({
      part: 'first_half',
      fromTime: null,
      toTime: null,
    });
    expect(mergedDays({ ...entry, part: 'full', fromTime: null, toTime: null }, {})).toMatchObject({
      part: 'full',
      fromTime: null,
      toTime: null,
    });
    expect(sameLeaveDays(entry, hours('09:30:00', '11:30:00'))).toBe(true);
    expect(sameLeaveDays(entry, hours('09:30', '12:00'))).toBe(false);
    expect(sameLeaveDays(entry, { ...entry, part: 'first_half' })).toBe(false);
  });
});

describe("the preview's hours", () => {
  const dayWith = (leave) =>
    personDay({ date: DAY, person: HARSH, settings: SETTINGS, leave: { id: 0, ...leave } });

  it('the minutes, the moved late mark at the shift start and the day end at its end', () => {
    const morning = checkLeaveHours(hours('09:30', '11:30'), OFFICE);
    expect(
      hoursAnswer({ asked: morning, checked: morning, day: dayWith(morning), shift: OFFICE }),
    ).toEqual({
      fromTime: '09:30',
      toTime: '11:30',
      minutes: 120,
      folded: null,
      lateMark: '11:30',
      dayEnd: null,
    });
    const evening = checkLeaveHours(hours('16:00', '18:30'), OFFICE);
    expect(
      hoursAnswer({ asked: evening, checked: evening, day: dayWith(evening), shift: OFFICE }),
    ).toMatchObject({ minutes: 150, lateMark: null, dayEnd: '16:00' });
  });

  it('a fold names its part and keeps the asked times; nothing without a check', () => {
    const asked = hours('14:00', '18:30');
    const checked = checkLeaveHours(asked, OFFICE);
    expect(hoursAnswer({ asked, checked, day: null, shift: OFFICE })).toEqual({
      fromTime: '14:00',
      toTime: '18:30',
      minutes: 270,
      folded: 'second_half',
      lateMark: null,
      dayEnd: null,
    });
    expect(hoursAnswer({ asked, checked: null, day: null, shift: OFFICE })).toBeNull();
  });
});

describe('monthLeave.js: amounts of a period (H33 to H36)', () => {
  const day = (leave) =>
    personDay({
      date: DAY,
      person: HARSH,
      settings: SETTINGS,
      leave: leave && { id: 1, ...leave },
      leaveDetail: true,
    });
  const past = (leave, row = null) => {
    const item = day(leave);
    return { day: item, counts: dayCounts({ day: item, row, past: true }) };
  };
  const FULL = { part: 'full', paid: true, leaveType: 'casual' };
  const HALF = { part: 'first_half', paid: true, leaveType: 'casual' };
  const HOURS = { part: 'hours', fromTime: '09:30', toTime: '11:30', paid: false };

  it('personLeave: a full day, a half and hours; paid and unpaid; planned days later', () => {
    const leave = personLeave({
      soFar: [past(FULL), past(HALF), past(HOURS), past(null)],
      later: [{ day: day(FULL) }, { day: day({ ...HOURS, paid: true }) }],
    });
    expect(leave).toEqual({
      paid: { days: 1, minutes: 270 },
      unpaid: { days: 0, minutes: 120 },
      total: { days: 1, minutes: 390 },
      planned: { days: 1, minutes: 120 },
    });
  });

  it('a check-in on a full leave day overrules it; minutes never become days', () => {
    const checkedIn = past(FULL, { location: 'office' });
    const many = Array.from({ length: 5 }, () => past(HALF));
    expect(personLeave({ soFar: [checkedIn, ...many], later: [] }).total).toEqual({
      days: 0,
      minutes: 1350,
    });
  });

  it('companyLeave sums every total and every unpaid; leaveCells splits days and hours', () => {
    const people = [
      { leave: { total: { days: 2, minutes: 180 }, unpaid: { days: 0, minutes: 120 } } },
      { leave: { total: { days: 1, minutes: 0 }, unpaid: { days: 1, minutes: 0 } } },
      { leave: null },
    ];
    expect(companyLeave(people)).toEqual({
      leave: { days: 3, minutes: 180 },
      unpaidLeave: { days: 1, minutes: 120 },
    });
    expect(
      leaveCells({
        paid: { days: 2, minutes: 270 },
        unpaid: { days: 0, minutes: 120 },
        planned: { days: 1, minutes: 0 },
      }),
    ).toEqual({
      paidDays: 2,
      unpaidDays: 0,
      plannedDays: 1,
      paidHours: 4.5,
      unpaidHours: 2,
      plannedHours: 0,
    });
  });
});
