// The Daily reports page's read (CONTRACT 30, Item 4; Tests, R) on a seeded team: only submitted
// reports of the date (never drafts, other dates or to-dos), Admins' rows hidden from a PM, planned
// entries ("no hours"), requested projects, My projects by the project's PM now, Not in yet before
// and after the report time and on a past date, a deactivated person's past report, the date rules
// (future and invalid show today), and Tasks to watch across the team: today only, blocked first,
// closed, carried, replaced, old and inactive lines left out, one read for 1 or 3 people and the
// whole page in at most 6 queries.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { dashboard } from '@/modules/dashboard';
import { settings } from '@/modules/settings';
import { createUser, resetDatabase } from '../helpers/db.js';
import { checkIn, createProject, createProjectRequest, createReport } from './dashboardKit.js';

const TODAY = '2026-09-30'; // a Wednesday
const PAST = '2026-09-29';
const EVENING = '2026-09-30T13:22:00Z'; // 6:52 PM in Kolkata, after the 6:30 PM report time
const MORNING = '2026-09-30T04:22:00Z'; // 9:52 AM

const people = {};
const projects = {};
const tasks = {};

const read = (viewer, input = {}) => dashboard.getDailyReports({ viewer, ...input });
const names = (data) => data.groups.map((group) => group.title);
const lineTitles = (data) => data.groups.flatMap((group) => group.lines.map((line) => line.title));
const watchTitles = (data) => data.watch.items.map((item) => item.title);
const notInYet = (data) => data.notInYet.items.map((item) => `${item.name}: ${item.tag.label}`);

/** One report line; firstReportedOn defaults to the report's date. */
const t = (title, status = 'done', extra = {}) => ({ title, status, ...extra });

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(EVENING);

  people.admin = await createUser({ name: 'Asha Admin', role: 'admin' });
  people.pm = await createUser({ name: 'Pat Manager', role: 'pm', tracksAttendance: false });
  people.pm2 = await createUser({ name: 'Paula Lead', role: 'pm', tracksAttendance: false });
  people.hr = await createUser({ name: 'Hema HR', role: 'hr', department: 'HR' });
  people.ankit = await createUser({ name: 'Ankit Verma' });
  people.zoe = await createUser({ name: 'Zoe Das', designation: '' });
  people.drafty = await createUser({ name: 'Dev Draft' });
  people.karan = await createUser({ name: 'Karan Mehta' });

  projects.store = await createProject(people.pm, { name: 'acme-store', color: 'green' });
  projects.app = await createProject(people.pm2, { name: 'acme-app', color: 'blue' });
  projects.logo = await createProjectRequest(people.zoe, { name: 'Logo refresh' });

  const [checkoutId] = await db('projectTasks').insert({
    projectId: projects.store.id,
    title: 'Checkout total',
    priority: 'p1',
    createdBy: people.pm.id,
  });
  tasks.checkout = checkoutId;

  // The past date: Ankit (store with a linked blocked line, a planned app entry), Zoe (a
  // requested project), Karan (deactivated afterwards), the Admin (blocked), a draft.
  const ankitPast = await createReport(people.ankit, PAST, {
    entries: [
      {
        projectId: projects.store.id,
        minutes: 270,
        tasks: [t('Checkout fix', 'blocked'), t('Sale banner')],
      },
      { projectId: projects.app.id, minutes: 0 },
    ],
  });
  await db('reportTasks')
    .where({ id: ankitPast.taskIds[0] })
    .update({ projectTaskId: tasks.checkout });
  await createReport(people.zoe, PAST, {
    entries: [
      {
        projectRequestId: projects.logo.id,
        minutes: 120,
        tasks: [t('Logo drafts', 'in_progress', { firstReportedOn: '2026-09-18' })],
      },
    ],
  });
  await createReport(people.karan, PAST, {
    entries: [{ projectId: projects.app.id, minutes: 60, tasks: [t('Old app work', 'blocked')] }],
  });
  await createReport(people.admin, PAST, {
    entries: [
      { projectId: projects.store.id, minutes: 60, tasks: [t('Admin pricing', 'blocked')] },
    ],
  });
  await createReport(people.drafty, PAST, {
    status: 'draft',
    entries: [{ projectId: projects.store.id, minutes: 60, tasks: [t('Draft line')] }],
  });
  await createReport(people.ankit, '2026-09-28', {
    entries: [{ projectId: projects.store.id, minutes: 60, tasks: [t('Monday line')] }],
  });
  await db('users').where({ id: people.karan.id }).update({ status: 'deactivated' });

  // Lines Tasks to watch leaves out: closed from the suggestions, carried on, replaced by the
  // same title later, and older than the 30-day lookback.
  const old = await createReport(people.ankit, '2026-09-22', {
    entries: [
      {
        projectId: projects.store.id,
        minutes: 60,
        tasks: [
          t('Closed line', 'blocked'),
          t('Carried line', 'blocked'),
          t('Replaced line', 'blocked'),
        ],
      },
    ],
  });
  await db('reportTasks')
    .where({ id: old.taskIds[0] })
    .update({ carryClosedAt: new Date('2026-09-23T06:00:00Z'), carryClosedReason: 'done' });
  await createReport(people.ankit, '2026-09-23', {
    entries: [
      {
        projectId: projects.store.id,
        minutes: 60,
        tasks: [
          t('Carried on', 'done', { carriedFromTaskId: old.taskIds[1] }),
          t('  replaced LINE ', 'done'),
        ],
      },
    ],
  });
  await createReport(people.zoe, '2026-08-25', {
    entries: [{ projectId: projects.app.id, minutes: 60, tasks: [t('Ancient line', 'blocked')] }],
  });

  // Today: Ankit sent his report, Dev has a draft, Zoe and the Admin checked in with none.
  for (const who of ['ankit', 'drafty', 'zoe', 'admin']) await checkIn(people[who], TODAY);
  await checkIn(people.ankit, PAST);
  await checkIn(people.zoe, PAST);
  await checkIn(people.drafty, PAST);
  await createReport(people.ankit, TODAY, {
    entries: [
      { projectId: projects.store.id, minutes: 90, tasks: [t('Stock sync', 'in_progress')] },
    ],
  });
  await createReport(people.drafty, TODAY, {
    status: 'draft',
    entries: [{ projectId: projects.store.id, minutes: 30, tasks: [t('Draft today')] }],
  });
});

afterEach(() => {
  setNowForTests(EVENING);
});

describe('reports of the date', () => {
  it('shows a PM every submitted report but the Admins', async () => {
    const data = await read(people.pm, { date: PAST });
    expect(data.state).toEqual({ date: PAST, group: 'person', mine: false, blocked: false });
    expect(names(data)).toEqual(['Ankit Verma', 'Karan Mehta', 'Zoe Das']);
    expect(lineTitles(data)).not.toContain('Admin pricing');
    expect(lineTitles(data)).not.toContain('Draft line');
    expect(lineTitles(data)).not.toContain('Monday line');
    expect(data.counts).toEqual({ reports: 3, blocked: 2, submittedAll: 3 });
    expect(data.subtitle).toBe('3 reports · 2 blocked tasks');
    expect(data.watch).toBeNull();
  });

  it('shows an Admin the Admins too', async () => {
    const data = await read(people.admin, { date: PAST });
    expect(names(data)).toEqual(['Ankit Verma', 'Asha Admin', 'Karan Mehta', 'Zoe Das']);
    expect(lineTitles(data)).toContain('Admin pricing');
    expect(data.counts.blocked).toBe(3);
    expect(data.canMine).toBe(false);
  });

  it('draws planned entries, requested projects, the task link and a deactivated person', async () => {
    const data = await read(people.pm, { date: PAST });
    const [ankit, karan, zoe] = data.groups;
    expect(ankit.parts.map((part) => [part.label.name, part.hours])).toEqual([
      ['acme-store', '4h 30m'],
      ['acme-app', 'no hours'],
    ]);
    expect(ankit.lines[0]).toMatchObject({
      title: 'Checkout fix',
      status: 'blocked',
      task: {
        priority: 'p1',
        href: `/projects/${projects.store.id}?task=${tasks.checkout}`,
        label: 'Open the P1 task Checkout total',
      },
    });
    expect(ankit.meta).toBe('Submitted 6:20 PM');
    expect(karan.person.inactive).toBe(true);
    expect(zoe.parts[0].label).toEqual({ name: 'Logo refresh', color: null, requested: true });
    expect(zoe.lines[0].extras).toEqual(['First reported Fri, 18 Sep']);
  });

  it('groups By project, requested projects last', async () => {
    const data = await read(people.pm, { date: PAST, group: 'project' });
    expect(names(data)).toEqual(['acme-app', 'acme-store', 'Logo refresh (requested)']);
    const store = data.groups[1];
    expect(store.href).toBe(`/projects/${projects.store.id}`);
    expect(store.meta).toBe('1 person');
    expect(data.groups[2].href).toBeNull();
  });

  it('keeps My projects to the projects the PM runs now, and follows a PM change', async () => {
    const mine = await read(people.pm, { date: PAST, mine: true });
    expect(mine.state.mine).toBe(true);
    expect(names(mine)).toEqual(['Ankit Verma']);
    expect(lineTitles(mine)).toEqual(['Checkout fix', 'Sale banner']);
    expect(mine.subtitle).toBe('1 report on your projects · 1 blocked task');

    await db('projects').where({ id: projects.store.id }).update({ pmId: people.pm2.id });
    try {
      const moved = await read(people.pm, { date: PAST, mine: true });
      expect(moved.groups).toEqual([]);
      expect(moved.empty.title).toBe('No reports on your projects.');
      const theirs = await read(people.pm2, { date: PAST, mine: true });
      expect(names(theirs)).toEqual(['Ankit Verma', 'Karan Mehta']);
    } finally {
      await db('projects').where({ id: projects.store.id }).update({ pmId: people.pm.id });
    }
  });

  it('gives My projects to PMs only', async () => {
    const data = await read(people.admin, { date: PAST, mine: true });
    expect(data.state.mine).toBe(false);
    expect(names(data)).toHaveLength(4);
  });

  it('keeps blocked lines with Blocked only', async () => {
    const data = await read(people.pm, { date: PAST, blocked: true });
    expect(lineTitles(data)).toEqual(['Checkout fix', 'Old app work']);
    expect(data.liveText).toBe('2 blocked tasks shown.');
  });
});

describe('the date', () => {
  it('shows today for a future, invalid or missing date', async () => {
    for (const date of ['2026-10-01', '2026-02-30', 'soon', null, undefined]) {
      const data = await read(people.pm, { date });
      expect(data.date).toBe(TODAY);
      expect(data.isToday).toBe(true);
    }
  });

  it('links the previous day and has no next day on today', async () => {
    const data = await read(people.pm);
    expect(data.links.prev).toBe(`/daily-reports?date=${PAST}`);
    expect(data.links.next).toBeNull();
  });
});

describe('Not in yet', () => {
  it('lists who checked in without a report, Missing after the report time', async () => {
    const data = await read(people.pm);
    expect(names(data)).toEqual(['Ankit Verma']);
    expect(notInYet(data)).toEqual(['Dev Draft: Missing', 'Zoe Das: Missing']);
    expect(data.notInYet.subtitle).toBe('Checked in, report not sent.');
    expect(data.notInYet.count).toBe('2 people');
  });

  it('shows a draft and the due time before the report time, and Admins to Admins', async () => {
    setNowForTests(MORNING);
    const data = await read(people.admin);
    expect(notInYet(data)).toEqual([
      'Asha Admin: Due 6:30 PM',
      'Dev Draft: Draft',
      'Zoe Das: Due 6:30 PM',
    ]);
    expect(data.notInYet.subtitle).toBe('Checked in, report not sent yet. Due at 6:30 PM.');
  });

  it('marks everyone Missing on a past date and leaves deactivated people out', async () => {
    const data = await read(people.pm, { date: PAST });
    expect(notInYet(data)).toEqual(['Dev Draft: Missing']);
    expect(data.notInYet.subtitle).toBe('Checked in on Tue, 29 Sep, no report sent.');
  });
});

describe('Tasks to watch', () => {
  it('lists open lines across the team, blocked first, then stuck, oldest first', async () => {
    const data = await read(people.pm);
    expect(watchTitles(data)).toEqual(['Checkout fix', 'Logo drafts']);
    const [checkout, logo] = data.watch.items;
    expect(checkout.tag).toEqual({ label: 'Blocked', tone: 'red' });
    expect(checkout.href).toBe(`/projects/${projects.store.id}?task=${tasks.checkout}`);
    expect(checkout.person.linked).toBe(true);
    expect(logo.tag.tone).toBe('marigold');
    expect(logo.href).toBe(`/team/${people.zoe.id}`);
    expect(logo.project).toMatchObject({ name: 'Logo refresh', requested: true });
    expect(data.watch.countText).toBe('2 tasks');
    expect(data.watch.subtitle).toBe(
      'Blocked first, then in progress for 5 days or more. Oldest first.',
    );
  });

  it("shows Admins' lines to Admins only, never inactive people's", async () => {
    const data = await read(people.admin);
    expect(watchTitles(data)).toEqual(['Checkout fix', 'Admin pricing', 'Logo drafts']);
    expect(watchTitles(data)).not.toContain('Old app work');
  });

  it('is on today only', async () => {
    expect((await read(people.admin, { date: PAST })).watch).toBeNull();
  });

  it('keeps My projects and Blocked only to themselves', async () => {
    const data = await read(people.pm, { mine: true, blocked: true });
    expect(watchTitles(data)).toEqual(['Checkout fix']);
  });
});

describe('queries', () => {
  async function count(viewer) {
    settings.setCacheTtlForTests(60_000);
    const queries = [];
    const listen = (query) => queries.push(query.sql);
    try {
      await settings.getAll();
      db.on('query', listen);
      await read(viewer);
    } finally {
      db.removeListener('query', listen);
      settings.setCacheTtlForTests(null);
    }
    return queries;
  }

  it('reads today in at most 6 queries, with one open-lines read for 1 or 3 people', async () => {
    const before = await count(people.pm);
    expect(before.length).toBeLessThanOrEqual(6);
    const openReads = (queries) => queries.filter((sql) => sql.includes('carried_from_task_id'));
    expect(openReads(before)).toHaveLength(1);

    const extra = [];
    try {
      for (const name of ['Nina Noor', 'Omar Oak']) {
        const user = await createUser({ name });
        extra.push(user);
        await createReport(user, PAST, {
          entries: [
            { projectId: projects.app.id, minutes: 60, tasks: [t(`${name} blocked`, 'blocked')] },
          ],
        });
      }
      const after = await count(people.pm);
      expect(after.length).toBe(before.length);
      expect(openReads(after)).toHaveLength(1);
    } finally {
      const ids = extra.map((user) => user.id);
      const reportIds = await db('dailyReports').whereIn('userId', ids).pluck('id');
      const entryIds = await db('reportEntries').whereIn('reportId', reportIds).pluck('id');
      await db('reportTasks').whereIn('entryId', entryIds).del();
      await db('reportEntries').whereIn('id', entryIds).del();
      await db('reportRevisions').whereIn('reportId', reportIds).del();
      await db('dailyReports').whereIn('id', reportIds).del();
      await db('users').whereIn('id', ids).del();
    }
  });
});
