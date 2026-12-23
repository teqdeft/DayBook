// The task-due-reminders job (CONTRACT 30, Rules, The due bell, When): on company working days,
// from office start for 120 minutes, once a day by the run key task_due:<date>; nothing before
// office start, at the window's end, on a weekend or on a holiday; an office start change applies
// on the next tick. The service is mocked; the clock asks the real company day.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { forgetHandledKeysForTests } from '@/worker/runOnce';
import { resetDatabase, setSettings } from '../helpers/db.js';

const { sendDueReminders } = vi.hoisted(() => ({
  sendDueReminders: vi.fn(async () => ({ told: 2, tasks: 3, capped: false })),
}));
vi.mock('@/modules/projectTasks', () => ({ projectTasks: { sendDueReminders } }));
vi.mock('@/modules/attendance', async () => ({
  // The worker clock asks the real company day (weekday and holidays, CONTRACT 25).
  attendance: { companyDay: (await import('@/modules/attendance/calendarReads')).companyDay },
}));

const { DUE_WINDOW_MINUTES, taskDueRemindersJob } = await import('@/worker/jobs/taskDueReminders');

const DONE = { status: 'done', result: { told: 2, tasks: 3, capped: false } };

/** The run keys of the job so far, oldest first. */
async function runKeys() {
  const rows = await db('job_runs')
    .where({ job: 'task-due-reminders' })
    .orderBy('id')
    .select('runKey');
  return rows.map((row) => row.runKey);
}

/** Pins the clock to a company time (Asia/Kolkata, UTC+5:30) and ticks. */
function tickAt(iso) {
  setNowForTests(iso);
  return taskDueRemindersJob.tick();
}

beforeAll(async () => {
  await resetDatabase();
});

beforeEach(() => {
  forgetHandledKeysForTests();
});

describe('task-due-reminders', () => {
  it('is a minute job with a two-hour window', () => {
    expect(taskDueRemindersJob).toMatchObject({ name: 'task-due-reminders', cron: '0 * * * * *' });
    expect(DUE_WINDOW_MINUTES).toBe(120);
  });

  it('runs once from office start, never before it or after the window', async () => {
    expect(await tickAt('2026-12-10T03:59:00Z')).toBeNull(); // Thursday 09:29
    expect(sendDueReminders).not.toHaveBeenCalled();
    expect(await tickAt('2026-12-10T04:00:00Z')).toEqual(DONE); // 09:30
    expect(sendDueReminders).toHaveBeenCalledWith('2026-12-10');
    expect(await tickAt('2026-12-10T04:01:00Z')).toEqual({ status: 'skipped' }); // 09:31
    // A new process (cron mode) is stopped by the run key.
    forgetHandledKeysForTests();
    expect(await tickAt('2026-12-10T05:59:00Z')).toEqual({ status: 'skipped' }); // 11:29
    expect(sendDueReminders).toHaveBeenCalledTimes(1);
    // A worker that was down all morning sends nothing at the window's end or later.
    expect(await tickAt('2026-12-11T06:00:00Z')).toBeNull(); // Friday 11:30
    expect(await tickAt('2026-12-11T10:00:00Z')).toBeNull(); // Friday 15:30
    expect(sendDueReminders).toHaveBeenCalledTimes(1);
    expect(await runKeys()).toEqual(['task_due:2026-12-10']);
  });

  it('sends nothing on a weekend or a company holiday', async () => {
    expect(await tickAt('2026-12-12T04:00:00Z')).toBeNull(); // Saturday 09:30
    await db('holidays').insert({ holidayDate: '2026-12-14', name: 'Test festival' });
    expect(await tickAt('2026-12-14T04:30:00Z')).toBeNull(); // Monday 10:00, a holiday
    expect(sendDueReminders).not.toHaveBeenCalled();
    expect(await runKeys()).toEqual(['task_due:2026-12-10']);
  });

  it('applies an office start change on the next tick', async () => {
    await setSettings({ office_start: '10:00' });
    expect(await tickAt('2026-12-15T04:00:00Z')).toBeNull(); // Tuesday 09:30
    expect(await tickAt('2026-12-15T04:30:00Z')).toEqual(DONE); // 10:00
    expect(sendDueReminders).toHaveBeenLastCalledWith('2026-12-15');
    await setSettings({ office_start: '09:30' });
    expect(await tickAt('2026-12-16T05:59:00Z')).toEqual(DONE); // Wednesday 11:29
    expect(sendDueReminders).toHaveBeenLastCalledWith('2026-12-16');
    expect(await runKeys()).toEqual([
      'task_due:2026-12-10',
      'task_due:2026-12-15',
      'task_due:2026-12-16',
    ]);
  });
});
