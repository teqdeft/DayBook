// The person's day with leave by hours (CONTRACT 32 H16 to H21, H27, H33, H37), tested through
// calendar.js (personDay, presenceOf, leaveFraction, dayCounts, lateMinutesForDay), with
// calendarHours.js (hoursDay, leaveAmountOf) behind it. Full days and halves keep 1.15's values.
// Pure, no database.
import { describe, expect, it } from 'vitest';
import {
  dayCounts,
  lateMinutesForDay,
  leaveFraction,
  personDay,
  presenceOf,
} from '@/modules/attendance/calendar';
import { hoursDay, leaveAmountOf } from '@/modules/attendance/calendarHours';
import { NO_LEAVE } from '@/modules/attendance/leaveHours';

const NB = '\u00a0';
const TZ = 'Asia/Kolkata';
const THU = '2026-11-19';
const SAT = '2026-11-21';
const PERSON = { id: 7, role: 'employee', tracksAttendance: true, joinedOn: '2024-03-04' };
const OWN = { ...PERSON, shiftStart: '10:00', shiftEnd: '19:00' };
const settingsWith = (grace) => ({
  timezone: TZ,
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: grace === 15 ? '09:45' : '09:30',
});
const G0 = settingsWith(0);
const G15 = settingsWith(15);
const hours = (fromTime, toTime, more = {}) => ({
  id: 5,
  part: 'hours',
  fromTime,
  toTime,
  ...more,
});
const dayOf = ({ leave = null, settings = G0, person = PERSON, date = THU, ...rest } = {}) =>
  personDay({ date, person, settings, leave, ...rest });
const at = (clock, date = THU) => new Date(`${date}T${clock}:00+05:30`);
const TIMES = ['expected', 'leaveMinutes', 'expectedStart', 'lateMark', 'expectedEnd', 'dayEnd'];
const timesOf = (day) => Object.fromEntries([...TIMES, 'split', 'label'].map((k) => [k, day[k]]));

describe('personDay with hours (H16 to H19)', () => {
  it('hours at the start move the expected start and the late mark (H17)', () => {
    const morning = hours('09:30', '11:30');
    const base = {
      expected: 1,
      leaveMinutes: 120,
      expectedStart: '11:30',
      expectedEnd: '18:30',
      dayEnd: '18:30',
      split: '14:00',
      label: `On leave, 9:30${NB}AM to 11:30${NB}AM`,
    };
    expect(timesOf(dayOf({ leave: morning }))).toEqual({ ...base, lateMark: '11:30' });
    expect(timesOf(dayOf({ leave: morning, settings: G15 }))).toEqual({
      ...base,
      lateMark: '11:45',
    });
  });

  it('hours in the middle move nothing but take their minutes', () => {
    const middle = hours('14:00', '16:00');
    const base = {
      expected: 1,
      leaveMinutes: 120,
      expectedStart: '09:30',
      expectedEnd: '18:30',
      dayEnd: '18:30',
      split: '14:00',
      label: `On leave, 2:00${NB}PM to 4:00${NB}PM`,
    };
    expect(timesOf(dayOf({ leave: middle }))).toEqual({ ...base, lateMark: '09:30' });
    expect(timesOf(dayOf({ leave: middle, settings: G15 }))).toEqual({
      ...base,
      lateMark: '09:45',
    });
  });

  it('hours at the end move the expected end and the day end (H19)', () => {
    const evening = hours('16:30', '18:30');
    const base = {
      expected: 1,
      leaveMinutes: 120,
      expectedStart: '09:30',
      expectedEnd: '16:30',
      dayEnd: '16:30',
      split: '14:00',
      label: `On leave, 4:30${NB}PM to 6:30${NB}PM`,
    };
    expect(timesOf(dayOf({ leave: evening }))).toEqual({ ...base, lateMark: '09:30' });
    expect(timesOf(dayOf({ leave: evening, settings: G15 }))).toEqual({
      ...base,
      lateMark: '09:45',
    });
  });

  it("follows the person's own shift", () => {
    const own = dayOf({ person: OWN, settings: G15, leave: hours('10:00', '12:30') });
    expect(timesOf(own)).toMatchObject({
      leaveMinutes: 150,
      expectedStart: '12:30',
      lateMark: '12:45',
      split: '14:30',
      dayEnd: '19:00',
    });
    const end = dayOf({ person: OWN, leave: hours('17:00', '19:00') });
    expect(timesOf(end)).toMatchObject({
      expectedEnd: '17:00',
      dayEnd: '17:00',
      lateMark: '10:00',
    });
  });

  it('clips hours to a shift that changed later; outside it they change only the label (H11)', () => {
    const morning = hours('09:30', '11:30');
    const clipped = dayOf({ person: OWN, settings: G15, leave: morning });
    expect(timesOf(clipped)).toMatchObject({
      leaveMinutes: 90,
      expectedStart: '11:30',
      lateMark: '11:45',
      label: `On leave, 9:30${NB}AM to 11:30${NB}AM`,
    });
    const late = { ...PERSON, shiftStart: '12:00', shiftEnd: '21:00' };
    const outside = dayOf({ person: late, settings: G15, leave: morning });
    expect(timesOf(outside)).toEqual({
      expected: 1,
      leaveMinutes: 0,
      expectedStart: '12:00',
      lateMark: '12:15',
      expectedEnd: '21:00',
      dayEnd: '21:00',
      split: '16:30',
      label: `On leave, 9:30${NB}AM to 11:30${NB}AM`,
    });
  });

  it('keeps the times on the leave, with the detail when asked', () => {
    const detailed = dayOf({
      leave: hours('09:30:00', '11:30:00', { paid: false, leaveType: 'other' }),
      leaveDetail: true,
    });
    expect(detailed.leave).toEqual({
      id: 5,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
      paid: false,
      leaveType: 'other',
    });
  });

  it('ignores hours on a holiday, a weekend or before joining', () => {
    const morning = hours('09:30', '11:30');
    const holiday = dayOf({ leave: morning, holiday: { id: 3, name: 'Guru Nanak Jayanti' } });
    expect(holiday).toMatchObject({ leave: null, leaveMinutes: 0, expected: 0 });
    expect(dayOf({ leave: morning, date: SAT })).toMatchObject({ leave: null, leaveMinutes: 0 });
    const later = { ...PERSON, joinedOn: '2026-12-01' };
    expect(dayOf({ leave: morning, person: later })).toMatchObject({ leave: null, expected: 0 });
  });

  it('is late after the moved mark, as on first-half leave (H17)', () => {
    const morning = hours('09:30', '11:30');
    const late = (settings, clock) =>
      lateMinutesForDay({
        checkInAt: at(clock),
        day: dayOf({ leave: morning, settings }),
        settings,
      });
    expect(late(G15, '11:35')).toBe(0);
    expect(late(G15, '11:45')).toBe(0);
    expect(late(G15, '11:50')).toBe(5);
    expect(late(G0, '11:35')).toBe(5);
    expect(late(G0, '11:28')).toBe(0);
    // Hours in the middle don't move the mark: 9:35 is 5 minutes late with no grace.
    const middle = dayOf({ leave: hours('14:00', '16:00') });
    expect(lateMinutesForDay({ checkInAt: at('09:35'), day: middle, settings: G0 })).toBe(5);
  });
});

// 1.15's PersonDay of full days, halves and no leave, captured before CONTRACT 32:
// [expected, shiftStart, shiftEnd, split, expectedStart, expectedEnd, dayEnd, lateMark, label].
const SNAPSHOT = {
  'g0-office-none': [1, '09:30', '18:30', '14:00', '09:30', '18:30', '18:30', '09:30', null],
  'g0-office-full': [0, '09:30', '18:30', '14:00', null, null, '18:30', null, 'On leave'],
  'g0-office-first_half': [
    0.5,
    ...['09:30', '18:30', '14:00', '14:00', '18:30', '18:30', '14:00'],
    'On leave, first half',
  ],
  'g0-office-second_half': [
    0.5,
    ...['09:30', '18:30', '14:00', '09:30', '14:00', '14:00', '09:30'],
    'On leave, second half',
  ],
  'g0-own-none': [1, '10:00', '19:00', '14:30', '10:00', '19:00', '19:00', '10:00', null],
  'g0-own-full': [0, '10:00', '19:00', '14:30', null, null, '19:00', null, 'On leave'],
  'g0-own-first_half': [
    0.5,
    ...['10:00', '19:00', '14:30', '14:30', '19:00', '19:00', '14:30'],
    'On leave, first half',
  ],
  'g0-own-second_half': [
    0.5,
    ...['10:00', '19:00', '14:30', '10:00', '14:30', '14:30', '10:00'],
    'On leave, second half',
  ],
  'g15-office-none': [1, '09:30', '18:30', '14:00', '09:30', '18:30', '18:30', '09:45', null],
  'g15-office-full': [0, '09:30', '18:30', '14:00', null, null, '18:30', null, 'On leave'],
  'g15-office-first_half': [
    0.5,
    ...['09:30', '18:30', '14:00', '14:00', '18:30', '18:30', '14:15'],
    'On leave, first half',
  ],
  'g15-office-second_half': [
    0.5,
    ...['09:30', '18:30', '14:00', '09:30', '14:00', '14:00', '09:45'],
    'On leave, second half',
  ],
  'g15-own-none': [1, '10:00', '19:00', '14:30', '10:00', '19:00', '19:00', '10:15', null],
  'g15-own-full': [0, '10:00', '19:00', '14:30', null, null, '19:00', null, 'On leave'],
  'g15-own-first_half': [
    0.5,
    ...['10:00', '19:00', '14:30', '14:30', '19:00', '19:00', '14:45'],
    'On leave, first half',
  ],
  'g15-own-second_half': [
    0.5,
    ...['10:00', '19:00', '14:30', '10:00', '14:30', '14:30', '10:15'],
    'On leave, second half',
  ],
};
// 1.15's dayCounts of those days, [expected, present, office, leave, leavePaid, leaveUnpaid,
// absent, conflict]: no row in the past, an office row in the past, no row today.
const COUNTS = {
  none: [
    [1, 0, 0, 0, 0, 0, 1, null],
    [1, 1, 1, 0, 0, 0, 0, null],
    [1, 0, 0, 0, 0, 0, 0, null],
  ],
  full: [
    [0, 0, 0, 1, 1, 0, 0, null],
    [0, 1, 1, 0, 0, 0, 0, 'leave_and_checkin'],
    [0, 0, 0, 1, 1, 0, 0, null],
  ],
  half: [
    [0.5, 0, 0, 0.5, 0.5, 0, 0.5, null],
    [0.5, 0.5, 0.5, 0.5, 0.5, 0, 0, null],
    [0.5, 0, 0, 0.5, 0.5, 0, 0, null],
  ],
};
const DAY_KEYS = ['expected', 'shiftStart', 'shiftEnd', 'split', 'expectedStart', 'expectedEnd'];
const COUNT_KEYS = ['expected', 'present', 'office', 'leave', 'leavePaid', 'leaveUnpaid'];

describe('full days and halves keep 1.15 (H16, H37)', () => {
  const cases = Object.keys(SNAPSHOT).map((key) => key.split('-'));

  it.each(cases)('personDay %s %s %s', (grace, who, part) => {
    const settings = grace === 'g15' ? G15 : G0;
    const person = who === 'own' ? OWN : PERSON;
    const leave = part === 'none' ? null : { id: 9, part, paid: true, leaveType: 'casual' };
    const day = dayOf({ settings, person, leave, leaveDetail: true });
    const keys = [...DAY_KEYS, 'dayEnd', 'lateMark', 'label'];
    expect(keys.map((key) => day[key])).toEqual(SNAPSHOT[`${grace}-${who}-${part}`]);
    const rows = [
      [null, true],
      [{ location: 'office' }, true],
      [null, false],
    ];
    const counted = rows.map(([row, past]) => {
      const counts = dayCounts({ day, row, past });
      return [...COUNT_KEYS, 'absent', 'conflict'].map((key) => counts[key]);
    });
    expect(counted).toEqual(COUNTS[part.endsWith('half') ? 'half' : part]);
  });
});

describe('presenceOf with hours (H21)', () => {
  const morning = dayOf({ leave: hours('09:30', '11:30') });

  it('is on leave before the end of hours that start the shift, today only', () => {
    expect(presenceOf({ day: morning, at: at('09:00'), tz: TZ })).toBe('on_leave');
    expect(presenceOf({ day: morning, at: at('11:29'), tz: TZ })).toBe('on_leave');
    expect(presenceOf({ day: morning, at: at('11:30'), tz: TZ })).toBe('not_checked_in');
    expect(presenceOf({ day: morning, at: at('15:00'), tz: TZ })).toBe('not_checked_in');
    expect(presenceOf({ day: morning, at: at('10:00', '2026-11-20'), tz: TZ })).toBe(
      'not_checked_in',
    );
    expect(presenceOf({ day: morning })).toBe('not_checked_in');
    expect(presenceOf({ day: morning, row: { location: 'wfh' }, at: at('10:00'), tz: TZ })).toBe(
      'wfh',
    );
  });

  it('is never on leave for other hours', () => {
    const middle = dayOf({ leave: hours('14:00', '16:00') });
    for (const clock of ['08:00', '10:00', '14:30', '17:00']) {
      expect(presenceOf({ day: middle, at: at(clock), tz: TZ })).toBe('not_checked_in');
    }
    const evening = dayOf({ leave: hours('16:30', '18:30') });
    expect(presenceOf({ day: evening, at: at('17:00'), tz: TZ })).toBe('not_checked_in');
    // Hours wholly outside a shift that changed later don't start it (H11).
    const late = { ...PERSON, shiftStart: '12:00', shiftEnd: '21:00' };
    const outside = dayOf({ person: late, leave: hours('09:30', '11:30') });
    expect(presenceOf({ day: outside, at: at('10:00'), tz: TZ })).toBe('not_checked_in');
  });
});

describe('counting an hours day (H27, H33, H40)', () => {
  const paidHours = dayOf({
    leave: hours('09:30', '11:30', { paid: true, leaveType: 'casual' }),
    leaveDetail: true,
  });
  const unpaidHours = dayOf({
    leave: hours('14:00', '16:00', { paid: false, leaveType: 'other' }),
    leaveDetail: true,
  });
  const twoHours = { days: 0, minutes: 120 };

  it('leaveFraction is 0 for hours, so the AI notes never see them', () => {
    expect(leaveFraction(paidHours)).toBe(0);
    expect(leaveFraction(dayOf({ leave: hours('14:00', '16:00') }))).toBe(0);
  });

  it('is a working day: present 1 with a check-in, absent 1 without one in the past', () => {
    expect(dayCounts({ day: paidHours, row: { location: 'office' }, past: true })).toMatchObject({
      expected: 1,
      present: 1,
      office: 1,
      leave: 0,
      leavePaid: 0,
      absent: 0,
      conflict: null,
      leaveAmount: twoHours,
      leavePaidAmount: twoHours,
      leaveUnpaidAmount: NO_LEAVE,
    });
    expect(dayCounts({ day: paidHours, row: null, past: true })).toMatchObject({
      present: 0,
      leave: 0,
      absent: 1,
      leaveAmount: twoHours,
    });
    expect(dayCounts({ day: paidHours, row: null, past: false })).toMatchObject({
      absent: 0,
      leaveAmount: twoHours,
    });
  });

  it('puts unpaid hours in the unpaid amount', () => {
    expect(dayCounts({ day: unpaidHours, row: { location: 'wfh' }, past: true })).toMatchObject({
      present: 1,
      wfh: 1,
      leaveAmount: twoHours,
      leavePaidAmount: NO_LEAVE,
      leaveUnpaidAmount: twoHours,
    });
  });

  it('gives full days a day unless a check-in overrules them, and halves their minutes', () => {
    const full = dayOf({ leave: { id: 1, part: 'full', paid: false }, leaveDetail: true });
    expect(dayCounts({ day: full, row: null, past: true })).toMatchObject({
      leaveAmount: { days: 1, minutes: 0 },
      leavePaidAmount: NO_LEAVE,
      leaveUnpaidAmount: { days: 1, minutes: 0 },
    });
    expect(dayCounts({ day: full, row: { location: 'office' }, past: true })).toMatchObject({
      leaveAmount: NO_LEAVE,
      leaveUnpaidAmount: NO_LEAVE,
    });
    const half = dayOf({ leave: { id: 1, part: 'second_half' } });
    const halfAmount = { days: 0, minutes: 270 };
    expect(dayCounts({ day: half, row: null, past: true }).leavePaidAmount).toEqual(halfAmount);
    expect(dayCounts({ day: half, row: { location: 'office' }, past: true }).leaveAmount).toEqual(
      halfAmount,
    );
  });

  it('a half day keeps its 1.14 numbers next to its amount (H37)', () => {
    const half = dayOf({ leave: { id: 1, part: 'first_half' } });
    expect(dayCounts({ day: half, row: { location: 'office' }, past: true })).toMatchObject({
      present: 0.5,
      leave: 0.5,
      absent: 0,
    });
    expect(dayCounts({ day: half, row: null, past: true })).toMatchObject({
      present: 0,
      leave: 0.5,
      absent: 0.5,
    });
  });

  it('counts nothing on a day off, a holiday or for someone not employed', () => {
    const none = { leaveAmount: NO_LEAVE, leavePaidAmount: NO_LEAVE, leaveUnpaidAmount: NO_LEAVE };
    const saturday = dayOf({ date: SAT, leave: hours('09:30', '11:30') });
    expect(dayCounts({ day: saturday, row: null, past: true })).toMatchObject(none);
    expect(dayCounts({ day: saturday, row: { location: 'office' }, past: true })).toMatchObject({
      ...none,
      dayOffWorked: 1,
    });
    const leaver = dayOf({
      person: { ...PERSON, leftOn: '2026-11-01' },
      leave: hours('09:30', '11:30'),
    });
    expect(dayCounts({ day: leaver, row: null, past: true })).toMatchObject(none);
    expect(dayCounts({ day: dayOf(), row: null, past: true })).toMatchObject(none);
  });
});

describe('calendarHours.js on its own', () => {
  const shift = { start: '09:30', end: '18:30' };
  const base = { shift, split: '14:00', grace: 15, lateAfterShift: '09:45' };

  it('hoursDay of a day not expected has no times but keeps its leave minutes', () => {
    expect(hoursDay({ ...base, leave: { part: 'full' }, expected: 0 })).toEqual({
      leaveMinutes: 540,
      expectedStart: null,
      expectedEnd: null,
      dayEnd: '18:30',
      lateMark: null,
    });
    expect(hoursDay({ ...base, leave: null, expected: 0 }).leaveMinutes).toBe(0);
  });

  it('hoursDay of hours covering the whole shift after a clip moves only the start', () => {
    const wide = { part: 'hours', fromTime: '09:00', toTime: '19:00' };
    expect(hoursDay({ ...base, leave: wide, expected: 1 })).toEqual({
      leaveMinutes: 540,
      expectedStart: '18:30',
      expectedEnd: '18:30',
      dayEnd: '18:30',
      lateMark: '18:45',
    });
  });

  it('hoursDay never puts the late mark past 23:59', () => {
    const night = { start: '20:00', end: '23:50' };
    const leave = { part: 'hours', fromTime: '20:00', toTime: '23:30' };
    const late = hoursDay({ ...base, shift: night, split: '21:55', leave, expected: 1 });
    expect(late.lateMark).toBe('23:45');
    const later = hoursDay({
      ...base,
      shift: night,
      split: '21:55',
      leave,
      grace: 60,
      expected: 1,
    });
    expect(later.lateMark).toBe('23:59');
  });

  it('leaveAmountOf without leave, and paid when the day has no detail', () => {
    expect(leaveAmountOf({ day: dayOf(), leave: 0 })).toEqual({
      leaveAmount: NO_LEAVE,
      leavePaidAmount: NO_LEAVE,
      leaveUnpaidAmount: NO_LEAVE,
    });
    const plain = dayOf({ leave: hours('14:00', '15:00') });
    expect(leaveAmountOf({ day: plain, leave: 0 }).leavePaidAmount).toEqual({
      days: 0,
      minutes: 60,
    });
    const half = dayOf({ leave: { id: 1, part: 'first_half' } });
    expect(leaveAmountOf({ day: half, leave: 0 }).leaveAmount).toEqual(NO_LEAVE);
  });
});
