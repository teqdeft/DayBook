// The one open-lines read (CONTRACT 30, Modules, listOpenLines; Words, Open line): one person and
// many in one query; no ids, no query; more than 1,000 refused; Admins and inactive people left
// out on request; inProgressBy; limit; the order; closed, carried and replaced lines left out
// (a later submitted line with the same title, any case and outer spaces, or the same linked task,
// on the same project or request), lines on completed tasks too; a same title on another project
// or in a draft replaces nothing; the 30-day lookback.
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { listOpenLines } from '@/modules/dashboard/openLinesRepo';
import { createUser, resetDatabase } from '../helpers/db.js';
import { createProject, createProjectRequest, createReport } from './dashboardKit.js';
import { addTask } from './workStatusKit.js';

const SINCE = '2026-10-21'; // 30 days before 20 November

let pm;
let alpha;
let beta;

/**
 * A report with its lines; a line's `taskId` links a task, `closed` closes it from the
 * suggestions (017). Returns the line ids in order.
 */
async function report(user, date, entries, options = {}) {
  const made = await createReport(user, date, { ...options, entries });
  const lines = entries.flatMap((entry) => entry.tasks ?? []);
  for (const [index, line] of lines.entries()) {
    const extra = {};
    if (line.taskId) extra.projectTaskId = line.taskId;
    if (line.closed) extra.carryClosedAt = new Date('2026-11-19T10:00:00Z');
    if (Object.keys(extra).length > 0) {
      await db('reportTasks').where({ id: made.taskIds[index] }).update(extra);
    }
  }
  return made.taskIds;
}

/** One entry on a project with these lines ({ title, status, firstReportedOn? }). */
const on = (project, tasks, minutes = 120) => ({ projectId: project.id, minutes, tasks });
const open = (userIds, more = {}) => listOpenLines({ userIds, since: SINCE, ...more });
const titles = (rows) => rows.map((row) => row.title);

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-11-20T05:00:00Z');
  pm = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false });
  alpha = await createProject(pm, { name: 'alpha', color: 'teal' });
  beta = await createProject(pm, { name: 'beta', color: 'orange' });
});

describe('who and how many', () => {
  it('reads one person, and many in one query', async () => {
    const vera = await createUser({ name: 'Vera Saini', avatarUrl: '/avatars/vera.png' });
    const omar = await createUser({ name: 'Omar Khan' });
    const [veraLine] = await report(vera, '2026-11-18', [
      on(alpha, [
        { title: 'API for leave form', status: 'in_progress', firstReportedOn: '2026-11-12' },
      ]),
    ]);
    await report(omar, '2026-11-19', [on(beta, [{ title: 'Schema markup', status: 'blocked' }])]);
    expect(await open([vera.id])).toEqual([
      {
        id: veraLine,
        title: 'API for leave form',
        status: 'in_progress',
        firstReportedOn: '2026-11-12',
        projectTaskId: null,
        workDate: '2026-11-18',
        userId: vera.id,
        userName: 'Vera Saini',
        avatarUrl: '/avatars/vera.png',
        projectId: alpha.id,
        requestId: null,
        projectPmId: pm.id,
        projectName: 'alpha',
        color: 'teal',
      },
    ]);
    const queries = [];
    const listen = (query) => queries.push(query.sql);
    db.on('query', listen);
    let both;
    try {
      both = await open([omar.id, vera.id, vera.id]);
    } finally {
      db.off('query', listen);
    }
    expect(titles(both)).toEqual(['API for leave form', 'Schema markup']);
    expect(both[1]).toMatchObject({ userName: 'Omar Khan', status: 'blocked', color: 'orange' });
    expect(queries).toHaveLength(1);
  });

  it('answers [] with no query for no valid id, and refuses more than 1,000', async () => {
    const queries = [];
    const listen = (query) => queries.push(query.sql);
    db.on('query', listen);
    try {
      expect(await open([])).toEqual([]);
      expect(await open([0, -3, 'x', 1.5])).toEqual([]);
    } finally {
      db.off('query', listen);
    }
    expect(queries).toEqual([]);
    const many = Array.from({ length: 1001 }, (_, index) => index + 1);
    await expect(open(many)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Read open lines for up to 1000 people at a time.',
    });
    expect(await open(many.slice(0, 1000))).toEqual(expect.any(Array));
  });

  it('leaves Admins out for a PM viewer, and inactive people when asked', async () => {
    const admin = await createUser({ name: 'Meera Pillai', role: 'admin' });
    const gone = await createUser({ name: 'Gita Gone', status: 'deactivated' });
    const kept = await createUser({ name: 'Kabir Kept' });
    for (const person of [admin, gone, kept]) {
      await report(person, '2026-11-18', [
        on(alpha, [{ title: `${person.name} line`, status: 'in_progress' }]),
      ]);
    }
    const ids = [admin.id, gone.id, kept.id];
    expect(titles(await open(ids))).toHaveLength(3);
    expect(titles(await open(ids, { withAdmins: false }))).toEqual([
      'Gita Gone line',
      'Kabir Kept line',
    ]);
    expect(titles(await open(ids, { activeOnly: true }))).toEqual([
      'Meera Pillai line',
      'Kabir Kept line',
    ]);
  });
});

describe('which lines and in what order', () => {
  it('inProgressBy keeps every blocked line and in-progress lines first reported by that day', async () => {
    const vera = await createUser({ name: 'Vera Again' });
    await report(vera, '2026-11-19', [
      on(alpha, [
        { title: 'New and blocked', status: 'blocked', firstReportedOn: '2026-11-19' },
        { title: 'Old in progress', status: 'in_progress', firstReportedOn: '2026-11-10' },
        { title: 'On the day', status: 'in_progress', firstReportedOn: '2026-11-17' },
        { title: 'New in progress', status: 'in_progress', firstReportedOn: '2026-11-18' },
        { title: 'Done today', status: 'done', firstReportedOn: '2026-11-01' },
      ]),
    ]);
    expect(titles(await open([vera.id], { inProgressBy: '2026-11-17' }))).toEqual([
      'Old in progress',
      'On the day',
      'New and blocked',
    ]);
  });

  it('orders by first report, then the latest day, then the line; limit cuts the list', async () => {
    const omar = await createUser({ name: 'Omar Again' });
    await report(omar, '2026-11-17', [
      on(alpha, [
        { title: 'C', status: 'in_progress', firstReportedOn: '2026-11-05' },
        { title: 'D', status: 'blocked', firstReportedOn: '2026-11-05' },
      ]),
    ]);
    await report(omar, '2026-11-18', [
      on(beta, [{ title: 'A', status: 'in_progress', firstReportedOn: '2026-11-05' }]),
    ]);
    await report(omar, '2026-11-19', [
      on(beta, [{ title: 'B', status: 'in_progress', firstReportedOn: '2026-11-01' }]),
    ]);
    expect(titles(await open([omar.id]))).toEqual(['B', 'C', 'D', 'A']);
    expect(titles(await open([omar.id], { limit: 2 }))).toEqual(['B', 'C']);
  });

  it('leaves out closed and carried lines, and lines before the 30 days', async () => {
    const sara = await createUser({ name: 'Sara Shah' });
    await report(sara, '2026-10-20', [on(alpha, [{ title: 'Too old', status: 'blocked' }])]);
    await report(sara, '2026-10-21', [on(alpha, [{ title: 'Just in', status: 'blocked' }])]);
    await report(sara, '2026-11-16', [
      on(alpha, [{ title: 'Closed one', status: 'in_progress', closed: true }]),
    ]);
    const [carried] = await report(sara, '2026-11-17', [
      on(alpha, [{ title: 'Carried one', status: 'blocked' }]),
    ]);
    const [, next] = await report(sara, '2026-11-19', [
      on(alpha, [
        { title: 'Something else', status: 'done' },
        { title: 'Carried, renamed', status: 'in_progress', carriedFromTaskId: carried },
      ]),
    ]);
    const rows = await open([sara.id]);
    expect(titles(rows)).toEqual(['Just in', 'Carried, renamed']);
    expect(rows[1]).toMatchObject({ id: next, workDate: '2026-11-19', status: 'in_progress' });
  });
});

describe('replaced and completed lines', () => {
  it("lists 1.14's open lines minus replaced ones and ones on completed tasks", async () => {
    const nina = await createUser({ name: 'Nina Rao' });
    const request = await createProjectRequest(nina, { name: 'Logo refresh' });
    const linked = await addTask(alpha, 'Checkout fix');
    const finished = await addTask(alpha, 'Price list', { status: 'done' });
    const stillOpen = await addTask(beta, 'Stock feed');
    await report(nina, '2026-11-16', [
      on(alpha, [
        { title: 'Login page', status: 'in_progress' },
        { title: 'Checkout fix stuck', status: 'blocked', taskId: linked },
        { title: 'Price list', status: 'in_progress', taskId: finished },
        { title: 'Same title elsewhere', status: 'in_progress' },
        { title: 'Typed again in a draft', status: 'blocked' },
      ]),
      {
        projectRequestId: request.id,
        minutes: 60,
        tasks: [{ title: 'Logo ideas', status: 'blocked' }],
      },
      on(beta, [{ title: 'Stock feed waits', status: 'blocked', taskId: stillOpen }]),
    ]);
    // A later day types three of them again: the same title in another case with outer spaces,
    // the same task under a new title, the request's line; and the same title on another project.
    await report(nina, '2026-11-18', [
      on(alpha, [
        { title: '  LOGIN PAGE ', status: 'done' },
        { title: 'Checkout fix, second try', status: 'in_progress', taskId: linked },
      ]),
      {
        projectRequestId: request.id,
        minutes: 30,
        tasks: [{ title: 'logo ideas', status: 'done' }],
      },
      on(beta, [{ title: 'Same title elsewhere', status: 'done' }]),
    ]);
    await report(
      nina,
      '2026-11-19',
      [on(alpha, [{ title: 'Typed again in a draft', status: 'done' }])],
      { status: 'draft' },
    );
    const rows = await open([nina.id]);
    expect(titles(rows)).toEqual([
      'Same title elsewhere',
      'Typed again in a draft',
      'Stock feed waits',
      'Checkout fix, second try',
    ]);
    expect(rows.map((row) => row.projectTaskId)).toEqual([null, null, stillOpen, linked]);
    await db('projectTasks').where({ id: linked }).update({ status: 'done' });
    expect(titles(await open([nina.id]))).toEqual([
      'Same title elsewhere',
      'Typed again in a draft',
      'Stock feed waits',
    ]);
  });
});
