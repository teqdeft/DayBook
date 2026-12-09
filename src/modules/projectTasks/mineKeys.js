// The keys of My tasks (CONTRACT 29, The address and Tabs): its two views, six status tabs, three
// groups and four periods, the defaults left out of the address, and the tab a row belongs to.
// Pure and browser-safe (no imports), so the server's listMine and the page's address reader
// (my-tasks/myTasksUrl.js) read the same values from one place, an exception to CONTRACT 2 like
// @/modules/notifications/alerts.

/** Whose tasks: the viewer's own ("Mine") or the ones they gave to someone else ("Given by me"). */
export const MINE_VIEWS = Object.freeze(['mine', 'given']);

/** The status tabs, in the order they show: All, Pending, …, Completed. */
export const MINE_TABS = Object.freeze([
  'all',
  'pending',
  'in-progress',
  'blocked',
  'reported-done',
  'completed',
]);

/** Group by: When (due date), Project or Status. */
export const MINE_GROUPS = Object.freeze(['when', 'project', 'status']);

/**
 * How far back Completed tasks are listed, in company days counted with today; `all` has no start
 * (All time).
 */
export const MINE_PERIODS = Object.freeze({ '7d': 7, '30d': 30, '90d': 90, all: null });

/** What a plain /my-tasks shows: Mine, All, Last 30 days, When (left out of the address). */
export const DEFAULTS = Object.freeze({ view: 'mine', tab: 'all', period: '30d', group: 'when' });

// An open task's work status (workStatusRule.js WORK_STATUSES) → its tab.
const TAB_OF_WORK_STATUS = Object.freeze({
  pending: 'pending',
  in_progress: 'in-progress',
  blocked: 'blocked',
  done: 'reported-done',
});

/**
 * The tab a My tasks row belongs to (besides All): a done task is Completed; an open one goes by
 * its work status, and reads Pending without one (or with a value it doesn't know).
 * @param {{ status: 'open' | 'done', workStatus?: { status: string } | null }} row
 * @returns {'pending' | 'in-progress' | 'blocked' | 'reported-done' | 'completed'}
 */
export function tabOfRow(row) {
  if (row?.status === 'done') return 'completed';
  const status = row?.workStatus?.status;
  return Object.hasOwn(TAB_OF_WORK_STATUS, status ?? '') ? TAB_OF_WORK_STATUS[status] : 'pending';
}
