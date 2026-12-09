// The demo's 1.14 data (CONTRACT 29, Files and owners, O first), by the real work status rule
// (workStatusRule.js) on the rows the seed builds: on any day of the week and across a year end,
// every My tasks tab has rows for the PM and the CEO, and every Given by me tab for the PM; the
// CEO's completed tasks land in Last 7, 30 and 90 days and Meera's in 7 and 30; Simran's and the
// PM's hand statuses win; the demo's Done lines still give Reported done (map.md T12); a task for
// anyone links only members' lines; and before migration 021 the hand statuses are skipped.
import { afterEach, describe, expect, it } from 'vitest';
import { addDays, localToUtc, setNowForTests, workDate } from '@/lib/time';
import { tabOfRow } from '@/modules/projectTasks/mineKeys';
import { handCounts, lineTimeOf, workStatusOf } from '@/modules/projectTasks/workStatusRule';
import { anchorDate, at, dateAtOffset, workingDaysBack } from '../../db/demo/calendar.js';
import { planHrTools } from '../../db/demo/hrTools.js';
import { MY_TASKS, addMyTasks, insertHandStatuses } from '../../db/demo/myTasks.js';
import { PEOPLE } from '../../db/demo/people.js';
import { planAllDays } from '../../db/demo/plan.js';
import { buildPriorityTasks, linkReportLines } from '../../db/demo/priority.js';
import { buildProjectPlanRows } from '../../db/demo/projectPlanRows.js';
import { COMPLETED_PROJECTS, PROJECTS } from '../../db/demo/projects.js';
import { buildRows } from '../../db/demo/rows.js';
import { assignTasks } from '../../db/demo/tasks.js';
import { addTodoLines } from '../../db/demo/todo.js';
import { DEFAULT_SETTINGS } from '../../db/seeds/03_settings.js';

const TZ = DEFAULT_SETTINGS.timezone;
const WORKING_DAYS = DEFAULT_SETTINGS.working_days;
// A Monday, a Tuesday, a Friday, a Saturday and a Sunday, a Tuesday whose report has a line on
// the checkout task, then a Friday across a year end.
const DAYS = ['2026-12-07', '2026-12-08', '2026-12-11', '2026-12-12', '2026-12-13'];
DAYS.push('2026-12-15', '2027-01-01');
const TABS = ['pending', 'in-progress', 'blocked', 'reported-done', 'completed'];

const cache = new Map();

/** The rows of a day, built once (setNowForTests only matters while they are built). */
function demo(day, midday = false) {
  const key = `${day}|${midday}`;
  if (!cache.has(key)) cache.set(key, build(day, midday));
  return cache.get(key);
}

/** The seed's task and report rows on a day, as seedDemo.js builds them, without a database. */
function build(day, midday) {
  const now = localToUtc(day, '12:00', TZ);
  setNowForTests(now.toISOString());
  const today = workDate(TZ);
  const anchor = anchorDate(TZ, WORKING_DAYS);
  const days = workingDaysBack(anchor, WORKING_DAYS);
  const dateOf = (offset) => days[offset] ?? dateAtOffset(anchor, offset, WORKING_DAYS);
  const when = (offset, clock) => at(dateOf(offset), clock, TZ);
  const projects = new Map();
  [...PROJECTS, ...COMPLETED_PROJECTS].forEach((project, i) => {
    const created = project.createdOffset ?? 120 + i * 7;
    const clock = project.createdOffset === null ? '10:00' : project.createdClock;
    projects.set(project.key, { ...project, id: i + 1, createdAt: when(created, clock) });
  });
  const users = new Map([['ceo', { key: 'ceo', id: 1, role: 'admin', status: 'active' }]]);
  PEOPLE.forEach((person, i) => users.set(person.key, { ...person, id: i + 2 }));
  const settings = {
    tz: TZ,
    workingDays: WORKING_DAYS,
    lateAfter: DEFAULT_SETTINGS.late_after,
    reportLock: DEFAULT_SETTINGS.report_lock,
    payrollStartDay: 1,
  };
  const plans = planAllDays({ days, lateAfter: settings.lateAfter, midday, projects });
  assignTasks(plans);
  addTodoLines(plans);
  planHrTools(plans, { anchor, ...settings });
  const { rows } = buildRows(plans, { ...settings, days, users, projects });
  const priorityTasks = buildPriorityTasks({ when, dateOf, users, projects });
  linkReportLines(rows, priorityTasks);
  const tasks = priorityTasks.map(({ row }) => row);
  tasks.push(...buildProjectPlanRows({ tz: TZ, today, anchor, users, projects }, tasks).tasks);
  const hands = addMyTasks(tasks, { ...settings, today, when, users, projects, rows });
  return { now: now.toDate(), today, users, projects, rows, tasks, hands };
}

/** Each task's work status by the rule: the hand status that counts, the latest counted line. */
function workStatuses(built) {
  const people = new Map([...built.users.values()].map((user) => [user.id, user]));
  const projectOf = new Map([...built.projects.values()].map((project) => [project.id, project]));
  const reports = new Map(built.rows.reports.map((report) => [report.id, report]));
  const entries = new Map(built.rows.entries.map((entry) => [entry.id, entry]));
  const latest = new Map();
  for (const line of built.rows.tasks.filter((item) => item.projectTaskId)) {
    const task = built.tasks.find((item) => item.id === line.projectTaskId);
    const entry = entries.get(line.entryId);
    const report = reports.get(entry.reportId);
    const members = projectOf.get(task.projectId).members.map((key) => built.users.get(key).id);
    const author = report.userId;
    const speaks =
      author === task.assigneeId ||
      (task.assigneeId === null && members.includes(author)) ||
      people.get(author).role === 'admin';
    if (report.status !== 'submitted' || entry.minutes <= 0 || !speaks) continue;
    const key = [report.workDate, report.submittedAt.toISOString(), String(line.id).padStart(9)];
    const before = latest.get(task.id);
    if (before && before.key.join('|') > key.join('|')) continue;
    const at = lineTimeOf({ ...report, updatedAt: line.updatedAt });
    latest.set(task.id, { key, status: line.status, at, byId: author, workDate: report.workDate });
  }
  const hands = new Map(built.hands.map((hand) => [hand.id, hand]));
  return new Map(
    built.tasks.map((task) => {
      const set = hands.get(task.id);
      const hand = set && { status: set.workStatus, at: set.workStatusAt, byId: set.workStatusBy };
      const project = { pmId: built.users.get(projectOf.get(task.projectId).pm).id };
      const setterRole = hand ? people.get(hand.byId).role : null;
      const counts = handCounts({ hand, task, project, setterRole });
      return [task.id, workStatusOf({ hand: counts ? hand : null, line: latest.get(task.id) })];
    }),
  );
}

/** Mine or Given by me for a person (CONTRACT 29, Mine and Given by me), as tab -> titles. */
function viewOf(built, key, view, period = 30) {
  const viewer = built.users.get(key);
  const statuses = workStatuses(built);
  const start = period && localToUtc(addDays(built.today, -(period - 1)), '00:00', TZ).toDate();
  const tabs = Object.fromEntries(TABS.map((tab) => [tab, []]));
  for (const task of built.tasks) {
    const project = [...built.projects.values()].find((item) => item.id === task.projectId);
    const manages = viewer.role === 'admin' || (viewer.role === 'pm' && project.pm === key);
    const listed =
      view === 'mine'
        ? task.assigneeId === viewer.id && (manages || project.members.includes(key))
        : task.createdBy === viewer.id && task.assigneeId !== viewer.id && manages;
    if (!listed) continue;
    if (task.status === 'open' && !['active', 'on_hold'].includes(project.status)) continue;
    if (task.status === 'done' && start && task.doneAt < start) continue;
    tabs[tabOfRow({ status: task.status, workStatus: statuses.get(task.id) })].push(task.title);
  }
  return tabs;
}

const counts = (tabs) => Object.fromEntries(TABS.map((tab) => [tab, tabs[tab].length]));
const byTitle = (built, title) => built.tasks.find((task) => task.title === title);

afterEach(() => setNowForTests(null));

describe.each(DAYS)('the demo My tasks data on %s', (day) => {
  it('gives every tab rows: the PM and the CEO in Mine, the PM in Given by me', () => {
    const built = demo(day);
    for (const [key, view] of [
      ['pm', 'mine'],
      ['ceo', 'mine'],
      ['pm', 'given'],
    ]) {
      for (const [tab, count] of Object.entries(counts(viewOf(built, key, view)))) {
        expect(count, `${key} ${view} ${tab}`).toBeGreaterThan(0);
      }
    }
    expect(viewOf(built, 'ceo', 'mine').pending).toEqual(['Approve the hosting invoice']);
    expect(viewOf(built, 'meera', 'given')['reported-done']).toEqual(['Update the SEO price list']);
  });

  it('puts the completed tasks in different periods', () => {
    const built = demo(day);
    const completed = (key, period) => viewOf(built, key, 'mine', period).completed.length;
    expect([7, 30, 90, null].map((period) => completed('ceo', period))).toEqual([1, 2, 3, 3]);
    expect([7, 30].map((period) => completed('meera', period))).toEqual([1, 2]);
    for (const key of ['pm', 'ceo']) {
      const [week, month, quarter] = [7, 30, 90].map((period) => completed(key, period));
      expect(week > 0 && week < month && month < quarter, key).toBe(true);
    }
    for (const task of built.tasks.filter((row) => row.status === 'done')) {
      expect(task.doneBy, task.title).not.toBeNull();
      expect(task.createdAt < task.doneAt && task.doneAt <= built.now, task.title).toBe(true);
    }
  });

  it("keeps the hand statuses that count, and the Done lines' Reported done", () => {
    const built = demo(day);
    const statuses = workStatuses(built);
    const said = (title) => {
      const { status, source, byId } = statuses.get(byTitle(built, title).id);
      return [status, source, [...built.users.values()].find((user) => user.id === byId)?.key];
    };
    expect(said('Stock sync with the warehouse')).toEqual(['blocked', 'hand', 'simran']);
    expect(said('Shipping options at checkout')).toEqual(['in_progress', 'hand', 'simran']);
    expect(said('Checkout fix before client demo')).toEqual(['pending', 'hand', 'pm']);
    expect(said('Update the SEO price list')).toEqual(['done', 'hand', 'pm']);
    const fromLines = viewOf(built, 'pm', 'given')['reported-done'].filter(
      (title) => statuses.get(byTitle(built, title).id).source === 'report',
    );
    expect(fromLines.length).toBeGreaterThan(0);
    for (const hand of built.hands) {
      const task = built.tasks.find((row) => row.id === hand.id);
      expect(task.status, task.title).toBe('open');
      expect(hand.workStatusAt > task.createdAt, task.title).toBe(true);
      // The set-back follows Simran's newest line, which can be the evening of the demo's day.
      const setBack = task.title === 'Checkout fix before client demo';
      if (!setBack) expect(hand.workStatusAt <= built.now, task.title).toBe(true);
    }
    expect(built.hands).toHaveLength(MY_TASKS.filter((spec) => spec.hand).length + 3);
  });

  it('links lines to a task for anyone only from members of its project', () => {
    const built = demo(day);
    const entries = new Map(built.rows.entries.map((entry) => [entry.id, entry]));
    const reports = new Map(built.rows.reports.map((report) => [report.id, report]));
    for (const line of built.rows.tasks.filter((item) => item.projectTaskId)) {
      const task = built.tasks.find((row) => row.id === line.projectTaskId);
      const project = [...built.projects.values()].find((item) => item.id === task.projectId);
      const author = reports.get(entries.get(line.entryId).reportId).userId;
      const members = project.members.map((key) => built.users.get(key).id);
      if (task.assigneeId === null) expect(members, task.title).toContain(author);
      else expect(author, task.title).toBe(task.assigneeId);
    }
  });
});

describe('the demo My tasks data', () => {
  it('still has every Given by me tab in the midday state', () => {
    const tabs = viewOf(demo('2026-12-08', true), 'pm', 'given');
    for (const tab of TABS) expect(tabs[tab].length, tab).toBeGreaterThan(0);
  });

  it('writes the hand statuses after 021 and skips them before it', async () => {
    const hands = [{ id: 7, workStatus: 'blocked', workStatusAt: new Date(), workStatusBy: 3 }];
    const written = [];
    const trxThat = (update) => (table) => ({
      where: (where) => ({ update: (columns) => update({ table, where, columns }) }),
    });
    expect(
      await insertHandStatuses(
        trxThat(async (call) => written.push(call)),
        hands,
      ),
    ).toBe(1);
    const { id, ...columns } = hands[0];
    expect(written).toEqual([{ table: 'projectTasks', where: { id }, columns }]);
    const missing = Object.assign(new Error('Unknown column'), {
      errno: 1054,
      sqlMessage: "Unknown column 'work_status' in 'field list'",
    });
    const fails = (error) =>
      trxThat(async () => {
        throw error;
      });
    expect(await insertHandStatuses(fails(missing), hands)).toBe(0);
    const other = Object.assign(new Error('Unknown column'), {
      errno: 1054,
      sqlMessage: "Unknown column 'phase' in 'field list'",
    });
    await expect(insertHandStatuses(fails(other), hands)).rejects.toBe(other);
  });
});
