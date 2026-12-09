// My tasks' pure view (CONTRACT 29, Tabs, counts and the period; Groups and order; Search; Every
// message; Tests, M): `tabRows` for every tab; the groups by When (Completed last), Project
// (completed after open inside each) and Status (five, in order); the search by title, "#88",
// "88", the project's name, the person's name and "Anyone"; `countsAfter` for a tick on All and on
// a one-status tab, Mark complete, Reopen and Undo; `emptyText` for every view, tab and period; the
// 200 cut; the completed line ("Completed 5 Dec 2025 by Arvind") and Given by me's "Simran says it
// is done"; a Completed project's completed row (the plain check, no box, no Reopen).
import { describe, expect, it } from 'vitest';
import { MINE_TABS } from '@/modules/projectTasks/mineKeys';
import {
  ALL_PROJECTS,
  STATUS_GROUPS,
  TAB_LIMIT,
  cardRows,
  completedLine,
  countsAfter,
  cutGroups,
  emptyText,
  groupsFor,
  periodWords,
  projectChoices,
  rowControls,
  saysDoneLine,
  searchMatches,
  showsActions,
  shownWords,
  tabHiddenWords,
  tabRows,
  whenOf,
} from '@/app/(app)/my-tasks/myTasksView.js';

const TODAY = '2026-12-08'; // a Tuesday: the company's week is Monday 7 to Sunday 13 December
const ACME = { id: 12, name: 'acme-store', status: 'active' };
const PORTAL = { id: 4, name: 'Portal', status: 'on_hold' };
const PROPOSALS = { id: 9, name: 'Proposals', status: 'completed' };
const SIMRAN = { id: 21, name: 'Simran Kaur', initials: 'SK', avatarUrl: null };

const said = (status, extra = {}) => ({
  status,
  source: 'hand',
  on: '2026-12-07',
  byId: 21,
  byName: 'Simran Kaur',
  ...extra,
});

const task = (id, title, extra = {}) => ({
  id,
  title,
  status: 'open',
  priority: 'p2',
  phase: 'testing',
  dueDate: null,
  project: ACME,
  canManage: true,
  assignee: SIMRAN,
  workStatus: null,
  done: null,
  ...extra,
});
const completed = (id, title, on, extra = {}) =>
  task(id, title, { status: 'done', done: { on, byId: 30, byName: 'Arvind Rao' }, ...extra });

/** One row on every tab, in listMine's order: open by date, then completed, newest first. */
const ROWS = [
  task(34, 'Get the payment gateway keys', { dueDate: '2026-12-01', workStatus: said('blocked') }),
  task(61, 'Check the homepage text', { dueDate: TODAY, workStatus: said('in_progress') }),
  task(37, 'Write the test plan', { dueDate: '2026-12-10', project: PORTAL }),
  task(88, 'Acme testing round', { dueDate: '2026-12-20', workStatus: said('done') }),
  task(77, 'Plan the January rota', { assignee: null, project: PORTAL }),
  completed(52, 'Send the invoice', '2026-12-05', { project: PORTAL }),
  completed(40, 'Old proposal', '2026-11-20', { project: PROPOSALS }),
];
const ids = (rows) => rows.map((row) => row.id);

describe('tabs', () => {
  it('lists every row on All and each row on its own tab', () => {
    expect(ids(tabRows(ROWS, 'all'))).toEqual([34, 61, 37, 88, 77, 52, 40]);
    expect(ids(tabRows(ROWS, 'pending'))).toEqual([37, 77]);
    expect(ids(tabRows(ROWS, 'in-progress'))).toEqual([61]);
    expect(ids(tabRows(ROWS, 'blocked'))).toEqual([34]);
    expect(ids(tabRows(ROWS, 'reported-done'))).toEqual([88]);
    expect(ids(tabRows(ROWS, 'completed'))).toEqual([52, 40]);
    const shown = MINE_TABS.slice(1).flatMap((tab) => ids(tabRows(ROWS, tab)));
    expect(shown.sort()).toEqual(ids(ROWS).sort());
  });

  it('lists a held row on the tab of the place it keeps', () => {
    const held = { ...completed(37, 'Write the test plan', TODAY), place: ROWS[2] };
    expect(ids(tabRows([held], 'pending'))).toEqual([37]);
    expect(tabRows([held], 'completed')).toEqual([]);
  });

  it("words the tabs' hidden counts and the period", () => {
    expect(tabHiddenWords('pending', 5, '30d')).toBe(', 5 tasks');
    expect(tabHiddenWords('blocked', 1, '30d')).toBe(', 1 task');
    expect(tabHiddenWords('blocked', 0, '30d')).toBe(', no tasks');
    expect(tabHiddenWords('completed', 8, '30d')).toBe(', 8 tasks in the last 30 days');
    expect(tabHiddenWords('completed', 8, 'all')).toBe(', 8 tasks');
    expect(periodWords('7d')).toBe('in the last 7 days');
    expect(periodWords('all')).toBeNull();
    expect(shownWords(8)).toBe('8 tasks shown.');
    expect(shownWords(1)).toBe('1 task shown.');
    expect(shownWords(0)).toBe('No tasks match.');
  });
});

describe('groups', () => {
  const keys = (groups) => groups.map((group) => [group.key, ids(group.rows)]);

  it('by When: Overdue in red, Today, This week, Later, No date, then Completed', () => {
    const groups = groupsFor(ROWS, { by: 'when', today: TODAY });
    expect(keys(groups)).toEqual([
      ['overdue', [34]],
      ['today', [61]],
      ['week', [37]],
      ['later', [88]],
      ['none', [77]],
      ['completed', [52, 40]],
    ]);
    expect(groups[0].tone).toBe('red');
    expect(groups.map((group) => group.label)).toEqual([
      'Overdue',
      'Today',
      'This week',
      'Later',
      'No date',
      'Completed',
    ]);
  });

  it('leaves out the empty groups; on a Sunday nothing is This week', () => {
    expect(keys(groupsFor(ROWS.slice(5), { by: 'when', today: TODAY }))).toEqual([
      ['completed', [52, 40]],
    ]);
    expect(whenOf('2026-12-14', '2026-12-13')).toBe('later');
    expect(whenOf('2026-12-13', TODAY)).toBe('week');
  });

  it('by Project: A to Z, the completed rows after the open ones inside each', () => {
    const groups = groupsFor(ROWS, { by: 'project', today: TODAY });
    expect(keys(groups)).toEqual([
      ['project-12', [34, 61, 88]],
      ['project-4', [37, 77, 52]],
      ['project-9', [40]],
    ]);
    expect(groups.map((group) => group.label)).toEqual(['acme-store', 'Portal', 'Proposals']);
  });

  it('by Status: the five statuses in order', () => {
    expect(STATUS_GROUPS.map((group) => group.label)).toEqual([
      'Pending',
      'In progress',
      'Blocked',
      'Reported done',
      'Completed',
    ]);
    expect(keys(groupsFor(ROWS, { by: 'status', today: TODAY }))).toEqual([
      ['pending', [37, 77]],
      ['in-progress', [61]],
      ['blocked', [34]],
      ['reported-done', [88]],
      ['completed', [52, 40]],
    ]);
  });

  it('shows at most 200 rows, in group order, and says when it cut', () => {
    const many = Array.from({ length: 230 }, (_, at) => task(1000 + at, `Task ${at}`));
    const { groups, cut, count } = cutGroups(groupsFor(many, { by: 'when', today: TODAY }));
    expect(TAB_LIMIT).toBe(200);
    expect([cut, count, groups[0].rows.length]).toEqual([true, 200, 200]);
    expect(cutGroups(groupsFor(ROWS, { by: 'when', today: TODAY }))).toMatchObject({
      cut: false,
      count: 7,
    });
  });
});

describe('search', () => {
  const find = (query, view = 'mine') =>
    ids(ROWS.filter((row) => searchMatches(row, query, { view })));

  it('matches the title, "#88" and "88", and the project name, in any case', () => {
    expect(find('HOMEPAGE')).toEqual([61]);
    expect(find('#88')).toEqual([88]);
    expect(find('# 88')).toEqual([88]);
    expect(find('88')).toEqual([88]);
    expect(find('#8')).toEqual([]);
    expect(find('portal')).toEqual([37, 77, 52]);
    expect(find('  ')).toEqual(ids(ROWS));
  });

  it('in Given by me also matches the person, and "Anyone" for a task with nobody', () => {
    expect(find('simran')).toEqual([]);
    expect(find('simran', 'given')).toEqual([34, 61, 37, 88, 52, 40]);
    expect(find('anyone', 'given')).toEqual([77]);
    expect(find('any', 'given')).toEqual([77]);
  });
});

describe('counts after the viewer’s own change', () => {
  const COUNTS = {
    all: 12,
    pending: 5,
    'in-progress': 1,
    blocked: 1,
    'reported-done': 1,
    completed: 4,
  };

  it('a tick on All or on a one-status tab: its own tab −1, Completed +1, All the same', () => {
    expect(countsAfter(COUNTS, { kind: 'done', from: 'pending' })).toEqual({
      ...COUNTS,
      pending: 4,
      completed: 5,
    });
    expect(countsAfter(COUNTS, { kind: 'done', from: 'blocked' })).toMatchObject({
      all: 12,
      blocked: 0,
      completed: 5,
    });
  });

  it('Mark complete, Reopen to the answered tab, Undo back to the tab it had', () => {
    expect(countsAfter(COUNTS, { kind: 'done', from: 'reported-done' })).toMatchObject({
      'reported-done': 0,
      completed: 5,
    });
    expect(countsAfter(COUNTS, { kind: 'reopen', to: 'pending' })).toMatchObject({
      pending: 6,
      completed: 3,
    });
    expect(countsAfter(COUNTS, { kind: 'undo', to: 'in-progress' })).toMatchObject({
      'in-progress': 2,
      completed: 3,
      all: 12,
    });
  });

  it('never goes below 0 and ignores a move to the same tab', () => {
    expect(countsAfter({ ...COUNTS, pending: 0 }, { kind: 'done', from: 'pending' })).toMatchObject(
      { pending: 0, completed: 5 },
    );
    expect(countsAfter(COUNTS, { from: 'pending', to: 'pending' })).toBe(COUNTS);
  });
});

describe('empty states', () => {
  const text = (args) => emptyText({ view: 'mine', tab: 'all', period: '30d', ...args });

  it('All, by view and period', () => {
    expect(text({ period: 'all' })).toMatchObject({
      text: 'No tasks for you. Use Assign to me on any task to see it here.',
      second: null,
    });
    expect(text({ view: 'given', period: 'all' }).text).toBe(
      'No tasks given by you yet. Tasks you add for other people on your projects show here.',
    );
    for (const [period, days] of [
      ['7d', 7],
      ['30d', 30],
      ['90d', 90],
    ]) {
      expect(text({ period })).toEqual({
        text: `Nothing open, and nothing completed in the last ${days} days.`,
        second:
          'Use Assign to me on any task to see it here. Tasks you gave are under Given by me.',
        givenLink: true,
      });
      expect(text({ view: 'given', period })).toEqual({
        text: `Nothing open, and nothing completed in the last ${days} days.`,
        second: 'Tasks you add for other people on your projects show here.',
        givenLink: false,
      });
    }
  });

  it('every status tab, in both views', () => {
    const tab = (view, name) => text({ view, tab: name }).text;
    for (const view of ['mine', 'given']) {
      expect(tab(view, 'pending')).toBe('Nothing pending.');
      expect(tab(view, 'in-progress')).toBe('Nothing in progress.');
      expect(tab(view, 'blocked')).toBe('Nothing blocked.');
    }
    expect(tab('mine', 'reported-done')).toBe('Nothing waiting to be completed.');
    expect(tab('given', 'reported-done')).toBe(
      'Nothing to complete. When someone says a task is done, it shows here.',
    );
  });

  it('Completed by period, and a search or project that leaves nothing', () => {
    expect(text({ tab: 'completed', period: '7d' }).text).toBe(
      'No tasks completed in the last 7 days.',
    );
    expect(text({ tab: 'completed', period: '90d' }).text).toBe(
      'No tasks completed in the last 90 days.',
    );
    expect(text({ tab: 'completed', period: 'all' }).text).toBe('No completed tasks yet.');
    expect(text({ filtered: true }).text).toBe('No tasks match.');
    expect(text({ tab: 'completed', filtered: true, newest: true }).text).toBe(
      'No match in the newest 200 completed tasks. Pick a shorter period or a project.',
    );
  });
});

describe('row lines and controls', () => {
  it('"Completed 5 Dec by Arvind", "by you", no name, and the year in another year', () => {
    const done = { on: '2026-12-05', byId: 30, byName: 'Arvind Rao' };
    expect(completedLine(done, { viewerId: 7, today: TODAY })).toBe('Completed 5 Dec by Arvind');
    expect(completedLine(done, { viewerId: 30, today: TODAY })).toBe('Completed 5 Dec by you');
    expect(completedLine({ ...done, byId: null, byName: null }, { today: TODAY })).toBe(
      'Completed 5 Dec',
    );
    expect(completedLine({ ...done, on: '2025-12-05' }, { viewerId: 7, today: TODAY })).toBe(
      'Completed 5 Dec 2025 by Arvind',
    );
    expect(completedLine(null)).toBeNull();
  });

  it('"Simran says it is done · Mon, 7 Dec", or "You say" for the viewer', () => {
    expect(saysDoneLine(said('done'), { viewerId: 7, today: TODAY })).toBe(
      'Simran says it is done · Mon, 7 Dec',
    );
    expect(saysDoneLine(said('done'), { viewerId: 21, today: TODAY })).toBe(
      'You say it is done · Mon, 7 Dec',
    );
    expect(saysDoneLine(said('in_progress'), { viewerId: 7, today: TODAY })).toBeNull();
  });

  it('a box on rows the viewer manages; Reopen on their completed rows', () => {
    expect(rowControls(ROWS[0], 'mine')).toEqual({ tick: 'box', action: null });
    expect(rowControls(ROWS[5], 'mine')).toEqual({ tick: 'box', action: 'reopen' });
    expect(rowControls({ ...ROWS[0], canManage: false }, 'mine')).toEqual({
      tick: null,
      action: null,
    });
    expect(rowControls(ROWS[3], 'given')).toEqual({ tick: null, action: 'complete' });
    expect(rowControls(ROWS[3], 'mine')).toEqual({ tick: 'box', action: null });
    expect(rowControls(ROWS[5], 'given')).toEqual({ tick: null, action: 'reopen' });
  });

  it("a Completed project's completed row: the plain check, no box and no Reopen", () => {
    expect(rowControls(ROWS[6], 'mine')).toEqual({ tick: 'check', action: null });
    expect(rowControls(ROWS[6], 'given')).toEqual({ tick: null, action: null });
  });

  it('the Actions column on All and Completed in Mine, always in Given by me', () => {
    expect(MINE_TABS.filter((tab) => showsActions('mine', tab))).toEqual(['all', 'completed']);
    expect(MINE_TABS.every((tab) => showsActions('given', tab))).toBe(true);
  });
});

describe('the project select and the home card', () => {
  it('"All projects", then A to Z with "(Completed)" and "(On hold)"', () => {
    expect(projectChoices([PROPOSALS, ACME, PORTAL])).toEqual([
      { value: ALL_PROJECTS, label: 'All projects' },
      { value: '12', label: 'acme-store' },
      { value: '4', label: 'Portal (On hold)' },
      { value: '9', label: 'Proposals (Completed)' },
    ]);
  });

  it('the first 6 open rows under their groups, each heading counting its whole group', () => {
    const open = [
      ...ROWS.slice(0, 5),
      task(90, 'Later one', { dueDate: '2026-12-30' }),
      task(91, 'Later two', { dueDate: '2026-12-31' }),
    ];
    const { groups, total, more } = cardRows(open, 6, TODAY);
    expect(groups.map((group) => [group.key, group.count, ids(group.rows)])).toEqual([
      ['overdue', 1, [34]],
      ['today', 1, [61]],
      ['week', 1, [37]],
      ['later', 3, [88, 90, 91]],
    ]);
    expect([total, more]).toEqual([7, 1]);
  });
});
