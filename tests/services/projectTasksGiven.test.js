// Given by me (CONTRACT 29, Mine and Given by me): only the tasks the viewer created for someone
// else or Anyone, never their own, on projects they can manage now (an Admin any project, a PM the
// ones whose pm_id they hold), open on Active and On hold projects and completed in the period on
// any; the person on each row and where they stand; a PM whose pm_id moved loses the project's
// tasks; an Admin turned PM keeps only their pm_id projects; employees and HR get nothing. Also
// countReportedDone (the open Given by me tasks reported done) and the project filter. A pm_id
// holder whose role is now employee is off the project unless a member (the board agrees).
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { createUser, resetDatabase } from '../helpers/db.js';
import { addMembers, createProject } from './dashboardKit.js';
import { TZ, addReport, addTask, at, makeWorld, setHand, viewer } from './workStatusKit.js';

const TODAY = '2026-11-23';

let people;
let projects;
const ids = {};

const given = (who, options = {}) =>
  projectTasks.listMine({
    viewer: viewer(who),
    view: 'given',
    today: TODAY,
    timeZone: TZ,
    ...options,
  });
const titles = (list) => list.rows.map((row) => row.title);

/** A task Riya gave, named so the rows read. */
async function gave(project, title, overrides = {}) {
  ids[title] = await addTask(project, title, { createdBy: people.riya.id, ...overrides });
  return ids[title];
}

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-11-23T05:00:00Z');
  ({ people, projects } = await makeWorld());
  const { acme, side, paused, finished } = projects;
  const { simran, vishal, rohit, riya, sanjay, meera } = people;
  const doneAt = at('2026-11-20T06:00:00Z');
  await gave(acme, 'For Simran', { assigneeId: simran.id, dueDate: '2026-11-25' });
  await gave(acme, 'For anyone', { priority: 'p1' });
  await gave(acme, 'For Rohit off the team', { assigneeId: rohit.id });
  await gave(acme, 'For Meera the Admin', { assigneeId: meera.id });
  await gave(acme, 'Her own', { assigneeId: riya.id });
  await gave(acme, 'By Sanjay', { assigneeId: simran.id, createdBy: sanjay.id });
  await gave(side, 'On a project she only joined', { assigneeId: simran.id });
  await gave(paused, 'On hold', { assigneeId: simran.id, dueDate: '2026-11-22' });
  await gave(finished, 'Open on a Completed project', { assigneeId: simran.id });
  await gave(finished, 'Done on a Completed project', {
    assigneeId: simran.id,
    status: 'done',
    doneAt,
    doneBy: simran.id,
  });
  await gave(acme, 'Done in September', {
    assigneeId: vishal.id,
    status: 'done',
    doneAt: at('2026-09-01T06:00:00Z'),
    doneBy: riya.id,
  });
});

describe('Given by me', () => {
  it("lists the PM's created tasks for others or Anyone on the projects she manages", async () => {
    const list = await given(people.riya);
    expect(titles(list)).toEqual([
      'On hold',
      'For Simran',
      'For anyone',
      'For Rohit off the team',
      'For Meera the Admin',
      'Done on a Completed project',
    ]);
    expect(list).toMatchObject({ view: 'given', completedMore: false, projectId: null });
    expect(list.projects.map((project) => project.name)).toEqual([
      'acme-store',
      'finished',
      'paused',
    ]);
  });

  it('puts the person on each row and where they stand', async () => {
    const list = await given(people.riya);
    const row = (title) => list.rows.find((item) => item.title === title);
    expect(row('For Simran').assignee).toEqual({
      id: people.simran.id,
      name: 'Simran Kaur',
      initials: 'SK',
      avatarUrl: null,
      away: null,
    });
    expect(row('For anyone').assignee).toBeNull();
    expect(row('For Rohit off the team').assignee.away).toBe('off_project');
    expect(row('For Meera the Admin').assignee.away).toBeNull();
    expect(row('Done on a Completed project')).toMatchObject({
      status: 'done',
      workStatus: null,
      canManage: true,
      project: { name: 'finished', status: 'completed' },
      done: { on: '2026-11-20', byId: people.simran.id, byName: 'Simran Kaur' },
    });
    await db('users').where({ id: people.rohit.id }).update({ status: 'deactivated' });
    const again = await given(people.riya);
    const rohit = again.rows.find((item) => item.title === 'For Rohit off the team');
    expect(rohit.assignee.away).toBe('deactivated');
    await db('users').where({ id: people.rohit.id }).update({ status: 'active' });
  });

  it('reads All time and the period from the company midnight', async () => {
    expect(titles(await given(people.riya, { period: 'all' }))).toContain('Done in September');
    const week = await given(people.riya, { period: '7d' });
    expect(week.counts.completed).toBe(1);
    expect(titles(await given(people.riya, { period: '90d' }))).toContain('Done in September');
  });

  it("drops a project's tasks when its pm_id moves to another PM", async () => {
    await db('projects').where({ id: projects.acme.id }).update({ pmId: people.sanjay.id });
    expect(titles(await given(people.riya))).toEqual(['On hold', 'Done on a Completed project']);
    const sanjay = await given(people.sanjay);
    expect(titles(sanjay)).toEqual(['By Sanjay']);
    await db('projects').where({ id: projects.acme.id }).update({ pmId: people.riya.id });
  });

  it('lets an Admin see any project, and an Admin turned PM only their pm_id ones', async () => {
    const own = await createProject(people.ceo, { name: 'ceo-desk' });
    await addMembers(own, [people.vishal]);
    await addTask(projects.acme, 'CEO on acme', {
      assigneeId: people.vishal.id,
      createdBy: people.ceo.id,
    });
    await addTask(own, 'CEO on his desk', { assigneeId: people.vishal.id });
    expect(titles(await given(people.ceo))).toEqual(['CEO on acme', 'CEO on his desk']);
    const asPm = { ...people.ceo, role: 'pm' };
    expect(titles(await given(asPm))).toEqual(['CEO on his desk']);
  });

  it('gives employees, HR and deactivated PMs nothing', async () => {
    const gone = { ...people.riya, status: 'deactivated' };
    for (const who of [people.simran, people.neha, gone]) {
      const list = await given(who);
      expect(list).toMatchObject({ view: 'given', rows: [], projects: [], projectId: null });
      expect(list.counts.all).toBe(0);
      expect(await projectTasks.countReportedDone({ viewer: viewer(who) })).toBe(0);
    }
  });
});

describe('the counts and countReportedDone', () => {
  it('counts each open task by its work status, exactly', async () => {
    const { simran, vishal, riya } = people;
    await setHand(ids['For Simran'], 'done', simran, '2026-11-21T06:00:00Z');
    await addReport(vishal, '2026-11-21', {
      project: projects.acme,
      lines: [{ taskId: ids['For anyone'], status: 'done' }],
    });
    await setHand(ids['On hold'], 'blocked', riya, '2026-11-21T06:00:00Z');
    // Vishal isn't Rohit: his Done line on Rohit's task doesn't count.
    await addReport(vishal, '2026-11-22', {
      project: projects.acme,
      lines: [{ taskId: ids['For Rohit off the team'], status: 'done' }],
    });
    await setHand(ids['For Meera the Admin'], 'in_progress', people.meera, '2026-11-21T06:00:00Z');
    const list = await given(riya);
    expect(list.counts).toEqual({
      all: 6,
      pending: 1,
      'in-progress': 1,
      blocked: 1,
      'reported-done': 2,
      completed: 1,
    });
    expect(list.workStatusReady).toBe(true);
    const anyone = list.rows.find((row) => row.title === 'For anyone');
    expect(anyone.workStatus).toMatchObject({ status: 'done', source: 'report', on: '2026-11-21' });
    expect(await projectTasks.countReportedDone({ viewer: viewer(riya) })).toBe(2);
  });

  it("leaves out done tasks, other PMs' projects and her own tasks", async () => {
    const { simran, riya, sanjay } = people;
    await setHand(ids['On a project she only joined'], 'done', simran, '2026-11-21T06:00:00Z');
    await setHand(ids['Her own'], 'done', riya, '2026-11-21T06:00:00Z');
    await setHand(ids['By Sanjay'], 'done', simran, '2026-11-21T06:00:00Z');
    expect(await projectTasks.countReportedDone({ viewer: viewer(riya) })).toBe(2);
    // Sanjay's task sits on Riya's project, so it isn't his to complete.
    expect(await projectTasks.countReportedDone({ viewer: viewer(sanjay) })).toBe(0);
    // Completing a task takes it off the count.
    await db('projectTasks')
      .where({ id: ids['For Simran'] })
      .update({ status: 'done', doneAt: at('2026-11-22T06:00:00Z'), doneBy: riya.id });
    expect(await projectTasks.countReportedDone({ viewer: viewer(riya) })).toBe(1);
    await db('projectTasks')
      .where({ id: ids['For Simran'] })
      .update({ status: 'open', doneAt: null, doneBy: null });
  });
});

describe('the project filter', () => {
  it('applies a project the view holds, and keeps one with no rows', async () => {
    const list = await given(people.riya, { projectId: projects.paused.id });
    expect(titles(list)).toEqual(['On hold']);
    expect(list.projectId).toBe(projects.paused.id);
    expect(list.counts.all).toBe(1);
    expect(list.projects.map((project) => project.name)).toEqual([
      'acme-store',
      'finished',
      'paused',
    ]);
    const quiet = await createProject(people.riya, { name: 'quiet' });
    const none = await given(people.riya, { projectId: quiet.id });
    expect(none).toMatchObject({ rows: [], projectId: quiet.id });
    expect(none.projects.map((project) => project.name)).toContain('quiet');
  });

  it('answers All projects for one the view may not hold', async () => {
    const list = await given(people.riya, { projectId: projects.side.id });
    expect(list.projectId).toBeNull();
    expect(list.rows.length).toBeGreaterThan(1);
    const mine = await projectTasks.listMine({
      viewer: viewer(people.riya),
      projectId: projects.side.id,
      today: TODAY,
      timeZone: TZ,
    });
    expect(mine.projectId).toBe(projects.side.id);
    expect(await given(people.riya, { projectId: 999999 })).toMatchObject({ projectId: null });
  });
});

describe('a new person', () => {
  it('is marked off the project until added', async () => {
    const newcomer = await createUser({ name: 'Nisha New' });
    const id = await gave(projects.acme, 'For the newcomer', { assigneeId: newcomer.id });
    const away = async () =>
      (await given(people.riya)).rows.find((row) => row.id === id).assignee.away;
    expect(await away()).toBe('off_project');
    await addMembers(projects.acme, [newcomer]);
    expect(await away()).toBeNull();
  });
});

describe('a pm_id holder whose role is now employee (CONTRACT 29)', () => {
  it('is marked off the project, here and on the board, until added as a member', async () => {
    const holder = await createUser({ name: 'Rohit Moved', role: 'pm', tracksAttendance: false });
    const site = await createProject(holder, { name: 'alpha-site' });
    const id = await addTask(site, 'For the holder', {
      assigneeId: holder.id,
      createdBy: people.ceo.id,
    });
    const away = async () =>
      (await given(people.ceo)).rows.find((row) => row.id === id).assignee.away;
    const onBoard = async () =>
      (await projectTasks.listForProject({ viewer: viewer(people.ceo), projectId: site.id })).find(
        (task) => task.id === id,
      ).assignee.isMember;
    expect(await away()).toBeNull();
    expect(await onBoard()).toBe(true);
    await db('users').where({ id: holder.id }).update({ role: 'employee' });
    expect(await away()).toBe('off_project');
    expect(await onBoard()).toBe(false);
    await addMembers(site, [holder]);
    expect(await away()).toBeNull();
    expect(await onBoard()).toBe(true);
  });
});
