// The Mark leave dialog's model (CONTRACT 25, item 9): Last day follows First day until picked,
// halves disabled across days (and a half falls back to a full day), the part help with the
// split, the preview query, the preview's waiting, error and ready lines, and the API body; its
// approve mode (CONTRACT 30): the form from a leave request and the approve body. Also Today's
// holiday and leave notice words (todayDay.js) and the Check in subtitle. Leave by hours
// (CONTRACT 32): the fourth part, Hours waiting for the shift, the kept times, From's and To's
// lists, the dialog's own check (its errors, no preview lines, Save disabled), the server's error
// under From, the times in the query and body, the preview rows of Words, and Today's hours
// notice with its third line and "Leave coming up" with times.
import { describe, expect, it } from 'vitest';
import {
  ERROR_LINE,
  WAITING_LINE,
  approveBody,
  dayRange,
  initialLeaveForm,
  isOneDay,
  leaveBody,
  leaveDaysLabel,
  partHelp,
  partItems,
  previewLines,
  previewQuery,
  withFromDate,
  withToDate,
} from '@/app/(app)/attendance/leaveForm';
import { hoursFieldsOf, withHoursChange } from '@/app/(app)/attendance/leaveHoursForm';
import { dateLine } from '@/app/(app)/attendance/holidays/HolidayDialog';
import { checkInSubtitle } from '@/app/(app)/today/CheckInCard';
import { comingUpLines, dayNotice, weekDayLabel } from '@/app/(app)/today/todayDay';

const blank = initialLeaveForm({ userId: 12, date: '2026-11-19' });
/** A clock as the screens write it: U+00A0 before AM and PM (CONTRACT 32, H41). */
const nb = (text) => text.replace(/ (AM|PM)/g, '\u00a0$1');

describe('leave form dates', () => {
  it('starts both days at the given day, with a full, paid, casual day', () => {
    expect(blank).toEqual({
      userId: '12',
      fromDate: '2026-11-19',
      toDate: '2026-11-19',
      toTouched: false,
      part: 'full',
      fromTime: '',
      toTime: '',
      pay: 'paid',
      leaveType: 'casual',
      note: '',
      reason: '',
    });
  });

  it('moves Last day with First day until it is picked, and never leaves it before', () => {
    expect(withFromDate(blank, '2026-11-23').toDate).toBe('2026-11-23');
    const picked = withToDate(blank, '2026-11-25');
    expect(picked).toMatchObject({ toDate: '2026-11-25', toTouched: true });
    expect(withFromDate(picked, '2026-11-24').toDate).toBe('2026-11-25');
    expect(withFromDate(picked, '2026-11-27').toDate).toBe('2026-11-27');
  });

  it('disables the halves while the days differ, and a half falls back to a full day', () => {
    const known = { shiftKnown: true };
    expect(partItems(blank, known).map((item) => item.disabled)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    const half = { ...blank, part: 'first_half' };
    const longer = withToDate(half, '2026-11-20');
    expect(longer.part).toBe('full');
    expect(isOneDay(longer)).toBe(false);
    expect(partItems(longer, known)).toEqual([
      { value: 'full', label: 'Full day', disabled: false },
      { value: 'first_half', label: 'First half', disabled: true },
      { value: 'second_half', label: 'Second half', disabled: true },
      { value: 'hours', label: 'Hours', disabled: true },
    ]);
    expect(partHelp(longer, '14:00')).toBe('Half days and hours are for one day.');
    expect(partHelp(blank, '14:00')).toBe('First half: until 2:00. Second half: from 2:00.');
    expect(partHelp(blank, null)).toBeNull();
  });

  it('starts an edit from the entry', () => {
    const form = initialLeaveForm({
      entry: {
        id: 3,
        user: { id: 9 },
        fromDate: '2026-11-19',
        toDate: '2026-11-20',
        part: 'full',
        paid: false,
        leaveType: 'sick',
        note: null,
      },
    });
    expect(form).toMatchObject({ userId: '9', toTouched: true, pay: 'unpaid', note: '' });
  });

  it('starts an approval from the request: its person, days, part and type, Paid, no note', () => {
    const request = {
      id: 4,
      user: { id: 15, name: 'Priya Sharma' },
      fromDate: '2026-11-23',
      toDate: '2026-11-25',
      part: 'full',
      leaveType: 'sick',
      reason: 'Fever since last night.',
    };
    expect(initialLeaveForm({ request })).toEqual({
      userId: '15',
      fromDate: '2026-11-23',
      toDate: '2026-11-25',
      toTouched: true,
      part: 'full',
      fromTime: '',
      toTime: '',
      pay: 'paid',
      leaveType: 'sick',
      note: '',
      reason: '',
    });
    const half = { ...request, toDate: '2026-11-23', part: 'second_half', leaveType: 'casual' };
    expect(initialLeaveForm({ request: half, userId: 2, date: '2026-11-19' })).toMatchObject({
      userId: '15',
      fromDate: '2026-11-23',
      toDate: '2026-11-23',
      toTouched: false,
      part: 'second_half',
      leaveType: 'casual',
    });
  });
});

describe('leave preview', () => {
  it('asks only once the person and the first day are there', () => {
    expect(previewQuery({ ...blank, userId: '' })).toBeNull();
    expect(previewQuery({ ...blank, fromDate: '' })).toBeNull();
    expect(previewQuery({ ...blank, toDate: '2026-11-18' })).toBeNull();
    expect(previewQuery(blank, { excludeId: 7 })).toBe(
      'userId=12&fromDate=2026-11-19&toDate=2026-11-19&part=full&excludeId=7',
    );
  });

  it('says it is waiting, or that saving checks again after an error; Save stays enabled', () => {
    expect(previewLines({ status: 'waiting', form: blank })).toEqual({
      lines: [{ text: WAITING_LINE, tone: 'muted' }],
      blocked: false,
    });
    expect(WAITING_LINE).toBe('Counting working days…');
    expect(previewLines({ status: 'error', form: blank })).toEqual({
      lines: [{ text: "Couldn't check these dates. Saving checks them again.", tone: 'muted' }],
      blocked: false,
    });
    expect(ERROR_LINE).toBe("Couldn't check these dates. Saving checks them again.");
    expect(previewLines({ status: 'idle', form: blank }).lines).toEqual([]);
  });

  it('writes the working days and every note', () => {
    const form = { ...blank, fromDate: '2026-11-05', toDate: '2026-11-09' };
    const preview = {
      workingDays: 2,
      split: '14:00',
      offDays: [
        { date: '2026-11-07', why: 'not_working' },
        { date: '2026-11-08', why: 'not_working' },
        { date: '2026-11-09', why: 'holiday', name: 'Diwali' },
        { date: '2026-11-14', why: 'not_working' },
        { date: '2026-11-15', why: 'not_working' },
      ],
      checkIns: ['2026-11-05'],
      overlap: null,
    };
    const view = previewLines({ status: 'ready', preview, form, personName: 'Priya Sharma' });
    expect(view.blocked).toBe(false);
    expect(view.lines).toEqual([
      { text: '2 working days: Thu, 5 – Mon, 9 Nov.', tone: 'main' },
      { text: "Sat, 7 Nov isn't a working day and isn't counted.", tone: 'muted' },
      { text: "Sun, 8 Nov isn't a working day and isn't counted.", tone: 'muted' },
      { text: "Mon, 9 Nov is a holiday (Diwali) and isn't counted.", tone: 'muted' },
      { text: 'and 2 more days off', tone: 'muted' },
      { text: 'Priya checked in on Thu, 5 Nov. The check-in stays.', tone: 'warn' },
    ]);
    const one = previewLines({
      status: 'ready',
      preview: { workingDays: 1, offDays: [], checkIns: [], overlap: null },
      form: blank,
    });
    expect(one.lines).toEqual([{ text: '1 working day.', tone: 'main' }]);
    const half = previewLines({
      status: 'ready',
      preview: { workingDays: 0.5, offDays: [], checkIns: [], overlap: null },
      form: { ...blank, part: 'second_half' },
    });
    expect(half.lines[0].text).toBe('Half a working day.');
  });

  it('blocks Save on an overlap or no working days', () => {
    const overlap = previewLines({
      status: 'ready',
      preview: {
        workingDays: 1,
        offDays: [],
        checkIns: [],
        overlap: { fromDate: '2026-11-18', toDate: '2026-11-23', firstDay: '2026-11-19' },
      },
      form: blank,
      personName: 'Priya Sharma',
    });
    expect(overlap.blocked).toBe(true);
    expect(overlap.lines.at(-1)).toEqual({
      text: 'Priya already has leave on Thu, 19 Nov.',
      tone: 'bad',
    });
    const none = previewLines({
      status: 'ready',
      preview: { workingDays: 0, offDays: [], checkIns: [], overlap: null },
      form: blank,
    });
    expect(none).toEqual({
      lines: [{ text: 'No working days in these dates.', tone: 'bad' }],
      blocked: true,
    });
  });
});

describe('leave body and words', () => {
  it('sends the person only when marking, the reason only when editing; a blank note is null', () => {
    expect(leaveBody({ ...blank, note: '  ', pay: 'unpaid' })).toEqual({
      userId: 12,
      fromDate: '2026-11-19',
      toDate: '2026-11-19',
      part: 'full',
      paid: false,
      leaveType: 'casual',
      note: null,
    });
    expect(leaveBody({ ...blank, reason: 'Wrong day' }, { editing: true })).toEqual({
      fromDate: '2026-11-19',
      toDate: '2026-11-19',
      part: 'full',
      paid: true,
      leaveType: 'casual',
      note: null,
      reason: 'Wrong day',
    });
  });

  it('sends an approval without the person, and the note only when written', () => {
    const form = initialLeaveForm({
      request: {
        id: 4,
        user: { id: 15, name: 'Priya Sharma' },
        fromDate: '2026-11-23',
        toDate: '2026-11-23',
        part: 'first_half',
        leaveType: 'casual',
        reason: null,
      },
    });
    expect(approveBody(form)).toEqual({
      fromDate: '2026-11-23',
      toDate: '2026-11-23',
      part: 'first_half',
      paid: true,
      leaveType: 'casual',
    });
    expect(approveBody({ ...form, pay: 'unpaid', note: ' Doctor visit ' })).toEqual({
      fromDate: '2026-11-23',
      toDate: '2026-11-23',
      part: 'first_half',
      paid: false,
      leaveType: 'casual',
      note: 'Doctor visit',
    });
  });

  it('writes day ranges as the server does', () => {
    expect(dayRange('2026-11-23', '2026-11-25')).toBe('Mon, 23 – Wed, 25 Nov');
    expect(dayRange('2026-10-30', '2026-11-02')).toBe('Fri, 30 Oct – Mon, 2 Nov');
    expect(dayRange('2026-12-31', '2027-01-01')).toBe('Thu, 31 Dec 2026 – Fri, 1 Jan 2027');
    expect(
      leaveDaysLabel({ fromDate: '2026-11-20', toDate: '2026-11-20', part: 'second_half' }),
    ).toBe('Fri, 20 Nov, second half');
  });

  it("writes the holiday dialog's live line", () => {
    const today = '2026-11-19';
    expect(dateLine('2026-11-13', today)).toBe(
      'This day has passed. Late marks of anyone who checked in that day are removed, and Admins are told.',
    );
    expect(dateLine(today, today)).toBe(
      'This is today. Late marks of anyone who checked in today are removed, and Admins are told.',
    );
    expect(dateLine('2026-11-24', today)).toBeNull();
    expect(dateLine('', today)).toBeNull();
  });
});

describe("Today's day words", () => {
  const day = {
    date: '2026-11-19',
    weekday: true,
    holiday: null,
    split: '14:00',
    leave: null,
  };
  const upcoming = { todayLeave: { markedBy: { name: 'Neha Kapoor' } } };

  it('writes the holiday and leave notices, never with a note', () => {
    expect(dayNotice({ ...day, holiday: { id: 1, name: 'Guru Nanak Jayanti' } }, null)).toEqual({
      text: "Today is a holiday: Guru Nanak Jayanti. Check in only if you're working.",
      more: null,
      note: null,
    });
    const leave = { id: 2, part: 'full', leaveType: 'casual', paid: true };
    expect(dayNotice({ ...day, leave }, upcoming)).toEqual({
      text: "You're on leave today. Check in only if you're working.",
      more: 'Casual leave, paid. Marked by Neha Kapoor.',
      note: null,
    });
    expect(dayNotice({ ...day, leave: { ...leave, part: 'first_half' } }, upcoming).text).toBe(
      "You're on leave for the first half of today, until 2:00.",
    );
    expect(
      dayNotice(
        { ...day, leave: { ...leave, part: 'second_half', leaveType: 'sick', paid: false } },
        upcoming,
      ),
    ).toEqual({
      text: "You're on leave for the second half of today, from 2:00.",
      more: 'Sick leave, unpaid. Marked by Neha Kapoor.',
      note: null,
    });
    expect(dayNotice(day, upcoming)).toBeNull();
    // A holiday on a day the company doesn't work changes nothing.
    expect(dayNotice({ ...day, weekday: false, holiday: { name: 'X' } }, null)).toBeNull();
  });

  it('writes the hours notice: until the end at the start, the times, the third line (H43)', () => {
    const hours = { id: 5, part: 'hours', leaveType: 'casual', paid: true };
    const shift = { ...day, shiftStart: '09:30:00', shiftEnd: '18:30:00' };
    const at = (fromTime, toTime) =>
      dayNotice({ ...shift, leave: { ...hours, fromTime, toTime } }, upcoming);
    expect(at('09:30', '11:30')).toEqual({
      text: nb("You're on leave today until 11:30 AM."),
      more: 'Casual leave, paid. Marked by Neha Kapoor.',
      note: null,
    });
    expect(at('14:00', '16:00')).toEqual({
      text: nb("You're on leave today from 2:00 PM to 4:00 PM."),
      more: 'Casual leave, paid. Marked by Neha Kapoor.',
      note: "Stay checked in through it, and stop your timer while you're away.",
    });
    // At the end of the shift: no third line.
    expect(at('16:30', '18:30')).toMatchObject({
      text: nb("You're on leave today from 4:30 PM to 6:30 PM."),
      note: null,
    });
    // Hours never read as Leave on the This week bar.
    expect(weekDayLabel({ ...shift, leave: { ...hours, fromTime: '09:30' } })).toBeNull();
  });

  it('writes Leave coming up with the times of hours', () => {
    const leave = {
      fromDate: '2026-11-23',
      toDate: '2026-11-23',
      part: 'hours',
      partLabel: 'Hours',
      fromTime: '09:30',
      toTime: '11:30',
    };
    expect(comingUpLines({ upcoming: { holiday: null, leave }, today: day.date })).toEqual([
      nb('Leave coming up: Mon, 23 Nov, 9:30 AM to 11:30 AM.'),
    ]);
    const nextYear = { ...leave, fromDate: '2027-01-01', toDate: '2027-01-01' };
    expect(comingUpLines({ upcoming: { leave: nextYear }, today: day.date })).toEqual([
      nb('Leave coming up: Fri, 1 Jan 2027, 9:30 AM to 11:30 AM.'),
    ]);
  });

  it('labels This week and writes the coming up lines', () => {
    expect(weekDayLabel({ ...day, holiday: { name: 'Diwali' } })).toBe('Holiday');
    expect(weekDayLabel({ ...day, leave: { part: 'full' } })).toBe('Leave');
    expect(weekDayLabel({ ...day, leave: { part: 'first_half' } })).toBeNull();
    expect(
      comingUpLines({
        upcoming: {
          holiday: { date: '2026-11-24', name: 'Guru Nanak Jayanti' },
          leave: {
            fromDate: '2026-11-27',
            toDate: '2026-11-27',
            part: 'first_half',
            partLabel: 'First half',
          },
        },
      }),
    ).toEqual([
      'Next holiday: Guru Nanak Jayanti, Tue, 24 Nov.',
      'Leave coming up: Fri, 27 Nov, first half.',
    ]);
  });

  it('writes the Check in subtitle from the late mark of the day', () => {
    const officeHours = '9:30 to 6:30';
    expect(checkInSubtitle({ officeHours, lateAfter: '9:30', day: { lateMark: '09:30' } })).toBe(
      'Office hours 9:30 to 6:30. Late after 9:30.',
    );
    expect(checkInSubtitle({ officeHours, lateAfter: '2:00', day: { lateMark: '14:00' } })).toBe(
      'Office hours 9:30 to 6:30. Late after 2:00.',
    );
    expect(checkInSubtitle({ officeHours, lateAfter: '9:30', day: { lateMark: null } })).toBe(
      'Office hours 9:30 to 6:30. No late mark today.',
    );
    expect(checkInSubtitle({ officeHours, lateAfter: '9:30', day: null })).toBe(
      'Office hours 9:30 to 6:30. Late after 9:30.',
    );
  });
});

describe('Mark leave by hours (CONTRACT 32)', () => {
  const SHIFT = { start: '09:30', end: '18:30', own: false };
  const hours = (fields = {}) => ({
    ...blank,
    part: 'hours',
    fromTime: '09:30',
    toTime: '11:30',
    ...fields,
  });
  const fieldsOf = (form, shift = SHIFT, invalid = null) =>
    hoursFieldsOf({ form, shift, split: '14:00', name: 'Priya Sharma', invalid });

  it('offers Hours fourth, disabled on two days and until the shift is known', () => {
    expect(partItems(blank).map((item) => [item.label, item.disabled])).toEqual([
      ['Full day', false],
      ['First half', false],
      ['Second half', false],
      ['Hours', true],
    ]);
    expect(partItems(blank, { shiftKnown: true }).at(-1)).toEqual({
      value: 'hours',
      label: 'Hours',
      disabled: false,
    });
    const twoDays = { ...blank, toDate: '2026-11-20' };
    expect(partItems(twoDays, { shiftKnown: true }).at(-1).disabled).toBe(true);
    // Hours has no part help: the times' help says the range.
    expect(partHelp(hours(), '14:00')).toBeNull();
  });

  it('falls back from Hours to a full day on two days, keeping the times (keepPart)', () => {
    const longer = withToDate(hours({ fromTime: '14:00', toTime: '16:00' }), '2026-11-20');
    expect(longer).toMatchObject({ part: 'full', fromTime: '14:00', toTime: '16:00' });
    const moved = withFromDate(hours(), '2026-11-23');
    expect(moved).toMatchObject({ part: 'hours', fromDate: '2026-11-23', toDate: '2026-11-23' });
  });

  it('sets the default times on Hours and moves To with a new From', () => {
    const picked = withHoursChange(blank, { field: 'part', value: 'hours' }, SHIFT);
    expect(picked).toMatchObject({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
    const later = withHoursChange(picked, { field: 'fromTime', value: '14:00' }, SHIFT);
    expect(later).toMatchObject({ fromTime: '14:00', toTime: '16:00' });
  });

  it("lists From's and To's times in the shift, with the help under the row", () => {
    const fields = fieldsOf(hours());
    expect(fields.fromOptions.map((option) => option.value).slice(0, 3)).toEqual([
      '09:30',
      '10:00',
      '10:30',
    ]);
    expect(fields.toOptions[0]).toEqual({ value: '10:00', label: nb('10:00 AM') });
    expect(fields.help).toBe(
      nb('Within office hours, 9:30 AM to 6:30 PM, in steps of 30\u00a0minutes.'),
    );
  });

  it("shows the dialog's own error, hides the help, shows no lines and disables Save", () => {
    const form = hours({ toTime: '' });
    const fields = fieldsOf(form);
    expect(fields).toMatchObject({
      errors: { toTime: 'Pick when the leave ends.' },
      help: null,
      ok: false,
    });
    const preview = { workingDays: 0.5, offDays: [], checkIns: [], overlap: null, hours: null };
    expect(previewLines({ status: 'ready', preview, form, hoursOk: fields.ok })).toEqual({
      lines: [],
      blocked: true,
    });
    // Waiting for the answer still blocks while the error shows.
    expect(previewLines({ status: 'waiting', form, hoursOk: false }).blocked).toBe(true);
  });

  it("puts the server's error on fromTime under From", () => {
    const invalid = { fromTime: nb("Pick a start within Priya's shift, 9:30 AM to 6:30 PM.") };
    const fields = fieldsOf(hours(), SHIFT, invalid);
    expect(fields.errors).toEqual(invalid);
    expect(fields.help).toBeNull();
  });

  it('sends the times only once the shift is known and the check passes', () => {
    const form = hours();
    const base = 'userId=12&fromDate=2026-11-19&toDate=2026-11-19&part=hours';
    expect(previewQuery(form)).toBe(base);
    expect(previewQuery(form, { hours: { ok: true, shiftKnown: false } })).toBe(base);
    expect(previewQuery(form, { hours: { ok: false, shiftKnown: true } })).toBe(base);
    expect(previewQuery(form, { hours: { ok: true, shiftKnown: true }, excludeId: 7 })).toBe(
      `${base}&fromTime=09%3A30&toTime=11%3A30&excludeId=7`,
    );
    expect(leaveBody(form)).toMatchObject({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
    expect(leaveBody({ ...form, part: 'full' })).not.toHaveProperty('fromTime');
    expect(approveBody(form)).toMatchObject({ fromTime: '09:30', toTime: '11:30' });
  });

  it('writes each preview row of Words for hours', () => {
    const answer = (hoursFields, extra = {}) => ({
      workingDays: 0.5,
      offDays: [],
      checkIns: [],
      overlap: null,
      shift: SHIFT,
      hours: {
        fromTime: '09:30',
        toTime: '11:30',
        minutes: 120,
        folded: null,
        lateMark: null,
        dayEnd: null,
        ...hoursFields,
      },
      ...extra,
    });
    const lines = (preview, form = hours()) =>
      previewLines({ status: 'ready', preview, form, personName: 'Priya Sharma', hoursOk: true })
        .lines;
    expect(lines(answer({ lateMark: '11:30' }))).toEqual([
      { text: nb('2h of leave: 9:30 AM to 11:30 AM.'), tone: 'main' },
      { text: nb('Late after 11:30 AM that day.'), tone: 'note' },
    ]);
    const end = hours({ fromTime: '16:30', toTime: '18:30' });
    expect(lines(answer({ fromTime: '16:30', toTime: '18:30', dayEnd: '16:30' }), end)).toEqual([
      { text: nb('2h of leave: 4:30 PM to 6:30 PM.'), tone: 'main' },
      { text: nb('The day ends at 4:30 PM.'), tone: 'note' },
    ]);
    const middle = hours({ fromTime: '14:00', toTime: '16:00' });
    expect(lines(answer({ fromTime: '14:00', toTime: '16:00' }), middle)).toEqual([
      { text: nb('2h of leave: 2:00 PM to 4:00 PM.'), tone: 'main' },
      { text: "Stay checked in through it, and stop your timer while you're away.", tone: 'note' },
    ]);
    expect(lines(answer({ folded: 'first_half' }), hours({ toTime: '14:00' }))).toEqual([
      { text: 'Half a working day.', tone: 'main' },
      { text: "That's the first half, so it's saved as First half.", tone: 'note' },
    ]);
    expect(lines(answer({ folded: 'second_half' }), hours({ fromTime: '14:00' }))).toEqual([
      { text: 'Half a working day.', tone: 'main' },
      { text: "That's the second half, so it's saved as Second half.", tone: 'note' },
    ]);
    const whole = hours({ toTime: '18:30' });
    expect(lines(answer({ folded: 'full' }, { workingDays: 1 }), whole)).toEqual([
      { text: '1 working day.', tone: 'main' },
      { text: "That's the whole day, so it's saved as Full day.", tone: 'note' },
    ]);
    // A check-in stays, as for the halves.
    const checkedIn = answer({ lateMark: '11:30' }, { checkIns: ['2026-11-19'] });
    expect(lines(checkedIn).at(-1)).toEqual({
      text: 'Priya checked in on Thu, 19 Nov. The check-in stays.',
      tone: 'warn',
    });
    // Before the times are sent the answer has no hours: no main line yet.
    expect(lines(answer(null, { hours: null }))).toEqual([]);
  });

  it('keeps the times when the person changes, and checks them against the new shift', () => {
    const form = { ...hours(), userId: '13' };
    expect(form).toMatchObject({ fromTime: '09:30', toTime: '11:30' });
    const aman = { start: '11:00', end: '20:00', own: true };
    const fields = hoursFieldsOf({ form, shift: aman, split: '15:30', name: 'Aman Singh' });
    expect(fields.errors).toEqual({
      fromTime: nb("Pick a start within Aman's shift, 11:00 AM to 8:00 PM."),
    });
    expect(fields.fromOptions[0].value).toBe('09:30');
  });

  it('adds the times to the days of hours (toasts and tiles)', () => {
    expect(leaveDaysLabel(hours())).toBe(nb('Thu, 19 Nov, 9:30 AM to 11:30 AM'));
  });

  it('starts an edit and an approval with the times of hours', () => {
    const entry = {
      id: 3,
      user: { id: 9 },
      fromDate: '2026-11-19',
      toDate: '2026-11-19',
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
      paid: true,
      leaveType: 'casual',
      note: null,
    };
    expect(initialLeaveForm({ entry })).toMatchObject({
      part: 'hours',
      fromTime: '14:00',
      toTime: '16:00',
    });
    const request = { ...entry, id: 4, user: { id: 15, name: 'Priya Sharma' }, reason: null };
    expect(initialLeaveForm({ request })).toMatchObject({ fromTime: '14:00', toTime: '16:00' });
  });
});
