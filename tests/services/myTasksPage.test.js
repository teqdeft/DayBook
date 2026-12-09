// My tasks' data per viewer (CONTRACT 29, Mine and Given by me; The address; Home cards; Tests, M),
// against the real modules: loadMyTasks (the /my-tasks page) reads the address (a URLSearchParams
// or the page's plain searchParams), gives a PM their open tasks on Active and On hold projects
// (one given to them on another PM's project where they are a member, without a tick) and the
// ones completed in the period on any project, with exact counts per tab, the files each row's
// viewer may see, the company's date and the address as the server applied it (a `project` the
// view may not hold is dropped); Given by me lists what they gave on projects they manage;
// employees and HR get nothing. loadMyTasksCard (the home cards of /team and /overview) gives the
// open Mine rows with their files, `reportedDone`, `today` and `viewerId`, or null when the tasks
// can't be read.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { createUser, resetDatabase, setSettings } from '../helpers/db.js';
import { addMembers, createProject } from './dashboardKit.js';
import { createTask, emptyFilesDir, linkFile, projectFile, taskFile } from './projectFilesKit.js';

const { loadMyTasks, loadMyTasksCard } = await import('@/app/(app)/my-tasks/myTasksData.js');
const { cardRows, groupsFor } = await import('@/app/(app)/my-tasks/myTasksView.js');

const NOW = '2026-11-25T06:30:00Z'; // Wednesday 25 November 2026, noon in Kolkata
const TODAY = '2026-11-25';

let w;

const idsOf = (rows) => rows.map((row) => row.id);
const rowOf = (mine, id) => mine.rows.find((row) => row.id === id);

async function makeWorld() {
  const user = (name, role = 'employee', extra = {}) =>
    createUser({ name, role, tracksAttendance: role !== 'pm', ...extra });
  const p = {
    pm: await user('Riya Kapoor', 'pm'),
    pm2: await user('Sanjay Kulkarni', 'pm'),
    ceo: await user('Arvind Menon', 'admin', { tracksAttendance: false }),
    meera: await user('Meera Pillai', 'admin'),
    vishal: await user('Vishal Saini'),
    neha: await user('Neha Kapoor', 'hr'),
  };
  const acme = await createProject(p.pm, { name: 'acme-store', color: 'green' });
  const tool = await createProject(p.pm2, { name: 'internal-tool', color: 'violet' });
  const seo = await createProject(p.pm, { name: 'acme-seo', status: 'on_hold' });
  const old = await createProject(p.pm, { name: 'Proposals', status: 'completed' });
  await addMembers(acme, [p.vishal, p.neha]);
  await addMembers(tool, [p.pm, p.vishal]);
  const task = (project, title, extra) => createTask(project, { title, ...extra });
  const doneOn = (at, by) => ({ status: 'done', doneAt: at, doneBy: by.id });
  const t = {
    overdue: await task(acme, 'Get the payment gateway keys from Acme', {
      assigneeId: p.pm.id,
      priority: 'p1',
      dueDate: '2026-11-19',
      phase: 'development',
    }),
    today: await task(acme, 'Check the homepage text', { assigneeId: p.pm.id, dueDate: TODAY }),
    noDate: await task(acme, 'Plan the January support rota', {
      assigneeId: p.pm.id,
      priority: 'p3',
    }),
    held: await task(seo, 'Read the SEO audit', { assigneeId: p.pm.id, dueDate: '2026-12-08' }),
    given: await task(tool, 'HR tries the leave form', {
      assigneeId: p.pm.id,
      dueDate: '2026-11-27',
      phase: 'testing',
    }),
    done: await task(acme, 'Scope signed off', {
      assigneeId: p.pm.id,
      ...doneOn('2026-11-20 05:00:00', p.ceo),
    }),
    sent: await task(old, 'Send the proposal', {
      assigneeId: p.pm.id,
      ...doneOn('2026-11-24 05:00:00', p.pm),
    }),
    longAgo: await task(acme, 'Kick-off call', {
      assigneeId: p.pm.id,
      ...doneOn('2026-08-03 05:00:00', p.pm),
    }),
    closed: await task(old, 'Archive the drafts', { assigneeId: p.pm.id }),
    vishals: await task(acme, 'Fix the login page', { assigneeId: p.vishal.id }),
    anyone: await task(acme, 'Product image zoom'),
    ceos: await task(tool, 'Approve the hosting invoice', {
      assigneeId: p.ceo.id,
      dueDate: TODAY,
    }),
    meeras: await task(acme, 'Payment settings page', {
      assigneeId: p.meera.id,
      dueDate: '2026-12-01',
    }),
  };
  // Said by hand (021): the PM is on it; Vishal says his task is done.
  const said = (task, status, by) =>
    db('projectTasks')
      .where({ id: task.id })
      .update({ workStatus: status, workStatusAt: '2026-11-24 09:00:00', workStatusBy: by.id });
  await said(t.today, 'in_progress', p.pm);
  await said(t.vishals, 'done', p.vishal);
  return { p, acme, tool, seo, old, t };
}

beforeAll(async () => {
  await resetDatabase();
  await emptyFilesDir();
  setNowForTests(NOW);
  await setSettings({ timezone: 'Asia/Kolkata' });
  w = await makeWorld();
  const { p, acme, tool, t } = w;
  await taskFile({ user: p.pm, projectId: acme.id, taskId: t.overdue.id, name: 'keys.pdf' });
  const brief = await projectFile({ user: p.pm, projectId: acme.id, name: 'brief.pdf' });
  await linkFile({ user: p.pm, project: acme, task: t.overdue, fileIds: brief.id });
  // On the other PM's project the PM is a member: a managers-only file reaches them through a
  // link to their task only, after the share confirm; an unlinked one never does.
  const contract = await projectFile({
    user: p.pm2,
    projectId: tool.id,
    visibility: 'managers',
    name: 'contract.pdf',
  });
  await projectFile({ user: p.pm2, projectId: tool.id, visibility: 'managers', name: 'pay.pdf' });
  await linkFile({
    user: p.pm2,
    project: tool,
    task: t.given,
    fileIds: contract.id,
    shareConfirmed: true,
    shareWith: p.pm.id,
  });
});

afterAll(async () => {
  vi.restoreAllMocks();
  setNowForTests(null);
  await emptyFilesDir();
});

describe("the PM's Mine", () => {
  it('lists the open tasks by due date, then the completed ones of the last 30 days', async () => {
    const mine = await loadMyTasks({ user: w.p.pm });
    const { t } = w;
    expect(idsOf(mine.rows)).toEqual([
      t.overdue.id,
      t.today.id,
      t.given.id,
      t.held.id,
      t.noDate.id,
      t.sent.id,
      t.done.id,
    ]);
    expect(mine).toMatchObject({
      view: 'mine',
      today: TODAY,
      viewerId: w.p.pm.id,
      completedMore: false,
      openCapped: false,
      workStatusReady: true,
      projectId: null,
    });
    expect(mine.counts).toEqual({
      all: 7,
      pending: 4,
      'in-progress': 1,
      blocked: 0,
      'reported-done': 0,
      completed: 2,
    });
    expect(mine).not.toHaveProperty('tasks');
    expect(mine).not.toHaveProperty('more');
  });

  it('gives each row its work status and who completed it', async () => {
    const mine = await loadMyTasks({ user: w.p.pm });
    expect(rowOf(mine, w.t.overdue.id)).toMatchObject({
      title: 'Get the payment gateway keys from Acme',
      status: 'open',
      priority: 'p1',
      phase: 'development',
      dueDate: '2026-11-19',
      project: { id: w.acme.id, name: 'acme-store', color: 'green', status: 'active' },
      canManage: true,
      assignee: null,
      workStatus: { status: 'pending' },
      done: null,
    });
    expect(rowOf(mine, w.t.today.id).workStatus).toMatchObject({
      status: 'in_progress',
      byId: w.p.pm.id,
    });
    expect(rowOf(mine, w.t.done.id)).toMatchObject({
      status: 'done',
      workStatus: null,
      done: { on: '2026-11-20', byId: w.p.ceo.id, byName: 'Arvind Menon' },
    });
    expect(rowOf(mine, w.t.sent.id).project.status).toBe('completed');
    expect(rowOf(mine, w.t.held.id).project.status).toBe('on_hold');
  });

  it("ticks only on their own projects: another PM's task given to them has no tick", async () => {
    const mine = await loadMyTasks({ user: w.p.pm });
    expect(rowOf(mine, w.t.given.id)).toMatchObject({ canManage: false, phase: 'testing' });
    expect(rowOf(mine, w.t.today.id).canManage).toBe(true);
  });

  it('counts the files each row may show, a managers-only one only through its link', async () => {
    const { fileCounts } = await loadMyTasks({ user: w.p.pm });
    expect(fileCounts[w.t.overdue.id]).toBe(2);
    expect(fileCounts[w.t.given.id]).toBe(1);
    expect(fileCounts[w.t.noDate.id] ?? 0).toBe(0);
  });

  it("lists no open task of a Completed project, no one else's and no Anyone task", async () => {
    const ids = idsOf((await loadMyTasks({ user: w.p.pm })).rows);
    for (const key of ['closed', 'longAgo', 'vishals', 'anyone', 'ceos', 'meeras']) {
      expect(ids).not.toContain(w.t[key].id);
    }
  });

  it('reads the period: All time lists the one from August too', async () => {
    const all = await loadMyTasks({ user: w.p.pm, params: { period: 'all' } });
    expect(all.counts.completed).toBe(3);
    expect(idsOf(all.rows).slice(-3)).toEqual([w.t.sent.id, w.t.done.id, w.t.longAgo.id]);
    expect(all.state).toMatchObject({ period: 'all', dropped: [] });
    const week = await loadMyTasks({ user: w.p.pm, params: new URLSearchParams('period=7d') });
    expect(week.counts.completed).toBe(2);
    expect(
      groupsFor(week.rows, { by: 'when', today: week.today }).map((group) => group.key),
    ).toEqual(['overdue', 'today', 'week', 'later', 'none', 'completed']);
  });
});

describe('the address', () => {
  it('reads the view, tab, group, project and task, as page.js passes them', async () => {
    const mine = await loadMyTasks({
      user: w.p.pm,
      params: {
        view: 'given',
        tab: 'reported-done',
        group: 'status',
        project: String(w.acme.id),
        task: String(w.t.vishals.id),
      },
    });
    expect(mine.view).toBe('given');
    expect(mine.projectId).toBe(w.acme.id);
    expect(mine.state).toEqual({
      view: 'given',
      tab: 'reported-done',
      period: '30d',
      group: 'status',
      projectId: w.acme.id,
      taskId: w.t.vishals.id,
      dropped: [],
    });
  });

  it('drops a project the view may not hold, and what the address should not hold', async () => {
    const mine = await loadMyTasks({
      user: w.p.pm,
      params: { view: 'given', project: String(w.tool.id), tab: 'nope', period: '30d', x: '1' },
    });
    expect(mine.projectId).toBeNull();
    expect(mine.state.projectId).toBeNull();
    expect(mine.state.tab).toBe('all');
    expect([...mine.state.dropped].sort()).toEqual(['period', 'project', 'tab', 'x']);
  });

  it('keeps a project Mine holds and lists only its rows', async () => {
    const mine = await loadMyTasks({ user: w.p.pm, params: { project: String(w.seo.id) } });
    expect(mine.state).toMatchObject({ projectId: w.seo.id, dropped: [] });
    expect(idsOf(mine.rows)).toEqual([w.t.held.id]);
    expect(mine.counts.all).toBe(1);
    expect(mine.projects.map((project) => project.name)).toEqual([
      'acme-seo',
      'acme-store',
      'internal-tool',
      'Proposals',
    ]);
  });
});

describe('Given by me', () => {
  it('lists the tasks the PM gave on projects they manage, with the person', async () => {
    const given = await loadMyTasks({ user: w.p.pm, params: { view: 'given' } });
    const { t } = w;
    expect([...idsOf(given.rows)].sort((a, b) => a - b)).toEqual(
      [t.vishals.id, t.anyone.id, t.meeras.id].sort((a, b) => a - b),
    );
    expect(given.counts['reported-done']).toBe(1);
    expect(rowOf(given, t.vishals.id)).toMatchObject({
      assignee: { id: w.p.vishal.id, name: 'Vishal Saini' },
      workStatus: { status: 'done' },
    });
    expect(rowOf(given, t.anyone.id).assignee).toBeNull();
  });
});

describe('an Admin', () => {
  it('sees a task they took on a project they are not on, with its tick', async () => {
    const mine = await loadMyTasks({ user: w.p.ceo });
    expect(idsOf(mine.rows)).toEqual([w.t.ceos.id]);
    expect(rowOf(mine, w.t.ceos.id)).toMatchObject({
      canManage: true,
      project: { name: 'internal-tool' },
    });
    expect(await db('projectMembers').where({ userId: w.p.ceo.id })).toEqual([]);
  });
});

describe('employees and HR', () => {
  it('get nothing (they keep Today)', async () => {
    for (const person of [w.p.vishal, w.p.neha]) {
      const mine = await loadMyTasks({ user: person, params: { view: 'given' } });
      expect(mine.rows).toEqual([]);
      expect(mine.counts.all).toBe(0);
      expect(mine.projects).toEqual([]);
      expect(await loadMyTasksCard({ user: person })).toMatchObject({
        tasks: [],
        total: 0,
        reportedDone: 0,
      });
    }
  });
});

describe('the home card', () => {
  it('gives the open Mine rows with their files, reportedDone, today and viewerId', async () => {
    const card = await loadMyTasksCard({ user: w.p.pm });
    expect(card).toMatchObject({
      total: 5,
      reportedDone: 1,
      today: TODAY,
      viewerId: w.p.pm.id,
    });
    expect(card.tasks.every((row) => row.status === 'open')).toBe(true);
    expect(card.tasks.find((row) => row.id === w.t.overdue.id).fileCount).toBe(2);
    expect(card.tasks.find((row) => row.id === w.t.today.id).workStatus.status).toBe('in_progress');
    const { groups, total, more } = cardRows(card.tasks, 6, card.today);
    expect(groups.map((group) => [group.label, group.count])).toEqual([
      ['Overdue', 1],
      ['Today', 1],
      ['This week', 1],
      ['Later', 1],
      ['No date', 1],
    ]);
    expect([total, more]).toEqual([5, 0]);
  });

  it('says 0 Reported done to an Admin who gave nothing', async () => {
    expect((await loadMyTasksCard({ user: w.p.meera })).reportedDone).toBe(0);
  });

  it('reads as null when the tasks cannot be read, so the dashboard still shows', async () => {
    const spy = vi.spyOn(projectTasks, 'listMine').mockRejectedValueOnce(new Error('down'));
    expect(await loadMyTasksCard({ user: w.p.pm })).toBeNull();
    spy.mockRestore();
  });
});
