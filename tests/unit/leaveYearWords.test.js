// The year in leave words (CONTRACT 30 Copy, the CONTRACT 29 rule; a review fix after O last):
// given the company's today, days wholly in another year gain that year once, at the end ("Fri, 1
// Jan 2027", "Mon, 4 – Fri, 8 Jan 2027", "Mon, 29 – Wed, 31 Dec 2025"); a range across a year end
// keeps both years; without a today nothing changes. The server's formatDayRange and the screens'
// dayRange write the same words, and every leave sentence built from them passes today on: the
// notices, both previews, Today's lines, HR's card and the person month's changes.
import { describe, expect, it } from 'vitest';
import { dayRange, leaveDaysLabel, previewLines } from '@/app/(app)/attendance/leaveForm';
import { leaveRequestsCard } from '@/app/(app)/attendance/leaveRequestsCard';
import { selfPreviewLines } from '@/app/(app)/today/leaveAskForm';
import { leaveAskLines } from '@/app/(app)/today/leaveAskOptions';
import { comingUpLines } from '@/app/(app)/today/todayDay';
import { approvedNotice, askNotice, declinedNotice } from '@/modules/attendance/leaveAskRules';
import {
  checkLeaveDays,
  leaveDaysIn,
  leaveDaysText,
  leaveSnapshot,
} from '@/modules/attendance/leaveRules';
import { changeView, leaveEntryChange } from '@/modules/attendance/personChanges';
import { formatDayRange } from '@/modules/attendance/wording';

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-21'; // Monday 21 December 2026
const texts = (view) => view.lines.map((line) => line.text);

describe('formatDayRange with the company today', () => {
  it('leaves days in the current year as they were', () => {
    expect(formatDayRange('2026-12-24', '2026-12-24', TODAY)).toBe('Thu, 24 Dec');
    expect(formatDayRange('2026-12-24', '2026-12-28', TODAY)).toBe('Thu, 24 – Mon, 28 Dec');
    expect(formatDayRange('2026-11-30', '2026-12-02', TODAY)).toBe('Mon, 30 Nov – Wed, 2 Dec');
  });

  it('gives a single day of next year its year', () => {
    expect(formatDayRange('2027-01-01', '2027-01-01', TODAY)).toBe('Fri, 1 Jan 2027');
    expect(formatDayRange('2027-01-01', undefined, TODAY)).toBe('Fri, 1 Jan 2027');
  });

  it('gives a range of next year its year once, at the end', () => {
    expect(formatDayRange('2027-01-04', '2027-01-08', TODAY)).toBe('Mon, 4 – Fri, 8 Jan 2027');
    expect(formatDayRange('2027-01-29', '2027-02-02', TODAY)).toBe('Fri, 29 Jan – Tue, 2 Feb 2027');
  });

  it('gives a past year its year', () => {
    expect(formatDayRange('2025-12-05', '2025-12-05', TODAY)).toBe('Fri, 5 Dec 2025');
    expect(formatDayRange('2025-12-29', '2025-12-31', TODAY)).toBe('Mon, 29 – Wed, 31 Dec 2025');
    expect(formatDayRange('2025-11-28', '2025-12-01', TODAY)).toBe('Fri, 28 Nov – Mon, 1 Dec 2025');
  });

  it('keeps both years across a year end, with or without today', () => {
    const both = 'Thu, 31 Dec 2026 – Fri, 1 Jan 2027';
    expect(formatDayRange('2026-12-31', '2027-01-01', TODAY)).toBe(both);
    expect(formatDayRange('2026-12-31', '2027-01-01')).toBe(both);
    expect(formatDayRange('2026-12-31', '2027-01-01', '2027-01-02')).toBe(both);
  });

  it('adds no year without a today, as before', () => {
    expect(formatDayRange('2027-01-01')).toBe('Fri, 1 Jan');
    expect(formatDayRange('2027-01-04', '2027-01-08')).toBe('Mon, 4 – Fri, 8 Jan');
    expect(formatDayRange('2025-12-29', '2025-12-31', null)).toBe('Mon, 29 – Wed, 31 Dec');
  });

  it("counts from today's year, whichever it is", () => {
    const newYear = '2027-01-02';
    expect(formatDayRange('2027-01-04', '2027-01-08', newYear)).toBe('Mon, 4 – Fri, 8 Jan');
    expect(formatDayRange('2026-12-28', '2026-12-28', newYear)).toBe('Mon, 28 Dec 2026');
  });
});

describe('the screens write the server’s words', () => {
  const RANGES = [
    ['2026-12-24', '2026-12-24'],
    ['2026-12-24', '2026-12-28'],
    ['2026-11-30', '2026-12-02'],
    ['2027-01-01', '2027-01-01'],
    ['2027-01-04', '2027-01-08'],
    ['2027-01-29', '2027-02-02'],
    ['2025-12-29', '2025-12-31'],
    ['2026-12-31', '2027-01-01'],
  ];

  it('dayRange is formatDayRange, with and without today', () => {
    for (const today of [TODAY, null]) {
      for (const [from, to] of RANGES) {
        expect(dayRange(from, to, today)).toBe(formatDayRange(from, to, today));
      }
    }
    expect(dayRange('2027-01-01', '', TODAY)).toBe('Fri, 1 Jan 2027');
    expect(dayRange('2027-01-01', null, TODAY)).toBe('Fri, 1 Jan 2027');
  });

  it('leaveDaysText and leaveDaysLabel agree, a half day included', () => {
    const half = { fromDate: '2027-01-01', toDate: '2027-01-01', part: 'first_half' };
    const week = { fromDate: '2027-01-04', toDate: '2027-01-08', part: 'full' };
    expect(leaveDaysText(half, TODAY)).toBe('Fri, 1 Jan 2027, first half');
    expect(leaveDaysLabel(half, TODAY)).toBe('Fri, 1 Jan 2027, first half');
    expect(leaveDaysText(week, TODAY)).toBe('Mon, 4 – Fri, 8 Jan 2027');
    expect(leaveDaysLabel(week, TODAY)).toBe('Mon, 4 – Fri, 8 Jan 2027');
    expect(leaveDaysText(half)).toBe('Fri, 1 Jan, first half');
    expect(leaveDaysLabel(half)).toBe('Fri, 1 Jan, first half');
  });
});

describe('every leave sentence passes the year on', () => {
  const NEW_YEAR = { fromDate: '2027-01-01', toDate: '2027-01-01', part: 'full' };
  const WEEK = { fromDate: '2027-01-04', toDate: '2027-01-08', part: 'full' };

  it('the three notices', () => {
    const user = { name: 'Simran Kaur' };
    expect(askNotice({ user, days: NEW_YEAR, today: TODAY }).title).toBe(
      'Simran Kaur asked for leave on Fri, 1 Jan 2027',
    );
    const entry = { ...WEEK, leaveType: 'casual', paid: true };
    expect(approvedNotice({ request: WEEK, entry, today: TODAY }).title).toBe(
      'Leave approved for Mon, 4 – Fri, 8 Jan 2027',
    );
    expect(declinedNotice({ request: NEW_YEAR, today: TODAY }).title).toBe(
      'Leave declined for Fri, 1 Jan 2027',
    );
    expect(
      askNotice({
        user,
        days: { ...NEW_YEAR, fromDate: '2026-12-24', toDate: '2026-12-24' },
        today: TODAY,
      }).title,
    ).toBe('Simran Kaur asked for leave on Thu, 24 Dec');
  });

  it("Mark leave's preview: the range, the days not counted, a check-in and an overlap", () => {
    const form = { userId: '12', fromDate: '2027-01-01', toDate: '2027-01-05', part: 'full' };
    const preview = {
      workingDays: 3,
      offDays: [
        { date: '2027-01-02', why: 'not_working' },
        { date: '2027-01-03', why: 'not_working' },
      ],
      checkIns: [],
      overlap: { fromDate: '2027-01-05', toDate: '2027-01-05', firstDay: '2027-01-05' },
    };
    const input = { status: 'ready', preview, form, personName: 'Priya Sharma' };
    expect(texts(previewLines({ ...input, today: TODAY }))).toEqual([
      '3 working days: Fri, 1 – Tue, 5 Jan 2027.',
      "Sat, 2 Jan 2027 isn't a working day and isn't counted.",
      "Sun, 3 Jan 2027 isn't a working day and isn't counted.",
      'Priya already has leave on Tue, 5 Jan 2027.',
    ]);
    const past = { ...form, fromDate: '2025-12-29', toDate: '2025-12-31' };
    const checkedIn = { workingDays: 3, offDays: [], checkIns: ['2025-12-30'], overlap: null };
    expect(texts(previewLines({ ...input, form: past, preview: checkedIn, today: TODAY }))).toEqual(
      [
        '3 working days: Mon, 29 – Wed, 31 Dec 2025.',
        'Priya checked in on Tue, 30 Dec 2025. The check-in stays.',
      ],
    );
    expect(texts(previewLines(input))[0]).toBe('3 working days: Fri, 1 – Tue, 5 Jan.');
  });

  it("the Ask for leave preview, as Mark leave's", () => {
    const form = {
      fromDate: '2027-01-01',
      toDate: '2027-01-04',
      part: 'full',
      leaveType: 'casual',
    };
    const preview = {
      workingDays: 2,
      offDays: [
        { date: '2027-01-02', why: 'not_working' },
        { date: '2027-01-03', why: 'not_working' },
      ],
      checkedInToday: false,
      overlap: { kind: 'request', firstDay: '2027-01-04' },
    };
    expect(texts(selfPreviewLines({ status: 'ready', preview, form, today: TODAY }))).toEqual([
      '2 working days: Fri, 1 – Mon, 4 Jan 2027.',
      "Sat, 2 Jan 2027 isn't a working day and isn't counted.",
      "Sun, 3 Jan 2027 isn't a working day and isn't counted.",
      'You already asked for leave on Mon, 4 Jan 2027.',
    ]);
    const leave = { ...preview, overlap: { kind: 'leave', firstDay: '2027-01-01' } };
    // CONTRACT 32 (H46): who can change it follows the overlap with a leave entry.
    expect(
      texts(selfPreviewLines({ status: 'ready', preview: leave, form, today: TODAY })).slice(-2),
    ).toEqual(['You already have leave on Fri, 1 Jan 2027.', 'To change it, ask HR.']);
  });

  it("Today's request lines and Leave coming up", () => {
    const decidedAt = new Date('2026-12-21T05:00:00Z');
    const requests = [
      { id: 1, status: 'waiting', ...NEW_YEAR, createdAt: decidedAt },
      { id: 2, status: 'approved', ...NEW_YEAR, decidedAt, entry: WEEK },
      { id: 3, status: 'declined', ...NEW_YEAR, decidedAt, reply: null },
    ];
    const lines = leaveAskLines(requests, { today: TODAY, tz: TZ, approver: 'hr' });
    expect(lines.map((line) => line.text)).toEqual([
      'Waiting for HR: Leave on Fri, 1 Jan 2027.',
      'Leave approved for Mon, 4 – Fri, 8 Jan 2027.',
      'Leave declined for Fri, 1 Jan 2027.',
    ]);
    expect(lines[0].cancelLabel).toBe('Cancel your leave request for Fri, 1 Jan 2027');
    const upcoming = { leave: { ...NEW_YEAR, partLabel: 'Full day' }, holiday: null };
    expect(comingUpLines({ upcoming, today: TODAY })).toEqual([
      'Leave coming up: Fri, 1 Jan 2027.',
    ]);
  });

  it("HR's Leave requests card: the waiting tile, a handled row and the card's today", () => {
    const user = { id: 11, name: 'Pooja Nair', initials: 'PN', role: 'employee', status: 'active' };
    const base = { user, leaveType: 'casual', reason: null, createdAt: new Date(), reply: null };
    const waiting = { id: 1, status: 'waiting', ...base, ...NEW_YEAR, decidedAt: null };
    const approved = {
      id: 2,
      status: 'approved',
      ...base,
      ...WEEK,
      decidedAt: new Date('2026-12-21T05:00:00Z'),
      decidedBy: { id: 3, name: 'Neha Gupta' },
      entry: { id: 30, fromDate: '2027-01-04', toDate: '2027-01-05', part: 'full' },
    };
    const card = leaveRequestsCard(
      { items: [waiting, approved], total: 2, waiting: 1 },
      { viewer: { id: 3, role: 'hr' }, tz: TZ, today: TODAY },
    );
    expect(card.pending[0].days).toBe('Fri, 1 Jan 2027');
    expect(card.handled[0].days).toBe('Mon, 4 – Tue, 5 Jan 2027');
    expect(card.today).toBe(TODAY);
  });

  it("the person month's leave changes", () => {
    const leave = { part: 'full', paid: true, leaveType: 'casual', note: null };
    const marked = leaveEntryChange(
      {
        id: 1,
        fromDate: '2025-12-29',
        toDate: '2025-12-31',
        ...leave,
        createdBy: 5,
        createdByName: 'Neha Kapoor',
        createdAt: new Date(),
      },
      { own: false, today: TODAY },
    );
    expect(marked.title).toBe('Neha Kapoor marked leave for Mon, 29 – Wed, 31 Dec 2025');
    const changed = changeView(
      {
        id: 9,
        actorId: 5,
        action: 'leave.update',
        entityType: 'leave',
        entityId: 1,
        before: { userId: 12, fromDate: '2026-12-28', toDate: '2026-12-28', ...leave },
        after: { userId: 12, fromDate: '2027-01-04', toDate: '2027-01-05', ...leave },
        reason: 'Moved',
        createdAt: new Date(),
      },
      {
        actors: new Map([[5, { id: 5, name: 'Neha Kapoor' }]]),
        rowDates: new Map(),
        tz: TZ,
        own: false,
        today: TODAY,
      },
    );
    expect(changed.title).toBe('Neha Kapoor changed leave for Mon, 4 – Tue, 5 Jan 2027');
  });
});

// Leave by hours in leaveRules.js (CONTRACT 32 H1, H33, H38, H41): the days check keeps throwing
// and passes the times on, the days text names the times, the audit keeps them, and leaveDaysIn
// counts an amount of whole days and minutes in place of 0.5 days.
describe('leaveRules with leave by hours (CONTRACT 32)', () => {
  const NB = '\u00a0';
  const HOURS = {
    fromDate: '2026-12-23',
    toDate: '2026-12-23',
    part: 'hours',
    fromTime: '09:30',
    toTime: '11:30',
  };
  const failureOf = (input) => {
    try {
      checkLeaveDays(input);
    } catch (error) {
      return { code: error.code, fields: error.fields, message: error.message };
    }
    return null;
  };

  it('checkLeaveDays: hours are for one day, on part (H1)', () => {
    const message = 'Hours are for one day. Pick the same first and last day.';
    expect(failureOf({ ...HOURS, toDate: '2026-12-24' })).toEqual({
      code: 'VALIDATION_FAILED',
      fields: { part: message },
      message,
    });
    const halves = 'Half days are for one day. Pick the same first and last day.';
    expect(failureOf({ ...HOURS, part: 'first_half', toDate: '2026-12-24' })).toMatchObject({
      fields: { part: halves },
    });
  });

  it('checkLeaveDays: the part message names hours', () => {
    const message = 'Pick full day, first half, second half or hours.';
    expect(failureOf({ ...HOURS, part: 'quarter' })).toEqual({
      code: 'VALIDATION_FAILED',
      fields: { part: message },
      message,
    });
  });

  it('checkLeaveDays returns the times for hours only, the last day filled', () => {
    expect(checkLeaveDays({ ...HOURS, toDate: null })).toEqual(HOURS);
    expect(checkLeaveDays({ ...HOURS, fromTime: '', toTime: undefined })).toEqual({
      ...HOURS,
      fromTime: null,
      toTime: null,
    });
    expect(checkLeaveDays({ ...HOURS, part: 'second_half' })).toEqual({
      ...HOURS,
      part: 'second_half',
      fromTime: null,
      toTime: null,
    });
    const week = { fromDate: '2026-12-28', toDate: '2027-01-01' };
    expect(checkLeaveDays(week)).toEqual({ ...week, part: 'full', fromTime: null, toTime: null });
  });

  it('leaveDaysText names the times, this year and another (H38), plain for the audit (H41)', () => {
    expect(leaveDaysText(HOURS, TODAY)).toBe(`Wed, 23 Dec, 9:30${NB}AM to 11:30${NB}AM`);
    const newYear = { ...HOURS, fromDate: '2027-01-01', toDate: '2027-01-01' };
    expect(leaveDaysText(newYear, TODAY)).toBe(`Fri, 1 Jan 2027, 9:30${NB}AM to 11:30${NB}AM`);
    expect(leaveDaysText(HOURS, TODAY, { plain: true })).toBe('Wed, 23 Dec, 9:30 AM to 11:30 AM');
    expect(leaveDaysText(newYear, TODAY, { plain: true })).toBe(
      'Fri, 1 Jan 2027, 9:30 AM to 11:30 AM',
    );
    const stored = { ...HOURS, fromTime: '14:00:00', toTime: '16:00:00' };
    expect(leaveDaysText(stored)).toBe(`Wed, 23 Dec, 2:00${NB}PM to 4:00${NB}PM`);
    // Halves and full days are unchanged, plain or not.
    const half = { ...HOURS, part: 'first_half', fromTime: null, toTime: null };
    expect(leaveDaysText(half, TODAY, { plain: true })).toBe('Wed, 23 Dec, first half');
    const days = { fromDate: '2026-12-28', toDate: '2026-12-29', part: 'full' };
    expect(leaveDaysText(days, TODAY)).toBe('Mon, 28 – Tue, 29 Dec');
  });

  it('leaveSnapshot keeps the times, null unless hours', () => {
    const entry = { userId: 12, paid: true, leaveType: 'casual', note: 'Bank', id: 3 };
    expect(leaveSnapshot({ ...entry, ...HOURS })).toEqual({
      userId: 12,
      ...HOURS,
      paid: true,
      leaveType: 'casual',
      note: 'Bank',
    });
    const half = { ...entry, ...HOURS, part: 'first_half', paid: false, note: undefined };
    expect(leaveSnapshot(half)).toEqual({
      userId: 12,
      ...HOURS,
      part: 'first_half',
      fromTime: null,
      toTime: null,
      paid: false,
      leaveType: 'casual',
      note: null,
    });
  });

  describe('leaveDaysIn counts an amount (H33)', () => {
    const settings = {
      timezone: TZ,
      workingDays: [1, 2, 3, 4, 5],
      officeStart: '09:30',
      officeEnd: '18:30',
      lateAfter: '09:30',
    };
    const person = { id: 12, tracksAttendance: true, joinedOn: '2024-01-01', leftOn: null };
    const holidays = new Map([['2026-12-25', { id: 1, name: 'Christmas' }]]);
    const daysIn = (entry, range = {}) =>
      leaveDaysIn({ entry, person, settings, holidays, ...range });

    it('a full entry over a holiday and a weekend: its working days, each a day', () => {
      const entry = { id: 1, fromDate: '2026-12-24', toDate: '2026-12-28', part: 'full' };
      expect(daysIn(entry)).toEqual({
        dates: ['2026-12-24', '2026-12-28'],
        amount: { days: 2, minutes: 0 },
      });
      expect(daysIn(entry, { from: '2026-12-26' })).toEqual({
        dates: ['2026-12-28'],
        amount: { days: 1, minutes: 0 },
      });
    });

    it('a half and hours: their minutes, never part of a day', () => {
      const half = { id: 2, fromDate: '2026-12-23', toDate: '2026-12-23', part: 'second_half' };
      expect(daysIn(half)).toEqual({ dates: ['2026-12-23'], amount: { days: 0, minutes: 270 } });
      expect(daysIn({ id: 3, ...HOURS })).toEqual({
        dates: ['2026-12-23'],
        amount: { days: 0, minutes: 120 },
      });
      // Clipped to a shift that changed later (H11).
      const own = { ...person, shiftStart: '10:00', shiftEnd: '19:00' };
      expect(leaveDaysIn({ entry: HOURS, person: own, settings, holidays }).amount).toEqual({
        days: 0,
        minutes: 90,
      });
    });

    it('nothing on a holiday, and no days key', () => {
      const onHoliday = { ...HOURS, fromDate: '2026-12-25', toDate: '2026-12-25' };
      const counted = daysIn(onHoliday);
      expect(counted).toEqual({ dates: [], amount: { days: 0, minutes: 0 } });
      expect(Object.keys(daysIn({ id: 1, ...HOURS })).sort()).toEqual(['amount', 'dates']);
    });
  });
});
