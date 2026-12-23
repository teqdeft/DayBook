// Today's missed-report strip data (CONTRACT 30, Today: the missed-report strip; Tests,
// todayMissedReport), through the real loadToday: a person who checked in yesterday and left a
// draft gets `missedReport` at 10:00 (the words, the link and the hidden button text); it is null
// at the lock (12:00), after submit, for someone on leave yesterday, for someone who didn't check
// in, and for a PM-like untracked person; and from the lock on nothing about yesterday is read
// (no attendance or daily_reports query for that date), while before it exactly the two key reads
// are made.
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { localToUtc, setNowForTests } from '@/lib/time';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

const { loadToday } = await import('@/app/(app)/today/todayData.js');

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // Thursday (the week starts Monday 7 Dec, so yesterday isn't its start)
const YESTERDAY = '2026-12-09';
const at = (date, clock) => localToUtc(date, clock, TZ).toDate();
const setClock = (clock) => setNowForTests(at(TODAY, clock).toISOString());

let simran;
let lata;
let deepak;
let ceo;

const checkIn = (user) =>
  db('attendance').insert({
    userId: user.id,
    workDate: YESTERDAY,
    checkInAt: at(YESTERDAY, '09:35'),
    location: 'office',
    officeVerified: true,
    lateMinutes: 0,
    isWorkingDay: true,
    checkoutStatus: 'checked_out',
    checkOutAt: at(YESTERDAY, '18:40'),
  });

const missedOf = async (user) => (await loadToday({ user, ip: null })).missedReport;

/**
 * The point reads of yesterday's attendance or daily_reports row that loading Today makes (the
 * missing check-out window's range read of attendance is another card's, so it isn't counted).
 */
async function yesterdayReads(user) {
  const queries = [];
  const listen = (query) => queries.push(query);
  db.on('query', listen);
  try {
    await loadToday({ user, ip: null });
  } finally {
    db.removeListener('query', listen);
  }
  return queries.filter(
    (query) =>
      /from `(attendance|daily_reports)`/.test(query.sql) &&
      /`work_date` = \?/.test(query.sql) &&
      (query.bindings ?? []).includes(YESTERDAY),
  );
}

beforeAll(async () => {
  await resetDatabase();
  await setSettings({ timezone: TZ, office_start: '09:30', report_lock: 'next_day_12:00' });
  simran = await createUser({ name: 'Simran Kaur' });
  lata = await createUser({ name: 'Lata On Leave' });
  deepak = await createUser({ name: 'Deepak Not Checked In' });
  ceo = await createUser({ name: 'Arvind Menon', role: 'admin', tracksAttendance: false });
  await checkIn(simran);
  await checkIn(lata);
  await checkIn(ceo);
  await db('dailyReports').insert({
    userId: simran.id,
    workDate: YESTERDAY,
    status: 'draft',
    totalMinutes: 0,
    revision: 0,
    locksAt: at(TODAY, '12:00'),
  });
  await db('leaveEntries').insert({
    userId: lata.id,
    fromDate: YESTERDAY,
    toDate: YESTERDAY,
    part: 'full',
  });
});

describe("Today's missed report", () => {
  it('is there at 10:00 for a checked-in person with a draft yesterday', async () => {
    setClock('10:00');
    expect(await missedOf(simran)).toEqual({
      date: YESTERDAY,
      locksAt: at(TODAY, '12:00'),
      text: "Your report for Wed, 9 Dec isn't in. It locks at 12:00 PM.",
      href: '/report?date=2026-12-09',
      hiddenText: ': your report for Wed, 9 Dec',
    });
  });

  it('reads yesterday with exactly the two key reads before the lock', async () => {
    setClock('10:00');
    const reads = await yesterdayReads(simran);
    expect(reads).toHaveLength(2);
    expect(reads.map((query) => /from `(\w+)`/.exec(query.sql)[1]).sort()).toEqual([
      'attendance',
      'daily_reports',
    ]);
  });

  it('is gone at the lock and reads nothing about yesterday from then on', async () => {
    setClock('12:00');
    expect(await missedOf(simran)).toBeNull();
    expect(await yesterdayReads(simran)).toEqual([]);
    setClock('17:00');
    expect(await yesterdayReads(simran)).toEqual([]);
  });

  it('is null for someone on leave yesterday, someone who did not check in, and the CEO', async () => {
    setClock('10:00');
    expect(await missedOf(lata)).toBeNull();
    expect(await missedOf(deepak)).toBeNull();
    expect(await missedOf(ceo)).toBeNull();
    // The CEO doesn't track: nothing about yesterday is read for them.
    expect(await yesterdayReads(ceo)).toEqual([]);
  });

  it('is gone once the report is submitted', async () => {
    await db('dailyReports')
      .where({ userId: simran.id, workDate: YESTERDAY })
      .update({ status: 'submitted', revision: 1, submittedAt: at(TODAY, '10:05') });
    setClock('10:06');
    expect(await missedOf(simran)).toBeNull();
  });
});
