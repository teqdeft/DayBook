// My tasks and the badge (CONTRACT 28): listMine lists the viewer's open tasks on Active and On hold
// projects they are a member of or manage (the PM's own projects, another PM's project they are a
// member of with canManage false, any project for an Admin), by due date (none last), P1 to P3,
// then oldest; Completed projects, done tasks, Anyone tasks and projects someone was taken off are
// left out; countMineDue counts overdue plus today, not tomorrow, in one query; employees, HR and
// deactivated people get nothing. 1.14 (CONTRACT 29): the MineList's rows (open, then completed),
// exact tab counts from hand and report statuses, Completed rows of the period from the company's
// midnight (a Completed project's included), `completedMore` past 200, the projects list and the
// counts over all projects (`countsAllProjects`: a chosen project's empty tab says its own words).
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { createUser, resetDatabase } from '../helpers/db.js';
import { addMembers, createProject } from './dashboardKit.js';
import { TZ, addReport, at, setHand } from './workStatusKit.js';

vi.mock('@/modules/reports', () => ({
  reports: {
    hasEntriesForProjectRequest: vi.fn(async () => false),
    moveProjectRequestEntries: vi.fn(async () => 0),
  },
}));

const T0 = '2026-11-23T05:00:00Z';
const TODAY = '2026-11-23';

let ceo; // Admin, not a member anywhere
let meera; // Admin, member of acme-store
let riya; // PM of acme-store and paused; member of pia's project
let pia; // PM of side
let vishal;
let hr;
let acme;
let paused; // on hold
let done; // completed
let side; // pia's project, riya is a member
let internal; // pia's project, nobody's member
const ids = {};

/** A task row straight into the table, so its created time and status can be set. */
async function task(project, title, overrides = {}) {
  const [id] = await db('projectTasks').insert({
    projectId: project.id,
    title,
    priority: 'p2',
    status: 'open',
    assigneeId: riya.id,
    createdBy: project.pmId,
    updatedBy: project.pmId,
    createdAt: new Date('2026-11-01T05:00:00Z'),
    updatedAt: new Date('2026-11-01T05:00:00Z'),
    ...overrides,
  });
  ids[title] = id;
  return id;
}

/** The titles of the open rows (listMine puts them first, in their order). */
const titles = (result) =>
  result.rows.filter((row) => row.status === 'open').map((row) => row.title);

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(T0);
  ceo = await createUser({ name: 'Arvind Menon', role: 'admin', tracksAttendance: false });
  meera = await createUser({ name: 'Meera Pillai', role: 'admin' });
  riya = await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false });
  pia = await createUser({ name: 'Pia Manager', role: 'pm', tracksAttendance: false });
  vishal = await createUser({ name: 'Vishal Saini' });
  hr = await createUser({ name: 'Neha Kapoor', role: 'hr' });
  acme = await createProject(riya, { name: 'acme-store', color: 'teal' });
  paused = await createProject(riya, { name: 'paused', status: 'on_hold' });
  done = await createProject(riya, { name: 'finished', status: 'completed' });
  side = await createProject(pia, { name: 'side' });
  internal = await createProject(pia, { name: 'internal-tool' });
  await addMembers(acme, [vishal, meera]);
  await addMembers(side, [riya]);

  await task(acme, 'Overdue P2', { dueDate: '2026-11-20' });
  await task(acme, 'Today P1', { dueDate: TODAY, priority: 'p1' });
  await task(acme, 'Today P3', { dueDate: TODAY, priority: 'p3' });
  await task(acme, 'Tomorrow', { dueDate: '2026-11-24' });
  await task(acme, 'No date old', { createdAt: new Date('2026-10-01T05:00:00Z') });
  await task(acme, 'No date new');
  await task(paused, 'On hold task', { dueDate: '2026-11-22' });
  await task(done, 'Completed project task', { dueDate: '2026-11-01' });
  await task(acme, 'Done task', { status: 'done', dueDate: '2026-11-01' });
  await task(acme, 'Anyone task', { assigneeId: null, dueDate: '2026-11-01' });
  await task(side, 'On side as a member', { dueDate: '2026-12-01' });
  await task(internal, 'Approve the hosting invoice', { assigneeId: ceo.id, dueDate: TODAY });
  await task(acme, 'Meera took it', { assigneeId: meera.id });
  await task(acme, 'For Vishal', { assigneeId: vishal.id, dueDate: TODAY });
});

describe('listMine', () => {
  it("lists the PM's tasks by due date, none last, then P1 to P3, then oldest", async () => {
    const mine = await projectTasks.listMine({ viewer: riya, today: TODAY });
    expect(titles(mine)).toEqual([
      'Overdue P2',
      'On hold task',
      'Today P1',
      'Today P3',
      'Tomorrow',
      'On side as a member',
      'No date old',
      'No date new',
    ]);
    expect(mine.openCapped).toBe(false);
  });

  it('gives each row its project and canManage (false on another PM project)', async () => {
    const mine = await projectTasks.listMine({ viewer: riya, today: TODAY });
    const row = (title) => mine.rows.find((item) => item.title === title);
    expect(row('Today P1')).toEqual({
      id: ids['Today P1'],
      projectId: acme.id,
      title: 'Today P1',
      priority: 'p1',
      status: 'open',
      phase: null,
      dueDate: TODAY,
      createdAt: expect.any(String),
      project: { id: acme.id, name: 'acme-store', color: 'teal', status: 'active' },
      canManage: true,
      assigneeId: riya.id,
      assignee: null,
      workStatus: { status: 'pending', source: 'none', on: null, byId: null, byName: null },
      done: null,
    });
    expect(row('On hold task').project.status).toBe('on_hold');
    expect(row('On side as a member').canManage).toBe(false);
  });

  it('lists a task an Admin took on a project they are not on (the CEO)', async () => {
    const mine = await projectTasks.listMine({ viewer: ceo, today: TODAY });
    expect(titles(mine)).toEqual(['Approve the hosting invoice']);
    expect(mine.rows[0].canManage).toBe(true);
    expect(titles(await projectTasks.listMine({ viewer: meera, today: TODAY }))).toEqual([
      'Meera took it',
    ]);
  });

  it('gives employees, HR, deactivated people and no one nothing', async () => {
    for (const viewer of [vishal, hr, { ...riya, status: 'deactivated' }, null]) {
      expect(await projectTasks.listMine({ viewer, today: TODAY })).toEqual({
        view: 'mine',
        rows: [],
        counts: {
          all: 0,
          pending: 0,
          'in-progress': 0,
          blocked: 0,
          'reported-done': 0,
          completed: 0,
        },
        countsAllProjects: {
          all: 0,
          pending: 0,
          'in-progress': 0,
          blocked: 0,
          'reported-done': 0,
          completed: 0,
        },
        projects: [],
        completedMore: false,
        openCapped: false,
        workStatusReady: false,
        projectId: null,
      });
    }
  });

  it('drops the tasks of a project the PM was taken off', async () => {
    await db('projectMembers').where({ projectId: side.id, userId: riya.id }).del();
    expect(titles(await projectTasks.listMine({ viewer: riya, today: TODAY }))).not.toContain(
      'On side as a member',
    );
    await addMembers(side, [riya]);
  });
});

describe('countMineDue', () => {
  it('counts overdue plus today (On hold in, Completed and done out), not tomorrow', async () => {
    expect(await projectTasks.countMineDue({ viewer: riya, today: TODAY })).toBe(4);
    expect(await projectTasks.countMineDue({ viewer: ceo, today: TODAY })).toBe(1);
    expect(await projectTasks.countMineDue({ viewer: meera, today: TODAY })).toBe(0);
    expect(await projectTasks.countMineDue({ viewer: riya, today: '2026-11-24' })).toBe(5);
  });

  it('runs one query, and none for people without My tasks', async () => {
    const sql = [];
    const record = (query) => sql.push(query.sql);
    db.on('query', record);
    await projectTasks.countMineDue({ viewer: riya, today: TODAY });
    const forRiya = sql.length;
    await projectTasks.countMineDue({ viewer: vishal, today: TODAY });
    await projectTasks.countMineDue({ viewer: hr, today: TODAY });
    await projectTasks.countMineDue({ viewer: riya, today: 'not a date' });
    db.removeListener('query', record);
    expect(forRiya).toBe(1);
    expect(sql).toHaveLength(1);
    expect(sql[0]).toMatch(/`project_tasks`/);
  });
});

describe('the MineList (1.14)', () => {
  const list = (options = {}) =>
    projectTasks.listMine({ viewer: riya, today: TODAY, timeZone: TZ, ...options });

  beforeAll(async () => {
    await setHand(ids['Today P1'], 'in_progress', riya, '2026-11-22T06:00:00Z');
    await setHand(ids.Tomorrow, 'blocked', riya, '2026-11-22T06:00:00Z');
    await addReport(riya, '2026-11-22', {
      project: acme,
      lines: [{ taskId: ids['No date old'], status: 'done' }],
    });
    const doneBy = { status: 'done', doneBy: vishal.id };
    await task(acme, 'Done this week', { ...doneBy, doneAt: at('2026-11-21T06:00:00Z') });
    await task(done, 'Done on the finished project', {
      ...doneBy,
      doneAt: at('2026-11-20T06:00:00Z'),
    });
    // Seven days from 23 Nov start at 17 Nov 00:00 in Kolkata, 16 Nov 18:30 UTC.
    await task(acme, 'Done at 18:29', { ...doneBy, doneAt: at('2026-11-16T18:29:00Z') });
    await task(acme, 'Done at 18:31', { ...doneBy, doneAt: at('2026-11-16T18:31:00Z') });
  });

  it('answers the open rows, then the completed ones, with exact counts and projects', async () => {
    const mine = await list({ period: '7d' });
    expect(mine.rows.map((row) => row.title)).toEqual([
      ...titles(mine),
      'Done this week',
      'Done on the finished project',
      'Done at 18:31',
    ]);
    expect(mine.counts).toEqual({
      all: 11,
      pending: 5,
      'in-progress': 1,
      blocked: 1,
      'reported-done': 1,
      completed: 3,
    });
    expect(mine).toMatchObject({ view: 'mine', workStatusReady: true, completedMore: false });
    expect(mine.projects).toEqual([
      { id: acme.id, name: 'acme-store', status: 'active' },
      { id: done.id, name: 'finished', status: 'completed' },
      { id: paused.id, name: 'paused', status: 'on_hold' },
      { id: side.id, name: 'side', status: 'active' },
    ]);
    const finished = mine.rows.find((row) => row.title === 'Done on the finished project');
    expect(finished).toMatchObject({
      workStatus: null,
      assignee: null,
      done: { on: '2026-11-20', byId: vishal.id, byName: 'Vishal Saini' },
    });
    const reported = mine.rows.find((row) => row.title === 'No date old');
    expect(reported.workStatus).toMatchObject({
      status: 'done',
      source: 'report',
      on: '2026-11-22',
    });
  });

  it('reads the period from the company midnight, and All time without a bound', async () => {
    expect((await list({ period: '30d' })).counts.completed).toBe(4);
    // All time also has the old done task that never had a done time.
    expect((await list({ period: 'all' })).counts.completed).toBe(5);
    expect((await list({ period: 'no such period' })).counts.completed).toBe(4);
    expect((await list({ completed: false })).counts.completed).toBe(0);
  });

  it('filters by a project the view holds, and keeps one with no rows', async () => {
    const onSide = await list({ projectId: side.id });
    expect(onSide.rows.map((row) => row.title)).toEqual(['On side as a member']);
    expect(onSide.counts.all).toBe(1);
    expect(onSide.projects).toHaveLength(4);
    const empty = await createProject(riya, { name: 'empty' });
    expect(await list({ projectId: empty.id })).toMatchObject({ rows: [], projectId: empty.id });
    expect((await list({ projectId: internal.id })).projectId).toBeNull();
  });

  it('answers the counts over all projects too, whatever project is chosen', async () => {
    const all = await list();
    expect(all.countsAllProjects).toEqual(all.counts);
    const onSide = await list({ projectId: side.id });
    expect(onSide.counts).toMatchObject({ all: 1, pending: 1, blocked: 0, completed: 0 });
    expect(onSide.countsAllProjects).toEqual(all.counts);
    expect(onSide.countsAllProjects).toMatchObject({ blocked: 1, 'in-progress': 1 });
  });

  it('says completedMore past 200 and keeps the count exact', async () => {
    const rows = Array.from({ length: 205 }, (_, index) => ({
      projectId: acme.id,
      title: `Old work ${index}`,
      priority: 'p3',
      status: 'done',
      assigneeId: meera.id,
      createdBy: riya.id,
      updatedBy: riya.id,
      doneAt: at('2026-11-10T06:00:00Z'),
      doneBy: meera.id,
    }));
    await db('projectTasks').insert(rows);
    const forMeera = await projectTasks.listMine({ viewer: meera, today: TODAY, timeZone: TZ });
    expect(forMeera.rows).toHaveLength(201);
    expect(forMeera).toMatchObject({ completedMore: true, counts: { completed: 205, all: 206 } });
  });
});
