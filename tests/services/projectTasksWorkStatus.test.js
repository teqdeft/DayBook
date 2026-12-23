// The work status (CONTRACT 29, The work status rule, Who may set it, and the route): setWorkStatus
// per role (Who sees and does what), its errors in order (404, 403, then the task's state), no write
// for the same status, the audit line; the rule with real report rows (submitted, draft, 0-minute,
// re-submits that move or keep the line time, a tie), whose lines count (the person, members on
// Anyone tasks, Admins), a reassign; the status route's answer, Reopen and Undo; and before
// migration 021 (rolled down at the end): reads as 1.13, the route's 503 for every status.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { reports } from '@/modules/reports';
import { setClosed } from '@/modules/reports/carryRepo';
import { saveReportSchema } from '@/modules/reports/schemas';
import { resetDatabase } from '../helpers/db.js';
import { TZ, addReport, addTask, makeWorld, setHand, viewer } from './workStatusKit.js';

let people;
let projects;

const set = (user, id, status) => projectTasks.setWorkStatus({ user: viewer(user), id, status });
const statusOf = async (id, as = people.riya) =>
  (await projectTasks.workStatusFor({ viewer: viewer(as), taskIds: [id] }))[id];
const message = {
  person: "Only the person this task is for, the project's PM or an Admin can change its status.",
  anyone: "Only the project's PM or an Admin can change the status of a task for anyone.",
};

async function refused(run, expected) {
  let error = null;
  try {
    await run();
  } catch (caught) {
    error = caught;
  }
  expect(error).toMatchObject(expected);
}

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-11-20T05:00:00Z');
  ({ people, projects } = await makeWorld());
});

afterAll(() => setNowForTests(null));

describe('setWorkStatus: who may set it', () => {
  it("lets the project's PM and any Admin set any open task, Anyone tasks too", async () => {
    const { acme } = projects;
    const forSimran = await addTask(acme, 'Login page', { assigneeId: people.simran.id });
    const anyone = await addTask(acme, 'SEO meta tags');
    // CONTRACT 30: the CEO's Blocked tells Riya (the creator and PM); her own Blocked tells no one.
    for (const [user, id, status, toldNames] of [
      [people.riya, forSimran, 'in_progress', []],
      [people.ceo, forSimran, 'blocked', ['Riya Kapoor']],
      [people.riya, anyone, 'blocked', []],
      [people.meera, anyone, 'in_progress', []],
    ]) {
      const answer = await set(user, id, status);
      expect(answer).toMatchObject({ id, status: 'open', changed: true, toldNames });
      expect(answer.workStatus).toMatchObject({ status, source: 'hand', byId: user.id });
    }
  });

  it("lets the task's person set it in any role while a member: employee, HR, another PM", async () => {
    const { acme, side } = projects;
    const own = await addTask(acme, 'Shipping options', { assigneeId: people.simran.id });
    const hrOwn = await addTask(acme, 'Leave form copy', { assigneeId: people.neha.id });
    const pmOwn = await addTask(side, 'Side review', { assigneeId: people.riya.id });
    expect((await set(people.simran, own, 'in_progress')).workStatus.status).toBe('in_progress');
    expect((await set(people.neha, hrOwn, 'blocked')).workStatus.status).toBe('blocked');
    expect((await set(people.riya, pmOwn, 'done')).workStatus).toMatchObject({
      status: 'done',
      source: 'hand',
      byName: 'Riya Kapoor',
    });
  });

  it('answers 404 to someone who may not open the task, 403 to someone who may only read it', async () => {
    const { acme } = projects;
    const forVishal = await addTask(acme, 'API for leave form', { assigneeId: people.vishal.id });
    const anyone = await addTask(acme, 'Permissions check');
    const notFound = { code: 'NOT_FOUND', message: "We couldn't find that task." };
    await refused(() => set(people.simran, forVishal, 'done'), notFound); // a member, not hers
    await refused(() => set(people.hrOff, forVishal, 'done'), notFound); // HR not on it
    await refused(
      () => set({ ...people.vishal, status: 'deactivated' }, forVishal, 'done'),
      notFound,
    );
    await refused(() => set(people.riya, 999999, 'done'), notFound);
    await refused(() => set(people.vishal, anyone, 'done'), {
      code: 'FORBIDDEN',
      message: message.anyone,
    });
    await refused(() => set(people.sanjay, forVishal, 'done'), {
      code: 'FORBIDDEN',
      message: message.person,
    });
  });

  it('refuses a PM taken off the project and a pm_id holder whose role is employee', async () => {
    const { paused } = projects;
    const task = await addTask(paused, 'Paused work', { assigneeId: people.simran.id });
    await db('projects').where({ id: paused.id }).update({ pmId: people.sanjay.id });
    await refused(() => set(people.riya, task, 'blocked'), { code: 'FORBIDDEN' });
    await db('projects').where({ id: paused.id }).update({ pmId: people.rohit.id });
    const forHolder = await addTask(paused, 'Holder task', { assigneeId: people.rohit.id });
    await refused(() => set(people.rohit, forHolder, 'done'), { code: 'NOT_FOUND' });
    await db('projects').where({ id: paused.id }).update({ pmId: people.riya.id });
  });

  it('checks the state after who: done task 409 for the person and a manager, 403 for others', async () => {
    const { acme, finished, paused } = projects;
    const done = await addTask(acme, 'Contact page', {
      assigneeId: people.simran.id,
      status: 'done',
      doneAt: new Date('2026-11-19T05:00:00Z'),
      doneBy: people.riya.id,
    });
    const completed = { code: 'TASK_COMPLETED', status: 409 };
    await refused(() => set(people.simran, done, 'in_progress'), completed);
    await refused(() => set(people.riya, done, 'in_progress'), {
      ...completed,
      message: "This task is already completed, so its status can't change.",
    });
    await refused(() => set(people.sanjay, done, 'in_progress'), { code: 'FORBIDDEN' });
    const closed = await addTask(finished, 'Final check', { assigneeId: people.simran.id });
    for (const user of [people.simran, people.riya]) {
      await refused(() => set(user, closed, 'done'), {
        code: 'PROJECT_NOT_ACTIVE',
        status: 409,
        message: "This project is completed, so task statuses can't change.",
      });
    }
    const held = await addTask(paused, 'On hold work', { assigneeId: people.simran.id });
    expect((await set(people.simran, held, 'blocked')).changed).toBe(true);
  });

  it('writes nothing for the status the task already has, and one audit line for a change', async () => {
    const task = await addTask(projects.acme, 'Audit me', { assigneeId: people.simran.id });
    const audits = () =>
      db('auditLogs').where({ action: 'project_task.work_status', entityId: task });
    const first = await set(people.simran, task, 'blocked');
    expect(first.changed).toBe(true);
    const again = await set(people.simran, task, 'blocked');
    expect(again).toMatchObject({ changed: false, toldNames: [] });
    expect(again.workStatus.status).toBe('blocked');
    const rows = await audits();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: people.simran.id, entityType: 'project_task' });
    expect(JSON.parse(rows[0].before)).toEqual({ workStatus: null });
    expect(JSON.parse(rows[0].after)).toEqual({ workStatus: 'blocked' });
    // A pending never set reads as pending: setting Pending on it writes nothing either.
    const fresh = await addTask(projects.acme, 'Fresh', { assigneeId: people.simran.id });
    expect((await set(people.simran, fresh, 'pending')).changed).toBe(false);
  });
});

describe('the rule with report rows', () => {
  it('counts a submitted line, never a draft line or a 0-minute line', async () => {
    const { acme } = projects;
    const task = await addTask(acme, 'Line rules', { assigneeId: people.simran.id });
    await addReport(people.simran, '2026-11-02', {
      project: acme,
      status: 'draft',
      lines: [{ taskId: task, status: 'in_progress' }],
    });
    await addReport(people.simran, '2026-11-03', {
      project: acme,
      minutes: 0,
      lines: [{ taskId: task, status: 'done' }],
    });
    expect(await statusOf(task)).toEqual({
      status: 'pending',
      source: 'none',
      on: null,
      byId: null,
      byName: null,
    });
    await addReport(people.simran, '2026-11-04', {
      project: acme,
      lines: [{ taskId: task, status: 'blocked' }],
    });
    expect(await statusOf(task)).toEqual({
      status: 'blocked',
      source: 'report',
      on: '2026-11-04',
      byId: people.simran.id,
      byName: 'Simran Kaur',
    });
  });

  it('gives a tie in the same second to the hand status', async () => {
    const task = await addTask(projects.acme, 'Tie', { assigneeId: people.simran.id });
    await addReport(people.simran, '2026-11-05', {
      project: projects.acme,
      submittedAt: '2026-11-05T13:00:00Z',
      lines: [{ taskId: task, status: 'done' }],
    });
    await setHand(task, 'in_progress', people.riya, '2026-11-05T13:00:00Z');
    expect((await statusOf(task)).status).toBe('in_progress');
    await setHand(task, 'in_progress', people.riya, '2026-11-05T12:59:59Z');
    expect((await statusOf(task)).status).toBe('done');
  });

  it('moves the line time only when a re-submit changes its status or link', async () => {
    const { acme } = projects;
    const user = viewer(people.simran);
    const task = await addTask(acme, 'Resubmits', { assigneeId: user.id });
    const report = await addReport(user, '2026-11-10', {
      project: acme,
      status: 'draft',
      lines: [],
    });
    const send = (tasks) =>
      saveReportSchema.parse({
        entries: [{ id: report.entryId, projectId: acme.id, minutes: 120, tasks }],
      }).entries;
    setNowForTests('2026-11-10T12:00:00Z');
    await reports.submitReport({
      user,
      reportId: report.id,
      entries: send([{ title: 'Shipping work', status: 'in_progress', projectTaskId: task }]),
    });
    const [line] = await db('reportTasks').where({ projectTaskId: task }).select('id', 'updatedAt');
    setNowForTests('2026-11-10T13:00:00Z');
    await set(people.riya, task, 'blocked');
    // A forgotten line added above it, new words and a timer note: the line keeps its time.
    setNowForTests('2026-11-10T14:00:00Z');
    await reports.saveReport({
      user,
      reportId: report.id,
      entries: send([
        { title: 'A forgotten line', status: 'done' },
        {
          id: line.id,
          title: 'Shipping work, fixed words',
          status: 'in_progress',
          projectTaskId: task,
          timerNote: 'Shipping work',
        },
      ]),
    });
    expect((await statusOf(task)).status).toBe('blocked');
    const kept = await db('reportTasks').where({ id: line.id }).first('updatedAt', 'title');
    expect(kept).toEqual({ updatedAt: line.updatedAt, title: 'Shipping work, fixed words' });
    // Closing the carried line later keeps it too.
    setNowForTests('2026-11-11T05:00:00Z');
    await setClosed(line.id, { carryClosedAt: new Date(), carryClosedReason: 'done' });
    expect((await db('reportTasks').where({ id: line.id }).first('updatedAt')).updatedAt).toEqual(
      line.updatedAt,
    );
    expect((await statusOf(task)).status).toBe('blocked');
    // A re-submit that changes the line's status moves its time to that submit.
    setNowForTests('2026-11-11T06:00:00Z');
    await reports.saveReport({
      user,
      reportId: report.id,
      entries: send([
        { title: 'A forgotten line', status: 'done' },
        { id: line.id, title: 'Shipping work, fixed words', status: 'done', projectTaskId: task },
      ]),
    });
    expect(await statusOf(task)).toMatchObject({
      status: 'done',
      source: 'report',
      on: '2026-11-10',
    });
    setNowForTests('2026-11-20T05:00:00Z');
  });

  it('counts the lines of the person, of members on Anyone tasks and of Admins only', async () => {
    const { acme } = projects;
    const forSimran = await addTask(acme, 'Author rule', { assigneeId: people.simran.id });
    const anyone = await addTask(acme, 'Anyone author rule');
    // Rohit isn't on acme-store, yet any active project can be picked in a report.
    await addReport(people.rohit, '2026-11-06', {
      project: acme,
      lines: [
        { taskId: forSimran, status: 'done' },
        { taskId: anyone, status: 'done' },
      ],
    });
    expect((await statusOf(forSimran)).status).toBe('pending');
    expect((await statusOf(anyone)).status).toBe('pending');
    await addReport(people.vishal, '2026-11-05', {
      project: acme,
      lines: [{ taskId: anyone, status: 'in_progress' }],
    });
    // The newest day is Rohit's, which doesn't count: the last counted day is Vishal's.
    expect(await statusOf(anyone)).toMatchObject({ status: 'in_progress', byId: people.vishal.id });
    await addReport(people.meera, '2026-11-06', {
      project: acme,
      lines: [{ taskId: forSimran, status: 'blocked' }],
    });
    expect(await statusOf(forSimran)).toMatchObject({ status: 'blocked', byId: people.meera.id });
  });

  it("stops counting the earlier person's line and hand status after a reassign", async () => {
    const { acme } = projects;
    const task = await addTask(acme, 'Reassigned', { assigneeId: people.simran.id });
    await addReport(people.simran, '2026-11-07', {
      project: acme,
      lines: [{ taskId: task, status: 'done' }],
    });
    await setHand(task, 'blocked', people.simran, '2026-11-08T05:00:00Z');
    expect((await statusOf(task)).status).toBe('blocked');
    const edited = await projectTasks.update({
      user: viewer(people.riya),
      id: task,
      input: { assigneeId: people.vishal.id },
    });
    expect(edited.assigneeId).toBe(people.vishal.id);
    expect((await statusOf(task, people.vishal)).status).toBe('pending');
    await setHand(task, 'in_progress', people.riya, '2026-11-08T06:00:00Z');
    expect((await statusOf(task, people.vishal)).status).toBe('in_progress');
    // Simran taking an Anyone task keeps her own line on it.
    const anyone = await addTask(acme, 'Taken by Simran');
    await addReport(people.simran, '2026-11-09', {
      project: acme,
      lines: [{ taskId: anyone, status: 'in_progress' }],
    });
    await db('projectTasks').where({ id: anyone }).update({ assigneeId: people.simran.id });
    expect((await statusOf(anyone, people.simran)).status).toBe('in_progress');
  });

  it("cuts someone else's line to the word for a viewer without team.view", async () => {
    const anyone = await addTask(projects.acme, 'Cut for members');
    await addReport(people.vishal, '2026-11-04', {
      project: projects.acme,
      lines: [{ taskId: anyone, status: 'blocked' }],
    });
    expect(await statusOf(anyone, people.simran)).toEqual({
      status: 'blocked',
      source: 'report',
      on: null,
      byId: null,
      byName: null,
    });
    expect((await statusOf(anyone, people.vishal)).byName).toBe('Vishal Saini');
  });
});

describe('the status route: Mark done, Reopen and Undo', () => {
  const setStatus = (user, id, status, undo) =>
    projectTasks.setStatus({ user: viewer(user), id, status, undo });

  it('answers the work status (null when done), and Reopen of a Reported done task sets In progress', async () => {
    const task = await addTask(projects.acme, 'Reopen me', { assigneeId: people.simran.id });
    await set(people.simran, task, 'done');
    const done = await setStatus(people.riya, task, 'done');
    expect(done).toMatchObject({ status: 'done', workStatus: null });
    const reopened = await setStatus(people.riya, task, 'open');
    expect(reopened.workStatus).toMatchObject({
      status: 'in_progress',
      source: 'hand',
      byId: people.riya.id,
    });
    const audit = await db('auditLogs')
      .where({ action: 'project_task.reopen', entityId: task })
      .first('after');
    expect(JSON.parse(audit.after).workStatus).toBe('in_progress');
  });

  it('leaves an In progress task as it was on Reopen, and a Reported done one on Undo', async () => {
    const working = await addTask(projects.acme, 'Still working', { assigneeId: people.simran.id });
    await set(people.simran, working, 'in_progress');
    await setStatus(people.riya, working, 'done');
    expect((await setStatus(people.riya, working, 'open')).workStatus).toMatchObject({
      status: 'in_progress',
      byId: people.simran.id,
    });
    const said = await addTask(projects.acme, 'Undo me', { assigneeId: people.simran.id });
    await set(people.simran, said, 'done');
    await setStatus(people.riya, said, 'done');
    const undone = await setStatus(people.riya, said, 'open', true);
    expect(undone.workStatus).toMatchObject({ status: 'done', byId: people.simran.id });
  });
});

describe('before migration 021', () => {
  beforeAll(async () => {
    await db.migrate.down({ name: '021_task_work_status.js' });
  });

  afterAll(async () => {
    await db.migrate.latest();
  });

  it('reads as 1.13 with no error and no 015 fallback; the route answers 503 for every status', async () => {
    const { acme } = projects;
    const task = await addTask(acme, 'Before 021', {
      assigneeId: people.simran.id,
      dueDate: '2026-11-30',
    });
    await addReport(people.simran, '2026-11-12', {
      project: acme,
      lines: [{ taskId: task, status: 'blocked' }],
    });
    expect((await statusOf(task)).status).toBe('blocked');
    const details = await projectTasks.getForViewer({ viewer: viewer(people.riya), id: task });
    expect(details).toMatchObject({ dueDate: '2026-11-30', workStatusReady: false });
    expect(details.workStatus.status).toBe('blocked');
    // My tasks reads too: the rows keep their due date, the chips come from the lines.
    const given = await projectTasks.listMine({
      viewer: viewer(people.riya),
      view: 'given',
      today: '2026-11-20',
      timeZone: TZ,
    });
    expect(given.workStatusReady).toBe(false);
    expect(given.rows.find((row) => row.id === task)).toMatchObject({
      dueDate: '2026-11-30',
      workStatus: { status: 'blocked', source: 'report' },
    });
    expect(await projectTasks.countReportedDone({ viewer: viewer(people.riya) })).toEqual(
      expect.any(Number),
    );
    for (const status of ['pending', 'in_progress', 'blocked', 'done']) {
      await refused(() => set(people.simran, task, status), {
        code: 'UPDATE_NEEDED',
        status: 503,
        message: 'This needs the latest database update. Ask an Admin.',
      });
    }
  });

  it('marks done, reopens and reassigns as 1.13', async () => {
    const task = await addTask(projects.acme, 'Old ways', { assigneeId: people.simran.id });
    const setStatus = (status) =>
      projectTasks.setStatus({ user: viewer(people.riya), id: task, status });
    expect((await setStatus('done')).workStatus).toBeNull();
    expect((await setStatus('open')).workStatus).toMatchObject({ status: 'pending' });
    const edited = await projectTasks.update({
      user: viewer(people.riya),
      id: task,
      input: { assigneeId: people.vishal.id },
    });
    expect(edited.assigneeId).toBe(people.vishal.id);
  });
});
