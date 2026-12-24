// My leave's numbers (CONTRACT 33, Q14, Q15): the mock's Harsh set gives Taken "4 days, 2h",
// Coming up "2 days, 4h 30m", Waiting "2h" and next Thu, 31 Dec (9:30 to 6:30, a half day is
// 4h 30m); 2025 gives "11 days, 3h"; a full leave day he checked in on doesn't count; holidays and
// days off don't count; a request 400 days ahead works (no 400-day calendar); a shared entry
// counts once; each row's amount, none on "part of" rows; never a decimal.
import { describe, expect, it } from 'vitest';
import { formatAmount } from '@/modules/attendance/leaveHours';
import { leaveNumbers } from '@/modules/attendance/leaveNumbers';
import { mergeLeave, placeRows } from '@/modules/attendance/leavePageRows';
import {
  ENTRIES,
  REQUESTS,
  SETTINGS,
  TODAY,
  at,
  entryRow,
  repoRows,
  requestRow,
} from '../helpers/myLeave.js';

const PERSON = {
  id: 7,
  role: 'employee',
  tracksAttendance: true,
  joinedOn: null,
  leftOn: null,
  shiftStart: null,
  shiftEnd: null,
};

/** The numbers and amounts of a set in a year, as getLeavePage reads them. */
function numbersOf({
  rows = mergeLeave(repoRows()),
  year = 2026,
  holidays = new Map(),
  checkedIn = new Set(),
  today = TODAY,
  currentYear = 2026,
} = {}) {
  const placed = placeRows(rows, { year, currentYear, today });
  const found = leaveNumbers({
    rows: placed,
    person: PERSON,
    settings: SETTINGS,
    holidays,
    checkedIn,
    today,
    year,
    currentYear,
  });
  return { ...found, placed };
}

const words = (numbers) => ({
  taken: formatAmount(numbers.taken),
  comingUp: numbers.comingUp && formatAmount(numbers.comingUp),
  waiting: numbers.waiting && formatAmount(numbers.waiting),
  next: numbers.next,
  waitingCount: numbers.waitingCount,
});

describe('the three numbers (Q14)', () => {
  it('the mock’s Harsh set: 4 days, 2h; 2 days, 4h 30m; 2h; next Thu, 31 Dec', () => {
    expect(words(numbersOf().numbers)).toEqual({
      taken: '4 days, 2h',
      comingUp: '2 days, 4h 30m',
      waiting: '2h',
      next: '2026-12-31',
      waitingCount: 1,
    });
  });

  it('a past year shows one number: 2025 is 11 days, 3h', () => {
    expect(numbersOf({ year: 2025 }).numbers).toEqual({
      taken: { days: 11, minutes: 180 },
      comingUp: null,
      waiting: null,
      next: null,
      waitingCount: 0,
    });
  });

  it('a full leave day he checked in on counts as present, not taken (H33)', () => {
    const checkedIn = new Set(['2026-10-13', '2026-12-16']); // a full day, and the hours day
    expect(words(numbersOf({ checkedIn }).numbers).taken).toBe('3 days, 2h');
  });

  it('holidays and days off are not leave', () => {
    const holidays = new Map([['2026-10-13', { id: 1, name: 'Dussehra' }]]);
    expect(words(numbersOf({ holidays }).numbers).taken).toBe('3 days, 2h');
    const weekend = mergeLeave({
      requests: [],
      entries: [entryRow({ ...ENTRIES[0], id: 80, fromDate: '2026-12-25', toDate: '2026-12-28' })],
    });
    // Fri 25 Dec and Mon 28 Dec (Sat and Sun off); the next counted day is Fri.
    expect(words(numbersOf({ rows: weekend }).numbers)).toMatchObject({
      comingUp: '2 days',
      next: '2026-12-25',
    });
  });

  it('counts Coming up from tomorrow to the last day, next year too, with no year end', () => {
    const ongoing = mergeLeave({
      requests: [],
      entries: [entryRow({ ...ENTRIES[0], id: 81, fromDate: '2026-12-22', toDate: '2026-12-24' })],
    });
    const { numbers } = numbersOf({ rows: ongoing });
    expect(words(numbers)).toMatchObject({
      taken: '2 days',
      comingUp: '1 day',
      next: '2026-12-24',
    });
    expect(words(numbersOf({ rows: [] }).numbers)).toEqual({
      taken: '0',
      comingUp: '0',
      waiting: '0',
      next: null,
      waitingCount: 0,
    });
  });

  it('a request 400 days ahead works (no 400-day calendar)', () => {
    const far = {
      ...REQUESTS[0],
      id: 90,
      fromDate: '2027-12-01',
      toDate: '2028-01-27',
      part: 'full',
      fromTime: null,
      toTime: null,
    };
    const rows = mergeLeave({ requests: [requestRow(far)], entries: [] });
    const { numbers, amounts } = numbersOf({ rows });
    expect(formatAmount(numbers.waiting)).toBe('42 days');
    expect(amounts.get('r90')).toEqual({ days: 42, minutes: 0 });
  });

  it('a shared entry counts once', () => {
    const entry = { ...ENTRIES[0], id: 82, fromDate: '2026-12-28', toDate: '2026-12-29' };
    const ask = (id, date, sent) => ({
      ...REQUESTS[7],
      id,
      fromDate: date,
      toDate: date,
      entryId: 82,
      sent,
    });
    const requests = [
      ask(83, '2026-12-28', at('2026-12-20', '10:00')),
      ask(84, '2026-12-29', at('2026-12-21', '10:00')),
    ];
    const rows = mergeLeave({
      requests: requests.map((request) => requestRow(request, [entry])),
      entries: [entryRow(entry)],
    });
    const { numbers, amounts } = numbersOf({ rows });
    expect(formatAmount(numbers.comingUp)).toBe('2 days');
    expect(amounts.get('r83')).toEqual({ days: 2, minutes: 0 });
    expect(amounts.get('r84')).toBeNull();
  });
});

describe('each row’s amount (Q15)', () => {
  it('entry rows the entry’s whole leave, the rest the request’s own; never a decimal', () => {
    const { amounts, placed } = numbersOf();
    const shown = Object.fromEntries(
      placed.map((row) => [row.key, formatAmount(amounts.get(row.key))]),
    );
    expect(shown).toEqual({
      r41: '2h',
      r38: '4h 30m', // the entry's first half, not the asked day
      r36: '2 days',
      r39: '1 day',
      r35: '1 day',
      r31: '1 day',
      r29: '1 day',
      r22: '3 days',
      e17: '2h',
    });
    expect(Object.values(shown).join(' ')).not.toMatch(/\d\.\d/);
  });

  it('a checked-in day still shows in the row’s own amount (the whole entry)', () => {
    const { amounts } = numbersOf({ checkedIn: new Set(['2026-10-13']) });
    expect(amounts.get('r22')).toEqual({ days: 3, minutes: 0 });
  });
});
