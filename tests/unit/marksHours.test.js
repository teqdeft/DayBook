// Half day, Short day and Left early on a leave by hours day (CONTRACT 32 H18, H19): the leave's
// minutes come off both times, never below 0, and Left early is measured against the moved day
// end. Halves keep the 1.10 marks. Pure, no database.
import { describe, expect, it } from 'vitest';
import { personDay } from '@/modules/attendance/calendar';
import { dayMarks } from '@/modules/attendance/marks';

const TZ = 'Asia/Kolkata';
const SETTINGS = {
  timezone: TZ,
  workingDays: [1, 2, 3, 4, 5],
  officeStart: '09:30',
  officeEnd: '18:30',
  lateAfter: '09:30',
  halfDayUnderMinutes: 270,
  shortDayUnderMinutes: 480,
  leftEarlyGraceMinutes: 15,
};
const PERSON = { id: 7, tracksAttendance: true };
const THU = '2026-11-19';
const at = (clock) => new Date(`${THU}T${clock}:00+05:30`);
const hours = (fromTime, toTime) => ({ id: 5, part: 'hours', fromTime, toTime });

function marks({ leave = null, out = '18:30', worked, person = PERSON, settings = SETTINGS }) {
  const day = personDay({ date: THU, person, settings, leave });
  const row = { checkInAt: at('09:30'), checkOutAt: at(out), checkoutStatus: 'checked_out' };
  return dayMarks({ row, day, worked, settings });
}

describe('dayMarks with leave by hours (H18)', () => {
  const morning = hours('09:30', '11:30');

  it('6h worked after 2h of leave is not short; 5h 59m is', () => {
    expect(marks({ leave: morning, worked: 360 })).toMatchObject({
      halfDay: false,
      shortDay: false,
      underMinutes: null,
    });
    expect(marks({ leave: morning, worked: 359 })).toMatchObject({
      halfDay: false,
      shortDay: true,
      underMinutes: 360,
    });
  });

  it('the Half day time loses the leave too: 270 − 120 = 150', () => {
    expect(marks({ leave: morning, worked: 149 })).toMatchObject({
      halfDay: true,
      shortDay: false,
      underMinutes: 150,
    });
    expect(marks({ leave: morning, worked: 150 })).toMatchObject({
      halfDay: false,
      shortDay: true,
      underMinutes: 360,
    });
  });

  it('never goes below 0: a long leave has no Half day mark', () => {
    const long = hours('09:30', '18:00'); // 8h 30m
    expect(marks({ leave: long, worked: 0, out: '18:30' })).toMatchObject({
      halfDay: false,
      shortDay: false,
      underMinutes: null,
    });
    const most = hours('09:30', '15:30'); // 6h: half 0, short 120
    expect(marks({ leave: most, worked: 100 })).toMatchObject({
      halfDay: false,
      shortDay: true,
      underMinutes: 120,
    });
  });

  it("scales with the person's own shift, then takes the leave off", () => {
    const own = { ...PERSON, shiftStart: '10:00', shiftEnd: '17:00' }; // 7h of a 9h office day
    const leave = hours('10:00', '12:00');
    // short = round(480 × 7/9) − 120 = 373 − 120 = 253; half = round(270 × 7/9) − 120 = 90.
    expect(marks({ person: own, leave, worked: 252, out: '17:00' })).toMatchObject({
      shortDay: true,
      underMinutes: 253,
    });
    expect(marks({ person: own, leave, worked: 89, out: '17:00' })).toMatchObject({
      halfDay: true,
      underMinutes: 90,
    });
  });
});

describe('Left early with leave by hours (H19)', () => {
  it('is measured against the start of hours that end the shift', () => {
    const evening = hours('16:30', '18:30');
    expect(marks({ leave: evening, out: '16:30', worked: 360 })).toMatchObject({
      leftEarly: false,
      shortDay: false,
    });
    expect(marks({ leave: evening, out: '16:15', worked: 345 })).toMatchObject({
      leftEarly: false,
    });
    expect(marks({ leave: evening, out: '16:14', worked: 344 })).toMatchObject({
      leftEarly: true,
      leftEarlyMinutes: 16,
    });
  });

  it('keeps the shift end for hours at the start or in the middle', () => {
    expect(marks({ leave: hours('09:30', '11:30'), out: '18:00', worked: 390 })).toMatchObject({
      leftEarly: true,
      leftEarlyMinutes: 30,
    });
    expect(marks({ leave: hours('14:00', '16:00'), out: '18:30', worked: 420 })).toMatchObject({
      leftEarly: false,
      shortDay: false,
    });
  });
});

describe('halves keep the 1.10 marks', () => {
  it('no Half day mark, Short day at half the time, Left early against the split', () => {
    const first = { id: 1, part: 'first_half' };
    expect(marks({ leave: first, worked: 100 })).toMatchObject({
      halfDay: false,
      shortDay: true,
      underMinutes: 240,
    });
    expect(marks({ leave: first, worked: 240 })).toMatchObject({ shortDay: false });
    const second = { id: 1, part: 'second_half' };
    expect(marks({ leave: second, out: '14:00', worked: 239 })).toMatchObject({
      halfDay: false,
      shortDay: true,
      leftEarly: false,
      underMinutes: 240,
    });
    expect(marks({ leave: second, out: '13:30', worked: 240 })).toMatchObject({
      leftEarly: true,
      leftEarlyMinutes: 30,
    });
  });

  it('a check-in on full-day leave is marked as a full working day, as before', () => {
    const full = { id: 1, part: 'full' };
    expect(marks({ leave: full, worked: 269 })).toMatchObject({ halfDay: true, underMinutes: 270 });
    expect(marks({ leave: full, worked: 480 })).toMatchObject({ halfDay: false, shortDay: false });
  });
});
