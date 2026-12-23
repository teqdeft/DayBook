// The morning due bell (CONTRACT 30, Rules, The due bell; Query cost, Due job): one bell per person
// with the Rules words and the link of the page it opens; the Today rule (members, any Active
// project for an Admin) and the Mine rule (On hold too, by pm_id, any project for an Admin);
// Anyone tasks, Reported done tasks, Completed projects, removed members, deactivated people and
// people who haven't joined never count, Blocked ones do; full-day and first-half leave (approved
// or waiting) skip, second half doesn't; holidays and weekends send nothing; the cap; before 015;
// one notifyEach call; the same statement count for 3 people and 12.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { setNowForTests } from '@/lib/time';
import { notifications } from '@/modules/notifications';
import { projectTasks } from '@/modules/projectTasks';
import { setDueSafetyLimitForTests } from '@/modules/projectTasks/dueReminders';
import { createUser, resetDatabase } from '../helpers/db.js';
import { addMembers, createProject } from './dashboardKit.js';
import { addTask, makeWorld, noticesOf, setHand } from './workStatusKit.js';

// The real notifyEach, counted.
vi.mock('@/modules/notifications', async (importOriginal) => {
  const real = await importOriginal();
  const notifyEach = vi.fn((...args) => real.notifications.notifyEach(...args));
  return { ...real, notifications: { ...real.notifications, notifyEach } };
});

// The 015 guard, with a switch that answers as before migration 015.
const plan = vi.hoisted(() => ({ missing: false }));
vi.mock('@/modules/projectPlan/migrationGuard', async (importOriginal) => {
  const real = await importOriginal();
  const guardPlanRead = (read, fallback) =>
    plan.missing ? fallback() : real.guardPlanRead(read, fallback);
  return { ...real, guardPlanRead };
});

const TODAY = '2026-12-10'; // a Thursday
const YESTERDAY = '2026-12-09';
const MONDAY = '2026-12-07';
const ZERO = { told: 0, tasks: 0, capped: false };
const TODAY_LINK = '/today#priority-tasks';

let people;
let projects;
let count = 0;

const send = (date = TODAY) => projectTasks.sendDueReminders(date);
const bells = () => noticesOf('project_task.due');
const due = (project, person, title, dueDate = TODAY, more = {}) =>
  addTask(project, title, { assigneeId: person.id, dueDate, ...more });

/** A new employee on acme-store. */
async function member(name) {
  count += 1;
  const person = await createUser({ name: name ?? `Member ${count}` });
  await addMembers(projects.acme, [person]);
  return person;
}

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-12-10T04:30:00Z');
  ({ people, projects } = await makeWorld());
});

beforeEach(async () => {
  notifications.notifyEach.mockClear();
});

afterEach(async () => {
  await db('notifications').del();
  await db('projectTasks').del();
  await db('leaveEntries').del();
  await db('leaveRequests').del();
  await db('holidays').del();
});

afterAll(() => setNowForTests(null));

describe('the words and the link', () => {
  it('names one task due today and opens Today', async () => {
    await due(projects.acme, people.simran, 'Go live');
    expect(await send()).toEqual({ told: 1, tasks: 1, capped: false });
    expect(await bells()).toEqual([
      {
        userId: people.simran.id,
        title: 'Due today: Go live',
        body: 'On acme-store.',
        link: TODAY_LINK,
      },
    ]);
  });

  it('says both groups, overdue oldest first, due today P1 first', async () => {
    await due(projects.acme, people.simran, 'Stock sync', YESTERDAY);
    await due(projects.acme, people.simran, 'Login page', MONDAY, { priority: 'p3' });
    await due(projects.acme, people.simran, 'Cart', TODAY, { priority: 'p2' });
    await due(projects.acme, people.simran, 'Go live', TODAY, { priority: 'p1' });
    expect(await send()).toEqual({ told: 1, tasks: 4, capped: false });
    expect(await bells()).toEqual([
      {
        userId: people.simran.id,
        title: '2 tasks overdue, 2 due today',
        body: 'Overdue: Login page and Stock sync. Due today: Go live and Cart.',
        link: TODAY_LINK,
      },
    ]);
  });

  it('names one overdue task with the day it was due', async () => {
    await due(projects.acme, people.simran, 'Login page', MONDAY);
    await send();
    expect((await bells())[0]).toMatchObject({
      title: 'Overdue: Login page',
      body: 'On acme-store. It was due Mon, 7 Dec.',
    });
  });
});

describe('the page rule', () => {
  it('a PM: the Mine rule, On hold counts, by pm_id or as a member; opens My tasks', async () => {
    const elsewhere = await createProject(people.sanjay, { name: 'elsewhere' });
    await due(projects.paused, people.riya, 'Paused but mine');
    await due(projects.side, people.riya, 'Side as a member');
    await due(elsewhere, people.riya, 'Not my project');
    await due(projects.finished, people.riya, 'Completed project');
    expect(await send()).toEqual({ told: 1, tasks: 2, capped: false });
    expect(await bells()).toEqual([
      {
        userId: people.riya.id,
        title: '2 tasks due today',
        body: 'Due today: Paused but mine and Side as a member.',
        link: '/my-tasks',
      },
    ]);
  });

  it('the CEO (an Admin who does not track attendance): any project, On hold too', async () => {
    await due(projects.paused, people.ceo, 'On hold for the CEO');
    await due(projects.side, people.ceo, 'Side for the CEO');
    await due(projects.finished, people.ceo, 'Completed for the CEO');
    expect(await send()).toEqual({ told: 1, tasks: 2, capped: false });
    expect(await bells()).toEqual([
      expect.objectContaining({
        userId: people.ceo.id,
        title: '2 tasks due today',
        link: '/my-tasks',
      }),
    ]);
  });

  it('a tracked Admin: the Today rule, any Active project, never On hold', async () => {
    await due(projects.acme, people.meera, 'Acme for Meera');
    await due(projects.side, people.meera, 'Side for Meera');
    await due(projects.paused, people.meera, 'Paused for Meera');
    expect(await send()).toEqual({ told: 1, tasks: 2, capped: false });
    expect(await bells()).toEqual([
      {
        userId: people.meera.id,
        title: '2 tasks due today',
        body: 'Due today: Acme for Meera and Side for Meera.',
        link: TODAY_LINK,
      },
    ]);
  });

  it('an employee: only Active projects they are a member of', async () => {
    await due(projects.paused, people.simran, 'Paused for Simran');
    await due(projects.finished, people.simran, 'Completed for Simran');
    await due(projects.side, people.vishal, 'Side, not a member');
    expect(await send()).toEqual(ZERO);
    expect(notifications.notifyEach).not.toHaveBeenCalled();
  });

  it("never counts Anyone tasks or a removed member's task", async () => {
    await addTask(projects.acme, 'For anyone', { dueDate: TODAY });
    const removed = await member('Ravi Removed');
    await due(projects.acme, removed, 'Left behind');
    await db('projectMembers').where({ projectId: projects.acme.id, userId: removed.id }).del();
    expect(await send()).toEqual(ZERO);
  });

  it('drops Reported done tasks and keeps Blocked ones', async () => {
    const said = await due(projects.acme, people.simran, 'Said done');
    const stuck = await due(projects.acme, people.simran, 'Stuck', YESTERDAY);
    await setHand(said, 'done', people.simran, '2026-12-09T10:00:00Z');
    await setHand(stuck, 'blocked', people.simran, '2026-12-09T10:00:00Z');
    expect(await send()).toEqual({ told: 1, tasks: 1, capped: false });
    expect((await bells())[0].title).toBe('Overdue: Stuck');
  });

  it('never tells a deactivated person, someone who joins tomorrow, or about done or later tasks', async () => {
    const gone = await member('Gita Gone');
    await db('users').where({ id: gone.id }).update({ status: 'deactivated' });
    const newcomer = await member('Nina New');
    await db('users').where({ id: newcomer.id }).update({ joinedOn: '2026-12-11' });
    await due(projects.acme, gone, 'Gone task');
    await due(projects.acme, newcomer, 'Too early');
    await due(projects.acme, people.simran, 'Finished', TODAY, { status: 'done' });
    await due(projects.acme, people.simran, 'Tomorrow', '2026-12-11');
    await due(projects.acme, people.simran, 'No date', null);
    expect(await send()).toEqual(ZERO);
  });
});

describe('off this morning', () => {
  it('skips full-day and first-half leave, tells second-half leave', async () => {
    const full = await member('Farah Full');
    const first = await member('Fiona First');
    const second = await member('Sam Second');
    for (const person of [full, first, second]) await due(projects.acme, person, person.name);
    await db('leaveEntries').insert([
      { userId: full.id, fromDate: YESTERDAY, toDate: '2026-12-11' },
      { userId: first.id, fromDate: TODAY, toDate: TODAY, part: 'first_half' },
      { userId: second.id, fromDate: TODAY, toDate: TODAY, part: 'second_half' },
    ]);
    expect(await send()).toEqual({ told: 1, tasks: 1, capped: false });
    expect((await bells()).map((row) => row.userId)).toEqual([second.id]);
  });

  it('skips a waiting full-day request, tells a waiting second-half one', async () => {
    const asked = await member('Asha Asked');
    const later = await member('Lata Later');
    for (const person of [asked, later]) await due(projects.acme, person, person.name);
    const ask = (person, part) => ({
      userId: person.id,
      fromDate: TODAY,
      toDate: TODAY,
      part,
      leaveType: 'sick',
      status: 'waiting',
    });
    await db('leaveRequests').insert([ask(asked, 'full'), ask(later, 'second_half')]);
    expect(await send()).toEqual({ told: 1, tasks: 1, capped: false });
    expect((await bells()).map((row) => row.userId)).toEqual([later.id]);
  });
});

describe('days off, the cap and before 015', () => {
  it('sends nothing on a company holiday or a weekend', async () => {
    await due(projects.acme, people.simran, 'Go live');
    await db('holidays').insert({ holidayDate: TODAY, name: 'Test festival' });
    expect(await send()).toEqual(ZERO);
    await due(projects.acme, people.simran, 'Saturday', '2026-12-12');
    expect(await send('2026-12-12')).toEqual(ZERO);
    expect(await bells()).toEqual([]);
  });

  it('refuses a date that is not YYYY-MM-DD', async () => {
    await expect(send('10/12/2026')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(projectTasks.sendDueReminders()).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('past the cap, leaves out the last person read and keeps the others whole', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const [a, b, c] = [await member(), await member(), await member()];
    for (const person of [a, b, c]) {
      await due(projects.acme, person, `${person.name} one`, YESTERDAY);
      await due(projects.acme, person, `${person.name} two`);
    }
    setDueSafetyLimitForTests(5);
    let capWarnings;
    try {
      expect(await send()).toEqual({ told: 2, tasks: 4, capped: true });
      expect(await send()).toMatchObject({ capped: true });
      capWarnings = warn.mock.calls.filter(([, text]) => text === 'due reminders read was capped');
    } finally {
      setDueSafetyLimitForTests();
      warn.mockRestore();
    }
    // One warning per process, however many runs are capped.
    expect(capWarnings).toEqual([[{ rows: 5 }, 'due reminders read was capped']]);
    const told = await bells();
    expect(new Set(told.map((row) => row.userId))).toEqual(new Set([a.id, b.id]));
    expect(told.every((row) => row.title === '1 task overdue, 1 due today')).toBe(true);
  });

  it('answers zeros before migration 015, with no error', async () => {
    await due(projects.acme, people.simran, 'Go live');
    plan.missing = true;
    try {
      expect(await send()).toEqual(ZERO);
    } finally {
      plan.missing = false;
    }
    expect(await bells()).toEqual([]);
  });
});

describe('query cost', () => {
  /** Due tasks for `size` new members, then the statements of one run. */
  async function statementsFor(size) {
    const crowd = [];
    for (let index = 0; index < size; index += 1) crowd.push(await member());
    for (const person of crowd) {
      await due(projects.acme, person, `${person.name} overdue`, YESTERDAY);
      await due(projects.acme, person, `${person.name} today`);
    }
    const queries = [];
    const listen = (query) => queries.push(query.sql);
    db.on('query', listen);
    try {
      expect(await send()).toEqual({ told: size, tasks: size * 2, capped: false });
    } finally {
      db.off('query', listen);
    }
    await db('notifications').del();
    await db('projectTasks').del();
    return queries;
  }

  it('makes the same statements for 3 people and for 12, with one notifyEach call', async () => {
    const three = await statementsFor(3);
    expect(notifications.notifyEach).toHaveBeenCalledTimes(1);
    expect(notifications.notifyEach.mock.calls[0][0]).toHaveLength(3);
    notifications.notifyEach.mockClear();
    const twelve = await statementsFor(12);
    expect(notifications.notifyEach).toHaveBeenCalledTimes(1);
    const items = notifications.notifyEach.mock.calls[0][0];
    expect(items).toHaveLength(12);
    expect(items.every((item) => item.type === 'project_task.due')).toBe(true);
    expect(twelve.length).toBe(three.length);
    expect(three.length).toBeLessThanOrEqual(12);
    expect(three.filter((sql) => /insert into `notifications`/i.test(sql))).toHaveLength(1);
  });
});
