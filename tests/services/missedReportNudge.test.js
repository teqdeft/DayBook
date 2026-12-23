// The morning nudge for yesterday's missing report (CONTRACT 30, item 5; Tests, missedReportNudge),
// against the real modules through the missing-report-nudge job: nothing at 09:29; at 09:30 one
// bell per person the rule holds for, with the exact title and link, and one Slack DM each for
// those with a Slack user ID; never for a submitted report, a PM, an inactive person, an untracked
// Admin, someone who didn't check in yesterday or was on full-day leave; nothing for someone off
// this morning (full day or first half, approved or waiting), but a second half today and a half
// day yesterday are told; a second tick sends nothing; after the lock, on a Monday and after a
// holiday nothing runs and no job_runs row is written; slack_remind off or no Slack user ID gives
// the bell only; the reads and writes are grouped (the same statements for 3 people and 12, one
// notifications INSERT and one slack_outbox INSERT); a failing DM insert rolls everything back and
// the run is recorded as failed.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { localToUtc, setNowForTests } from '@/lib/time';
import { reports } from '@/modules/reports';
import { forgetHandledKeysForTests } from '@/worker/runOnce';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';

// The DM insert can be made to fail, to check that the morning's nudges are one transaction.
const { failDms } = vi.hoisted(() => ({ failDms: { on: false } }));
vi.mock('@/modules/slack/queueDms', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    queueDms: async (...args) => {
      if (failDms.on) throw new Error('the outbox is down');
      return actual.queueDms(...args);
    },
  };
});

const { missingReportNudgeJob } = await import('@/worker/jobs/missingReportNudge');

const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-10'; // Thursday
const YESTERDAY = '2026-12-09'; // Wednesday
const at = (date, clock) => localToUtc(date, clock, TZ).toDate();
const setClock = (date, clock) => setNowForTests(at(date, clock).toISOString());
const TITLE = "Your report for Wed, 9 Dec isn't in. It locks at 12:00 PM.";
const LINK = '/report?date=2026-12-09';
const DM = `Your report for Wed, 9 Dec isn't in yet. <${env.appOrigin}${LINK}|Write it now>`;

const p = {};

const checkIn = (user, date = YESTERDAY) =>
  db('attendance').insert({
    userId: user.id,
    workDate: date,
    checkInAt: at(date, '09:35'),
    location: 'office',
    officeVerified: true,
    lateMinutes: 0,
    isWorkingDay: true,
    checkoutStatus: 'checked_out',
    checkOutAt: at(date, '18:40'),
  });

const report = (user, status, date = YESTERDAY) =>
  db('dailyReports').insert({
    userId: user.id,
    workDate: date,
    status,
    totalMinutes: 0,
    revision: status === 'submitted' ? 1 : 0,
    submittedAt: status === 'submitted' ? at(date, '18:20') : null,
    firstSubmittedAt: status === 'submitted' ? at(date, '18:20') : null,
    locksAt: at(TODAY, '12:00'),
  });

const leave = (user, date, part) =>
  db('leaveEntries').insert({ userId: user.id, fromDate: date, toDate: date, part });

const ask = (user, date, part) =>
  db('leaveRequests').insert({
    userId: user.id,
    fromDate: date,
    toDate: date,
    part,
    leaveType: 'sick',
    status: 'waiting',
  });

/** Who got the nudge bell, by name, A to Z, with each row's words. */
async function bells() {
  return db('notifications as n')
    .join('users as u', 'u.id', 'n.userId')
    .where('n.type', 'report.missing_yesterday')
    .orderBy('u.name')
    .select('u.name', 'n.title', 'n.body', 'n.link');
}

/** The queued nudge DMs: [channel, text], by channel. */
async function dms() {
  const rows = await db('slackOutbox').where({ relatedType: 'report_missing' }).orderBy('channel');
  return rows.map((row) => [row.channel, JSON.parse(row.payload).text]);
}

const runs = () =>
  db('job_runs').where({ job: 'missing-report-nudge' }).orderBy('id').select('runKey', 'status');

async function clearOutput() {
  for (const table of ['notifications', 'slackOutbox', 'jobRuns']) await db(table).del();
  forgetHandledKeysForTests();
}

const TOLD = [
  'Harsh Half Yesterday',
  'Meera Pillai',
  'Neha Gupta',
  'Pooja Iyer',
  'Rahul Second Half Today',
  'Simran Kaur',
  'Tara Waits Second Half',
  'Vishal Saini',
];

beforeAll(async () => {
  await resetDatabase();
  await setSettings({
    timezone: TZ,
    office_start: '09:30',
    report_lock: 'next_day_12:00',
    slack_enabled: true,
    slack_remind: true,
  });
  const add = async (key, name, extra = {}) => {
    p[key] = await createUser({ name, slackUserId: `U${key.toUpperCase()}`, ...extra });
  };
  await add('simran', 'Simran Kaur');
  await add('vishal', 'Vishal Saini');
  await add('pooja', 'Pooja Iyer', { slackUserId: null });
  await add('neha', 'Neha Gupta', { role: 'hr' });
  await add('meera', 'Meera Pillai', { role: 'admin' });
  await add('ankit', 'Ankit Submitted');
  await add('pm', 'Riya Kapoor PM', { role: 'pm', tracksAttendance: false });
  await add('ceo', 'Arvind CEO', { role: 'admin', tracksAttendance: false });
  await add('gone', 'Gone Person', { status: 'deactivated', deactivatedAt: at(TODAY, '08:00') });
  await add('away', 'Deepak Not Checked In');
  await add('leaveY', 'Lata Leave Yesterday');
  await add('halfY', 'Harsh Half Yesterday');
  await add('fullT', 'Farah Full Today');
  await add('firstT', 'Fiona First Half Today');
  await add('secondT', 'Rahul Second Half Today');
  await add('waitFull', 'Wasim Waits Full');
  await add('waitFirst', 'Wendy Waits First Half');
  await add('waitSecond', 'Tara Waits Second Half');
  for (const key of Object.keys(p)) if (key !== 'away') await checkIn(p[key]);
  await report(p.vishal, 'draft');
  await report(p.ankit, 'submitted');
  await leave(p.leaveY, YESTERDAY, 'full');
  await leave(p.halfY, YESTERDAY, 'first_half');
  await leave(p.fullT, TODAY, 'full');
  await leave(p.firstT, TODAY, 'first_half');
  await leave(p.secondT, TODAY, 'second_half');
  await ask(p.waitFull, TODAY, 'full');
  await ask(p.waitFirst, TODAY, 'first_half');
  await ask(p.waitSecond, TODAY, 'second_half');
});

beforeEach(async () => {
  failDms.on = false;
  await clearOutput();
  await setSettings({ slack_remind: true });
});

describe('the missing-report-nudge job', () => {
  it('sends nothing before office start', async () => {
    setClock(TODAY, '09:29');
    expect(await missingReportNudgeJob.tick()).toBeNull();
    expect(await bells()).toEqual([]);
    expect(await runs()).toEqual([]);
  });

  it('at office start tells each person the rule holds for, once, with a DM where it can', async () => {
    setClock(TODAY, '09:30');
    expect(await missingReportNudgeJob.tick()).toEqual({
      status: 'done',
      result: { nudged: TOLD.length, dms: TOLD.length - 1 },
    });
    expect(await bells()).toEqual(
      TOLD.map((name) => ({ name, title: TITLE, body: null, link: LINK })),
    );
    const withSlack = TOLD.filter((name) => name !== 'Pooja Iyer');
    const channels = withSlack.map((name) => p[Object.keys(p).find((k) => p[k].name === name)]);
    expect(await dms()).toEqual(
      channels.map((person) => [person.slackUserId, DM]).sort((a, b) => a[0].localeCompare(b[0])),
    );
    // A second tick the same day sends nothing.
    setClock(TODAY, '09:31');
    expect(await missingReportNudgeJob.tick()).toEqual({ status: 'skipped' });
    forgetHandledKeysForTests();
    expect(await missingReportNudgeJob.tick()).toEqual({ status: 'skipped' });
    expect(await bells()).toHaveLength(TOLD.length);
    expect(await runs()).toEqual([{ runKey: `report_missing:${TODAY}`, status: 'done' }]);
  });

  it('sends nothing from the lock on and writes no job_runs row', async () => {
    for (const clock of ['12:00', '16:00']) {
      setClock(TODAY, clock);
      expect(await missingReportNudgeJob.tick(), clock).toBeNull();
    }
    expect(await bells()).toEqual([]);
    expect(await runs()).toEqual([]);
  });

  it('sends nothing on a Monday or the day after a holiday', async () => {
    setClock('2026-12-14', '09:30'); // Monday: yesterday was Sunday
    expect(await missingReportNudgeJob.tick()).toBeNull();
    await db('holidays').insert({ holidayDate: YESTERDAY, name: 'Founders Day' });
    try {
      setClock(TODAY, '09:30');
      expect(await missingReportNudgeJob.tick()).toBeNull();
    } finally {
      await db('holidays').del();
    }
    expect(await bells()).toEqual([]);
    expect(await runs()).toEqual([]);
  });

  it('rolls everything back when the DM insert fails, and records the run as failed', async () => {
    failDms.on = true;
    const logged = vi.spyOn(logger, 'error').mockImplementation(() => {});
    setClock(TODAY, '09:30');
    const outcome = await missingReportNudgeJob.tick();
    expect(outcome.status).toBe('failed');
    expect(outcome.error.message).toBe('the outbox is down');
    expect(await bells()).toEqual([]);
    expect(await dms()).toEqual([]);
    expect(await runs()).toEqual([{ runKey: `report_missing:${TODAY}`, status: 'failed' }]);
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });
});

describe('sendMissedReportNudges', () => {
  it('gives the bell only when slack_remind is off', async () => {
    await setSettings({ slack_remind: false });
    setClock(TODAY, '09:30');
    expect(await reports.sendMissedReportNudges(TODAY)).toEqual({
      nudged: TOLD.length,
      dms: 0,
    });
    expect(await bells()).toHaveLength(TOLD.length);
    expect(await dms()).toEqual([]);
  });

  it('gives the bell only to someone without a Slack user ID', async () => {
    setClock(TODAY, '09:30');
    await reports.sendMissedReportNudges(TODAY);
    expect((await bells()).map((row) => row.name)).toContain('Pooja Iyer');
    expect((await dms()).map(([channel]) => channel)).not.toContain(null);
    expect(await dms()).toHaveLength(TOLD.length - 1);
  });

  it('tells nobody once the report is submitted or locked', async () => {
    setClock(TODAY, '12:00');
    expect(await reports.sendMissedReportNudges(TODAY)).toEqual({ nudged: 0, dms: 0 });
    expect(await bells()).toEqual([]);
  });
});

describe('query cost', () => {
  const DAY = '2026-12-17'; // Thursday
  const BEFORE = '2026-12-16';

  /** The statements one run sends (settings reads left out: cached outside tests). */
  async function statements() {
    const queries = [];
    const listen = (query) => queries.push(query.sql);
    db.on('query', listen);
    try {
      await reports.sendMissedReportNudges(DAY);
    } finally {
      db.removeListener('query', listen);
    }
    return queries.filter((sql) => !/from `settings`/.test(sql));
  }

  it('is the same grouped statements for 3 people and 12: one INSERT each for bells and DMs', async () => {
    setClock(DAY, '09:30');
    const crowd = [];
    for (let n = 1; n <= 12; n += 1) {
      crowd.push(await createUser({ name: `Crowd ${n}`, slackUserId: `UCROWD${n}` }));
    }
    for (const person of crowd.slice(0, 3)) await checkIn(person, BEFORE);
    const three = await statements();
    expect(await bells()).toHaveLength(3);

    await clearOutput();
    for (const person of crowd.slice(3)) await checkIn(person, BEFORE);
    const twelve = await statements();
    expect(await bells()).toHaveLength(12);
    expect(await dms()).toHaveLength(12);

    expect(twelve).toHaveLength(three.length);
    // Attendance, people, reports, holidays, leave, waiting asks, then the two inserts.
    expect(three.filter((sql) => !/^(BEGIN|COMMIT)/.test(sql))).toHaveLength(8);
    for (const list of [three, twelve]) {
      expect(list.filter((sql) => /^insert into `notifications`/.test(sql))).toHaveLength(1);
      expect(list.filter((sql) => /^insert into `slack_outbox`/.test(sql))).toHaveLength(1);
    }
  });
});
