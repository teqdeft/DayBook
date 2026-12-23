// Daybook 1.15 (CONTRACT 30): Simran Kaur's tasks for the morning due bell and Today's new Priority
// order. The PM added three tasks for her on acme-store, with no phase ("No phase yet"), so the
// phase counts stay ("Development, current phase, 6 of 12 tasks done"):
// - "Fix the cart total", P3, due two working days before the company's today: overdue, so it
//   leads her Priority tasks ("2 days late" from Wednesday to Saturday, "3 days late" on Sunday,
//   "4 days late" on Monday and Tuesday) and the bell's Overdue part.
// - "Product page copy", P2, due today: next ("Due today"), and the bell's Due today part.
// - "Order confirmation page", P2, due the working day before today, which she set to Done
//   (Reported done): not lifted (it keeps its place among her P2s) and left out of the bell.
// On a Friday "Checkout fix before client demo" (P1, projectPlans.js) is due that day too and sits
// between the first two; on a weekend it is overdue and comes first.
// acme-store then has 32 tasks, 19 done and 13 left: still off track. Nothing is for Vishal, so his
// canvas counts stay. No notification rows: a reseed tells no one. The hand status goes in with
// the 1.14 ones (myTasks.js insertHandStatuses: only once migration 021 is in).
import { workDate } from '@/lib/time';
import { dateAtOffset } from './calendar.js';
import { handRow } from './myTasks.js';

const PROJECT = 'store';
const PERSON = 'simran';
const ADDED_BY = 'pm';

/**
 * The tasks. `due` is in working days from the company's today (0 today, -2 two working days
 * before; never later); `created` and a hand status's last two values are [working-day offset,
 * clock]; `hand` is [status, who set it, offset, clock].
 */
export const DUE_TASKS = [
  {
    title: 'Fix the cart total',
    priority: 'p3',
    due: -2,
    created: [6, '10:20'],
    details: 'Totals with 3 or more items are 1 rupee off. Round once, at the end.',
  },
  {
    title: 'Product page copy',
    priority: 'p2',
    due: 0,
    created: [3, '11:40'],
    details: 'Short copy for the 12 new products. Two lines each.',
  },
  {
    title: 'Order confirmation page',
    priority: 'p2',
    due: -1,
    created: [5, '15:10'],
    details: 'The order number, what was bought and when it ships.',
    hand: ['done', PERSON, 1, '16:10'],
  },
];

function fail(message) {
  throw new Error(`Demo due tasks: ${message}`);
}

/** acme-store, Simran and the PM, checked: an active project, an active member, its PM. */
function partiesOf(ctx) {
  const project = ctx.projects.get(PROJECT);
  const person = ctx.users.get(PERSON);
  const pm = ctx.users.get(ADDED_BY);
  if (project?.status !== 'active') fail(`${PROJECT} is not an active project`);
  if (person?.status !== 'active' || !project.members.includes(PERSON)) {
    fail(`${PERSON} is not an active member of ${project.name}`);
  }
  if (project.pm !== ADDED_BY || pm?.role !== 'pm' || pm.status !== 'active') {
    fail(`${ADDED_BY} doesn't manage ${project.name}`);
  }
  return { project, person, pm };
}

/**
 * project_tasks rows for DUE_TASKS, with ids from `firstId`.
 * @param {{ tz: string, today: string, workingDays: number[],
 *   when: (offset: number, clock: string) => Date, users: Map<string, object>,
 *   projects: Map<string, object>, firstId: number }} ctx today: the company's date now
 * @returns {object[]}
 */
export function buildDueTasks(ctx) {
  const { project, person, pm } = partiesOf(ctx);
  return DUE_TASKS.map((spec, i) => {
    if (spec.due > 0) fail(`${spec.title} is due later than today`);
    const dueDate = dateAtOffset(ctx.today, -spec.due, ctx.workingDays);
    const createdAt = ctx.when(...spec.created);
    if (workDate(ctx.tz, createdAt) > dueDate) fail(`${spec.title} is due before it was added`);
    return {
      id: ctx.firstId + i,
      projectId: project.id,
      title: spec.title,
      details: spec.details,
      priority: spec.priority,
      assigneeId: person.id,
      status: 'open',
      doneAt: null,
      doneBy: null,
      createdBy: pm.id,
      updatedBy: pm.id,
      createdAt,
      updatedAt: createdAt,
      phase: null,
      dueDate,
    };
  });
}

/**
 * Appends DUE_TASKS' rows (ids after the others) to the project_tasks rows about to go in, and
 * answers the hand status to write once they are in (with the 1.14 ones).
 * @param {object[]} tasks every project_tasks row so far; changed in place
 * @param {Omit<Parameters<typeof buildDueTasks>[0], 'firstId'>} ctx
 * @returns {ReturnType<typeof handRow>[]}
 */
export function addDueTasks(tasks, ctx) {
  const rows = buildDueTasks({ ...ctx, firstId: tasks.length + 1 });
  tasks.push(...rows);
  return DUE_TASKS.flatMap((spec, i) => (spec.hand ? [handRow(ctx, rows[i], spec.hand)] : []));
}
