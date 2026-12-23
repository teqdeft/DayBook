// The reported-done notice (CONTRACT 29, The reported-done notice): from the Status control, the
// creator and the PM hear once per change (one row when the same person), each with their link,
// never the actor, never someone who can't manage the project now or is inactive; no reported-done
// notice for In progress or Blocked (Blocked has its own, blockedNotice.test.js); Done again after
// In progress tells again; a PM's Done on an Admin's task tells the Admin. From a report submit
// (the hook): only a new Done from the submitter's own line, never for a re-submit of the same
// line, a line moved under a manager's newer status, a draft, a 0-minute line, an older day,
// someone else's line or an unlink; a failing notice never fails the submit.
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

let people;
let projects;

const set = (user, id, status) => projectTasks.setWorkStatus({ user: viewer(user), id, status });
const given = (id) => `/my-tasks?view=given&tab=reported-done&task=${id}`;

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
  it("tells the creator who is also the PM once, with Given by me's link", async () => {
    const task = await addTask(projects.acme, 'Login page', { assigneeId: people.simran.id });
    const answer = await set(people.simran, task, 'done');
    expect(answer.toldNames).toEqual(['Riya Kapoor']);
    expect(await noticesOf()).toEqual([
      {
        userId: people.riya.id,
        title: 'Simran Kaur says a task is done',
        body: 'Login page · acme-store. Open it to complete it.',
        link: given(task),
      },
    ]);
  });

  it('tells an Admin creator and the PM apart, each with their link', async () => {
    const task = await addTask(projects.acme, 'Price list', {
      assigneeId: people.simran.id,
      createdBy: people.ceo.id,
    });
    const answer = await set(people.simran, task, 'done');
    expect(answer.toldNames.sort()).toEqual(['Arvind Menon', 'Riya Kapoor']);
    const links = Object.fromEntries((await noticesOf()).map((row) => [row.userId, row.link]));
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
    expect((await set(people.ceo, own, 'done')).toldNames).toEqual(['Riya Kapoor']);
    expect((await noticesOf())[0].link).toBe(`/my-tasks?tab=reported-done&task=${own}`);
    await db('notifications').del();
    const byRiya = await addTask(projects.acme, 'Riya says done', { assigneeId: people.simran.id });
    expect((await set(people.riya, byRiya, 'done')).toldNames).toEqual([]);
    expect(await noticesOf()).toEqual([]);
  });

  it("never tells a creator who can't manage the project now, or an inactive one", async () => {
    const gone = await createUser({ name: 'Gita Gone', role: 'pm', status: 'deactivated' });
    const moved = await createUser({ name: 'Mohan Moved', role: 'employee' });
    for (const creator of [gone, people.sanjay, moved]) {
      const task = await addTask(projects.acme, `By ${creator.name}`, {
        assigneeId: people.simran.id,
        createdBy: creator.id,
      });
      expect((await set(people.simran, task, 'done')).toldNames).toEqual(['Riya Kapoor']);
    }
    const userIds = (await noticesOf()).map((row) => row.userId);
    expect(new Set(userIds)).toEqual(new Set([people.riya.id]));
  });

  it('sends no reported-done notice for In progress or Blocked, and again for a new Done after In progress', async () => {
    const task = await addTask(projects.acme, 'Back and forth', { assigneeId: people.simran.id });
    await set(people.simran, task, 'in_progress');
    await set(people.simran, task, 'blocked');
    expect(await noticesOf()).toEqual([]);
    await set(people.simran, task, 'done');
    await set(people.riya, task, 'in_progress');
    await set(people.simran, task, 'done');
    expect(await noticesOf()).toHaveLength(2);
  });

  it('tells the Admin who gave a PM a task when the PM says it is done', async () => {
    const task = await addTask(projects.side, 'Side review', {
      assigneeId: people.riya.id,
      createdBy: people.ceo.id,
    });
    const answer = await set(people.riya, task, 'done');
    expect(answer.toldNames.sort()).toEqual(['Arvind Menon', 'Sanjay Kulkarni']);
    expect((await noticesOf()).find((row) => row.userId === people.ceo.id)).toMatchObject({
      title: 'Riya Kapoor says a task is done',
      link: given(task),
    });
  });
});

describe('from a report submit', () => {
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
    const entries = entriesOf(report, lines, minutes);
    await reports.submitReport({ user: report.user, reportId: report.id, entries });
    return report;
  }

  const entriesOf = (report, lines, minutes = 60) =>
    saveReportSchema.parse({
      entries: [{ id: report.entryId, projectId: projects.acme.id, minutes, tasks: lines }],
    }).entries;

  /** Saves the submitted report again with these lines (a re-submit). */
  async function resubmit(report, lines) {
    const entries = entriesOf(report, lines);
    await reports.saveReport({ user: report.user, reportId: report.id, entries });
  }

  const lineOf = (reportId, taskId) =>
    db('reportTasks as t')
      .join('reportEntries as e', 'e.id', 't.entryId')
      .where({ 'e.reportId': reportId, 't.projectTaskId': taskId })
      .first('t.id');

  it("tells the creator about a Done line on the submitter's own task, once", async () => {
    const task = await addTask(projects.acme, 'Stock sync', { assigneeId: people.simran.id });
    setNowForTests('2026-11-20T12:00:00Z');
    const lines = [{ title: 'Stock sync done', status: 'done', projectTaskId: task }];
    const report = await submit(people.simran, lines);
    expect(await noticesOf()).toEqual([
      {
        userId: people.riya.id,
        title: 'Simran Kaur says a task is done',
        body: 'Stock sync · acme-store. Open it to complete it.',
        link: given(task),
      },
    ]);
    const { id } = await lineOf(report.id, task);
    setNowForTests('2026-11-20T13:00:00Z');
    await resubmit(report, [{ id, ...lines[0] }]);
    expect(await noticesOf()).toHaveLength(1);
  });

  it("says nothing when a re-submit adds a line above it after a manager's In progress", async () => {
    const task = await addTask(projects.acme, 'Checkout fix', { assigneeId: people.simran.id });
    setNowForTests('2026-11-21T12:00:00Z');
    const line = { title: 'Checkout fix done', status: 'done', projectTaskId: task };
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
    expect(await noticesOf()).toEqual([]);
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
    const entries = saveReportSchema.parse({
      entries: [
        {
          id: draft.entryId,
          projectId: projects.acme.id,
          minutes: 30,
          tasks: [{ title: 'Draft done', status: 'done', projectTaskId: task }],
        },
      ],
    }).entries;
    await reports.saveReport({ user: viewer(people.simran), reportId: draft.id, entries });
    expect(await noticesOf()).toEqual([]);
    // A planned (0-minute) line next to a worked project, submitted through the hook, never counts.
    const planned = await addReport(people.simran, '2026-10-29', {
      project: projects.acme,
      status: 'draft',
      lines: [],
    });
    const withPlanned = saveReportSchema.parse({
      entries: [
        {
          id: planned.entryId,
          projectId: projects.acme.id,
          minutes: 0,
          tasks: [{ title: 'Planned work', status: 'in_progress', projectTaskId: task }],
        },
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
    expect(await noticesOf()).toEqual([]);
    const status = await projectTasks.workStatusFor({ viewer: people.riya, taskIds: [task] });
    expect(status[task].status).toBe('pending');
  });

  it('says nothing for an older day while a newer day says In progress', async () => {
    const task = await addTask(projects.acme, 'Old day', { assigneeId: people.simran.id });
    await addReport(people.simran, '2026-10-27', {
      project: projects.acme,
      lines: [{ taskId: task, status: 'in_progress' }],
    });
    await submit(people.simran, [{ title: 'Old', status: 'done', projectTaskId: task }], {
      date: '2026-10-26',
    });
    expect(await noticesOf()).toEqual([]);
  });

  it("says nothing for a Done line on someone else's task", async () => {
    const task = await addTask(projects.acme, 'Not yours', { assigneeId: people.simran.id });
    await submit(people.vishal, [{ title: 'Did it', status: 'done', projectTaskId: task }]);
    expect(await noticesOf()).toEqual([]);
  });

  it("says nothing when an unlink brings back someone else's older Done", async () => {
    const anyone = await addTask(projects.acme, 'For anyone');
    await addReport(people.vishal, '2026-10-20', {
      project: projects.acme,
      lines: [{ taskId: anyone, status: 'done' }],
    });
    const line = { title: 'On it', status: 'in_progress', projectTaskId: anyone };
    const report = await submit(people.simran, [line], { date: '2026-10-21' });
    const { id } = await lineOf(report.id, anyone);
    await resubmit(report, [{ id, title: 'On it', status: 'in_progress' }]);
    const status = await projectTasks.workStatusFor({ viewer: people.riya, taskIds: [anyone] });
    expect(status[anyone]).toMatchObject({ status: 'done', byId: people.vishal.id });
    expect(await noticesOf()).toEqual([]);
  });

  it('submits even when the notice fails', async () => {
    const task = await addTask(projects.acme, 'Failing notice', { assigneeId: people.simran.id });
    notifications.notify.mockRejectedValueOnce(new Error('The bell is down'));
    const report = await submit(people.simran, [
      { title: 'Done anyway', status: 'done', projectTaskId: task },
    ]);
    const stored = await db('dailyReports').where({ id: report.id }).first('status');
    expect(stored.status).toBe('submitted');
    expect(await noticesOf()).toEqual([]);
  });
});
