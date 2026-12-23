// The Ask for leave dialog's model (CONTRACT 30, Screens and L10): the form it opens with, Last
// day following First day, the preview's query, every preview line (main, off days, the
// check-in today in its one-day and longer-range words, overlap and zero, waiting and error),
// what blocks Send (overlap, zero, a preview VALIDATION_FAILED under its field) and the body.
// Leave by hours (CONTRACT 32): the query's times, the hours lines, the two changed checked-in
// lines and the hours one, who to ask about an overlap, a holiday (H15) and a time error (H42).
import { describe, expect, it } from 'vitest';
import {
  ASK_ERROR_LINE,
  askBody,
  askPreviewQuery,
  initialAskForm,
  partItems,
  selfPreviewLines,
  withFromDate,
  withToDate,
} from '@/app/(app)/today/leaveAskForm';

const form = (fields = {}) => ({ ...initialAskForm('2026-12-11'), ...fields });
const ready = (preview, fields) =>
  selfPreviewLines({
    status: 'ready',
    preview: { split: '14:00', offDays: [], checkedInToday: false, overlap: null, ...preview },
    form: form(fields),
  });

describe('the form', () => {
  it('opens on the next working day, a full casual day with no reason', () => {
    expect(initialAskForm('2026-12-11')).toEqual({
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      toTouched: false,
      part: 'full',
      fromTime: '',
      toTime: '',
      leaveType: 'casual',
      reason: '',
    });
  });

  it('moves Last day with First day until Last day is picked', () => {
    const moved = withFromDate(form(), '2026-12-14');
    expect([moved.fromDate, moved.toDate]).toEqual(['2026-12-14', '2026-12-14']);
    const picked = withToDate(moved, '2026-12-16');
    expect(withFromDate(picked, '2026-12-15').toDate).toBe('2026-12-16');
    // Never left before First day.
    expect(withFromDate(picked, '2026-12-18').toDate).toBe('2026-12-18');
  });

  it('turns the halves off while the days differ (a half falls back to a full day)', () => {
    const half = form({ part: 'first_half' });
    const range = withToDate(half, '2026-12-14');
    expect(range.part).toBe('full');
    const known = { shiftKnown: true };
    expect(partItems(range, known).map((item) => item.disabled)).toEqual([false, true, true, true]);
    expect(partItems(half, known).map((item) => item.disabled)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    // Hours waits for the shift (H42).
    expect(partItems(half).map((item) => item.disabled)).toEqual([false, false, false, true]);
  });

  it('asks the preview from a first day, even with Last day before it', () => {
    expect(askPreviewQuery(form({ part: 'second_half' }))).toBe(
      'fromDate=2026-12-11&toDate=2026-12-11&part=second_half',
    );
    expect(askPreviewQuery(form({ toDate: '2026-12-09' }))).toBe(
      'fromDate=2026-12-11&toDate=2026-12-09&part=full',
    );
    expect(askPreviewQuery(form({ fromDate: '' }))).toBeNull();
  });

  it('sends the days, part and type, and the reason only when written', () => {
    expect(askBody(form({ reason: '   ' }))).toEqual({
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'full',
      leaveType: 'casual',
    });
    expect(askBody(form({ toDate: '', leaveType: 'sick', reason: ' Fever. ' }))).toEqual({
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'full',
      leaveType: 'sick',
      reason: 'Fever.',
    });
  });
});

describe('selfPreviewLines', () => {
  it('counts one day, half a day and a range', () => {
    expect(ready({ workingDays: 1 })).toEqual({
      lines: [{ text: '1 working day.', tone: 'main' }],
      blocked: false,
      fieldErrors: null,
    });
    expect(ready({ workingDays: 0.5 }, { part: 'first_half' }).lines).toEqual([
      { text: 'Half a working day.', tone: 'main' },
    ]);
    expect(
      ready({ workingDays: 3 }, { fromDate: '2026-11-23', toDate: '2026-11-25' }).lines,
    ).toEqual([{ text: '3 working days: Mon, 23 – Wed, 25 Nov.', tone: 'main' }]);
  });

  it('notes at most 3 days off, then how many more', () => {
    const offDays = [
      { date: '2026-12-12', why: 'not_working', name: null },
      { date: '2026-12-13', why: 'not_working', name: null },
      { date: '2026-12-25', why: 'holiday', name: 'Christmas' },
      { date: '2026-12-26', why: 'not_working', name: null },
      { date: '2026-12-27', why: 'not_working', name: null },
    ];
    const { lines } = ready(
      { workingDays: 12, offDays },
      { fromDate: '2026-12-11', toDate: '2026-12-31' },
    );
    expect(lines.slice(1)).toEqual([
      { text: "Sat, 12 Dec isn't a working day and isn't counted.", tone: 'muted' },
      { text: "Sun, 13 Dec isn't a working day and isn't counted.", tone: 'muted' },
      { text: "Fri, 25 Dec is a holiday (Christmas) and isn't counted.", tone: 'muted' },
      { text: 'and 2 more days off', tone: 'muted' },
    ]);
  });

  it('says the check-in today in marigold, for one day and for a longer range', () => {
    const oneDay = ready(
      { workingDays: 1, checkedInToday: true },
      { fromDate: '2026-12-10', toDate: '2026-12-10' },
    );
    expect(oneDay.lines[1]).toEqual({
      text: 'You checked in today. To go home early, ask for the second half or for hours.',
      tone: 'warn',
    });
    expect(oneDay.blocked).toBe(false);
    const range = ready(
      { workingDays: 2, checkedInToday: true },
      { fromDate: '2026-12-10', toDate: '2026-12-11' },
    );
    expect(range.lines[1]).toEqual({
      text: "You checked in today. To go home early today, ask for today's second half or hours on its own, then the other days.",
      tone: 'warn',
    });
    const first = ready(
      { workingDays: 0.5, checkedInToday: true },
      { fromDate: '2026-12-10', toDate: '2026-12-10', part: 'first_half' },
    );
    expect(first.lines[1].text).toBe(
      'You checked in today. To go home early, ask for the second half or for hours.',
    );
  });

  it('says nothing about the check-in when asking for the second half, or not today', () => {
    const second = ready(
      { workingDays: 0.5, checkedInToday: true },
      { fromDate: '2026-12-10', toDate: '2026-12-10', part: 'second_half' },
    );
    expect(second.lines).toEqual([{ text: 'Half a working day.', tone: 'main' }]);
    expect(ready({ workingDays: 1, checkedInToday: false }).lines).toHaveLength(1);
  });

  it('blocks Send on an overlap with leave or with a waiting request (red)', () => {
    const leave = ready({ workingDays: 1, overlap: { kind: 'leave', firstDay: '2026-12-14' } });
    expect(leave.lines[1]).toEqual({ text: 'You already have leave on Mon, 14 Dec.', tone: 'bad' });
    // Only the approver can change a leave entry (CONTRACT 32, H46).
    expect(leave.lines[2]).toEqual({ text: 'To change it, ask HR.', tone: 'muted' });
    expect(leave.blocked).toBe(true);
    const asked = ready({ workingDays: 1, overlap: { kind: 'request', firstDay: '2026-12-14' } });
    expect(asked.lines[1]).toEqual({
      text: 'You already asked for leave on Mon, 14 Dec.',
      tone: 'bad',
    });
    expect(asked.lines).toHaveLength(2);
    expect(asked.blocked).toBe(true);
  });

  it('blocks Send when no day is a working day (red), with the days off after it', () => {
    const zero = ready(
      { workingDays: 0, offDays: [{ date: '2026-12-12', why: 'not_working', name: null }] },
      { fromDate: '2026-12-12', toDate: '2026-12-12' },
    );
    expect(zero).toEqual({
      lines: [
        { text: 'No working days in these dates.', tone: 'bad' },
        { text: "Sat, 12 Dec isn't a working day and isn't counted.", tone: 'muted' },
      ],
      blocked: true,
      fieldErrors: null,
    });
  });

  it('waits and errs with one muted line, and Send stays on (sending checks again)', () => {
    expect(selfPreviewLines({ status: 'waiting', preview: null, form: form() })).toEqual({
      lines: [{ text: 'Counting working days…', tone: 'muted' }],
      blocked: false,
      fieldErrors: null,
    });
    expect(selfPreviewLines({ status: 'error', preview: null, form: form() })).toEqual({
      lines: [{ text: ASK_ERROR_LINE, tone: 'muted' }],
      blocked: false,
      fieldErrors: null,
    });
    expect(ASK_ERROR_LINE).toBe("Couldn't check these dates. Sending checks them again.");
  });

  it('puts a preview VALIDATION_FAILED under its field and blocks Send (a two-year span)', () => {
    const result = selfPreviewLines({
      status: 'error',
      preview: null,
      form: form({ toDate: '2028-12-11', toTouched: true }),
      invalid: { toDate: 'Ask for up to a year at a time.' },
    });
    expect(result).toEqual({
      lines: [],
      blocked: true,
      fieldErrors: { toDate: 'Ask for up to a year at a time.' },
    });
  });

  it('keeps an error on another field as the muted line', () => {
    const result = selfPreviewLines({
      status: 'error',
      preview: null,
      form: form(),
      invalid: { leaveType: 'Pick casual, sick or other.' },
    });
    expect(result.lines).toEqual([{ text: ASK_ERROR_LINE, tone: 'muted' }]);
    expect(result.blocked).toBe(false);
  });

  it('blocks Send without a first day', () => {
    expect(
      selfPreviewLines({ status: 'idle', preview: null, form: form({ fromDate: '' }) }),
    ).toEqual({ lines: [], blocked: true, fieldErrors: null });
  });
});

/** A clock as the screens write it: U+00A0 before AM and PM (CONTRACT 32, H41). */
const nb = (text) => text.replace(/ (AM|PM)/g, '\u00a0$1');
const SHIFT = { start: '09:30', end: '18:30', own: false };
const hoursForm = (fields = {}) =>
  form({ part: 'hours', fromTime: '09:30', toTime: '11:30', ...fields });
const hoursPreview = (hours, fields = {}) => ({
  workingDays: 1,
  split: '14:00',
  offDays: [],
  checkedInToday: false,
  overlap: null,
  shift: SHIFT,
  hours: {
    fromTime: '09:30',
    toTime: '11:30',
    minutes: 120,
    folded: null,
    lateMark: null,
    dayEnd: null,
    ...hours,
  },
  ...fields,
});
const readyHours = (preview, fields, extra = {}) =>
  selfPreviewLines({ status: 'ready', preview, form: hoursForm(fields), ...extra });

describe('Ask for leave by hours (CONTRACT 32)', () => {
  it('asks the preview with the times only once the shift is known and the check passes', () => {
    const asked = hoursForm();
    expect(askPreviewQuery(asked, { ok: true, shiftKnown: true })).toBe(
      'fromDate=2026-12-11&toDate=2026-12-11&part=hours&fromTime=09%3A30&toTime=11%3A30',
    );
    const alone = 'fromDate=2026-12-11&toDate=2026-12-11&part=hours';
    expect(askPreviewQuery(asked, { ok: true, shiftKnown: false })).toBe(alone);
    expect(askPreviewQuery(asked, { ok: false, shiftKnown: true })).toBe(alone);
    expect(askPreviewQuery(asked)).toBe(alone);
    // Other parts never send the times they keep for later.
    expect(askPreviewQuery({ ...asked, part: 'full' }, { ok: true, shiftKnown: true })).toBe(
      'fromDate=2026-12-11&toDate=2026-12-11&part=full',
    );
  });

  it('writes the hours main line with the moved late mark, the day end or the middle note', () => {
    expect(readyHours(hoursPreview({ lateMark: '11:30' })).lines).toEqual([
      { text: nb('2h of leave: 9:30 AM to 11:30 AM.'), tone: 'main' },
      { text: nb('Late after 11:30 AM that day.'), tone: 'note' },
    ]);
    const end = hoursPreview({ fromTime: '15:00', toTime: '18:30', minutes: 210, dayEnd: '15:00' });
    expect(readyHours(end, { fromTime: '15:00', toTime: '18:30' }).lines).toEqual([
      { text: nb('3h 30m of leave: 3:00 PM to 6:30 PM.'), tone: 'main' },
      { text: nb('The day ends at 3:00 PM.'), tone: 'note' },
    ]);
    const middle = hoursPreview({ fromTime: '14:00', toTime: '15:30', minutes: 90 });
    expect(readyHours(middle, { fromTime: '14:00', toTime: '15:30' }).lines).toEqual([
      { text: nb('1h 30m of leave: 2:00 PM to 3:30 PM.'), tone: 'main' },
      { text: "Stay checked in through it, and stop your timer while you're away.", tone: 'note' },
    ]);
  });

  it('says a checked-in person that time on leave will not count as worked', () => {
    const view = readyHours(hoursPreview({ lateMark: '11:30' }, { checkedInToday: true }), {
      fromDate: '2026-12-10',
      toDate: '2026-12-10',
    });
    expect(view.lines.at(-1)).toEqual({
      text: "You checked in today. Time on leave won't count as worked.",
      tone: 'warn',
    });
    expect(view.blocked).toBe(false);
  });

  it('names who to ask about an overlap with a leave entry, by approver', () => {
    const overlap = { kind: 'leave', firstDay: '2026-12-11' };
    const view = (approver) =>
      readyHours(hoursPreview({ lateMark: '11:30' }, { overlap }), {}, { approver }).lines.slice(
        -2,
      );
    expect(view('hr')).toEqual([
      { text: 'You already have leave on Fri, 11 Dec.', tone: 'bad' },
      { text: 'To change it, ask HR.', tone: 'muted' },
    ]);
    expect(view('admin')[1].text).toBe('To change it, ask an Admin.');
    expect(view('other-admin')[1].text).toBe('To change it, ask another Admin.');
  });

  it('blocks Send on a holiday with Hours: no working days (H15)', () => {
    const holiday = hoursPreview(
      { lateMark: '11:30' },
      { workingDays: 0, offDays: [{ date: '2026-12-25', why: 'holiday', name: 'Christmas' }] },
    );
    const view = readyHours(holiday, { fromDate: '2026-12-25', toDate: '2026-12-25' });
    expect(view).toEqual({
      lines: [
        { text: 'No working days in these dates.', tone: 'bad' },
        { text: "Fri, 25 Dec is a holiday (Christmas) and isn't counted.", tone: 'muted' },
      ],
      blocked: true,
      fieldErrors: null,
    });
  });

  it('shows no lines and blocks Send while From or To shows its error (H42)', () => {
    const error = readyHours(hoursPreview({ lateMark: '11:30' }), {}, { hoursOk: false });
    expect(error).toEqual({ lines: [], blocked: true, fieldErrors: null });
    // A preview VALIDATION_FAILED on a time goes under its field.
    const invalid = { fromTime: 'Pick a time on the hour or half hour.' };
    expect(
      selfPreviewLines({ status: 'error', preview: null, form: hoursForm(), invalid }),
    ).toEqual({ lines: [], blocked: true, fieldErrors: invalid });
  });

  it('sends the times for Hours only', () => {
    expect(askBody(hoursForm())).toEqual({
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
      leaveType: 'casual',
    });
    expect(askBody(hoursForm({ part: 'first_half' }))).toEqual({
      fromDate: '2026-12-11',
      toDate: '2026-12-11',
      part: 'first_half',
      leaveType: 'casual',
    });
  });
});
