// My leave on the server (CONTRACT 33, Q1 to Q20): the mock's Harsh set on Wed, 23 Dec 2026 gives
// its rows, groups, order, counts, amounts and numbers; HR's note never reaches the answer; the
// filter, a bad year and Waiting in a past year; a deep link picks its row's year and shows All;
// another person's ?request= is ignored; the first year comes from a marked entry before the
// account was made; the approver and approverIds per role; a checked-in day and a holiday don't
// count; the Ask dialog's first day and split; who has the page (hasLeavePage); and deploy before
// migrate: with 022 (and so 023 and 024) rolled down the page shows the marked leave only.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { formatAmount, storedPart } from '@/modules/attendance/leaveHours';
import { resetMigration022WarningForTests } from '@/modules/attendance/migration022';
import { resetMigration023WarningForTests } from '@/modules/attendance/migration023';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import { ENTRIES, NOW, REQUESTS, TODAY } from '../helpers/myLeave.js';

const NOTE = 'Payroll: keep this private';
const SPLIT = '14:00';

let neha;
let anjali;
let harsh;
let priya;
let ids;

const pageOf = (user, input = {}) => attendance.getLeavePage({ user, ...input });
const keys = (page) => page.rows.map((row) => row.key);
const words = (numbers) =>
  Object.fromEntries(
    Object.entries(numbers).map(([key, value]) => [
      key,
      value && typeof value === 'object' ? formatAmount(value) : value,
    ]),
  );

const stored = (row) => storedPart({ ...row, split: SPLIT });

async function insertHarshLeave() {
  await db('leaveEntries').insert(
    ENTRIES.map((entry) => ({
      id: entry.id,
      userId: harsh.id,
      fromDate: entry.fromDate,
      toDate: entry.toDate,
      ...stored(entry),
      leaveType: entry.leaveType,
      paid: entry.paid,
      note: NOTE,
      createdBy: ids[entry.by],
      createdAt: entry.at,
    })),
  );
  await db('leaveRequests').insert(
    REQUESTS.map((request) => ({
      id: request.id,
      userId: harsh.id,
      fromDate: request.fromDate,
      toDate: request.toDate,
      ...stored(request),
      leaveType: request.leaveType,
      reason: request.reason,
      status: request.status,
      decidedBy: request.by ? ids[request.by] : null,
      decidedAt: request.decided ?? null,
      reply: request.reply ?? null,
      leaveEntryId: request.entryId ?? null,
      createdAt: request.sent,
    })),
  );
}

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    timezone: 'Asia/Kolkata',
    working_days: [1, 2, 3, 4, 5],
    office_start: '09:30',
    office_end: '18:30',
    late_after: '09:30',
  });
  await db('users').update({ status: 'deactivated' });
  neha = await createUser({ name: 'Neha Gupta', role: 'hr' });
  anjali = await createUser({ name: 'Anjali Bose', role: 'admin' });
  // His account is from March 2026; HR marked his 2025 leave from the old sheet.
  harsh = await createUser({ name: 'Harsh Vardhan', createdAt: new Date('2026-03-02T05:00:00Z') });
  priya = await createUser({ name: 'Priya Nair' });
  ids = { neha: neha.id, anjali: anjali.id, harsh: harsh.id };
});

beforeEach(async () => {
  setNowForTests(NOW);
  attendance.clearCompanyDayCache();
  for (const table of ['leaveRequests', 'leaveEntries', 'holidays', 'attendance']) {
    await db(table).delete();
  }
  await insertHarshLeave();
});

afterAll(() => setNowForTests(null));

describe('the mock’s Harsh set (Q3 to Q15)', () => {
  it('this year: the rows in their groups and order, the counts and the three numbers', async () => {
    const page = await pageOf(harsh);
    expect(page).toMatchObject({
      year: 2026,
      firstYear: 2025,
      currentYear: 2026,
      today: TODAY,
      tz: 'Asia/Kolkata',
      approver: 'hr',
      approverIds: [neha.id],
      status: 'all',
      target: null,
      ask: { nextDay: '2026-12-24', split: '2:00' },
      counts: { all: 9, waiting: 1, approved: 5, declined: 1, cancelled: 1, removed: 1 },
    });
    expect(page.rows.map((row) => `${row.group}:${row.key}`)).toEqual([
      'waiting:r41',
      'coming:r38',
      'coming:r36',
      'earlier:r39',
      'earlier:e17',
      'earlier:r35',
      'earlier:r31',
      'earlier:r29',
      'earlier:r22',
    ]);
    expect(words(page.numbers)).toEqual({
      taken: '4 days, 2h',
      comingUp: '2 days, 4h 30m',
      waiting: '2h',
      next: '2026-12-31',
      waitingCount: 1,
    });
  });

  it('each row as the card shows it: days, type, pay, steps and amount', async () => {
    const byKey = new Map((await pageOf(harsh)).rows.map((row) => [row.key, row]));
    expect(byKey.get('r41')).toMatchObject({
      status: 'waiting',
      canCancel: true,
      days: { fromDate: '2026-12-24', part: 'hours', fromTime: '14:00', toTime: '16:00' },
      createdAt: new Date('2026-12-22T12:50:00Z'),
      amount: { days: 0, minutes: 120 },
    });
    expect(byKey.get('r38')).toMatchObject({
      status: 'approved',
      days: { fromDate: '2026-12-31', part: 'first_half' },
      asked: { days: { part: 'full' }, leaveType: 'casual' },
      entry: { leaveType: 'casual', paid: false },
      difference: 'days',
      decidedBy: { first: 'Neha' },
      amount: { days: 0, minutes: 270 },
    });
    expect(byKey.get('r36')).toMatchObject({ decidedBy: { first: 'Anjali' }, amount: { days: 2 } });
    expect(byKey.get('r39')).toMatchObject({
      status: 'declined',
      reply:
        'The app goes to the store that day and we need you on call. Could you take the Monday after?',
    });
    expect(byKey.get('e17')).toMatchObject({
      status: 'marked',
      days: { part: 'hours', fromTime: '09:30', toTime: '11:30' },
      marked: { first: 'Neha' },
      amount: { days: 0, minutes: 120 },
    });
    expect(byKey.get('r29')).toMatchObject({ status: 'removed', entry: null });
    expect(byKey.get('r31')).toMatchObject({ status: 'cancelled', canCancel: false });
  });

  it('never holds HR’s note (Q47)', async () => {
    const pages = [await pageOf(harsh), await pageOf(harsh, { year: '2025' })];
    pages.push(await pageOf(harsh, { entry: '17' }));
    expect(JSON.stringify(pages)).not.toContain('Payroll');
  });

  it('a past year: its rows, one number, no Ask (Q9, Q14)', async () => {
    const page = await pageOf(harsh, { year: '2025' });
    expect(page).toMatchObject({ year: 2025, ask: null, status: 'all' });
    expect(keys(page)).toEqual(['r14', 'e9', 'r11', 'r8', 'r6', 'r3']);
    expect(page.rows.every((row) => row.group === 'earlier')).toBe(true);
    expect(formatAmount(page.numbers.taken)).toBe('11 days, 3h');
    expect(page.numbers).toMatchObject({ comingUp: null, waiting: null, next: null });
  });
});

describe('the address (Q11, Q13, Q17)', () => {
  it('a filter keeps its rows and every count; Waiting in a past year is All', async () => {
    const waiting = await pageOf(harsh, { status: 'waiting' });
    expect(keys(waiting)).toEqual(['r41']);
    expect(waiting.counts.all).toBe(9);
    expect(keys(await pageOf(harsh, { status: 'approved' }))).toEqual([
      'r38',
      'r36',
      'e17',
      'r35',
      'r22',
    ]);
    expect((await pageOf(harsh, { year: '2025', status: 'waiting' })).status).toBe('all');
    expect((await pageOf(harsh, { status: 'nope' })).status).toBe('all');
  });

  it('a year outside first year to this year, or not a year, is this year', async () => {
    for (const year of ['2024', '2027', 'abc', '20255', '']) {
      expect((await pageOf(harsh, { year })).year).toBe(2026);
    }
  });

  it('a deep link opens its row’s year with All; ?entry= picks the entry’s row', async () => {
    const old = await pageOf(harsh, { request: '11', status: 'waiting' });
    expect(old).toMatchObject({ year: 2025, status: 'all', target: 'r11' });
    expect(keys(old)).toContain('r11');
    expect(await pageOf(harsh, { entry: '17' })).toMatchObject({ year: 2026, target: 'e17' });
    expect(await pageOf(harsh, { entry: '19' })).toMatchObject({ year: 2026, target: 'r36' });
    expect((await pageOf(harsh, { request: '36', year: '2025' })).target).toBeNull();
  });

  it('another person’s request or entry is ignored', async () => {
    const [entryId] = await db('leaveEntries').insert({
      userId: priya.id,
      fromDate: '2026-12-28',
      toDate: '2026-12-28',
      part: 'full',
      leaveType: 'casual',
      paid: true,
    });
    const [requestId] = await db('leaveRequests').insert({
      userId: priya.id,
      fromDate: '2026-12-28',
      toDate: '2026-12-28',
      part: 'full',
      leaveType: 'casual',
      status: 'approved',
      leaveEntryId: entryId,
    });
    for (const link of [{ request: String(requestId) }, { entry: String(entryId) }]) {
      const page = await pageOf(harsh, link);
      expect(page).toMatchObject({ year: 2026, target: null });
      expect(page.counts.all).toBe(9);
    }
    expect(await pageOf(harsh, { request: '-4' })).toMatchObject({ target: null });
  });
});

describe('the numbers count real leave (H33, Q14)', () => {
  it('a checked-in full day and a holiday are not taken', async () => {
    await db('attendance').insert({
      userId: harsh.id,
      workDate: '2026-10-13',
      checkInAt: new Date('2026-10-13T04:00:00Z'),
      location: 'office',
      officeVerified: true,
      lateMinutes: 0,
      isWorkingDay: true,
      checkoutStatus: 'open',
      source: 'self',
    });
    expect(formatAmount((await pageOf(harsh)).numbers.taken)).toBe('3 days, 2h');
    await db('holidays').insert({ holidayDate: '2026-10-12', name: 'Dussehra' });
    expect(formatAmount((await pageOf(harsh)).numbers.taken)).toBe('2 days, 2h');
  });

  it('the Ask dialog skips a holiday tomorrow', async () => {
    await db('holidays').insert({ holidayDate: '2026-12-24', name: 'Christmas Eve' });
    expect((await pageOf(harsh)).ask).toEqual({ nextDay: '2026-12-25', split: '2:00' });
  });
});

describe('who has the page (Q1, Q2)', () => {
  it('approver and approverIds by role; an Admin without another Admin has no Ask', async () => {
    expect(await pageOf(neha)).toMatchObject({ approver: 'admin', approverIds: [anjali.id] });
    expect(await pageOf(anjali)).toMatchObject({ approver: null, approverIds: [], ask: null });
    const page = await pageOf(priya);
    expect(page).toMatchObject({ approver: 'hr', approverIds: [neha.id], counts: { all: 0 } });
  });

  it('hasLeavePage: people who can ask; an Admin only with another Admin', async () => {
    expect(await attendance.hasLeavePage(harsh)).toBe(true);
    expect(await attendance.hasLeavePage(neha)).toBe(true);
    expect(await attendance.hasLeavePage(anjali)).toBe(false);
    const ravi = await createUser({ name: 'Ravi Menon', role: 'admin' });
    expect(await attendance.hasLeavePage(anjali)).toBe(true);
    await db('users').where({ id: ravi.id }).update({ status: 'deactivated' });
    const pm = await createUser({ name: 'Kunal Shah', role: 'pm' });
    expect(await attendance.hasLeavePage(pm)).toBe(false);
    expect(await pageOf(pm)).toBeNull();
    const untracked = { ...harsh, tracksAttendance: false };
    expect(await attendance.hasLeavePage(untracked)).toBe(false);
    expect(await pageOf(untracked)).toBeNull();
  });
});

describe('deploy before migrate (022 and 023 rolled down)', () => {
  afterAll(async () => {
    await db.migrate.latest();
  });

  it('shows the marked leave without times, no requests, and still has the page', async () => {
    resetMigration022WarningForTests();
    resetMigration023WarningForTests();
    await rollBackTo(db, '022_leave_requests.js');
    const page = await pageOf(harsh);
    expect(page).toMatchObject({ year: 2026, firstYear: 2025, approver: 'hr' });
    expect(keys(page)).toEqual(['e20', 'e19', 'e17', 'e16', 'e10']);
    expect(page.rows.find((row) => row.key === 'e17').days.part).toBe('first_half');
    expect(page.counts).toMatchObject({ all: 5, approved: 5, waiting: 0 });
    expect(page.numbers.waitingCount).toBe(0);
    expect((await pageOf(harsh, { request: '41' })).target).toBeNull();
    expect(await attendance.hasLeavePage(harsh)).toBe(true);
  });
});
