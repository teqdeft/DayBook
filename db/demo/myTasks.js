// Daybook 1.14 (CONTRACT 29): My tasks with status tabs and a period, Given by me and the work
// status set by hand. So every tab has rows on the demo:
// - The CEO took six tasks from the PM's acme-seo (Assign to me, CONTRACT 28): one In progress, one
//   Blocked and one Reported done that he set himself, and three he ticked 2, 12 and 60 days ago,
//   so Last 7 days, Last 30 days and Last 90 days each count more. "Approve the hosting invoice"
//   (projectPlans.js) stays his Pending task, due today.
// - The PM's own acme-seo tasks add In progress and Blocked (PMs write no reports, so only a hand
//   status moves them), two ticked 2 and 12 days ago, and Reported done on "Update the SEO price
//   list", which Meera Pillai (an Admin) gave the PM: it waits in her Given by me.
// - Meera has two knowledge-base tasks Sanjay gave her, ticked 2 and 12 days ago.
// - On acme-store, Simran set "Stock sync with the warehouse" to Blocked and "Shipping options at
//   checkout" to In progress, and the PM set "Checkout fix before client demo" back to Pending after
//   the newest report line that counts for it.
// The PM's Given by me gets Pending, In progress and Blocked from Simran's and Vishal's tasks, and
// Reported done from the demo's Done lines (map.md T12) and the CEO's task. No notification rows:
// a reseed tells no one. acme-seo and knowledge-base have no plan, so no project's health changes,
// and nothing is for Vishal or for anyone on a project, so his canvas counts stay.
//
// The hand statuses go into migration 021's columns only when they exist: the seed also runs on a
// database before 021, where the work status comes from the report lines alone (as 1.13's chips).
import { addDays, isWorkingDay } from '@/lib/time';
import { isMissing021 } from '@/modules/projectTasks/migration021';
import { at } from './calendar.js';

const DONE_CLOCK = '16:40';
const CREATED_CLOCK = '10:00';
const SET_BACK_GAP_MINUTES = 25;

/**
 * The new tasks. `for` and `by` are person keys ('pm' the demo PM, 'ceo' the CEO); `created` and a
 * hand status's last two values are [working-day offset, clock]; `due` is days after the company's
 * today (null: no date); `done` is [calendar days before today, who ticked it] (on the working day
 * on or before, at 16:40; added a week earlier); `hand` is [status, who set it, offset, clock].
 */
export const MY_TASKS = [
  task('seo', 'Review the SEO retainer renewal', 'ceo', 'pm', 'p2', {
    created: [6, '10:30'],
    due: 6,
    hand: ['in_progress', 'ceo', 3, '15:10'],
  }),
  task('seo', 'Sign the SEO contract with Acme Retail', 'ceo', 'pm', 'p1', {
    created: [8, '11:00'],
    details: "Waiting for Acme's legal team to send the final copy.",
    hand: ['blocked', 'ceo', 4, '12:20'],
  }),
  task('seo', 'Approve the link building budget', 'ceo', 'pm', 'p2', {
    created: [5, '09:45'],
    due: 1,
    hand: ['done', 'ceo', 1, '17:15'],
  }),
  task('seo', 'Approve the SEO invoice for last month', 'ceo', 'pm', 'p3', { done: [2, 'ceo'] }),
  task('seo', 'Call Acme Retail about the renewal', 'ceo', 'pm', 'p2', { done: [12, 'ceo'] }),
  task('seo', 'Approve the SEO tools subscription', 'ceo', 'pm', 'p3', { done: [60, 'ceo'] }),
  task('seo', 'Agree on the SEO targets for next quarter', 'pm', 'pm', 'p2', {
    created: [4, '10:00'],
    due: 8,
    hand: ['in_progress', 'pm', 2, '11:00'],
  }),
  task('seo', 'Get the Search Console access from Acme', 'pm', 'pm', 'p2', {
    created: [7, '14:00'],
    details: 'Asked their IT team twice.',
    hand: ['blocked', 'pm', 3, '16:00'],
  }),
  task('seo', 'Update the SEO price list', 'pm', 'meera', 'p2', {
    created: [4, '10:15'],
    due: 3,
    details: 'The new prices for the sales team, before the next proposals go out.',
    hand: ['done', 'pm', 1, '16:20'],
  }),
  task('seo', 'Plan the SEO priorities for next month', 'pm', 'pm', 'p2', { done: [2, 'pm'] }),
  task('seo', 'Quarterly review call with Acme Retail', 'pm', 'pm', 'p2', { done: [12, 'pm'] }),
  task('kb', 'Leave policy page', 'meera', 'sanjay', 'p2', { done: [2, 'meera'] }),
  task('kb', 'Review the onboarding docs', 'meera', 'sanjay', 'p3', { done: [12, 'sanjay'] }),
];

/**
 * Hand statuses on acme-store tasks that are already there. `afterLines`: set after the newest
 * report line that counts for the task (25 minutes after it), whichever day that was.
 */
export const STORE_HAND_STATUSES = [
  { title: 'Stock sync with the warehouse', status: 'blocked', by: 'simran', at: [2, '14:30'] },
  { title: 'Shipping options at checkout', status: 'in_progress', by: 'simran', at: [1, '11:20'] },
  {
    title: 'Checkout fix before client demo',
    status: 'pending',
    by: 'pm',
    at: [1, '19:30'],
    afterLines: true,
  },
];

function task(project, title, person, by, priority, extra) {
  return { project, title, for: person, by, priority, details: null, due: null, ...extra };
}

function fail(message) {
  throw new Error(`Demo my tasks: ${message}`);
}

/** The working day on or before a date. */
function workingDayOnOrBefore(date, workingDays) {
  let day = date;
  while (!isWorkingDay(day, workingDays)) day = addDays(day, -1);
  return day;
}

/** Whether a person may hold a task on the project (CONTRACT 28): its PM, a member, an Admin. */
function mayHold(user, project, key) {
  return key === project.pm || project.members.includes(key) || user.role === 'admin';
}

/** Whether a person manages the project now: an Admin, or its PM with role PM. */
function manages(user, project, key) {
  return user.role === 'admin' || (user.role === 'pm' && key === project.pm);
}

/** The people and project of one task, checked: active, allowed, no Vishal, no plan project. */
function partiesOf(ctx, spec) {
  const project = ctx.projects.get(spec.project);
  if (!project) fail(`unknown project ${spec.project}`);
  if (project.status === 'completed') fail(`${spec.title} is on a completed project`);
  if (['store', 'internal', 'iwill', 'proposals'].includes(spec.project)) {
    fail(`${spec.title} would change ${project.name}'s plan or its "No tasks yet"`);
  }
  const user = (key) => {
    const found = ctx.users.get(key);
    if (found?.status !== 'active') fail(`${key} is not an active person`);
    return found;
  };
  const person = user(spec.for);
  if (spec.for === 'vishal') fail(`a task for Vishal changes his canvas`);
  if (!mayHold(person, project, spec.for)) fail(`${spec.for} can't hold ${spec.title}`);
  const creator = user(spec.by);
  if (!manages(creator, project, spec.by)) fail(`${spec.by} can't add ${spec.title}`);
  return { project, person, creator, user };
}

/**
 * project_tasks rows for MY_TASKS, with ids from `firstId`. An Admin who isn't on the project took
 * the task (its last editor); a ticked task's last editor is whoever ticked it.
 * @param {{ tz: string, today: string, workingDays: number[],
 *   when: (offset: number, clock: string) => Date, users: Map<string, object>,
 *   projects: Map<string, object>, firstId: number }} ctx
 * @returns {object[]}
 */
export function buildMyTasks(ctx) {
  return MY_TASKS.map((spec, i) => {
    const { project, person, creator, user } = partiesOf(ctx, spec);
    const doneOn = spec.done
      ? workingDayOnOrBefore(addDays(ctx.today, -spec.done[0]), ctx.workingDays)
      : null;
    const doneBy = spec.done ? user(spec.done[1]) : null;
    if (doneBy && !manages(doneBy, project, spec.done[1])) fail(`${spec.done[1]} can't tick it`);
    const createdOn = doneOn ? workingDayOnOrBefore(addDays(doneOn, -7), ctx.workingDays) : null;
    const createdAt = doneOn ? at(createdOn, CREATED_CLOCK, ctx.tz) : ctx.when(...spec.created);
    const doneAt = doneOn ? at(doneOn, DONE_CLOCK, ctx.tz) : null;
    const taker = person.role === 'admin' && !project.members.includes(spec.for) ? person : null;
    return {
      id: ctx.firstId + i,
      projectId: project.id,
      title: spec.title,
      details: spec.details,
      priority: spec.priority,
      assigneeId: person.id,
      status: doneAt ? 'done' : 'open',
      doneAt,
      doneBy: doneBy?.id ?? null,
      createdBy: creator.id,
      updatedBy: doneBy?.id ?? taker?.id ?? creator.id,
      createdAt,
      updatedAt: doneAt ?? createdAt,
      phase: null,
      dueDate: spec.due === null ? null : addDays(ctx.today, spec.due),
    };
  });
}

/**
 * When the newest line that counts for the task's work status was saved: a submitted report's
 * line with minutes, by the task's person (by a member for a task for anyone) or an Admin
 * (CONTRACT 29, Counted line). The demo saves every line at its report's last submit.
 */
function newestLineAt(row, ctx) {
  const project = [...ctx.projects.values()].find((item) => item.id === row.projectId);
  const memberIds = new Set(project.members.map((key) => ctx.users.get(key)?.id));
  const admins = new Set(
    [...ctx.users.values()].filter((u) => u.role === 'admin').map((u) => u.id),
  );
  const reports = new Map(ctx.rows.reports.map((report) => [report.id, report]));
  const entries = new Map(ctx.rows.entries.map((entry) => [entry.id, entry]));
  let newest = null;
  for (const line of ctx.rows.tasks) {
    if (line.projectTaskId !== row.id) continue;
    const entry = entries.get(line.entryId);
    const report = reports.get(entry.reportId);
    const author = report.userId;
    const counts = row.assigneeId === null ? memberIds.has(author) : author === row.assigneeId;
    if (report.status !== 'submitted' || entry.minutes <= 0 || !(counts || admins.has(author))) {
      continue;
    }
    if (!newest || report.submittedAt > newest) newest = report.submittedAt;
  }
  return newest;
}

/**
 * One hand status row, checked: an open task, a setter who counts, set after it was added. Also
 * used by dueTasks.js (1.15).
 * @param {{ when: (offset: number, clock: string) => Date, users: Map<string, object>,
 *   projects: Map<string, object>, rows?: object }} ctx rows: only for `afterLines`
 * @param {object} row the project_tasks row
 * @param {[string, string, number, string]} hand [status, who set it, offset, clock]
 * @param {boolean} [afterLines] set 25 minutes after the newest line that counts, when later
 * @returns {{ id: number, workStatus: string, workStatusAt: Date, workStatusBy: number }}
 */
export function handRow(ctx, row, [status, key, offset, clock], afterLines = false) {
  const project = [...ctx.projects.values()].find((item) => item.id === row.projectId);
  const setter = ctx.users.get(key);
  const counts =
    setter?.id === row.assigneeId ||
    setter?.role === 'admin' ||
    (setter?.role === 'pm' && key === project.pm);
  if (!counts || setter.status !== 'active') fail(`${key}'s status on ${row.title} wouldn't count`);
  if (row.status !== 'open') fail(`${row.title} is done: it keeps no new status`);
  let setAt = ctx.when(offset, clock);
  const lineAt = afterLines ? newestLineAt(row, ctx) : null;
  if (lineAt && lineAt >= setAt) setAt = new Date(lineAt.getTime() + SET_BACK_GAP_MINUTES * 60_000);
  if (setAt <= row.createdAt) fail(`the status on ${row.title} is older than the task`);
  return { id: row.id, workStatus: status, workStatusAt: setAt, workStatusBy: setter.id };
}

/**
 * The hand statuses (migration 021's columns) for MY_TASKS and STORE_HAND_STATUSES.
 * @param {{ when: (offset: number, clock: string) => Date, users: Map<string, object>,
 *   projects: Map<string, object>, tasks: object[], rows: { reports: object[],
 *   entries: object[], tasks: object[] } }} ctx tasks: every project_tasks row about to go in;
 *   rows: the report rows from buildRows, already linked (linkReportLines)
 * @returns {Array<{ id: number, workStatus: string, workStatusAt: Date, workStatusBy: number }>}
 */
export function buildHandStatuses(ctx) {
  const find = (projectKey, title) => {
    const projectId = ctx.projects.get(projectKey).id;
    const row = ctx.tasks.find((item) => item.projectId === projectId && item.title === title);
    if (!row) fail(`no task "${title}" on ${ctx.projects.get(projectKey).name}`);
    return row;
  };
  const hands = MY_TASKS.filter((spec) => spec.hand).map((spec) =>
    handRow(ctx, find(spec.project, spec.title), spec.hand),
  );
  for (const spec of STORE_HAND_STATUSES) {
    const hand = [spec.status, spec.by, ...spec.at];
    hands.push(handRow(ctx, find('store', spec.title), hand, spec.afterLines));
  }
  return hands;
}

/**
 * Appends MY_TASKS' rows (ids after the others) to the project_tasks rows about to go in, and
 * answers every hand status to write once they are in.
 * @param {object[]} tasks the priority and plan tasks; changed in place
 * @param {{ tz: string, today: string, workingDays: number[],
 *   when: (offset: number, clock: string) => Date, users: Map<string, object>,
 *   projects: Map<string, object>, rows: object }} ctx rows: the linked report rows
 * @returns {ReturnType<typeof buildHandStatuses>}
 */
export function addMyTasks(tasks, ctx) {
  tasks.push(...buildMyTasks({ ...ctx, firstId: tasks.length + 1 }));
  return buildHandStatuses({ ...ctx, tasks });
}

/**
 * Writes the hand statuses, one UPDATE by id each. Before migration 021 the columns are missing
 * (errno 1054 naming work_status, the app's own guard): nothing is written and the seed goes on.
 * Safe in the seed's transaction: both servers roll back only the failed statement.
 * @param {import('knex').Knex.Transaction} trx
 * @param {ReturnType<typeof buildHandStatuses>} hands
 * @returns {Promise<number>} how many were written (0 before 021)
 */
export async function insertHandStatuses(trx, hands) {
  try {
    for (const { id, ...columns } of hands) await trx('projectTasks').where({ id }).update(columns);
    return hands.length;
  } catch (error) {
    if (isMissing021(error)) return 0;
    throw error;
  }
}
