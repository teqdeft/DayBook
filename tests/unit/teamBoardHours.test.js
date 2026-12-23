// The Team board's leave by hours tags (CONTRACT 32 H21, H44): "On leave until 11:30 AM" in the
// Off today group for hours that start the shift, and the teal "On leave until 4:00 PM" while
// today's leave hours run, for any other row. Times only, never the type or pay. Pure.
import { describe, expect, it } from 'vitest';
import { personDay, presenceOf } from '@/modules/attendance/calendar';
import { boardRow, leaveTag, offTagOf } from '@/modules/dashboard/teamBoard';

const NBSP = '\u00a0';
const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23'; // a Wednesday
const SETTINGS = {
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: '09:30',
};
const PERSON = { id: 7, role: 'employee', tracksAttendance: true };
const START = { id: 1, part: 'hours', fromTime: '09:30', toTime: '11:30', paid: true };
const MIDDLE = { id: 2, part: 'hours', fromTime: '14:00', toTime: '16:00', paid: true };
const at = (clock, date = TODAY) => new Date(`${date}T${clock}:00+05:30`);
const dayWith = (leave, person = PERSON) =>
  personDay({ date: TODAY, person, settings: SETTINGS, leave });

const LIVE = {
  lines: new Map(),
  timers: new Map(),
  breaks: new Map(),
  posting: false,
  postedAt: new Map(),
};

/** A board row as team.js gives it (withPresence), checked in at 9:32 or not. */
function row({ leave, clock, checkedIn = false }) {
  const day = dayWith(leave);
  const checkIn = checkedIn ? { location: 'office', officeVerified: true } : null;
  return {
    id: PERSON.id,
    name: 'Simran Kaur',
    role: 'employee',
    attendanceId: checkedIn ? 11 : null,
    location: checkedIn ? 'office' : null,
    officeVerified: checkedIn ? 1 : null,
    checkInAt: checkedIn ? at('09:32') : null,
    checkOutAt: null,
    lateMinutes: 0,
    reportStatus: null,
    reportId: null,
    day,
    presence: presenceOf({ day, row: checkIn, at: at(clock), tz: TZ }),
  };
}

const ctx = (clock) => ({
  now: at(clock),
  tz: TZ,
  today: TODAY,
  due: { before: true, label: '6:30 PM' },
});

describe('offTagOf (H21)', () => {
  it('says until when for hours that start the shift, before they end', () => {
    const day = dayWith(START);
    expect(presenceOf({ day, row: null, at: at('10:00'), tz: TZ })).toBe('on_leave');
    expect(offTagOf({ presence: 'on_leave', day })).toEqual({
      label: `On leave until 11:30${NBSP}AM`,
      tone: 'teal',
    });
  });

  it('keeps the 1.15 tags for a full day and the first half', () => {
    const full = dayWith({ id: 3, part: 'full' });
    expect(offTagOf({ presence: 'on_leave', day: full })).toEqual({
      label: 'On leave',
      tone: 'teal',
    });
    const half = dayWith({ id: 4, part: 'first_half' });
    expect(offTagOf({ presence: 'on_leave', day: half }).label).toBe('On leave, first half');
  });
});

describe('leaveTag (H44)', () => {
  it('shows from F up to T only, for 2:00 PM to 4:00 PM', () => {
    const day = dayWith(MIDDLE);
    const tag = (clock) => leaveTag({ day, at: at(clock), tz: TZ });
    expect(tag('13:59')).toBeNull();
    expect(tag('14:00')).toEqual({ label: `On leave until 4:00${NBSP}PM`, tone: 'teal' });
    expect(tag('15:59')).toEqual({ label: `On leave until 4:00${NBSP}PM`, tone: 'teal' });
    expect(tag('16:00')).toBeNull();
  });

  it('is null without leave by hours, on another day, and for hours outside the shift', () => {
    expect(leaveTag({ day: dayWith(null), at: at('15:00'), tz: TZ })).toBeNull();
    expect(
      leaveTag({ day: dayWith({ id: 5, part: 'second_half' }), at: at('15:00'), tz: TZ }),
    ).toBeNull();
    expect(leaveTag({ day: dayWith(MIDDLE), at: at('15:00', '2026-12-24'), tz: TZ })).toBeNull();
    const shifted = { ...PERSON, shiftStart: '11:00', shiftEnd: '20:00' };
    const outside = dayWith({ id: 6, part: 'hours', fromTime: '09:30', toTime: '10:30' }, shifted);
    expect(leaveTag({ day: outside, at: at('10:00'), tz: TZ })).toBeNull();
  });

  it('clips the end to the shift (H11)', () => {
    const shifted = { ...PERSON, shiftStart: '09:30', shiftEnd: '17:00' };
    const day = dayWith({ id: 7, part: 'hours', fromTime: '16:00', toTime: '18:00' }, shifted);
    expect(leaveTag({ day, at: at('16:30'), tz: TZ })?.label).toBe(`On leave until 5:00${NBSP}PM`);
  });
});

describe('boardRow (H44)', () => {
  it('stacks the tag on a checked-in row at 2:30 PM, and none at 4:00 PM', () => {
    const during = boardRow(
      row({ leave: MIDDLE, clock: '14:30', checkedIn: true }),
      new Map(),
      ctx('14:30'),
      LIVE,
    );
    expect(during.group).toBe('office');
    expect(during.offTag).toBeNull();
    expect(during.leaveTag).toEqual({ label: `On leave until 4:00${NBSP}PM`, tone: 'teal' });
    const after = boardRow(
      row({ leave: MIDDLE, clock: '16:00', checkedIn: true }),
      new Map(),
      ctx('16:00'),
      LIVE,
    );
    expect(after.leaveTag).toBeNull();
  });

  it('shows it in place of the dash without a check-in, and the off tag in Off today', () => {
    const notIn = boardRow(row({ leave: MIDDLE, clock: '14:30' }), new Map(), ctx('14:30'), LIVE);
    expect(notIn.group).toBe('not_checked_in');
    expect(notIn.leaveTag?.label).toBe(`On leave until 4:00${NBSP}PM`);
    const off = boardRow(row({ leave: START, clock: '10:00' }), new Map(), ctx('10:00'), LIVE);
    expect(off.group).toBe('off');
    expect(off.offTag?.label).toBe(`On leave until 11:30${NBSP}AM`);
    expect(off.leaveTag).toBeNull();
  });

  it('never carries the leave type or pay', () => {
    const board = boardRow(row({ leave: MIDDLE, clock: '14:30' }), new Map(), ctx('14:30'), LIVE);
    const text = JSON.stringify({ offTag: board.offTag, leaveTag: board.leaveTag });
    expect(text).not.toMatch(/casual|sick|paid|unpaid/i);
  });
});
