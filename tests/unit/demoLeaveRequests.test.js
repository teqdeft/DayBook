// The demo's 1.15 data (CONTRACT 30, Files and owners, O first), on the rows the seed builds, on any
// day of the week and across a year end: Simran's three acme-store tasks (from the PM, no phase)
// are overdue, due today and overdue but Reported done by her own hand, so Today's Priority card
// leads with the overdue P3 and the due today P2 (a Friday's and a weekend's checkout fix aside);
// acme-store stays off track with 19 of 32 tasks done and 13 left; Ankit's blocked line stays open;
// three waiting leave requests (one by hours, stored as the carrier half with both times, CONTRACT
// 32 H9) and a declined one with a reply, from people no end-to-end spec signs in as, none on
// today, a day off or a leave day; and before migration 022 they are skipped.
import { afterEach, describe, expect, it } from 'vitest';
import { addDays, isWorkingDay, isoWeekday, setNowForTests, weekRange, workDate } from '@/lib/time';
import { forecastProject } from '@/modules/projectPlan/forecast';
import { lastFullWeeks } from '@/modules/projectPlan/weeks';
import { handCounts, workStatusOf } from '@/modules/projectTasks/workStatusRule';
import { anchorDate, at, dateAtOffset, workingDaysBack } from '../../db/demo/calendar.js';
import { DUE_TASKS, addDueTasks } from '../../db/demo/dueTasks.js';
import { buildHrRows, planHrTools } from '../../db/demo/hrTools.js';
import { buildLeaveRequests, insertLeaveRequests } from '../../db/demo/leaveRequests.js';
import { addMyTasks } from '../../db/demo/myTasks.js';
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
// Monday to Sunday, then a Friday across a year end.
const DAYS = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
DAYS.push('2026-12-12', '2026-12-13', '2027-01-01');
// How late "Fix the cart total" reads on Today (calendar days), Monday = 1.
const LATE_BY_WEEKDAY = { 1: 4, 2: 4, 3: 2, 4: 2, 5: 2, 6: 2, 7: 3 };
// People the end-to-end specs sign in as or count on Attendance (grep tests/e2e, 10 Dec 2026),
// and Farhan's and Aman's 1.10 leave and short day: no leave request is theirs.
const TAKEN = ['vishal', 'karan', 'deepak', 'simran', 'pm', 'pm2', 'neha', 'ceo', 'ankit', 'yash'];
TAKEN.push('varun', 'sneha', 'sahil', 'rohit', 'priya', 'nikhil', 'meena', 'manish', 'arjun');
TAKEN.push('kavya', 'farhan', 'aman');
const BLOCKED_LINE = 'Schema markup for the product pages';
const PRIORITY = { p1: 1, p2: 2, p3: 3 };

const cache = new Map();

/** The rows of a day, built once (setNowForTests only matters while they are built). */
function demo(day, clock = '12:00') {
  const key = `${day}|${clock}`;
  if (!cache.has(key)) cache.set(key, build(day, clock));
  return cache.get(key);
}

/** The seed's rows on a day, as seedDemo.js builds them, without a database. */
function build(day, clock) {
  const now = at(day, clock, TZ);
  setNowForTests(now.toISOString());
  const today = workDate(TZ);
  const anchor = anchorDate(TZ, WORKING_DAYS);
  const days = workingDaysBack(anchor, WORKING_DAYS);
  const dateOf = (offset) => days[offset] ?? dateAtOffset(anchor, offset, WORKING_DAYS);
  const when = (offset, time) => at(dateOf(offset), time, TZ);
  const projects = new Map();
  [...PROJECTS, ...COMPLETED_PROJECTS].forEach((project, i) => {
    const created = project.createdOffset ?? 120 + i * 7;
    const time = project.createdOffset === null ? '10:00' : project.createdClock;
    projects.set(project.key, { ...project, id: i + 1, createdAt: when(created, time) });
  });
  const users = new Map([['ceo', { key: 'ceo', id: 1, role: 'admin', status: 'active' }]]);
  PEOPLE.forEach((person, i) => users.set(person.key, { ...person, id: i + 2 }));
  const { late_after: lateAfter, report_lock: reportLock } = DEFAULT_SETTINGS;
  const settings = { tz: TZ, workingDays: WORKING_DAYS, lateAfter, reportLock, payrollStartDay: 1 };
  const plans = planAllDays({ days, lateAfter, midday: false, projects });
  assignTasks(plans);
  addTodoLines(plans);
  planHrTools(plans, { anchor, ...settings });
  const { rows, index } = buildRows(plans, { ...settings, days, users, projects });
  const hrCtx = { ...settings, today: anchor, users, projects, index, when, dateOf };
  const hrRows = buildHrRows(hrCtx);
  const priorityTasks = buildPriorityTasks({ when, dateOf, users, projects });
  linkReportLines(rows, priorityTasks);
  const tasks = priorityTasks.map(({ row }) => row);
  tasks.push(...buildProjectPlanRows({ tz: TZ, today, anchor, users, projects }, tasks).tasks);
  const mineCtx = { ...settings, today, when, users, projects, rows };
  const hands = [...addMyTasks(tasks, mineCtx), ...addDueTasks(tasks, mineCtx)];
  const requests = buildLeaveRequests({ ...hrCtx, today, hrRows });
  return { now, today, dateOf, users, projects, rows, tasks, hands, hrRows, requests };
}

const byTitle = (built, title) => built.tasks.find((task) => task.title === title);
const keyOf = (built, id) => [...built.users.values()].find((user) => user.id === id)?.key;

/**
 * A task's work status from its hand status alone: Simran's lines link only to the checkout fix,
 * whose hand status comes after them (demoMyTasks.test.js).
 */
function statusOf(built, task) {
  const set = built.hands.find((hand) => hand.id === task.id);
  const hand = set && { status: set.workStatus, at: set.workStatusAt, byId: set.workStatusBy };
  const project = [...built.projects.values()].find((item) => item.id === task.projectId);
  const setterRole = hand ? built.users.get(keyOf(built, hand.byId)).role : null;
  const pmId = built.users.get(project.pm).id;
  const counts = handCounts({ hand, task, project: { pmId }, setterRole });
  return workStatusOf({ hand: counts ? hand : null });
}

/**
 * The lifted rows of Simran's Priority tasks (CONTRACT 30, Today's order): her open tasks and the
 * ones for anyone on the active projects she is on; overdue, then due today, each P1 first, then
 * oldest; a Reported done row is never lifted.
 */
function liftedRows(built) {
  const simran = built.users.get('simran');
  const band = (task) => {
    if (!task.dueDate || statusOf(built, task).status === 'done') return null;
    if (task.dueDate < built.today) return 'overdue';
    return task.dueDate === built.today ? 'today' : null;
  };
  const onToday = (task) => {
    const project = [...built.projects.values()].find((item) => item.id === task.projectId);
    const ok = project.status === 'active' && project.members.includes('simran');
    return ok && task.status === 'open' && [simran.id, null].includes(task.assigneeId);
  };
  return built.tasks
    .filter((task) => onToday(task) && band(task))
    .sort(
      (a, b) =>
        (band(a) === 'overdue' ? 0 : 1) - (band(b) === 'overdue' ? 0 : 1) ||
        PRIORITY[a.priority] - PRIORITY[b.priority] ||
        a.createdAt - b.createdAt ||
        a.id - b.id,
    )
    .map((task) => [task.title, band(task)]);
}

afterEach(() => setNowForTests(null));

describe.each(DAYS)('the demo 1.15 data on %s', (day) => {
  it('adds three acme-store tasks for Simran, from the PM, with no phase, after the others', () => {
    const built = demo(day);
    const store = built.projects.get('store');
    const added = built.tasks.slice(-DUE_TASKS.length);
    expect(added.map((task) => [task.title, task.priority, task.status, task.phase])).toEqual([
      ['Fix the cart total', 'p3', 'open', null],
      ['Product page copy', 'p2', 'open', null],
      ['Order confirmation page', 'p2', 'open', null],
    ]);
    // After the 1.14 tasks (ids 78 to 90).
    expect(added.map((task) => task.id)).toEqual([91, 92, 93]);
    expect(new Set(built.tasks.map((task) => task.id)).size).toBe(built.tasks.length);
    const [simran, pm] = ['simran', 'pm'].map((key) => built.users.get(key).id);
    for (const task of added) {
      expect(task).toMatchObject({ projectId: store.id, assigneeId: simran, createdBy: pm });
      expect(task.createdAt <= built.now, task.title).toBe(true);
      expect(workDate(TZ, task.createdAt) <= task.dueDate, task.title).toBe(true);
    }
    const back = (count) => dateAtOffset(built.today, count, WORKING_DAYS);
    expect(added.map((task) => task.dueDate)).toEqual([back(2), built.today, back(1)]);
    const late = (new Date(built.today) - new Date(added[0].dueDate)) / 86_400_000;
    expect(late).toBe(LATE_BY_WEEKDAY[isoWeekday(built.today)]);
  });

  it('keeps the Reported done one done by Simran’s own hand, the other two Pending', () => {
    const built = demo(day);
    const said = (title) => {
      const { status, source, byId } = statusOf(built, byTitle(built, title));
      return [status, source, keyOf(built, byId)];
    };
    expect(said('Order confirmation page')).toEqual(['done', 'hand', 'simran']);
    expect(said('Fix the cart total')).toEqual(['pending', 'none', undefined]);
    expect(said('Product page copy')).toEqual(['pending', 'none', undefined]);
    const hand = built.hands.find((row) => row.id === byTitle(built, 'Order confirmation page').id);
    expect(hand.workStatusAt > byTitle(built, 'Order confirmation page').createdAt).toBe(true);
    expect(hand.workStatusAt <= built.now).toBe(true);
  });

  it('lifts the overdue P3, then the due today P2, never the Reported done one', () => {
    const built = demo(day);
    const weekday = isoWeekday(built.today);
    const cart = ['Fix the cart total', 'overdue'];
    const copy = ['Product page copy', 'today'];
    // The checkout fix (P1) is due on this week's Friday.
    const checkout = ['Checkout fix before client demo', weekday > 5 ? 'overdue' : 'today'];
    const expected = weekday < 5 ? [cart, copy] : weekday === 5 ? [cart, checkout, copy] : null;
    expect(liftedRows(built)).toEqual(expected ?? [checkout, cart, copy]);
  });

  it('keeps acme-store off track: 19 of 32 tasks done, 13 left, Development 6 of 12', () => {
    const built = demo(day);
    const store = built.projects.get('store');
    const tasks = built.tasks.filter((task) => task.projectId === store.id);
    const done = tasks.filter((task) => task.status === 'done');
    expect([done.length, tasks.length]).toEqual([19, 32]);
    const development = tasks.filter((task) => task.phase === 'development');
    expect(development.filter((task) => task.status === 'done')).toHaveLength(6);
    expect(development).toHaveLength(12);
    expect(tasks.filter((task) => !task.phase).map((task) => task.title)).toEqual(
      DUE_TASKS.map((spec) => spec.title),
    );
    const forecast = forecastProject({
      status: store.status,
      total: tasks.length,
      done: done.length,
      doneByWeek: lastFullWeeks(built.today, TZ).map(
        ({ from, to }) => done.filter((task) => task.doneAt >= from && task.doneAt < to).length,
      ),
      deadline: addDays(weekRange(built.today).from, 23), // Wednesday of week 3
      today: built.today,
      createdOn: workDate(TZ, store.createdAt),
    });
    expect(forecast.kind).toBe('off');
  });

  it("keeps Ankit's blocked line open: written once, two working days back, never typed again", () => {
    const built = demo(day);
    const entries = new Map(built.rows.entries.map((entry) => [entry.id, entry]));
    const reports = new Map(built.rows.reports.map((report) => [report.id, report]));
    const lines = built.rows.tasks.filter((line) => line.title === BLOCKED_LINE);
    expect(lines).toHaveLength(1);
    const entry = entries.get(lines[0].entryId);
    const report = reports.get(entry.reportId);
    const where = [keyOf(built, report.userId), report.workDate, report.status, entry.projectId];
    expect(where).toEqual(['ankit', built.dateOf(2), 'submitted', built.projects.get('seo').id]);
    expect(lines[0].status).toBe('blocked');
    expect(built.rows.tasks.some((line) => line.carriedFromTaskId === lines[0].id)).toBe(false);
  });

  it('asks for leave: three waiting requests (one by hours) and a declined one with a reply', () => {
    const built = demo(day);
    expect(
      built.requests.map((row) => [row.id, keyOf(built, row.userId), row.leaveType, row.status]),
    ).toEqual([
      [1, 'pooja', 'casual', 'waiting'],
      [2, 'rahul', 'sick', 'waiting'],
      [3, 'harsh', 'casual', 'declined'],
      [4, 'harsh', 'casual', 'waiting'],
    ]);
    const nextWeek = (weekday) => addDays(weekRange(built.today).from, 6 + weekday);
    let nextWorkingDay = addDays(built.today, 1);
    while (!isWorkingDay(nextWorkingDay, WORKING_DAYS)) nextWorkingDay = addDays(nextWorkingDay, 1);
    expect(built.requests.map((row) => [row.fromDate, row.toDate])).toEqual([
      [nextWeek(4), nextWeek(5)],
      [nextWorkingDay, nextWorkingDay],
      [nextWeek(5), nextWeek(5)],
      [nextWorkingDay, nextWorkingDay],
    ]);
    // Harsh's 2:00 to 4:00 PM: the second half (the split is 2:00 PM) carries the times.
    const times = built.requests.map(({ part, fromTime, toTime }) => [part, fromTime, toTime]);
    expect(times).toEqual([
      ['full', undefined, undefined],
      ['full', undefined, undefined],
      ['full', undefined, undefined],
      ['second_half', '14:00', '16:00'],
    ]);
    expect(built.requests[3].reason).toBe('Bank visit to sign my home loan papers.');
    expect(built.requests[3].createdAt).toEqual(at(built.dateOf(1), '18:20', TZ));
    const neha = built.users.get('neha').id;
    for (const row of built.requests) {
      const declined = row.status === 'declined';
      expect(row).toMatchObject({ leaveEntryId: null });
      expect(row.decidedBy).toBe(declined ? neha : null);
      expect(Boolean(row.decidedAt) && Boolean(row.reply)).toBe(declined);
      expect(row.createdAt <= built.now).toBe(true);
      expect(row.updatedAt).toEqual(row.decidedAt ?? row.createdAt);
      if (declined) expect(row.createdAt < row.decidedAt && row.decidedAt <= built.now).toBe(true);
      expect(row.reason.length).toBeLessThanOrEqual(500);
      expect((row.reply ?? '').length).toBeLessThanOrEqual(300);
    }
  });

  it('asks for no day off, no holiday, no leave day and nothing today, from untaken people', () => {
    const built = demo(day);
    const holidays = built.hrRows.holidays.map((row) => row.holidayDate);
    for (const row of built.requests) {
      const key = keyOf(built, row.userId);
      const overlaps = (entry) => entry.fromDate <= row.toDate && entry.toDate >= row.fromDate;
      expect(TAKEN, key).not.toContain(key);
      expect(built.users.get(key)).toMatchObject({ role: 'employee', tracksAttendance: true });
      expect(row.fromDate > built.today, key).toBe(true);
      for (const date of [row.fromDate, row.toDate]) {
        expect(isWorkingDay(date, WORKING_DAYS, holidays), `${key} ${date}`).toBe(true);
      }
      const leave = built.hrRows.leave.filter((entry) => entry.userId === row.userId);
      expect(leave.some(overlaps), key).toBe(false);
    }
  });
});

describe('the demo 1.15 data', () => {
  it('dates nothing later than now just after midnight', () => {
    for (const built of ['2026-12-07', '2026-12-12'].map((day) => demo(day, '00:05'))) {
      const added = built.tasks.slice(-DUE_TASKS.length).map((task) => task.createdAt);
      const asked = built.requests.flatMap((row) => [
        row.createdAt,
        row.decidedAt ?? row.createdAt,
      ]);
      const hands = built.hands.slice(-1).map((hand) => hand.workStatusAt);
      expect([...added, ...asked, ...hands].every((time) => time <= built.now)).toBe(true);
    }
  });

  it('writes the leave requests after 022 and skips them before it', async () => {
    const rows = demo('2026-12-10').requests;
    const written = [];
    const trxThat = (insert) => (table) => ({ insert: (values) => insert({ table, values }) });
    const recorder = trxThat(async (call) => written.push(call));
    expect(await insertLeaveRequests(recorder, rows)).toBe(4);
    expect(written).toEqual([{ table: 'leaveRequests', values: rows }]);
    const fails = (error) =>
      trxThat(async () => {
        throw error;
      });
    const noTable = (table) =>
      Object.assign(new Error('No such table'), {
        errno: 1146,
        sqlMessage: `Table 'daybook_test.${table}' doesn't exist`,
      });
    expect(await insertLeaveRequests(fails(noTable('leave_requests')), rows)).toBe(0);
    // 018's table missing is not 022's: it still stops the seed.
    const other = noTable('leave_entries');
    await expect(insertLeaveRequests(fails(other), rows)).rejects.toBe(other);
  });
});
