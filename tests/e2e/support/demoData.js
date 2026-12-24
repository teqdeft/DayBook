// Read-only lookups in the demo data, for the few things a spec needs to know before it opens a
// screen (which locked report to ask about, which day has a missing check-out, a project's or a
// person's id, today's company date),
// and one thing no screen shows: whether the server asked the AI. Everything else the specs check
// is read from the screens, not from here. A few writes (the teardown loads the demo data again):
// removeCheckInToday (holidays-leave.spec.js needs a second person without a check-in today),
// startBreakToday (breaks.spec.js needs someone on a break now, at any time of day),
// addNotification (live-notifications.spec.js needs a new notification while a page is open), and
// addTasks / removeTasks (board-perf.spec.js needs a board of 150 cards, CONTRACT 28).
// CONTRACT 29 adds two reads for my-tasks-status.spec.js: notificationsFor (the reported-done
// notices a person got, which the bell shows only once they arrive) and completedTask (whether a
// task is closed, when and by whom).
// CONTRACT 30 adds the demo's days (demoAnchorDate, demoDayBefore: the anchor and the working days
// before it, as db/demo/calendar.js counts them), a person's leave requests and check-in of today
// (leave-requests.spec.js), a task's work status kept and put back (blocked-and-due.spec.js), and
// a report turned into a draft and put back (missed-report.spec.js: setReportState and
// restoreReportState). CONTRACT 33 (1.16) adds a person's work from home requests and project
// requests (requests-and-leave.spec.js puts its own back at the end).
import knex from 'knex';
import { buildKnexConfig } from '../../../knexfile.js';
import { addDays, isoWeekday, localToUtc } from '../../../src/lib/time.js';

let connection = null;

function db() {
  if (!connection) {
    const config = buildKnexConfig();
    connection = knex({ ...config, pool: { ...config.pool, min: 0, max: 2 } });
  }
  return connection;
}

/** Closes the connection pool (call it in afterAll). */
export async function closeDemoData() {
  if (connection) await connection.destroy();
  connection = null;
}

/**
 * The newest submitted report of a person that has locked and has no edit request waiting.
 * @param {string} email
 * @returns {Promise<string>} 'YYYY-MM-DD'
 */
export async function lockedReportDay(email) {
  const row = await db()('dailyReports as r')
    .join('users as u', 'u.id', 'r.userId')
    .where('u.email', email)
    .andWhere('r.status', 'submitted')
    .andWhere('r.locksAt', '<', db().fn.now())
    .andWhere((query) =>
      query.whereNull('r.unlockedUntil').orWhere('r.unlockedUntil', '<', db().fn.now()),
    )
    .whereNotExists((query) =>
      query
        .select(db().raw('1'))
        .from('reportEditRequests as e')
        .whereRaw('e.report_id = r.id')
        .andWhere('e.status', 'pending'),
    )
    .orderBy('r.workDate', 'desc')
    .first('r.workDate');
  if (!row) throw new Error(`The demo data has no locked report for ${email}.`);
  return row.workDate;
}

/**
 * The newest day a person's check-out was marked missing (the midnight job's mark).
 * @param {string} email
 * @returns {Promise<string>} 'YYYY-MM-DD'
 */
export async function missingCheckoutDay(email) {
  const row = await db()('attendance as a')
    .join('users as u', 'u.id', 'a.userId')
    .where('u.email', email)
    .andWhere('a.checkoutStatus', 'missing')
    .orderBy('a.workDate', 'desc')
    .first('a.workDate');
  if (!row) throw new Error(`The demo data has no missing check-out for ${email}.`);
  return row.workDate;
}

/**
 * A project's id by its name.
 * @param {string} name
 * @returns {Promise<number>}
 */
export async function projectIdByName(name) {
  const row = await db()('projects').where({ name }).first('id');
  if (!row) throw new Error(`The demo data has no project ${name}.`);
  return row.id;
}

/**
 * A project task by its title, as it is now: its id, person, phase, due date and status.
 * @param {number} projectId
 * @param {string} title
 * @returns {Promise<{ id: number, assigneeId: number | null, phase: string | null,
 *   dueDate: string | null, status: string }>}
 */
export async function taskByTitle(projectId, title) {
  const row = await db()('projectTasks')
    .where({ projectId, title })
    .first('id', 'assigneeId', 'phase', 'dueDate', 'status');
  if (!row) throw new Error(`The demo data has no task "${title}" on project ${projectId}.`);
  return row;
}

/**
 * A project's current phase as its plan has it now (project-plan.spec.js moves acme-store on to
 * Testing), or null without a plan or a current phase.
 * @param {number} projectId
 * @returns {Promise<string | null>}
 */
export async function currentPhaseOf(projectId) {
  const row = await db()('projectPlans').where({ projectId }).first('currentPhase');
  return row?.currentPhase ?? null;
}

/**
 * How many AI requests the server has made: each one writes an ai_usage row (CONTRACT 20).
 * @returns {Promise<number>}
 */
export async function aiRequestCount() {
  const row = await db()('aiUsage').count({ total: '*' }).first();
  return Number(row?.total ?? 0);
}

/**
 * A person's id by their email.
 * @param {string} email
 * @returns {Promise<number>}
 */
export async function userIdByEmail(email) {
  const row = await db()('users').where({ email }).first('id');
  if (!row) throw new Error(`The demo data has no person ${email}.`);
  return row.id;
}

/**
 * A person's bell notifications, newest first, optionally of one type only.
 * @param {string} email
 * @param {{ type?: string }} [options]
 * @returns {Promise<Array<{ id: number, type: string, title: string, body: string | null,
 *   link: string | null, readAt: Date | null }>>}
 */
export async function notificationsFor(email, { type = null } = {}) {
  const userId = await userIdByEmail(email);
  const query = db()('notifications')
    .where({ userId })
    .orderBy([
      { column: 'createdAt', order: 'desc' },
      { column: 'id', order: 'desc' },
    ]);
  if (type) query.andWhere({ type });
  return query.select('id', 'type', 'title', 'body', 'link', 'readAt');
}

/**
 * A task by its title (the newest with that title, on one project when it is given) as it is now:
 * open or closed, and when and by whom it was closed.
 * @param {string} title
 * @param {number | null} [projectId] for a title two projects have ("Go live")
 * @returns {Promise<{ id: number, projectId: number, status: 'open' | 'done',
 *   doneAt: Date | null, doneBy: string | null }>} doneBy: the full name of who closed it
 */
export async function completedTask(title, projectId = null) {
  const query = db()('projectTasks as t')
    .leftJoin('users as u', 'u.id', 't.doneBy')
    .where('t.title', title)
    .orderBy('t.id', 'desc');
  if (projectId) query.andWhere('t.projectId', projectId);
  const row = await query.first('t.id', 't.projectId', 't.status', 't.doneAt', 'u.name as doneBy');
  if (!row) throw new Error(`The demo data has no task "${title}".`);
  return row;
}

/**
 * Today's date in the company time zone (Settings), as the app writes it.
 * @returns {Promise<string>} 'YYYY-MM-DD'
 */
export async function companyToday() {
  const timeZone = await companyTimeZone();
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
}

/**
 * A Settings value. A JSON column: MySQL 8 hands back the parsed value (a time zone is then a
 * plain string), MariaDB the JSON text.
 */
async function settingValue(key, fallback) {
  const row = await db()('settings').where({ key }).first('value');
  const value = row?.value ?? null;
  if (value === null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** The company time zone (Settings). */
export async function companyTimeZone() {
  const value = await settingValue('timezone', 'Asia/Kolkata');
  return String(value);
}

/**
 * Removes a person's check-in of today (the demo gives them no breaks, corrections or timers that
 * day), so their Today shows the Check in card again.
 * @param {string} email
 */
export async function removeCheckInToday(email) {
  const userId = await userIdByEmail(email);
  const deleted = await db()('attendance')
    .where({ userId, workDate: await companyToday() })
    .delete();
  if (deleted !== 1) throw new Error(`The demo data has no check-in today for ${email}.`);
}

/**
 * The newest day a person has time removed from a timer as a break (an away break).
 * @param {string} email
 * @returns {Promise<string>} 'YYYY-MM-DD'
 */
export async function awayBreakDay(email) {
  const row = await db()('attendanceBreaks as b')
    .join('users as u', 'u.id', 'b.userId')
    .where('u.email', email)
    .andWhere('b.source', 'away')
    .orderBy('b.workDate', 'desc')
    .first('b.workDate');
  if (!row) throw new Error(`The demo data has no away break for ${email}.`);
  return row.workDate;
}

/**
 * The check-in a break that starts at `startedAt` needs. The demo's evening state dates today's
 * check-in by the canvas clock (about 9 AM), so a run before then finds it still ahead: it moves
 * back to an hour before the break, never before the day's midnight (and an earlier check-in is
 * never late).
 * @returns {{ checkInAt?: Date, lateMinutes?: number }} the columns to change, none when it's fine
 */
function checkInBefore(row, startedAt, { workDate, timeZone, email }) {
  if (row.checkInAt < startedAt) return {};
  const midnight = localToUtc(workDate, '00:00', timeZone).toDate();
  const checkInAt = new Date(Math.max(midnight.getTime(), startedAt.getTime() - 60 * 60_000));
  if (checkInAt >= startedAt) {
    throw new Error(
      `No break can start 10 minutes ago today for ${email}: it is just after midnight.`,
    );
  }
  return { checkInAt, lateMinutes: 0 };
}

/**
 * Puts a person on a break that started 10 minutes ago: their check-in of today is open again
 * (the demo's evening state has most people checked out), moved earlier when it is still ahead
 * (checkInBefore), with one open break.
 * @param {string} email
 * @returns {Promise<string>} 'HH:mm', company time: five minutes after the break started, an end
 *   HR may give it
 */
export async function startBreakToday(email) {
  const userId = await userIdByEmail(email);
  const workDate = await companyToday();
  const timeZone = await companyTimeZone();
  const row = await db()('attendance').where({ userId, workDate }).first('id', 'checkInAt');
  const startedAt = new Date(Math.floor(Date.now() / 60_000) * 60_000 - 10 * 60_000);
  if (!row) throw new Error(`The demo data has no check-in today for ${email}.`);
  const moved = checkInBefore(row, startedAt, { workDate, timeZone, email });
  await db()('attendance')
    .where({ id: row.id })
    .update({ ...moved, checkOutAt: null, checkoutStatus: 'open' });
  // One open break per person (the open_user_id key).
  await db()('attendanceBreaks').where({ userId }).whereNull('endedAt').delete();
  await db()('attendanceBreaks').insert({
    userId,
    attendanceId: row.id,
    workDate,
    startedAt,
    source: 'self',
    createdAt: startedAt,
    updatedAt: startedAt,
  });
  const end = new Date(startedAt.getTime() + 5 * 60_000);
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(
    end,
  );
}

/**
 * Adds a bell notification for a person while their pages are open, as `notifications.notify`
 * writes it (unread, the desktop push already handled: the e2e server has no push keys). The demo's
 * evening state dates some of today's rows after the real clock, and the bell sorts by `createdAt`,
 * so the new row is dated a second after the person's newest one when that is later than now: it
 * is the top of the bell, as a new notification is.
 * @param {string} email
 * @param {{ type: string, title: string, body?: string | null, link?: string | null }} notification
 * @returns {Promise<number>} the new row's id
 */
export async function addNotification(email, { type, title, body = null, link = null }) {
  const userId = await userIdByEmail(email);
  const newest = await db()('notifications').where({ userId }).max({ at: 'createdAt' }).first();
  const after = newest?.at ? new Date(newest.at).getTime() + 1000 : 0;
  const createdAt = new Date(Math.max(Math.floor(Date.now() / 1000) * 1000, after));
  const [id] = await db()('notifications').insert({
    userId,
    type,
    title,
    body,
    link,
    readAt: null,
    pushedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
  });
  return Number(id);
}

/**
 * Adds open tasks to a project straight into the database (no notifications): titles
 * "<prefix> 1" to "<prefix> <count>", spread over `phases` in turn, P1 to P3 in turn, for anyone
 * on the project, added by the project's PM.
 * @param {number} projectId
 * @param {number} count
 * @param {{ prefix: string, phases: string[] }} options
 * @returns {Promise<number>} how many were added
 */
export async function addTasks(projectId, count, { prefix, phases }) {
  const project = await db()('projects').where({ id: projectId }).first('pmId');
  if (!project) throw new Error(`The demo data has no project ${projectId}.`);
  const now = new Date();
  const rows = Array.from({ length: count }, (_, index) => ({
    projectId,
    title: `${prefix} ${index + 1}`,
    priority: ['p1', 'p2', 'p3'][index % 3],
    assigneeId: null,
    status: 'open',
    phase: phases[index % phases.length],
    createdBy: project.pmId,
    updatedBy: project.pmId,
    createdAt: now,
    updatedAt: now,
  }));
  for (let start = 0; start < rows.length; start += 50) {
    await db()('projectTasks').insert(rows.slice(start, start + 50));
  }
  return rows.length;
}

/**
 * Removes the tasks addTasks added (every task of the project whose title starts with the prefix).
 * @param {number} projectId
 * @param {string} prefix
 * @returns {Promise<number>} how many were removed
 */
export async function removeTasks(projectId, prefix) {
  return db()('projectTasks')
    .where({ projectId })
    .andWhere('title', 'like', `${prefix} %`)
    .delete();
}

/** The company's working days (Settings), ISO weekdays, Monday = 1. */
async function companyWorkingDays() {
  const value = await settingValue('working_days', [1, 2, 3, 4, 5]);
  return value.map(Number);
}

/**
 * The demo's anchor day (db/demo/calendar.js anchorDate): today's company date when it is a
 * working day, else the last working day before it (a weekend anchors to Friday).
 * @returns {Promise<string>} 'YYYY-MM-DD'
 */
export async function demoAnchorDate() {
  const workingDays = await companyWorkingDays();
  let date = await companyToday();
  while (!workingDays.includes(isoWeekday(date))) date = addDays(date, -1);
  return date;
}

/**
 * The date `n` working days before `date`, counted as the demo counts its offsets (the Settings
 * weekdays; holidays are not skipped, db/demo/calendar.js dateAtOffset).
 * @param {string} date 'YYYY-MM-DD'
 * @param {number} n
 * @returns {Promise<string>} 'YYYY-MM-DD'
 */
export async function demoDayBefore(date, n) {
  const workingDays = await companyWorkingDays();
  let day = date;
  for (let left = n; left > 0;) {
    day = addDays(day, -1);
    if (workingDays.includes(isoWeekday(day))) left -= 1;
  }
  return day;
}

/**
 * A person's leave requests (CONTRACT 30, migration 022), newest first.
 * @param {string} email
 * @returns {Promise<Array<{ id: number, fromDate: string, toDate: string, part: string,
 *   leaveType: string, reason: string | null, status: string, reply: string | null,
 *   leaveEntryId: number | null }>>}
 */
export async function leaveRequestsFor(email) {
  const userId = await userIdByEmail(email);
  return db()('leaveRequests')
    .where({ userId })
    .orderBy('id', 'desc')
    .select(
      'id',
      'fromDate',
      'toDate',
      'part',
      'leaveType',
      'reason',
      'status',
      'reply',
      'leaveEntryId',
    );
}

/**
 * A person's work from home requests (CONTRACT 17), newest first.
 * @param {string} email
 * @returns {Promise<Array<{ id: number, fromDate: string, toDate: string, reason: string,
 *   status: string }>>}
 */
export async function wfhRequestsFor(email) {
  const userId = await userIdByEmail(email);
  return db()('wfhRequests')
    .where({ userId })
    .orderBy('id', 'desc')
    .select('id', 'fromDate', 'toDate', 'reason', 'status');
}

/**
 * A person's project requests, newest first.
 * @param {string} email
 * @returns {Promise<Array<{ id: number, name: string, status: string }>>}
 */
export async function projectRequestsFor(email) {
  const requestedBy = await userIdByEmail(email);
  return db()('projectRequests')
    .where({ requestedBy })
    .orderBy('id', 'desc')
    .select('id', 'name', 'status');
}

/**
 * A person's attendance row of today (their check-in), or null.
 * @param {string} email
 * @returns {Promise<{ id: number, checkInAt: Date } | null>}
 */
export async function checkInToday(email) {
  const userId = await userIdByEmail(email);
  const row = await db()('attendance')
    .where({ userId, workDate: await companyToday() })
    .first('id', 'checkInAt');
  return row ?? null;
}

const WORK_STATUS_COLUMNS = ['workStatus', 'workStatusAt', 'workStatusBy'];

/**
 * A task's work status as it is now (CONTRACT 29), to put back with restoreWorkStatus.
 * @param {number} taskId
 * @returns {Promise<{ workStatus: string | null, workStatusAt: Date | null,
 *   workStatusBy: number | null }>}
 */
export async function workStatusOf(taskId) {
  const row = await db()('projectTasks').where({ id: taskId }).first(WORK_STATUS_COLUMNS);
  if (!row) throw new Error(`The demo data has no task ${taskId}.`);
  return row;
}

/**
 * Puts a task's work status back as workStatusOf read it (no notice, no audit).
 * @param {number} taskId
 * @param {{ workStatus: string | null, workStatusAt: Date | null, workStatusBy: number | null }}
 *   saved
 */
export async function restoreWorkStatus(taskId, saved) {
  await db()('projectTasks').where({ id: taskId }).update(saved);
}

const REPORT_STATE_COLUMNS = [
  'status',
  'firstSubmittedAt',
  'submittedAt',
  'locksAt',
  'unlockedUntil',
  'revision',
];

/**
 * Turns a person's report of a day into another state, as no screen can: a submitted report back
 * into a draft that locks at `locksAt` (missed-report.spec.js). The submitted times and an edit's
 * unlock go with a draft. Answers what was there, for restoreReportState.
 * @param {string} email
 * @param {string} date 'YYYY-MM-DD'
 * @param {{ status: 'draft' | 'submitted', locksAt: Date }} state
 * @returns {Promise<object>} the report's state before, with its id
 */
export async function setReportState(email, date, { status, locksAt }) {
  const userId = await userIdByEmail(email);
  const saved = await db()('dailyReports')
    .where({ userId, workDate: date })
    .first(['id', ...REPORT_STATE_COLUMNS]);
  if (!saved) throw new Error(`The demo data has no report of ${email} on ${date}.`);
  const draft = status === 'draft';
  await db()('dailyReports')
    .where({ id: saved.id })
    .update({
      status,
      locksAt,
      unlockedUntil: null,
      ...(draft ? { firstSubmittedAt: null, submittedAt: null } : {}),
    });
  return saved;
}

/**
 * Puts a report back as setReportState found it (a submit in between is undone too).
 * @param {string} email
 * @param {string} date 'YYYY-MM-DD'
 * @param {object} saved setReportState's answer
 */
export async function restoreReportState(email, date, saved) {
  const userId = await userIdByEmail(email);
  const { id, ...state } = saved;
  await db()('dailyReports').where({ id, userId, workDate: date }).update(state);
}
