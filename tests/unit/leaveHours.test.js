// Leave by hours (CONTRACT 32): the steps, the checks in H6's order, the folds, the stored shape,
// the windows, the words with their no-break spaces and the leave amounts of leaveHours.js. Pure.
import { describe, expect, it } from 'vitest';
import {
  HOURS_ONE_DAY,
  MIN_HOURS_MINUTES,
  NO_LEAVE,
  PART_MESSAGE,
  STEP_MINUTES,
  addAmounts,
  amountHours,
  carrierPart,
  checkHours,
  clockText,
  formatAmount,
  fromSteps,
  hoursHelp,
  hoursText,
  isNoLeave,
  leaveWindow,
  movedTo,
  partOfRow,
  storedPart,
  timeSteps,
  toSteps,
  whoseHours,
  windowInside,
} from '@/modules/attendance/leaveHours';

const NB = '\u00a0';
const OFFICE = { shiftStart: '09:30', shiftEnd: '18:30' };
const ODD = { shiftStart: '09:15', shiftEnd: '18:15' };
const AMAN = { shiftStart: '11:00', shiftEnd: '20:00' };
const DAY = { fromDate: '2026-12-23', toDate: '2026-12-23' };
const check = (times, extra = {}) =>
  checkHours({ ...DAY, ...OFFICE, split: '14:00', whose: 'office hours', ...times, ...extra });
const failure = (field, message) => ({ ok: false, field, message });

describe('the steps (H2)', () => {
  it('lists every :00 and :30 of office hours, both ends included', () => {
    const steps = timeSteps(OFFICE);
    expect(steps).toHaveLength(19);
    expect(steps.slice(0, 3)).toEqual(['09:30', '10:00', '10:30']);
    expect(steps.at(-1)).toBe('18:30');
    expect(STEP_MINUTES).toBe(30);
    expect(MIN_HOURS_MINUTES).toBe(30);
  });

  it('From stops 30 minutes before the end; To starts after the start and 30 after From', () => {
    expect(fromSteps(OFFICE)).toHaveLength(18);
    expect(fromSteps(OFFICE).at(-1)).toBe('18:00');
    expect(toSteps(OFFICE, '09:30')).toHaveLength(18);
    expect(toSteps(OFFICE, '09:30')[0]).toBe('10:00');
    expect(toSteps(OFFICE, '14:00')).toHaveLength(9);
    expect(toSteps(OFFICE, '14:00')[0]).toBe('14:30');
    expect(toSteps(OFFICE, null)).toEqual(timeSteps(OFFICE).slice(1));
  });

  it('adds the edges of a shift off the half hour', () => {
    const steps = timeSteps(ODD);
    expect(steps.slice(0, 3)).toEqual(['09:15', '09:30', '10:00']);
    expect(steps.slice(-3)).toEqual(['17:30', '18:00', '18:15']);
    expect(steps).toHaveLength(20);
    expect(fromSteps(ODD).at(-1)).toBe('17:30');
    expect(toSteps(ODD, '09:15')[0]).toBe('10:00');
    expect(toSteps(ODD, '17:30')).toEqual(['18:00', '18:15']);
  });

  it("follows someone's own shift", () => {
    const steps = timeSteps(AMAN);
    expect(steps[0]).toBe('11:00');
    expect(steps.at(-1)).toBe('20:00');
    expect(steps).toHaveLength(19);
    expect(fromSteps(AMAN).at(-1)).toBe('19:30');
    expect(toSteps(AMAN, '11:00')[0]).toBe('11:30');
  });

  it('has no steps in a shift that ends before it starts', () => {
    expect(timeSteps({ shiftStart: '19:00', shiftEnd: '10:00' })).toEqual([]);
  });
});

describe('movedTo (H2)', () => {
  const old = { fromTime: '09:30', toTime: '11:30' };

  it('keeps the length', () => {
    expect(movedTo(OFFICE, old, '14:00')).toBe('16:00');
    expect(movedTo(OFFICE, { fromTime: '14:00', toTime: '16:00' }, '09:30')).toBe('11:30');
  });

  it('stops at the shift end', () => {
    expect(movedTo(OFFICE, old, '17:30')).toBe('18:30');
    expect(movedTo(OFFICE, old, '18:00')).toBe('18:30');
  });

  it('gives at least 30 minutes', () => {
    expect(movedTo(OFFICE, { fromTime: '11:30', toTime: '11:30' }, '14:00')).toBe('14:30');
    expect(movedTo(OFFICE, { fromTime: '', toTime: '' }, '10:00')).toBe('10:30');
    expect(movedTo(ODD, { fromTime: '09:15', toTime: '10:00' }, '17:30')).toBe('18:15');
  });
});

describe('checkHours (H1 to H7, in H6 order)', () => {
  it('answers each missing time first (H6)', () => {
    expect(check({ fromTime: null, toTime: null })).toEqual(
      failure('fromTime', 'Pick when the leave starts.'),
    );
    expect(check({ fromTime: '09:30', toTime: '' })).toEqual(
      failure('toTime', 'Pick when the leave ends.'),
    );
    // H6 before H1: two days without times still asks for the time.
    expect(check({ fromTime: '', toTime: '11:30' }, { toDate: '2026-12-24' })).toEqual(
      failure('fromTime', 'Pick when the leave starts.'),
    );
  });

  it('then the steps (H2), From before To, the shift edges allowed', () => {
    const step = 'Pick a time on the hour or half hour.';
    expect(check({ fromTime: '09:45', toTime: '11:30' })).toEqual(failure('fromTime', step));
    expect(check({ fromTime: '09:30', toTime: '11:10' })).toEqual(failure('toTime', step));
    expect(check({ fromTime: '9:30', toTime: '11:30' })).toEqual(failure('fromTime', step));
    expect(check({ fromTime: '25:00', toTime: '11:30' })).toEqual(failure('fromTime', step));
    // Off the steps and outside the shift: H2 answers first.
    expect(check({ fromTime: '08:15', toTime: '11:30' })).toEqual(failure('fromTime', step));
    const odd = { ...ODD, split: '13:45' };
    expect(check({ fromTime: '09:15', toTime: '11:00' }, odd)).toMatchObject({ ok: true });
    expect(check({ fromTime: '16:00', toTime: '18:15' }, odd)).toMatchObject({ ok: true });
  });

  it('then the shift (H3), naming whose it is', () => {
    expect(check({ fromTime: '08:00', toTime: '11:30' })).toEqual(
      failure('fromTime', `Pick a start within office hours, 9:30${NB}AM to 6:30${NB}PM.`),
    );
    expect(check({ fromTime: '18:30', toTime: '19:00' })).toEqual(
      failure('fromTime', `Pick a start within office hours, 9:30${NB}AM to 6:30${NB}PM.`),
    );
    expect(check({ fromTime: '17:00', toTime: '19:00' })).toEqual(
      failure('toTime', `Pick an end within office hours, 9:30${NB}AM to 6:30${NB}PM.`),
    );
    const aman = { ...AMAN, split: '15:30', whose: "Aman's shift" };
    expect(check({ fromTime: '09:30', toTime: '11:30' }, aman)).toEqual(
      failure('fromTime', `Pick a start within Aman's shift, 11:00${NB}AM to 8:00${NB}PM.`),
    );
    expect(check({ fromTime: '11:00', toTime: '11:00' }, aman)).toEqual(
      failure('toTime', `Pick an end within Aman's shift, 11:00${NB}AM to 8:00${NB}PM.`),
    );
    const mine = { whose: 'your shift' };
    expect(check({ fromTime: '19:00', toTime: '19:30' }, mine).message).toBe(
      `Pick a start within your shift, 9:30${NB}AM to 6:30${NB}PM.`,
    );
  });

  it('then the order (H4) and the smallest (H5), on To', () => {
    expect(check({ fromTime: '11:30', toTime: '10:00' })).toEqual(
      failure('toTime', 'The leave must end after it starts.'),
    );
    expect(check({ fromTime: '11:30', toTime: '11:30' })).toEqual(
      failure('toTime', 'The leave must end after it starts.'),
    );
    const short = { ...ODD, split: '13:45' };
    expect(check({ fromTime: '18:00', toTime: '18:15' }, short)).toEqual(
      failure('toTime', 'Leave by hours is at least 30 minutes.'),
    );
  });

  it('then one day (H1), on part', () => {
    expect(check({ fromTime: '09:30', toTime: '11:30' }, { toDate: '2026-12-24' })).toEqual(
      failure('part', 'Hours are for one day. Pick the same first and last day.'),
    );
    expect(HOURS_ONE_DAY).toBe('Hours are for one day. Pick the same first and last day.');
    // A blank last day is the first day.
    expect(check({ fromTime: '09:30', toTime: '11:30' }, { toDate: null })).toMatchObject({
      ok: true,
    });
  });

  it('keeps hours, with their times', () => {
    expect(check({ fromTime: '09:30', toTime: '11:30' })).toEqual({
      ok: true,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
      folded: false,
    });
    // The largest saved as hours is the shift less 30 minutes (H5).
    expect(check({ fromTime: '09:30', toTime: '18:00' })).toMatchObject({
      part: 'hours',
      folded: false,
    });
    expect(check({ fromTime: '09:30:00', toTime: '11:30:00' })).toMatchObject({
      fromTime: '09:30',
      toTime: '11:30',
    });
  });

  it('folds a whole half or day (H7)', () => {
    const folded = (part) => ({ ok: true, part, fromTime: null, toTime: null, folded: true });
    expect(check({ fromTime: '09:30', toTime: '14:00' })).toEqual(folded('first_half'));
    expect(check({ fromTime: '14:00', toTime: '18:30' })).toEqual(folded('second_half'));
    expect(check({ fromTime: '09:30', toTime: '18:30' })).toEqual(folded('full'));
    const aman = { ...AMAN, split: '15:30', whose: "Aman's shift" };
    expect(check({ fromTime: '15:30', toTime: '20:00' }, aman)).toEqual(folded('second_half'));
  });

  it('can never reach a split off the steps', () => {
    const odd = { shiftStart: '09:31', shiftEnd: '18:30', split: '14:00' };
    expect(check({ fromTime: '10:00', toTime: '14:00' }, odd)).toMatchObject({ part: 'hours' });
    const offStep = { ...ODD, split: '13:45' };
    expect(check({ fromTime: '09:15', toTime: '13:45' }, offStep)).toEqual(
      failure('toTime', 'Pick a time on the hour or half hour.'),
    );
  });
});

describe('the stored shape (H8 to H10)', () => {
  it('carries hours in the half that holds more of them, a tie in the first', () => {
    expect(carrierPart({ fromTime: '09:30', toTime: '11:30', split: '14:00' })).toBe('first_half');
    expect(carrierPart({ fromTime: '14:00', toTime: '16:00', split: '14:00' })).toBe('second_half');
    expect(carrierPart({ fromTime: '13:00', toTime: '15:00', split: '14:00' })).toBe('first_half');
    expect(carrierPart({ fromTime: '13:00', toTime: '15:30', split: '14:00' })).toBe('second_half');
  });

  it('stores hours as their carrier and both times', () => {
    const split = '14:00';
    expect(storedPart({ part: 'hours', fromTime: '09:30', toTime: '11:30', split })).toEqual({
      part: 'first_half',
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(storedPart({ part: 'hours', fromTime: '14:00', toTime: '16:00', split })).toEqual({
      part: 'second_half',
      fromTime: '14:00',
      toTime: '16:00',
    });
    expect(storedPart({ part: 'hours', fromTime: '13:00', toTime: '15:00', split })).toEqual({
      part: 'first_half',
      fromTime: '13:00',
      toTime: '15:00',
    });
    expect(() => storedPart({ part: 'hours', fromTime: '09:30', split })).toThrow(TypeError);
  });

  it('stores null times for full days and halves, times given or not (H8)', () => {
    const times = { fromTime: '09:30', toTime: '11:30', split: '14:00' };
    for (const part of ['full', 'first_half', 'second_half']) {
      expect(storedPart({ part, ...times })).toEqual({ part, fromTime: null, toTime: null });
    }
  });

  it("reads a row's part (H10)", () => {
    const row = { part: 'first_half', ...DAY, fromTime: '09:30:00', toTime: '11:30:00' };
    expect(partOfRow(row)).toEqual({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
    expect(partOfRow({ ...row, fromTime: '14:00', toTime: '16:00', part: 'second_half' })).toEqual({
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
    });
    const twoDays = { ...row, toDate: '2026-12-24' };
    expect(partOfRow(twoDays)).toEqual({ part: 'first_half', fromTime: null, toTime: null });
    const full = { ...row, part: 'full' };
    expect(partOfRow(full)).toEqual({ part: 'full', fromTime: null, toTime: null });
    const oneTime = { ...row, toTime: null };
    expect(partOfRow(oneTime)).toEqual({ part: 'first_half', fromTime: null, toTime: null });
    const plain = { part: 'second_half', ...DAY };
    expect(partOfRow(plain)).toEqual({ part: 'second_half', fromTime: null, toTime: null });
  });
});

describe('windows (H11, H14)', () => {
  const shift = { shiftStart: '09:30', shiftEnd: '18:30', split: '14:00' };
  const windowOf = (leave, at = shift) => leaveWindow({ leave, ...at });

  it('gives each part its window', () => {
    expect(windowOf(null)).toBeNull();
    expect(windowOf({ part: 'full' })).toEqual({ from: '09:30', to: '18:30', minutes: 540 });
    expect(windowOf({ part: 'first_half' })).toEqual({ from: '09:30', to: '14:00', minutes: 270 });
    expect(windowOf({ part: 'second_half' })).toEqual({ from: '14:00', to: '18:30', minutes: 270 });
    const hours = { part: 'hours', fromTime: '09:30', toTime: '11:30' };
    expect(windowOf(hours)).toEqual({ from: '09:30', to: '11:30', minutes: 120 });
  });

  it('clips hours to a shift that changed later, and drops hours wholly outside it', () => {
    const later = { shiftStart: '10:00', shiftEnd: '19:00', split: '14:30' };
    const hours = { part: 'hours', fromTime: '09:30', toTime: '11:30' };
    expect(windowOf(hours, later)).toEqual({ from: '10:00', to: '11:30', minutes: 90 });
    const evening = { part: 'hours', fromTime: '17:30', toTime: '18:30' };
    const early = { shiftStart: '07:00', shiftEnd: '16:00', split: '11:30' };
    expect(windowOf(evening, early)).toBeNull();
    expect(windowOf(hours, { shiftStart: '12:00', shiftEnd: '21:00', split: '16:30' })).toBeNull();
  });

  it('reads hours without both times as the whole shift, as personDay does', () => {
    expect(windowOf({ part: 'hours', fromTime: '09:30' })).toMatchObject({ minutes: 540 });
  });

  it("windowInside: H14's examples, ends included", () => {
    const full = windowOf({ part: 'full' });
    const first = windowOf({ part: 'first_half' });
    const morning = { from: '09:30', to: '11:30' };
    expect(windowInside(morning, full)).toBe(true);
    expect(windowInside(morning, first)).toBe(true);
    expect(windowInside(first, morning)).toBe(false);
    expect(windowInside({ from: '10:00', to: '11:00' }, { from: '09:30', to: '12:00' })).toBe(true);
    expect(windowInside({ from: '14:30', to: '15:30' }, { from: '12:00', to: '16:00' })).toBe(true);
    expect(windowInside({ from: '10:00', to: '11:00' }, { from: '12:00', to: '16:00' })).toBe(
      false,
    );
    expect(windowInside({ from: '11:30', to: '12:30' }, { from: '09:30', to: '12:00' })).toBe(
      false,
    );
  });
});

describe('the words (Words, H41)', () => {
  it('joins clock and AM or PM with U+00A0 on screens, a space when plain', () => {
    expect(clockText('11:30')).toBe(`11:30${NB}AM`);
    expect(clockText('16:00')).toBe(`4:00${NB}PM`);
    expect(clockText('12:00')).toBe(`12:00${NB}PM`);
    expect(clockText('11:30', { plain: true })).toBe('11:30 AM');
    const times = { fromTime: '09:30', toTime: '11:30' };
    expect(hoursText(times)).toBe(`9:30${NB}AM to 11:30${NB}AM`);
    expect(hoursText(times, { plain: true })).toBe('9:30 AM to 11:30 AM');
    expect(hoursText({ fromTime: '14:00:00', toTime: '16:00:00' })).toBe(
      `2:00${NB}PM to 4:00${NB}PM`,
    );
  });

  it('writes the help under From and To', () => {
    expect(hoursHelp({ ...OFFICE, whose: 'office hours' })).toBe(
      `Within office hours, 9:30${NB}AM to 6:30${NB}PM, in steps of 30${NB}minutes.`,
    );
    expect(hoursHelp({ ...AMAN, whose: "Aman's shift" })).toBe(
      `Within Aman's shift, 11:00${NB}AM to 8:00${NB}PM, in steps of 30${NB}minutes.`,
    );
  });

  it('names whose hours they are', () => {
    expect(whoseHours({ ownShift: false, self: true })).toBe('office hours');
    expect(whoseHours({ ownShift: false, self: false, name: 'Aman Singh' })).toBe('office hours');
    expect(whoseHours({ ownShift: true, self: true, name: 'Aman Singh' })).toBe('your shift');
    expect(whoseHours({ ownShift: true, self: false, name: 'Aman Singh' })).toBe("Aman's shift");
    expect(whoseHours({ ownShift: true, self: false, name: ' Simran  Kaur' })).toBe(
      "Simran's shift",
    );
  });

  it('says the part message and every string as Words writes it, with no dash', () => {
    expect(PART_MESSAGE).toBe('Pick full day, first half, second half or hours.');
    const strings = [
      PART_MESSAGE,
      HOURS_ONE_DAY,
      hoursHelp({ ...OFFICE, whose: 'office hours' }),
      hoursText({ fromTime: '09:30', toTime: '11:30' }),
      ...['08:00', '09:45', '11:30'].map((from) => check({ fromTime: from, toTime: '10:00' })),
      check({ fromTime: '09:30', toTime: '19:00' }),
      check({ fromTime: null, toTime: null }),
      check({ fromTime: '09:30', toTime: null }),
    ].map((value) => (typeof value === 'string' ? value : value.message));
    expect(strings.every((text) => typeof text === 'string' && text.length > 0)).toBe(true);
    for (const text of strings) {
      expect(text).not.toMatch(/ - |—|–/);
      expect(text).toMatch(/^[A-Z0-9]/);
    }
  });
});

describe('leave amounts (H33 to H36)', () => {
  it('adds days and minutes apart: minutes never become days', () => {
    const half = { days: 0, minutes: 270 };
    expect(addAmounts(half, half)).toEqual({ days: 0, minutes: 540 });
    expect(addAmounts({ days: 2, minutes: 600 }, { days: 1, minutes: 900 })).toEqual({
      days: 3,
      minutes: 1500,
    });
    expect(addAmounts(NO_LEAVE, undefined)).toEqual({ days: 0, minutes: 0 });
    expect(Object.isFrozen(NO_LEAVE)).toBe(true);
  });

  it("writes every row of Words' Totals table", () => {
    expect(formatAmount({ days: 2, minutes: 180 })).toBe('2 days, 3h');
    expect(formatAmount({ days: 1, minutes: 0 })).toBe('1 day');
    expect(formatAmount({ days: 0, minutes: 270 })).toBe('4h 30m');
    expect(formatAmount({ days: 1, minutes: 30 })).toBe('1 day, 30m');
    expect(formatAmount({ days: 0, minutes: 0 })).toBe('0');
    expect(formatAmount(NO_LEAVE)).toBe('0');
    expect(formatAmount({ days: 1, minutes: 930 })).toBe('1 day, 15h 30m');
    expect(formatAmount({ days: 0, minutes: 120 })).toBe('2h');
  });

  it('knows an amount with nothing in it', () => {
    expect(isNoLeave(NO_LEAVE)).toBe(true);
    expect(isNoLeave({ days: 0, minutes: 0 })).toBe(true);
    expect(isNoLeave({ days: 0, minutes: 30 })).toBe(false);
    expect(isNoLeave({ days: 1, minutes: 0 })).toBe(false);
  });

  it("gives Excel's hours", () => {
    expect(amountHours(270)).toBe(4.5);
    expect(amountHours(180)).toBe(3);
    expect(amountHours(0)).toBe(0);
    expect(amountHours(100)).toBe(1.67);
  });
});
