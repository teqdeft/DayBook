// Leave by hours in the leave dialogs (CONTRACT 32, Modules, Client: leaveHoursForm.js), shared by
// Mark leave, Edit leave, Approve leave and Ask for leave: the form after a part, From or To
// change (F1 steps 2, 3 and 7, H2), the From and To row before and after the person's shift is
// known with every error of the dialog's own check and the server's (H42), the preview query's
// times, every hours row of the Preview box, and the bodies' and days' times. Words use U+00A0
// before AM and PM (H41). Also the attendance screens' hours words, whose files had no unit test
// before (CONTRACT 32, Tests): the day row line under a check-in and under the pill and "Asked for
// leave, 4:00 PM to 5:00 PM" (dayRows, personDayRows), the month KPI and cell (monthData), the
// Leave page's subtitle and cells (leaveData, LeaveTable), the person page's Leave stat, the
// delete description for hours, and AmountValue's break after the comma only.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AmountValue from '@/app/(app)/attendance/AmountValue';
import { deleteDescription } from '@/app/(app)/attendance/LeaveDeleteDialog';
import { whereOf as dayWhereOf } from '@/app/(app)/attendance/dayRows';
import { DaysCell, LeaveAmountCell } from '@/app/(app)/attendance/leave/LeaveTable';
import { subtitleOf } from '@/app/(app)/attendance/leave/leaveData';
import { withToDate } from '@/app/(app)/attendance/leaveForm';
import {
  MIDDLE_NOTE,
  hoursBody,
  hoursFieldsOf,
  hoursPreviewLines,
  hoursQuery,
  timesOf,
  withHoursChange,
  withHoursText,
} from '@/app/(app)/attendance/leaveHoursForm';
import { leaveOf, monthKpis } from '@/app/(app)/attendance/month/monthData';
import { whereOf as personWhereOf } from '@/app/(app)/attendance/people/[userId]/personDayRows';
import { statsOf } from '@/app/(app)/attendance/people/[userId]/personMonthData';

/** A clock as the screens write it: U+00A0 before AM and PM. */
const nb = (text) => text.replace(/ (AM|PM)/g, '\u00a0$1');
const OFFICE = { start: '09:30', end: '18:30', own: false };
const AMAN = { start: '11:00', end: '20:00', own: true };

const form = (fields = {}) => ({
  userId: '12',
  fromDate: '2026-12-11',
  toDate: '2026-12-11',
  toTouched: false,
  part: 'full',
  fromTime: '',
  toTime: '',
  ...fields,
});
const hours = (fields = {}) =>
  form({ part: 'hours', fromTime: '09:30', toTime: '11:30', ...fields });
const pick = (current, shift = OFFICE) =>
  withHoursChange(current, { field: 'part', value: 'hours' }, shift);
const from = (current, value, shift = OFFICE) =>
  withHoursChange(current, { field: 'fromTime', value }, shift);
const times = ({ fromTime, toTime }) => [fromTime, toTime];
const fieldsOf = (input) => hoursFieldsOf({ split: '14:00', self: false, ...input });

describe('withHoursChange (F1 steps 2, 3 and 7)', () => {
  it('sets From to the shift start and To two hours later when Hours is picked (step 2)', () => {
    expect(pick(form())).toMatchObject({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
    expect(times(pick(form(), AMAN))).toEqual(['11:00', '13:00']);
  });

  it('starts To at the shift end when that comes sooner, and on a step after an odd start', () => {
    expect(times(pick(form(), { start: '17:30', end: '18:30', own: true }))).toEqual([
      '17:30',
      '18:30',
    ]);
    // A 9:15 shift: 11:15 isn't a step, so To is the latest step before it.
    expect(times(pick(form(), { start: '09:15', end: '18:15', own: true }))).toEqual([
      '09:15',
      '11:00',
    ]);
  });

  it('keeps the times kept from before, and only sets the part before the shift is known', () => {
    const kept = form({ part: 'first_half', fromTime: '14:00', toTime: '16:00' });
    expect(times(pick(kept))).toEqual(['14:00', '16:00']);
    expect(pick(form(), null)).toMatchObject({ part: 'hours', fromTime: '', toTime: '' });
    // Another part keeps the times for when Hours comes back.
    const full = withHoursChange(hours(), { field: 'part', value: 'full' }, OFFICE);
    expect(full).toMatchObject({ part: 'full', fromTime: '09:30', toTime: '11:30' });
  });

  it('moves To with a new From, keeping the length (step 3), never past the shift end', () => {
    expect(times(from(hours(), '14:00'))).toEqual(['14:00', '16:00']);
    expect(times(from(hours(), '17:30'))).toEqual(['17:30', '18:30']);
    expect(times(from(hours(), '18:00'))).toEqual(['18:00', '18:30']);
    // At least 30 minutes.
    expect(times(from(hours({ toTime: '10:00' }), '12:00'))).toEqual(['12:00', '12:30']);
    // Before the shift is known To stays as it was.
    expect(times(from(hours(), '14:00', null))).toEqual(['14:00', '11:30']);
  });

  it('never moves From when To changes', () => {
    const changed = withHoursChange(hours(), { field: 'toTime', value: '13:00' }, OFFICE);
    expect(times(changed)).toEqual(['09:30', '13:00']);
  });

  it('sets Hours back to Full day on a later last day and keeps the times (step 7)', () => {
    const longer = withToDate(hours({ fromTime: '14:00', toTime: '16:00' }), '2026-12-14');
    expect(longer).toMatchObject({ part: 'full', fromTime: '14:00', toTime: '16:00' });
    const back = pick(withToDate(longer, '2026-12-11'));
    expect(back).toMatchObject({ part: 'hours', fromTime: '14:00', toTime: '16:00' });
  });
});

describe('hoursFieldsOf (H2, H42)', () => {
  it('shows nothing for the other parts', () => {
    expect(fieldsOf({ form: form({ fromTime: '25:00' }), shift: OFFICE })).toMatchObject({
      show: false,
      disabled: false,
      help: null,
      errors: {},
      ok: true,
    });
  });

  it('before the shift is known: shown and disabled, no words, the kept times as options', () => {
    const before = fieldsOf({ form: hours(), shift: null, split: null });
    expect(before).toEqual({
      show: true,
      disabled: true,
      fromOptions: [{ value: '09:30', label: nb('9:30 AM') }],
      toOptions: [{ value: '11:30', label: nb('11:30 AM') }],
      help: null,
      errors: {},
      ok: true,
    });
  });

  it('lists From up to 30 minutes before the shift end, To from 30 minutes after From', () => {
    const fields = fieldsOf({ form: hours(), shift: OFFICE });
    expect(fields.disabled).toBe(false);
    expect(fields.fromOptions).toHaveLength(18);
    expect(fields.fromOptions[0]).toEqual({ value: '09:30', label: nb('9:30 AM') });
    expect(fields.fromOptions.at(-1)).toEqual({ value: '18:00', label: nb('6:00 PM') });
    expect(fields.toOptions).toHaveLength(18);
    expect(fields.toOptions[0]).toEqual({ value: '10:00', label: nb('10:00 AM') });
    expect(fields.toOptions.at(-1)).toEqual({ value: '18:30', label: nb('6:30 PM') });
    const later = fieldsOf({ form: hours({ fromTime: '14:00', toTime: '16:00' }), shift: OFFICE });
    expect(later.toOptions.map((option) => option.value)).toEqual([
      '14:30',
      '15:00',
      '15:30',
      '16:00',
      '16:30',
      '17:00',
      '17:30',
      '18:00',
      '18:30',
    ]);
  });

  it("writes the help for office hours, the person's own shift and someone else's", () => {
    expect(fieldsOf({ form: hours(), shift: OFFICE }).help).toBe(
      nb('Within office hours, 9:30 AM to 6:30 PM, in steps of 30\u00a0minutes.'),
    );
    const own = { ...OFFICE, own: true };
    expect(fieldsOf({ form: hours(), shift: own, self: true }).help).toBe(
      nb('Within your shift, 9:30 AM to 6:30 PM, in steps of 30\u00a0minutes.'),
    );
    const aman = hours({ fromTime: '11:00', toTime: '13:00' });
    expect(fieldsOf({ form: aman, shift: AMAN, name: 'Aman Singh' }).help).toBe(
      nb("Within Aman's shift, 11:00 AM to 8:00 PM, in steps of 30\u00a0minutes."),
    );
  });

  it('shows each error of its own check under its field, hides the help and is not ok', () => {
    const errorOf = (fields, shift = OFFICE, name) => {
      const result = fieldsOf({ form: hours(fields), shift, name });
      expect(result.help).toBeNull();
      expect(result.ok).toBe(false);
      return result.errors;
    };
    expect(errorOf({ fromTime: '' })).toEqual({ fromTime: 'Pick when the leave starts.' });
    expect(errorOf({ toTime: '' })).toEqual({ toTime: 'Pick when the leave ends.' });
    expect(errorOf({ fromTime: '09:45' })).toEqual({
      fromTime: 'Pick a time on the hour or half hour.',
    });
    expect(errorOf({ toTime: '11:15' })).toEqual({
      toTime: 'Pick a time on the hour or half hour.',
    });
    expect(errorOf({}, AMAN, 'Aman Singh')).toEqual({
      fromTime: nb("Pick a start within Aman's shift, 11:00 AM to 8:00 PM."),
    });
    expect(errorOf({ fromTime: '18:00', toTime: '19:00' })).toEqual({
      toTime: nb('Pick an end within office hours, 9:30 AM to 6:30 PM.'),
    });
    expect(errorOf({ fromTime: '12:00', toTime: '11:00' })).toEqual({
      toTime: 'The leave must end after it starts.',
    });
    const odd = { start: '09:15', end: '18:15', own: false };
    expect(errorOf({ fromTime: '09:15', toTime: '09:30' }, odd)).toEqual({
      toTime: 'Leave by hours is at least 30 minutes.',
    });
  });

  it('keeps a time outside the new shift in its list after a person change (F2)', () => {
    const fields = fieldsOf({ form: hours(), shift: AMAN, name: 'Aman Singh' });
    expect(fields.fromOptions[0]).toEqual({ value: '09:30', label: nb('9:30 AM') });
    expect(fields.fromOptions[1].value).toBe('11:00');
    // A blank time gets a blank option, so the select shows nothing picked.
    const blank = fieldsOf({ form: hours({ fromTime: '' }), shift: OFFICE });
    expect(blank.fromOptions[0]).toEqual({ value: '', label: '' });
  });

  it("shows the server's error on a time while its own check passes, and its own first", () => {
    const invalid = { fromTime: 'Pick a time on the hour or half hour.', note: 'Too long.' };
    const server = fieldsOf({ form: hours(), shift: OFFICE, invalid });
    expect(server).toMatchObject({ errors: { fromTime: invalid.fromTime }, help: null, ok: true });
    const own = fieldsOf({ form: hours({ toTime: '' }), shift: OFFICE, invalid });
    expect(own.errors).toEqual({ toTime: 'Pick when the leave ends.' });
    // Before the shift is known the server's error still shows under its field.
    expect(fieldsOf({ form: hours(), shift: null, invalid }).errors).toEqual({
      fromTime: invalid.fromTime,
    });
  });

  it('takes a whole half or the whole day as no error (the preview says the fold)', () => {
    const first = fieldsOf({ form: hours({ toTime: '14:00' }), shift: OFFICE });
    expect(first).toMatchObject({ errors: {}, ok: true });
    const whole = fieldsOf({ form: hours({ toTime: '18:30' }), shift: OFFICE });
    expect(whole).toMatchObject({ errors: {}, ok: true });
  });
});

describe('hoursQuery (H42)', () => {
  it('adds both times only for Hours with a known shift and a passing check', () => {
    expect(hoursQuery(hours(), { ok: true, shiftKnown: true })).toEqual({
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(hoursQuery(hours(), { ok: true, shiftKnown: false })).toEqual({});
    expect(hoursQuery(hours(), { ok: false, shiftKnown: true })).toEqual({});
    expect(hoursQuery(hours({ toTime: '' }), { ok: true, shiftKnown: true })).toEqual({});
    expect(hoursQuery(hours({ part: 'full' }), { ok: true, shiftKnown: true })).toEqual({});
    expect(hoursQuery(hours())).toEqual({});
  });
});

describe('hoursPreviewLines (Words, Preview box)', () => {
  const answer = (fields) => ({
    workingDays: 1,
    shift: OFFICE,
    hours: {
      fromTime: '09:30',
      toTime: '11:30',
      minutes: 120,
      folded: null,
      lateMark: '11:30',
      dayEnd: null,
      ...fields,
    },
  });

  it('writes the main line and the moved late mark for hours that start the shift', () => {
    expect(hoursPreviewLines({ preview: answer(), ok: true })).toEqual([
      { text: nb('2h of leave: 9:30 AM to 11:30 AM.'), tone: 'main' },
      { text: nb('Late after 11:30 AM that day.'), tone: 'note' },
    ]);
    // Grace moves the late mark past the end (H17).
    const graced = answer({ lateMark: '11:45' });
    expect(hoursPreviewLines({ preview: graced, ok: true })[1].text).toBe(
      nb('Late after 11:45 AM that day.'),
    );
  });

  it('writes the day end for hours that end the shift', () => {
    const end = answer({ fromTime: '16:30', toTime: '18:30', lateMark: null, dayEnd: '16:30' });
    expect(hoursPreviewLines({ preview: end, ok: true })).toEqual([
      { text: nb('2h of leave: 4:30 PM to 6:30 PM.'), tone: 'main' },
      { text: nb('The day ends at 4:30 PM.'), tone: 'note' },
    ]);
  });

  it('writes the middle note for hours inside the shift (H43)', () => {
    const middle = answer({ fromTime: '14:00', toTime: '15:30', minutes: 90, lateMark: null });
    expect(hoursPreviewLines({ preview: middle, ok: true })).toEqual([
      { text: nb('1h 30m of leave: 2:00 PM to 3:30 PM.'), tone: 'main' },
      { text: "Stay checked in through it, and stop your timer while you're away.", tone: 'note' },
    ]);
    expect(MIDDLE_NOTE).toBe("Stay checked in through it, and stop your timer while you're away.");
    // At an end of the shift without the server's mark: the main line alone, never the middle's.
    const edge = answer({ lateMark: null });
    expect(hoursPreviewLines({ preview: edge, ok: true })).toHaveLength(1);
  });

  it('says what a fold is saved as (H7)', () => {
    const fold = (folded) => hoursPreviewLines({ preview: answer({ folded }), ok: true });
    expect(fold('first_half')).toEqual([
      { text: 'Half a working day.', tone: 'main' },
      { text: "That's the first half, so it's saved as First half.", tone: 'note' },
    ]);
    expect(fold('second_half')).toEqual([
      { text: 'Half a working day.', tone: 'main' },
      { text: "That's the second half, so it's saved as Second half.", tone: 'note' },
    ]);
    expect(fold('full')).toEqual([
      { text: '1 working day.', tone: 'main' },
      { text: "That's the whole day, so it's saved as Full day.", tone: 'note' },
    ]);
  });

  it('has no lines while a time error shows, or without the hours part', () => {
    expect(hoursPreviewLines({ preview: answer(), ok: false })).toEqual([]);
    expect(hoursPreviewLines({ preview: { ...answer(), hours: null }, ok: true })).toEqual([]);
    expect(hoursPreviewLines({ preview: null, ok: true })).toEqual([]);
  });

  it('never uses a dash as punctuation, nor an emoji', () => {
    const all = ['first_half', 'second_half', 'full', null].flatMap((folded) =>
      hoursPreviewLines({ preview: answer({ folded }), ok: true }).map((line) => line.text),
    );
    for (const text of all) expect(text).not.toMatch(/ [-–—] |\p{Extended_Pictographic}/u);
  });
});

describe('the times of a form, a body and the days', () => {
  it("reads an entry's or request's times, and sends them for Hours only", () => {
    expect(timesOf({ fromTime: '09:30', toTime: '11:30' })).toEqual({
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(timesOf({ fromTime: null, toTime: null })).toEqual({ fromTime: '', toTime: '' });
    expect(timesOf(null)).toEqual({ fromTime: '', toTime: '' });
    expect(hoursBody(hours())).toEqual({ fromTime: '09:30', toTime: '11:30' });
    expect(hoursBody(hours({ part: 'second_half' }))).toEqual({});
  });

  it("adds the times of hours to the server's range", () => {
    const leave = { part: 'hours', fromTime: '09:30', toTime: '11:30' };
    expect(withHoursText('Wed, 23 Dec', leave)).toBe(nb('Wed, 23 Dec, 9:30 AM to 11:30 AM'));
    expect(withHoursText('Wed, 23 Dec', { part: 'first_half' })).toBe('Wed, 23 Dec');
  });
});

const NONE = { days: 0, minutes: 0 };
const amount = (days, minutes = 0) => ({ days, minutes });
const render = (type, props) =>
  renderToStaticMarkup(createElement(type, props))
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, '');

describe('day rows (dayRows, personDayRows)', () => {
  const leave = { part: 'hours', fromTime: '09:30', toTime: '11:30', leaveType: 'casual' };
  const ctx = { canCorrect: true, askedLeave: null };
  const row = { id: 1, checkInAt: new Date() };

  it('writes the times under the "On leave" pill and "On leave, …" under a check-in', () => {
    const under = (item) => dayWhereOf({ user: { id: 7 }, day: { leave }, ...item }, ctx).whereLine;
    expect(under({ attendance: null, where: 'on_leave' })).toBe(nb('9:30 AM to 11:30 AM'));
    expect(under({ attendance: row, where: 'office' })).toBe(nb('On leave, 9:30 AM to 11:30 AM'));
    expect(under({ attendance: null, where: 'not_checked_in' })).toBe(
      nb('On leave, 9:30 AM to 11:30 AM'),
    );
    // The halves keep their words.
    const half = { ...leave, part: 'first_half' };
    const line = (item) =>
      dayWhereOf({ user: { id: 7 }, day: { leave: half }, ...item }, ctx).whereLine;
    expect(line({ attendance: null, where: 'on_leave' })).toBe('First half');
    expect(line({ attendance: row, where: 'office' })).toBe('On leave, first half');
  });

  it('says "Asked for leave, 4:00 PM to 5:00 PM" for a waiting hours request (H45)', () => {
    const hours = { part: 'hours', fromTime: '16:00', toTime: '17:00' };
    const askedLeave = new Map([
      [7, hours],
      [8, { part: 'second_half', fromTime: null, toTime: null }],
    ]);
    const item = (id) => ({ user: { id }, day: {}, attendance: null, where: 'not_checked_in' });
    const line = (id) => dayWhereOf(item(id), { ...ctx, askedLeave }).whereLine;
    expect(line(7)).toBe(nb('Asked for leave, 4:00 PM to 5:00 PM'));
    expect(line(8)).toBe('Asked for leave');
    expect(line(9)).toBeNull();
  });

  it('writes the same two forms on the person page', () => {
    const line = (item) => personWhereOf({ leave, ...item }).line;
    expect(line({ row: null, where: 'on_leave' })).toBe(nb('9:30 AM to 11:30 AM'));
    expect(line({ row, where: 'office' })).toBe(nb('On leave, 9:30 AM to 11:30 AM'));
    expect(line({ row: null, where: 'absent' })).toBe(nb('On leave, 9:30 AM to 11:30 AM'));
    const half = (item) => personWhereOf({ leave: { part: 'second_half' }, ...item }).line;
    expect(half({ row: null, where: 'on_leave' })).toBe('Second half');
    expect(half({ row, where: 'office' })).toBe('On leave, second half');
  });
});

describe('month amounts (monthData, the person page)', () => {
  const totals = {
    workingDays: 22,
    workingDaysSoFar: 15,
    holidays: 1,
    lateDays: 4,
    latePeople: 2,
    shortDays: 1,
    leftEarlyDays: 0,
    absentDays: 0,
    absentPeople: 0,
    leave: amount(2, 180),
    unpaidLeave: NONE,
  };
  const kpi = (extra) =>
    monthKpis({
      totals: { ...totals, ...extra },
      counts: { all: 10, short: 1, leave: 3 },
      period: { isCurrent: true },
    }).find((item) => item.label === 'Leave');

  it('writes the Leave KPI as an amount, its sub "all paid" or the unpaid amount', () => {
    expect(kpi()).toMatchObject({ value: '2 days, 3h', sub: 'all paid', percent: 30 });
    expect(kpi({ unpaidLeave: amount(0, 120) }).sub).toBe('2h unpaid');
    expect(kpi({ unpaidLeave: amount(1, 270) }).sub).toBe('1 day, 4h 30m unpaid');
    expect(kpi({ leave: NONE }).value).toBe('0');
  });

  it("writes a person's Leave cell: the amount, paid and unpaid, planned; none is a dash", () => {
    const cell = (leave) =>
      leaveOf({ leave: { paid: NONE, unpaid: NONE, total: NONE, planned: NONE, ...leave } });
    expect(cell({ paid: amount(0, 120), total: amount(0, 120) })).toEqual({
      value: '2h',
      split: '2h paid',
      planned: null,
    });
    expect(
      cell({ paid: amount(1), unpaid: amount(0, 180), total: amount(1, 180), planned: amount(1) }),
    ).toEqual({ value: '1 day, 3h', split: '1 day paid, 3h unpaid', planned: '1 day planned' });
    expect(cell({ planned: amount(0, 120) })).toEqual({
      value: '0',
      split: null,
      planned: '2h planned',
    });
    expect(cell({})).toBeNull();
  });

  it('labels the person page stat Leave, as an amount', () => {
    const stats = statsOf(
      {
        presentDays: 12,
        workingDaysSoFar: 15,
        workingDays: 22,
        leave: { total: amount(12, 270) },
        absentDays: 0,
        lateDays: 0,
        halfDays: 0,
        shortDays: 0,
        leftEarlyDays: 0,
        workedMinutes: 0,
      },
      { isCurrent: true },
    );
    expect(stats.find((stat) => stat.key === 'leave')).toEqual({
      key: 'leave',
      value: '12 days, 4h 30m',
      label: 'Leave',
      amount: true,
    });
  });

  it('breaks a long amount only after its comma (AmountValue)', () => {
    const html = renderToStaticMarkup(createElement(AmountValue, { text: '1 day, 15h 30m' }));
    expect(html).toMatch(
      /^<span class="_amount_[^"]*"><span class="_part_[^"]*">1 day<span class="_comma_[^"]*">,<\/span><\/span> <span class="_part_[^"]*">15h 30m<\/span><\/span>$/,
    );
    // Readers get the text as it is written.
    expect(render(AmountValue, { text: '1 day, 15h 30m' })).toBe('1 day, 15h 30m');
    expect(render(AmountValue, { text: '2h' })).toBe('2h');
  });
});

describe('the Leave page and the delete dialog', () => {
  it('writes the subtitle with the amount, or "No leave"', () => {
    expect(subtitleOf({ people: 5, amount: amount(7, 270) })).toBe(
      '5 people, 7 days, 4h 30m of leave',
    );
    expect(subtitleOf({ people: 1, amount: amount(0, 120) })).toBe('1 person, 2h of leave');
    expect(subtitleOf({ people: 0, amount: NONE })).toBe('No leave');
  });

  it('writes the Days and Leave cells: the times, the amount, "of 3 days", a dash for none', () => {
    const hours = { days: 'Wed, 23 Dec', part: 'hours', fromTime: '09:30', toTime: '11:30' };
    expect(render(DaysCell, { row: hours })).toBe(nb('Wed, 23 Dec, 9:30 AM to 11:30 AM'));
    const half = { days: 'Wed, 23 Dec', part: 'first_half', partLabel: 'First half' };
    expect(render(DaysCell, { row: half })).toBe('Wed, 23 Dec, first half');
    const cell = (row) => render(LeaveAmountCell, { row: { checkedInDays: 0, ...row } });
    expect(cell({ amount: amount(0, 120), entryAmount: amount(0, 120) })).toBe('2h');
    expect(cell({ amount: amount(0, 270), entryAmount: amount(0, 270) })).toBe('4h 30m');
    expect(cell({ amount: amount(2), entryAmount: amount(3) })).toBe('2 daysof 3 days');
    expect(cell({ amount: NONE, entryAmount: amount(1), checkedInDays: 1 })).toBe(
      '—of 1 day1 day checked in',
    );
  });

  it('describes deleting hours, and keeps the days words for the other parts', () => {
    const user = { name: 'Rohit Verma' };
    const hours = { user, days: 'Wed, 23 Dec', part: 'hours', fromTime: '09:30', toTime: '11:30' };
    expect(deleteDescription(hours)).toBe(
      nb('Rohit Verma, Wed, 23 Dec, 9:30 AM to 11:30 AM. These hours count as working time again.'),
    );
    expect(deleteDescription({ user, days: 'Wed, 23 Dec', part: 'full' })).toBe(
      'Rohit Verma, Wed, 23 Dec. These days count as working days again.',
    );
  });
});
