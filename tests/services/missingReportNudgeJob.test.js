// The missing-report-nudge job's window (CONTRACT 30, Worker; Tests, missingReportNudgeJob), with
// the reports module mocked as in runOnce.test.js: before office start the tick is null; at office
// start it runs once (done) under report_missing:<date>, and the next tick is skipped; from
// yesterday's lock on it is null without claiming the day (no job_runs row); a weekend, a Monday
// and the day after a holiday are null too.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { localToUtc, setNowForTests } from '@/lib/time';
import { forgetHandledKeysForTests } from '@/worker/runOnce';
import { resetDatabase, setSettings } from '../helpers/db.js';

const { sendMissedReportNudges } = vi.hoisted(() => ({
  sendMissedReportNudges: vi.fn(async () => ({ nudged: 2, dms: 1 })),
}));
vi.mock('@/modules/reports', () => ({ reports: { sendMissedReportNudges } }));
vi.mock('@/modules/attendance', async () => ({
  // The worker clock and the job ask the real company day (weekday and holidays).
  attendance: { companyDay: (await import('@/modules/attendance/calendarReads')).companyDay },
}));

const { missingReportNudgeJob } = await import('@/worker/jobs/missingReportNudge');

const TZ = 'Asia/Kolkata';
const setClock = (date, clock) => setNowForTests(localToUtc(date, clock, TZ).toISOString());

/** The job's job_runs rows, oldest first. */
const runs = () =>
  db('job_runs').where({ job: 'missing-report-nudge' }).orderBy('id').select('runKey', 'status');

beforeAll(async () => {
  await resetDatabase();
  await setSettings({ timezone: TZ, office_start: '09:30', report_lock: 'next_day_12:00' });
});

beforeEach(async () => {
  forgetHandledKeysForTests();
  sendMissedReportNudges.mockClear();
  await db('job_runs').del();
  await db('holidays').del();
});

describe('missing-report-nudge', () => {
  it('is named and checked every minute', () => {
    expect(missingReportNudgeJob.name).toBe('missing-report-nudge');
    expect(missingReportNudgeJob.cron).toBe('0 * * * * *');
  });

  it('is null before office start, runs once at it, and skips the next tick', async () => {
    setClock('2026-12-10', '09:29'); // Thursday
    expect(await missingReportNudgeJob.tick()).toBeNull();
    expect(await runs()).toEqual([]);

    setClock('2026-12-10', '09:30');
    expect(await missingReportNudgeJob.tick()).toEqual({
      status: 'done',
      result: { nudged: 2, dms: 1 },
    });
    expect(sendMissedReportNudges).toHaveBeenCalledWith('2026-12-10');

    setClock('2026-12-10', '09:31');
    expect(await missingReportNudgeJob.tick()).toEqual({ status: 'skipped' });
    // A new process (cron mode) is stopped by the run key too.
    forgetHandledKeysForTests();
    setClock('2026-12-10', '10:40');
    expect(await missingReportNudgeJob.tick()).toEqual({ status: 'skipped' });
    expect(sendMissedReportNudges).toHaveBeenCalledTimes(1);
    expect(await runs()).toEqual([{ runKey: 'report_missing:2026-12-10', status: 'done' }]);
  });

  it('still sends late in the morning while the report is open (a worker that was down)', async () => {
    setClock('2026-12-10', '11:59');
    expect((await missingReportNudgeJob.tick()).status).toBe('done');
  });

  it("is null from yesterday's lock on, without claiming the day", async () => {
    for (const clock of ['12:00', '15:00', '23:59']) {
      setClock('2026-12-10', clock);
      expect(await missingReportNudgeJob.tick(), clock).toBeNull();
    }
    expect(await runs()).toEqual([]);
    expect(sendMissedReportNudges).not.toHaveBeenCalled();
  });

  it('follows the lock setting: a later lock keeps it open, a same-day lock never sends', async () => {
    await setSettings({ report_lock: 'next_day_18:00' });
    setClock('2026-12-10', '15:00');
    expect((await missingReportNudgeJob.tick()).status).toBe('done');
    forgetHandledKeysForTests();
    await db('job_runs').del();
    await setSettings({ report_lock: 'same_day_23:59' });
    setClock('2026-12-10', '09:30');
    expect(await missingReportNudgeJob.tick()).toBeNull();
    await setSettings({ report_lock: 'next_day_12:00', office_start: '13:00' });
    setClock('2026-12-10', '13:00');
    expect(await missingReportNudgeJob.tick()).toBeNull();
    await setSettings({ office_start: '09:30' });
    expect(await runs()).toEqual([]);
  });

  it('is null on a weekend and on a Monday (yesterday was Sunday)', async () => {
    setClock('2026-12-12', '10:00'); // Saturday
    expect(await missingReportNudgeJob.tick()).toBeNull();
    setClock('2026-12-13', '10:00'); // Sunday
    expect(await missingReportNudgeJob.tick()).toBeNull();
    setClock('2026-12-14', '10:00'); // Monday
    expect(await missingReportNudgeJob.tick()).toBeNull();
    expect(await runs()).toEqual([]);
  });

  it('is null on the day after a holiday and on a holiday', async () => {
    await db('holidays').insert({ holidayDate: '2026-12-09', name: 'Founders Day' });
    setClock('2026-12-10', '10:00');
    expect(await missingReportNudgeJob.tick()).toBeNull();
    setClock('2026-12-09', '10:00');
    expect(await missingReportNudgeJob.tick()).toBeNull();
    expect(await runs()).toEqual([]);
  });
});
