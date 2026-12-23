// The blocked notice (CONTRACT 30, Rules, The blocked notice): from the Status control, the creator
// and the PM hear once per change to Blocked (one row when the same person), each with their link,
// with toldNames; never the actor, never someone who can't manage the project now or is inactive,
// never HR; the same status again changes nothing; Blocked, In progress, Blocked tells twice; Done
// then Blocked tells the blocked notice; a PM's Blocked on an Admin's task tells the Admin. From a
// report submit (the hook): only a new Blocked from the submitter's own line, never for a
// re-submit of the same line, a line under a manager's newer status, a draft, a 0-minute line, an
// older day, someone else's line or an unlink; Done and Blocked lines in one report send one of
// each; a failing notice never fails the submit; before migration 021 a report line still tells
// and the Status control answers 503.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { notifications } from '@/modules/notifications';
import { projectTasks } from '@/modules/projectTasks';
import { reports } from '@/modules/reports';
import { saveReportSchema } from '@/modules/reports/schemas';
import { createUser, resetDatabase } from '../helpers/db.js';
import { addReport, addTask, makeWorld, noticesOf, viewer } from './workStatusKit.js';

// The real notify, with a way to make one call fail.
vi.mock('@/modules/notifications', async (importOriginal) => {
  const real = await importOriginal();
  const notify = vi.fn((...args) => real.notifications.notify(...args));
  return { ...real, notifications: { ...real.notifications, notify } };
});

const BLOCKED = 'project_task.blocked';
const DONE = 'project_task.reported_done';

let people;
let projects;

const set = (user, id, status) => projectTasks.setWorkStatus({ user: viewer(user), id, status });
const given = (id) => `/my-tasks?view=given&tab=blocked&task=${id}`;
const blocked = () => noticesOf(BLOCKED);

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-11-20T05:00:00Z');
  ({ people, projects } = await makeWorld());
});

beforeEach(async () => {
  await db('notifications').del();
});

afterAll(() => setNowForTests(null));

describe('from the Status control', () => {
  it("tells the creator who is also the PM once, with Given by me's Blocked tab", async () => {
    const task = await addTask(projects.acme, 'Login page', { assigneeId: people.simran.id });
    const answer = await set(people.simran, task, 'blocked');
    expect(answer).toMatchObject({ changed: true, toldNames: ['Riya Kapoor'] });
    expect(answer.workStatus.status).toBe('blocked');
    expect(await blocked()).toEqual([
      {
        userId: people.riya.id,
        title: 'Simran Kaur says a task is blocked',
        body: 'Login page · acme-store. Open it to help.',
        link: given(task),
      },
    ]);
    expect(await noticesOf(DONE)).toEqual([]);
  });

  it('tells an Admin creator and the PM apart, each with their link', async () => {
    const task = await addTask(projects.acme, 'Price list', {
      assigneeId: people.simran.id,
      createdBy: people.ceo.id,
    });
    const answer = await set(people.simran, task, 'blocked');
    expect(answer.toldNames.sort()).toEqual(['Arvind Menon', 'Riya Kapoor']);
    const links = Object.fromEntries((await blocked()).map((row) => [row.userId, row.link]));
    expect(links).toEqual({
      [people.ceo.id]: given(task),
      [people.riya.id]: `/projects/${projects.acme.id}?task=${task}`,
    });
  });

  it("gives the PM Mine's link for their own task, and never tells the actor", async () => {
    const own = await addTask(projects.acme, 'PM task', {
      assigneeId: people.riya.id,
      createdBy: people.ceo.id,
    });
    expect((await set(people.ceo, own, 'blocked')).toldNames).toEqual(['Riya Kapoor']);
    expect((await blocked())[0].link).toBe(`/my-tasks?tab=blocked&task=${own}`);
    await db('notifications').del();
    const byRiya = await addTask(projects.acme, 'Riya says blocked', {
      assigneeId: people.simran.id,
    });
    expect((await set(people.riya, byRiya, 'blocked')).toldNames).toEqual([]);
    expect(await blocked()).toEqual([]);
  });

  it("never tells a creator who can't manage the project now, an inactive one or HR", async () => {
    const gone = await createUser({ name: 'Gita Gone', role: 'pm', status: 'deactivated' });
    const moved = await createUser({ name: 'Mohan Moved', role: 'employee' });
    for (const creator of [gone, people.sanjay, moved, people.neha]) {
      const task = await addTask(projects.acme, `By ${creator.name}`, {
        assigneeId: people.simran.id,
        createdBy: creator.id,
      });
      expect((await set(people.simran, task, 'blocked')).toldNames).toEqual(['Riya Kapoor']);
    }
    const userIds = (await blocked()).map((row) => row.userId);
    expect(userIds).toHaveLength(4);
    expect(new Set(userIds)).toEqual(new Set([people.riya.id]));
  });

  it('changes nothing for the same status again', async () => {
    const task = await addTask(projects.acme, 'Same again', { assigneeId: people.simran.id });
    await set(people.simran, task, 'blocked');
    const again = await set(people.simran, task, 'blocked');
    expect(again).toMatchObject({ changed: false, toldNames: [] });
    expect(await blocked()).toHaveLength(1);
  });

  it('tells twice for Blocked, In progress, Blocked, and after a Done', async () => {
    const task = await addTask(projects.acme, 'Back and forth', { assigneeId: people.simran.id });
    await set(people.simran, task, 'blocked');
    await set(people.simran, task, 'in_progress');
    await set(people.simran, task, 'blocked');
    expect(await blocked()).toHaveLength(2);
    await db('notifications').del();
    const done = await addTask(projects.acme, 'Done then stuck', { assigneeId: people.simran.id });
    await set(people.simran, done, 'done');
    expect(await noticesOf(DONE)).toHaveLength(1);
    expect((await set(people.simran, done, 'blocked')).toldNames).toEqual(['Riya Kapoor']);
    expect(await blocked()).toHaveLength(1);
    expect(await noticesOf(DONE)).toHaveLength(1);
  });

  it('tells the Admin who gave a PM a task when the PM says it is blocked', async () => {
    const task = await addTask(projects.side, 'Side review', {
      assigneeId: people.riya.id,
      createdBy: people.ceo.id,
    });
    const answer = await set(people.riya, task, 'blocked');
    expect(answer.toldNames.sort()).toEqual(['Arvind Menon', 'Sanjay Kulkarni']);
    expect((await blocked()).find((row) => row.userId === people.ceo.id)).toEqual({
      userId: people.ceo.id,
      title: 'Riya Kapoor says a task is blocked',
      body: 'Side review · side. Open it to help.',
      link: given(task),
    });
  });
});

let day = 0;

/** A draft of the user's for a new day, then the submit of these lines on acme-store. */
async function submit(user, lines, { minutes = 60, date } = {}) {
  day += 1;
  const workDate = date ?? `2026-10-${String(day).padStart(2, '0')}`;
  const draft = await addReport(user, workDate, {
    project: projects.acme,
    status: 'draft',
    lines: [],
  });
  const report = { id: draft.id, entryId: draft.entryId, user: viewer(user) };
  await reports.submitReport({
    user: report.user,
    reportId: report.id,
    entries: entriesOf(report, lines, minutes),
  });
  return report;
}

const entriesOf = (report, lines, minutes = 60) =>
  saveReportSchema.parse({
    entries: [{ id: report.entryId, projectId: projects.acme.id, minutes, tasks: lines }],
  }).entries;

/** Saves the submitted report again with these lines (a re-submit). */
async function resubmit(report, lines) {
  await reports.saveReport({
    user: report.user,
    reportId: report.id,
    entries: entriesOf(report, lines),
  });
}

const lineOf = (reportId, taskId) =>
  db('reportTasks as t')
    .join('reportEntries as e', 'e.id', 't.entryId')
    .where({ 'e.reportId': reportId, 't.projectTaskId': taskId })
    .first('t.id');

describe('from a report submit', () => {
  it("tells about a Blocked line on the submitter's own task, named after them, once", async () => {
    const task = await addTask(projects.acme, 'Stock sync', { assigneeId: people.simran.id });
    setNowForTests('2026-11-20T12:00:00Z');
    const lines = [{ title: 'Waiting on the API keys', status: 'blocked', projectTaskId: task }];
    const report = await submit(people.simran, lines);
    expect(await blocked()).toEqual([
      {
        userId: people.riya.id,
        title: 'Simran Kaur says a task is blocked',
        body: 'Stock sync · acme-store. Open it to help.',
        link: given(task),
      },
    ]);
    const { id } = await lineOf(report.id, task);
    setNowForTests('2026-11-20T13:00:00Z');
    await resubmit(report, [{ id, ...lines[0] }]);
    expect(await blocked()).toHaveLength(1);
  });

  it("says nothing when a re-submit keeps a line under a manager's newer In progress", async () => {
    const task = await addTask(projects.acme, 'Checkout fix', { assigneeId: people.simran.id });
    setNowForTests('2026-11-21T12:00:00Z');
    const line = { title: 'Checkout fix stuck', status: 'blocked', projectTaskId: task };
    const report = await submit(people.simran, [line]);
    await db('notifications').del();
    setNowForTests('2026-11-21T13:00:00Z');
    await set(people.riya, task, 'in_progress');
    setNowForTests('2026-11-21T14:00:00Z');
    const { id } = await lineOf(report.id, task);
    await resubmit(report, [
      { title: 'Forgot this one', status: 'done' },
      { id, ...line },
    ]);
    expect(await blocked()).toEqual([]);
    const status = await projectTasks.workStatusFor({ viewer: people.riya, taskIds: [task] });
    expect(status[task].status).toBe('in_progress');
  });

  it('says nothing for a draft or a 0-minute line', async () => {
    const task = await addTask(projects.acme, 'Planned only', { assigneeId: people.simran.id });
    const draft = await addReport(people.simran, '2026-10-28', {
      project: projects.acme,
      status: 'draft',
      lines: [],
    });
    const tasks = [{ title: 'Draft blocked', status: 'blocked', projectTaskId: task }];
    const entries = saveReportSchema.parse({
      entries: [{ id: draft.entryId, projectId: projects.acme.id, minutes: 30, tasks }],
    }).entries;
    await reports.saveReport({ user: viewer(people.simran), reportId: draft.id, entries });
    expect(await blocked()).toEqual([]);
    const planned = await addReport(people.simran, '2026-10-29', {
      project: projects.acme,
      status: 'draft',
      lines: [],
    });
    const withPlanned = saveReportSchema.parse({
      entries: [
        { id: planned.entryId, projectId: projects.acme.id, minutes: 0, tasks },
        { projectId: projects.side.id, minutes: 60, tasks: [{ title: 'Other', status: 'done' }] },
      ],
    }).entries;
    await reports.submitReport({
      user: viewer(people.simran),
      reportId: planned.id,
      entries: withPlanned,
    });
    expect(await db('dailyReports').where({ id: planned.id }).first('status')).toEqual({
      status: 'submitted',
    });
    expect(await blocked()).toEqual([]);
  });

  it('says nothing for an older day while a newer day says In progress', async () => {
    const task = await addTask(projects.acme, 'Old day', { assigneeId: people.simran.id });
    await addReport(people.simran, '2026-10-27', {
      project: projects.acme,
      lines: [{ taskId: task, status: 'in_progress' }],
    });
    await submit(people.simran, [{ title: 'Old', status: 'blocked', projectTaskId: task }], {
      date: '2026-10-26',
    });
    expect(await blocked()).toEqual([]);
  });

  it("says nothing for a Blocked line on someone else's task", async () => {
    const task = await addTask(projects.acme, 'Not yours', { assigneeId: people.simran.id });
    await submit(people.vishal, [{ title: 'Stuck on it', status: 'blocked', projectTaskId: task }]);
    expect(await blocked()).toEqual([]);
  });

  it("says nothing when an unlink brings back someone else's older Blocked", async () => {
    const anyone = await addTask(projects.acme, 'For anyone');
    await addReport(people.vishal, '2026-10-20', {
      project: projects.acme,
      lines: [{ taskId: anyone, status: 'blocked' }],
    });
    const line = { title: 'On it', status: 'in_progress', projectTaskId: anyone };
    const report = await submit(people.simran, [line], { date: '2026-10-21' });
    const { id } = await lineOf(report.id, anyone);
    await resubmit(report, [{ id, title: 'On it', status: 'in_progress' }]);
    const status = await projectTasks.workStatusFor({ viewer: people.riya, taskIds: [anyone] });
    expect(status[anyone]).toMatchObject({ status: 'blocked', byId: people.vishal.id });
    expect(await blocked()).toEqual([]);
  });

  it('sends one of each for a Done line and a Blocked line in one report', async () => {
    const finished = await addTask(projects.acme, 'Order emails', { assigneeId: people.simran.id });
    const stuck = await addTask(projects.acme, 'Stock feed', { assigneeId: people.simran.id });
    await submit(people.simran, [
      { title: 'Order emails done', status: 'done', projectTaskId: finished },
      { title: 'Stock feed waits on the supplier', status: 'blocked', projectTaskId: stuck },
    ]);
    expect(await noticesOf(DONE)).toEqual([
      expect.objectContaining({ userId: people.riya.id, title: 'Simran Kaur says a task is done' }),
    ]);
    expect(await blocked()).toEqual([
      expect.objectContaining({ userId: people.riya.id, link: given(stuck) }),
    ]);
  });

  it('submits even when the notice fails', async () => {
    const task = await addTask(projects.acme, 'Failing notice', { assigneeId: people.simran.id });
    notifications.notify.mockRejectedValueOnce(new Error('The bell is down'));
    const report = await submit(people.simran, [
      { title: 'Blocked anyway', status: 'blocked', projectTaskId: task },
    ]);
    const stored = await db('dailyReports').where({ id: report.id }).first('status');
    expect(stored.status).toBe('submitted');
    expect(await blocked()).toEqual([]);
  });
});

describe('before migration 021', () => {
  beforeAll(async () => {
    await db.migrate.down({ name: '021_task_work_status.js' });
  });

  afterAll(async () => {
    await db.migrate.latest();
  });

  it('still tells about a report Blocked line; the Status control answers 503', async () => {
    const task = await addTask(projects.acme, 'Before 021', { assigneeId: people.simran.id });
    await submit(people.simran, [{ title: 'Stuck', status: 'blocked', projectTaskId: task }]);
    expect(await blocked()).toEqual([
      expect.objectContaining({
        userId: people.riya.id,
        title: 'Simran Kaur says a task is blocked',
        link: given(task),
      }),
    ]);
    let error = null;
    try {
      await set(people.simran, task, 'blocked');
    } catch (caught) {
      error = caught;
    }
    expect(error).toMatchObject({ code: 'UPDATE_NEEDED', status: 503 });
  });
});
