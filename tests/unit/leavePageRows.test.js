// My leave's rows (CONTRACT 33, Q4 to Q11, Q17, Q18): an approved request and its entry make one
// row; an entry alone is Marked, an approved request without its entry Removed; two requests on
// one entry give the earliest with the Also days and a "part of" row, and `?entry=` picks the
// first; an approved row is placed by its entry's days (moved into 2027, it is in 2027 only); a
// waiting row is always in the current year and never in a past one; the mock's groups, order and
// counts (Marked under Approved); yearWindow; Sick today is a sick row; never HR's note.
import { describe, expect, it } from 'vitest';
import {
  countRows,
  filterRows,
  mergeLeave,
  orderRows,
  placeRows,
  rowYear,
  targetOf,
  yearWindow,
} from '@/modules/attendance/leavePageRows';
import {
  ENTRIES,
  REQUESTS,
  TODAY,
  at,
  entryRow,
  repoRows,
  requestRow,
} from '../helpers/myLeave.js';

const byKey = (rows) => new Map(rows.map((row) => [row.key, row]));
const keys = (rows) => rows.map((row) => row.key);
const year2026 = (rows) => placeRows(rows, { year: 2026, currentYear: 2026, today: TODAY });

describe('mergeLeave (Q4 to Q7)', () => {
  const rows = mergeLeave(repoRows());
  const row = byKey(rows);

  it('makes one row per request plus one per entry no request points at', () => {
    expect(rows).toHaveLength(REQUESTS.length + 2); // e17 and e9 are marked
    expect(row.has('e10')).toBe(false); // r22's entry is r22's row
    expect(row.has('e17')).toBe(true);
  });

  it('an approved request and its entry make one row with the entry’s days, type and pay [Q4, Q6]', () => {
    expect(row.get('r22')).toMatchObject({
      status: 'approved',
      requestId: 22,
      entryId: 10,
      days: { fromDate: '2026-10-12', toDate: '2026-10-14', part: 'full' },
      entry: { leaveType: 'casual', paid: true },
      difference: 'same',
      typeChanged: false,
      decidedBy: { first: 'Neha', name: 'Neha Gupta' },
      reason: "A trip home for my sister's engagement.",
      canCancel: false,
    });
  });

  it('an approved row takes the entry’s days and says how they differ [Q7]', () => {
    expect(row.get('r38')).toMatchObject({
      days: { fromDate: '2026-12-31', part: 'first_half' },
      asked: { days: { fromDate: '2026-12-31', part: 'full' }, leaveType: 'casual' },
      entry: { leaveType: 'casual', paid: false },
      difference: 'days',
    });
    const typed = mergeLeave({
      requests: [requestRow({ ...REQUESTS[0], status: 'approved', entryId: 17, by: 'neha' })],
      entries: [
        entryRow({
          ...ENTRIES[2],
          fromDate: '2026-12-24',
          toDate: '2026-12-24',
          leaveType: 'other',
        }),
      ],
    });
    expect(typed[0]).toMatchObject({ key: 'r41', difference: 'hours', typeChanged: true });
  });

  it('entry alone is Marked, approved without its entry is Removed [Q5]', () => {
    expect(row.get('e17')).toMatchObject({
      status: 'marked',
      requestId: null,
      asked: null,
      reason: null,
      createdAt: null,
      entry: { leaveType: 'casual', paid: true },
      days: { part: 'hours', fromTime: '09:30', toTime: '11:30' },
      marked: { first: 'Neha', at: at('2026-12-15', '16:10') },
    });
    expect(row.get('r29')).toMatchObject({
      status: 'removed',
      entry: null,
      entryId: null,
      decidedBy: { first: 'Neha' },
      decidedAt: at('2026-11-03', '14:15'),
    });
  });

  it('waiting, declined with the reply, cancelled by the person; Cancel only while waiting [Q5, Q16]', () => {
    expect(row.get('r41')).toMatchObject({
      status: 'waiting',
      canCancel: true,
      decidedBy: null,
      decidedAt: null,
      days: { part: 'hours', fromTime: '14:00', toTime: '16:00' },
    });
    expect(row.get('r39')).toMatchObject({
      status: 'declined',
      reply: expect.stringMatching(/^The app goes to the store/),
      decidedBy: { first: 'Neha', name: 'Neha Gupta' },
      canCancel: false,
    });
    expect(row.get('r31')).toMatchObject({ status: 'cancelled', decidedBy: { first: 'Harsh' } });
    expect(rows.filter((item) => item.canCancel).map((item) => item.key)).toEqual(['r41']);
  });

  it('a Sick today request is an ordinary sick row [Q18]', () => {
    expect(row.get('r35')).toMatchObject({
      status: 'approved',
      asked: { leaveType: 'sick' },
      entry: { leaveType: 'sick', paid: true },
    });
  });

  it('never carries HR’s note [Q47]', () => {
    const noted = repoRows();
    noted.entries = noted.entries.map((entry) => ({ ...entry, note: 'Payroll: unpaid' }));
    expect(JSON.stringify(mergeLeave(noted))).not.toContain('Payroll');
  });
});

describe('one entry answering two requests (Q4, Q17)', () => {
  const entry = { ...ENTRIES[0], id: 50, fromDate: '2026-08-13', toDate: '2026-08-14' };
  const ask = (id, date, sent) => ({
    ...REQUESTS[7],
    id,
    fromDate: date,
    toDate: date,
    entryId: 50,
    by: 'neha',
    sent,
  });
  const requests = [
    ask(19, '2026-08-14', at('2026-07-28', '09:05')),
    ask(18, '2026-08-13', at('2026-07-27', '11:15')),
  ];
  const rows = mergeLeave({
    requests: requests.map((request) => requestRow(request, [entry])),
    entries: [entryRow(entry)],
  });

  it('the earliest sent is the entry’s row with the Also days; the other is a part of row', () => {
    const [first, part] = orderRows(year2026(rows));
    expect(first).toMatchObject({
      key: 'r18',
      entryId: 50,
      days: { fromDate: '2026-08-13', toDate: '2026-08-14' },
      alsoFor: [{ fromDate: '2026-08-14', toDate: '2026-08-14', part: 'full' }],
      partOf: null,
    });
    expect(part).toMatchObject({
      key: 'r19',
      status: 'approved',
      entry: null,
      entryId: 50,
      days: { fromDate: '2026-08-14' },
      partOf: { fromDate: '2026-08-13', toDate: '2026-08-14' },
      alsoFor: [],
    });
    expect(rows).toHaveLength(2); // no Marked row for the shared entry
  });

  it('?entry= picks the entry’s row, ?request= the request’s own', () => {
    expect(targetOf(rows, { entryId: 50 }).key).toBe('r18');
    expect(targetOf(rows, { requestId: 19 }).key).toBe('r19');
    expect(targetOf(rows, { requestId: 999 })).toBeNull();
    expect(targetOf(rows, {})).toBeNull();
  });

  it('counts both rows under Approved', () => {
    expect(countRows(rows)).toMatchObject({ all: 2, approved: 2 });
  });
});

describe('placeRows and yearWindow (Q8, Q9)', () => {
  it('yearWindow: the current year has no end, a past year ends on 31 Dec', () => {
    expect(yearWindow(2026, 2026)).toEqual({ from: '2026-01-01', to: null });
    expect(yearWindow(2025, 2026)).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('an approved request whose entry moved from 31 Dec 2026 to 4 Jan 2027 is in 2027 only [Q8]', () => {
    const entry = { ...ENTRIES[3], id: 60, fromDate: '2027-01-04', toDate: '2027-01-04' };
    const request = {
      ...REQUESTS[1],
      id: 61,
      fromDate: '2026-12-31',
      toDate: '2026-12-31',
      entryId: 60,
    };
    const rows = mergeLeave({ requests: [requestRow(request, [entry])], entries: [] });
    const options = { currentYear: 2027, today: '2027-01-02' };
    expect(keys(placeRows(rows, { ...options, year: 2026 }))).toEqual([]);
    expect(keys(placeRows(rows, { ...options, year: 2027 }))).toEqual(['r61']);
    expect(rowYear(rows[0], 2027)).toBe(2027);
  });

  it('a waiting request for 31 Dec 2026 is in 2027’s current view and never in 2026’s past view [Q9]', () => {
    const waiting = { ...REQUESTS[0], id: 62, fromDate: '2026-12-31', toDate: '2026-12-31' };
    const rows = mergeLeave({ requests: [requestRow(waiting)], entries: [] });
    const options = { currentYear: 2027, today: '2027-01-02' };
    expect(keys(placeRows(rows, { ...options, year: 2027 }))).toEqual(['r62']);
    expect(keys(placeRows(rows, { ...options, year: 2026 }))).toEqual([]);
    expect(rowYear(rows[0], 2027)).toBe(2027);
  });

  it('a past year keeps the rows of 1 Jan to 31 Dec; the current year every later one too', () => {
    const rows = mergeLeave(repoRows());
    const past = placeRows(rows, { year: 2025, currentYear: 2026, today: TODAY });
    expect(keys(orderRows(past))).toEqual(['r14', 'e9', 'r11', 'r8', 'r6', 'r3']);
    expect(rowYear(byKey(rows).get('r11'), 2026)).toBe(2025);
    expect(rowYear(byKey(rows).get('r36'), 2026)).toBe(2026); // 2027's days show in 2026
  });
});

describe('the mock’s groups, order and counts (Q10, Q11)', () => {
  const placed = year2026(mergeLeave(repoRows()));

  it('Waiting, then Coming up, then Earlier, each in its order [Q10]', () => {
    const ordered = orderRows(placed);
    expect(ordered.map((row) => `${row.group}:${row.key}`)).toEqual([
      'waiting:r41',
      'coming:r38',
      'coming:r36',
      'earlier:r39', // declined for 1 Jan 2027: Earlier, so dates never jump
      'earlier:e17',
      'earlier:r35',
      'earlier:r31',
      'earlier:r29',
      'earlier:r22',
    ]);
  });

  it('waiting rows go soonest first day, then oldest sent', () => {
    const second = { ...REQUESTS[0], id: 70, sent: at('2026-12-23', '09:00') };
    const third = { ...REQUESTS[0], id: 71, fromDate: '2026-12-28', toDate: '2026-12-28' };
    const rows = year2026(
      mergeLeave({ requests: [third, second, REQUESTS[0]].map((r) => requestRow(r)), entries: [] }),
    );
    expect(keys(orderRows(rows))).toEqual(['r41', 'r70', 'r71']);
  });

  it('counts the window’s rows, Marked under Approved [Q11]', () => {
    expect(countRows(placed)).toEqual({
      all: 9,
      waiting: 1,
      approved: 5,
      declined: 1,
      cancelled: 1,
      removed: 1,
    });
  });

  it('one filter keeps its rows in the same order (approved keeps Marked)', () => {
    expect(keys(orderRows(filterRows(placed, 'approved')))).toEqual([
      'r38',
      'r36',
      'e17',
      'r35',
      'r22',
    ]);
    expect(keys(filterRows(placed, 'removed'))).toEqual(['r29']);
    expect(filterRows(placed, 'all')).toHaveLength(9);
  });
});
