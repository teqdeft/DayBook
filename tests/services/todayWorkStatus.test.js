// Today's Priority tasks with the work status (CONTRACT 29, Today; Tests, W), against the real
// modules: each row carries `workStatus` from projectTasks.workStatusFor for the person (their
// own line with its day, Pending without one); an Anyone task's chip from another member's line
// is the word only (the privacy cut), while its author sees the day; a draft line (a to-do tick)
// never changes a chip; a task the person reports done stays (it is still open) and leaves Today
// once a manager completes it; before migration 021 the page still loads and the chips come from
// the reports alone. CONTRACT 30: overdue rows first, then due today, a Reported done row in its
// usual place.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';
import { addMembers, createProject, createReport } from './dashboardKit.js';
import { createTask } from './projectFilesKit.js';

const { loadToday } = await import('@/app/(app)/today/todayData.js');

const NOW = '2026-12-08T06:30:00Z'; // Tuesday 8 December 2026, noon in Kolkata
const TODAY = '2026-12-08';
const IP = '10.0.0.1';

let pm;
let vishal;
let simran;
let project;
const t = {};

const rowsOf = async (user) => (await loadToday({ user, ip: null })).priority.rows;
const statusOf = (rows, task) => rows.find((row) => row.id === task.id)?.workStatus;
const PENDING = { status: 'pending', source: 'none', on: null, byId: null, byName: null };

/** A report of `user` on `date` with one line per [task, status], linked to the task. */
async function lines(user, date, list, status = 'submitted') {
  const tasks = list.map(([, lineStatus]) => ({ title: 'Work', status: lineStatus }));
  const entries = [{ projectId: project.id, minutes: 60, tasks }];
  const { taskIds } = await createReport(user, date, { status, entries });
  for (const [index, [task]] of list.entries()) {
    await db('reportTasks').where({ id: taskIds[index] }).update({ projectTaskId: task.id });
  }
}

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(NOW);
  await setSettings({ timezone: 'Asia/Kolkata' });
  pm = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false });
  vishal = await createUser({ name: 'Vishal Saini' });
  simran = await createUser({ name: 'Simran Kaur' });
  project = await createProject(pm, { name: 'acme-store', color: 'green' });
  await addMembers(project, [vishal, simran]);
  const task = (title, extra) => createTask(project, { title, ...extra });
  t.own = await task('Fix the login page', { assigneeId: vishal.id, priority: 'p1' });
  t.quiet = await task('SEO meta tags', { assigneeId: vishal.id });
  t.anyone = await task('Product image zoom', { priority: 'p3' });
  t.others = await task('Payment settings page', { assigneeId: simran.id });
  await lines(vishal, '2026-12-07', [[t.own, 'in_progress']]);
  await lines(simran, '2026-12-07', [
    [t.anyone, 'blocked'],
    [t.others, 'in_progress'],
  ]);
});

afterAll(async () => {
  await db.migrate.latest();
});

describe("Today's priority rows", () => {
  it("carry each task's work status, Pending without one", async () => {
    const rows = await rowsOf(vishal);
    expect(rows.map((row) => row.title).sort()).toEqual(
      ['Fix the login page', 'Product image zoom', 'SEO meta tags'].sort(),
    );
    expect(statusOf(rows, t.own)).toEqual({
      status: 'in_progress',
      source: 'report',
      on: '2026-12-07',
      byId: vishal.id,
      byName: 'Vishal Saini',
    });
    expect(statusOf(rows, t.quiet)).toEqual(PENDING);
    // The window says "Set by you" and "From your report" to the person (viewerId).
    expect((await loadToday({ user: vishal, ip: null })).priority.viewerId).toBe(vishal.id);
  });

  it("give an Anyone task's chip from another member's line as the word only", async () => {
    const rows = await rowsOf(vishal);
    expect(statusOf(rows, t.anyone)).toEqual({
      status: 'blocked',
      source: 'report',
      on: null,
      byId: null,
      byName: null,
    });
    expect(JSON.stringify(rows)).not.toContain('Simran');
    // Its author sees her own line in full.
    expect(statusOf(await rowsOf(simran), t.anyone)).toEqual({
      status: 'blocked',
      source: 'report',
      on: '2026-12-07',
      byId: simran.id,
      byName: 'Simran Kaur',
    });
  });

  it('never change with a draft line (a ticked to-do counts only once submitted)', async () => {
    await lines(
      vishal,
      TODAY,
      [
        [t.quiet, 'done'],
        [t.own, 'done'],
      ],
      'draft',
    );
    const rows = await rowsOf(vishal);
    expect(statusOf(rows, t.quiet)).toEqual(PENDING);
    expect(statusOf(rows, t.own)).toMatchObject({ status: 'in_progress', on: '2026-12-07' });
  });

  it('keep a task the person reports done, and lose it once a manager completes it', async () => {
    const saved = await projectTasks.setWorkStatus({
      user: vishal,
      id: t.quiet.id,
      status: 'done',
      ip: IP,
    });
    expect(saved).toMatchObject({ status: 'open', changed: true });
    const rows = await rowsOf(vishal);
    expect(statusOf(rows, t.quiet)).toEqual({
      status: 'done',
      source: 'hand',
      on: TODAY,
      byId: vishal.id,
      byName: 'Vishal Saini',
    });
    await projectTasks.setStatus({ user: pm, id: t.quiet.id, status: 'done', ip: IP });
    const after = await rowsOf(vishal);
    expect(after.find((row) => row.id === t.quiet.id)).toBeUndefined();
    expect(after.map((row) => row.title)).toContain('Fix the login page');
  });

  it('put the overdue rows first, then due today; a Reported done row keeps its place', async () => {
    const neel = await createUser({ name: 'Neel Shah' });
    await addMembers(project, [neel]);
    const task = (title, extra) => createTask(project, { title, assigneeId: neel.id, ...extra });
    await task('Header nav', { priority: 'p1' });
    await task('Product page copy', { dueDate: TODAY });
    const said = await task('Order confirmation page', { dueDate: '2026-12-07' });
    await task('Later thing', { dueDate: '2026-12-20' });
    await task('Fix the cart total', { priority: 'p3', dueDate: '2026-12-04' });
    await projectTasks.setWorkStatus({ user: neel, id: said.id, status: 'done', ip: IP });
    const rows = await rowsOf(neel);
    expect(rows.map((row) => row.title)).toEqual([
      'Fix the cart total',
      'Product page copy',
      'Header nav',
      'Order confirmation page',
      'Later thing',
      'Product image zoom',
    ]);
    expect(statusOf(rows, said)).toMatchObject({ status: 'done', source: 'hand' });
  });

  it('still load before migration 021, the chips from the reports alone', async () => {
    await projectTasks.setWorkStatus({ user: vishal, id: t.own.id, status: 'blocked', ip: IP });
    expect(statusOf(await rowsOf(vishal), t.own)).toMatchObject({ status: 'blocked' });
    await db.migrate.down({ name: '021_task_work_status.js' });
    try {
      const rows = await rowsOf(vishal);
      expect(statusOf(rows, t.own)).toMatchObject({
        status: 'in_progress',
        source: 'report',
        on: '2026-12-07',
      });
      expect(statusOf(rows, t.anyone)).toMatchObject({ status: 'blocked', on: null });
    } finally {
      await db.migrate.latest();
    }
  });
});
