// The morning due bell (CONTRACT 30, item 3, Rules, The due bell): once per working morning (the
// task-due-reminders job), one bell to each active person with open tasks assigned to them that
// are due today or overdue, counted by the rule of the page the bell opens (Today or My tasks);
// Anyone and Reported done tasks never count; people off this morning (approved or waiting leave,
// full day or first half), people who haven't joined yet and the inactive get nothing. A fixed
// number of grouped statements whatever the number of people (no query per person), every bell
// in one INSERT inside one transaction. Never to Slack (projectTasks imports no Slack), never to
// AI. The attendance module is used inside functions only (an import cycle exists through timers
// and reports).
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { attendance } from '@/modules/attendance';
import { notifications } from '@/modules/notifications';
import { dueLink, dueText } from './dueCopy';
import { DUE_SAFETY_LIMIT, listDueAssigned } from './dueRepo';
import { countsOnPage, duePageOf, notYetJoined, offThisMorning, splitDue } from './dueRules';
import { workStatusMap } from './workStatus';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NOTHING = Object.freeze({ told: 0, tasks: 0, capped: false });

let safetyLimit = DUE_SAFETY_LIMIT;
let warned = false;

/** Tests only: a smaller safety limit (no argument puts DUE_SAFETY_LIMIT back), warning reset. */
export function setDueSafetyLimitForTests(limit = DUE_SAFETY_LIMIT) {
  safetyLimit = limit;
  warned = false;
}

/**
 * Past the safety limit: the first rows in the read's order (by person id), without the last
 * person read, whose list may be cut (their bell would count short). One warning per process.
 * @returns {{ rows: object[], capped: boolean }}
 */
function capped(rows) {
  if (rows.length <= safetyLimit) return { rows, capped: false };
  const kept = rows.slice(0, safetyLimit);
  const last = kept.at(-1).person.id;
  if (!warned) {
    warned = true;
    logger.warn({ rows: safetyLimit }, 'due reminders read was capped');
  }
  return { rows: kept.filter((row) => row.person.id !== last), capped: true };
}

/** The rows the page each person's bell opens would list, for people who have joined. */
function onTheirPage(rows, today) {
  return rows.filter((row) => {
    const page = duePageOf(row.person);
    return (
      page && countsOnPage(page, { person: row.person, row }) && !notYetJoined(row.person, today)
    );
  });
}

/**
 * The ids of the people off this morning: approved leave (the company calendar) or a waiting
 * leave request ([] before migration 022) covering today, full day or first half.
 */
async function offIds(people, today) {
  const [calendar, waiting] = await Promise.all([
    attendance.loadCalendar({
      from: today,
      to: today,
      userIds: people.map((person) => person.id),
      withWfh: false,
    }),
    attendance.listWaitingLeave({ date: today }),
  ]);
  const off = new Set(
    (waiting ?? []).filter((ask) => offThisMorning(ask.part)).map((ask) => Number(ask.userId)),
  );
  for (const person of people) {
    if (offThisMorning(calendar.dayFor(person, today).leave?.part)) off.add(person.id);
  }
  return off;
}

/** The person rows of `rows`, once each, in the read's order. */
function peopleOf(rows) {
  return [...new Map(rows.map((row) => [row.person.id, row.person])).values()];
}

/** Drops Reported done tasks (work status done: the person already said it's done). */
async function withoutReportedDone(rows) {
  if (rows.length === 0) return rows;
  const statuses = await workStatusMap(rows.map((row) => row.id));
  return rows.filter((row) => statuses.get(row.id)?.status !== 'done');
}

/** One bell per person: their tasks split into overdue and due today, with their page's link. */
function bellsOf(rows, today) {
  const byPerson = new Map();
  for (const row of rows) {
    byPerson.set(row.person.id, [...(byPerson.get(row.person.id) ?? []), row]);
  }
  return [...byPerson.values()].map((tasks) => {
    const { person } = tasks[0];
    const { title, body } = dueText({ ...splitDue(tasks, today), today });
    return {
      item: {
        userId: person.id,
        type: 'project_task.due',
        title,
        body,
        link: dueLink(duePageOf(person)),
      },
      tasks: tasks.length,
    };
  });
}

/**
 * Sends the due bells of `today` (the task-due-reminders job, once per working morning). Every bell
 * is written in one transaction: either everyone is told or, on an error, no one.
 * @param {string} today the company's date, 'YYYY-MM-DD'
 * @returns {Promise<{ told: number, tasks: number, capped: boolean }>} told: bells written;
 *   tasks: the tasks they name; capped: the read passed DUE_SAFETY_LIMIT
 * @throws VALIDATION_FAILED for a date that isn't 'YYYY-MM-DD' (a programming error)
 */
export async function sendDueReminders(today) {
  if (typeof today !== 'string' || !DATE.test(today)) {
    throw new AppError('VALIDATION_FAILED', { message: 'Pick a date as YYYY-MM-DD.' });
  }
  if (!(await attendance.companyDay(today)).isWorkingDay) return { ...NOTHING };
  const read = await listDueAssigned(today, { limit: safetyLimit + 1 });
  if (read.length === 0) return { ...NOTHING };
  const cut = capped(read);
  let rows = onTheirPage(cut.rows, today);
  if (rows.length > 0) {
    const off = await offIds(peopleOf(rows), today);
    rows = await withoutReportedDone(rows.filter((row) => !off.has(row.person.id)));
  }
  const bells = bellsOf(rows, today);
  if (bells.length > 0) {
    await db.transaction((trx) =>
      notifications.notifyEach(
        bells.map((bell) => bell.item),
        trx,
      ),
    );
  }
  const tasks = bells.reduce((sum, bell) => sum + bell.tasks, 0);
  return { told: bells.length, tasks, capped: cut.capped };
}
