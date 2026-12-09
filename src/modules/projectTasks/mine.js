// My tasks (CONTRACT 28, My tasks and the badge; CONTRACT 29, Mine and Given by me): the viewer's
// tasks for the /my-tasks page, the home cards and the sidebar badge. Mine = the tasks whose person
// is the viewer, open on the Active and On hold projects they are a member of or manage (its PM, or
// any project for an Admin), plus the ones completed in the period on any project; Given by me
// (given.js) = the tasks they created for someone else or Anyone on projects they manage now. Each
// row carries its work status (workStatus.js), and the counts per status tab are exact. PMs and
// Admins only (project.manage); everyone else keeps Today's Priority tasks card and gets nothing.
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { workDate } from '@/lib/time';
import { guardPlanRead } from '@/modules/projectPlan/migrationGuard';
import { givenDoneQuery, givenOpenQuery, myTasksViewerId } from './given';
import { tabOfRow } from './mineKeys';
import { periodKey, periodStart } from './minePeriod';
import { countDone, heldProject, projectsOf, readDone, readOpen, toMineRow } from './mineRead';
import { companyTimeZone, effectiveMap } from './workStatus';
import { viewOfWorkStatus } from './workStatusRule';

export { MINE_LIMIT, OPEN_SAFETY_LIMIT } from './mineRead';

/**
 * @typedef {{ status: 'pending' | 'in_progress' | 'blocked' | 'done',
 *   source: 'none' | 'hand' | 'report', on: string | null, byId: number | null,
 *   byName: string | null }} WorkStatusView
 * @typedef {{ id: number, projectId: number, title: string, priority: 'p1' | 'p2' | 'p3',
 *   status: 'open' | 'done', phase: string | null, dueDate: string | null, createdAt: string,
 *   project: { id: number, name: string, color: string,
 *     status: 'active' | 'on_hold' | 'completed' },
 *   canManage: boolean, assigneeId: number | null,
 *   assignee: { id: number, name: string, initials: string, avatarUrl: string | null,
 *     away: null | 'off_project' | 'deactivated' } | null,
 *   workStatus: WorkStatusView | null,
 *   done: { on: string, byId: number | null, byName: string | null } | null }} MineRow
 * @typedef {{ view: 'mine' | 'given', rows: MineRow[],
 *   counts: { all: number, pending: number, 'in-progress': number, blocked: number,
 *     'reported-done': number, completed: number },
 *   projects: Array<{ id: number, name: string, status: string }>,
 *   countsAllProjects: { all: number, pending: number, 'in-progress': number,
 *     blocked: number, 'reported-done': number, completed: number },
 *   completedMore: boolean, openCapped: boolean, workStatusReady: boolean,
 *   projectId: number | null }} MineList
 */

/** The viewer's tasks on projects they manage or are a member of (an Admin: any project). */
function mineBase(viewer, userId, trx = db) {
  const query = trx('projectTasks as pt')
    .join('projects as p', 'p.id', 'pt.projectId')
    .where('pt.assigneeId', userId);
  if (viewer.role === 'admin') return query; // an Admin manages every project
  return query.where((on) =>
    on
      .where('p.pmId', userId)
      .orWhereExists(
        trx('projectMembers as m')
          .select(trx.raw('1'))
          .whereRaw('m.project_id = pt.project_id')
          .where('m.userId', userId),
      ),
  );
}

/** Mine, open: the viewer's open tasks on Active and On hold projects (1.13). */
function mineQuery(viewer, userId, trx = db) {
  return mineBase(viewer, userId, trx)
    .where('pt.status', 'open')
    .whereIn('p.status', ['active', 'on_hold']);
}

/** Mine, completed: done since `start` (no bound for All time), any project status. */
function mineDoneQuery(viewer, userId, start, trx = db) {
  const query = mineBase(viewer, userId, trx).where('pt.status', 'done');
  return start ? query.where('pt.doneAt', '>=', start) : query;
}

/** The view's two rules: its open query and its completed query from a period start. */
function rulesOf(viewer, view) {
  const userId = Number(viewer.id);
  return view === 'given'
    ? { open: () => givenOpenQuery(viewer), done: (start) => givenDoneQuery(viewer, start) }
    : {
        open: () => mineQuery(viewer, userId),
        done: (start) => mineDoneQuery(viewer, userId, start),
      };
}

const NO_COUNTS = Object.freeze({
  all: 0,
  pending: 0,
  'in-progress': 0,
  blocked: 0,
  'reported-done': 0,
  completed: 0,
});

/** A MineList with no rows. */
function emptyMineList(view) {
  return {
    view,
    rows: [],
    counts: { ...NO_COUNTS },
    countsAllProjects: { ...NO_COUNTS },
    projects: [],
    completedMore: false,
    openCapped: false,
    workStatusReady: false,
    projectId: null,
  };
}

let warnedCapped = false;

/** One warning per process when a view's open part passes 2,000 tasks (Limits). */
function warnCapped(view) {
  if (warnedCapped) return;
  warnedCapped = true;
  logger.warn({ view }, 'My tasks read only the first 2000 open tasks of a view');
}

/**
 * The open rows (already filtered) with their work status, and whether 021 has run; `all`: every
 * open row of the view, whatever project is chosen (the tab counts over all projects: a chosen
 * project's empty tab says "No tasks match." only when another project has rows there).
 */
async function openPart({ viewer, view, rules, chosen, timeZone }) {
  const { rows: read, capped } = await readOpen(rules.open, { given: view === 'given' });
  if (capped) warnCapped(view);
  const { ready, map } = await effectiveMap(read.map((row) => row.id));
  const all = read.map((row) => {
    const effective = map.get(Number(row.id));
    const workStatus = effective ? viewOfWorkStatus(viewer, effective, { timeZone }) : null;
    return toMineRow(viewer, row, { given: view === 'given', workStatus, timeZone });
  });
  const rows = chosen ? all.filter((row) => Number(row.projectId) === chosen.id) : all;
  return { read, rows, all, capped, ready };
}

/** The completed part: the exact count (per project, for the select) and the newest 200 rows. */
async function donePart({ viewer, view, rules, chosen, start, timeZone }) {
  const byProject = await countDone(rules.done(start));
  const sum = (projects) => projects.reduce((all, project) => all + project.total, 0);
  const total = sum(byProject.filter((project) => !chosen || project.id === chosen.id));
  const allTotal = sum(byProject);
  if (total === 0) return { byProject, total, allTotal, rows: [], more: false };
  const filtered = () => {
    const query = rules.done(start);
    return chosen ? query.where('pt.projectId', chosen.id) : query;
  };
  const { rows: read, more } = await readDone(filtered, { given: view === 'given' });
  const rows = read.map((row) =>
    toMineRow(viewer, row, { given: view === 'given', workStatus: null, timeZone }),
  );
  return { byProject, total, allTotal, rows, more };
}

/** The exact tab counts: the open rows by their tab, plus the completed count. */
function countsOf(openRows, completed) {
  const counts = { ...NO_COUNTS, completed };
  for (const row of openRows) counts[tabOfRow(row)] += 1;
  counts.all = openRows.length + completed;
  return counts;
}

/**
 * My tasks for one view (CONTRACT 29, Mine and Given by me): the open part whole (at most 2,000
 * rows, in order: due date, none last, P1 to P3, oldest), then the newest 200 completed rows of the
 * period; exact counts per tab for the view, the project and the period (the search doesn't change
 * them). The project filter applies only to a project the view may hold; otherwise All projects;
 * `countsAllProjects` are the same counts before the project filter.
 * @param {{ viewer: object, view?: 'mine' | 'given', projectId?: number | null,
 *   period?: '7d' | '30d' | '90d' | 'all', today?: string, timeZone?: string,
 *   completed?: boolean }} args today: 'YYYY-MM-DD', the company's date (read when missing);
 *   timeZone: settings.timezone (read when missing); completed: false skips the two completed
 *   queries (counts.completed 0)
 * @returns {Promise<MineList>} the empty answer for anyone but an active PM or Admin
 */
export async function listMine({
  viewer,
  view = 'mine',
  projectId = null,
  period = '30d',
  today,
  timeZone,
  completed = true,
} = {}) {
  const shown = view === 'given' ? 'given' : 'mine';
  if (!myTasksViewerId(viewer)) return emptyMineList(shown);
  const zone = timeZone || (await companyTimeZone());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(today ?? '')) ? today : workDate(zone);
  const rules = rulesOf(viewer, shown);
  const chosen = await heldProject(viewer, shown, projectId);
  const context = { viewer, view: shown, rules, chosen, timeZone: zone };
  const open = await openPart(context);
  const start = completed ? periodStart(periodKey(period), { today: day, timeZone: zone }) : null;
  const done = completed
    ? await donePart({ ...context, start })
    : { byProject: [], total: 0, allTotal: 0, rows: [], more: false };
  return {
    view: shown,
    rows: [...open.rows, ...done.rows],
    counts: countsOf(open.rows, done.total),
    countsAllProjects: countsOf(open.all, done.allTotal),
    projects: projectsOf(open.read, done.byProject, chosen),
    completedMore: done.more,
    openCapped: open.capped,
    workStatusReady: open.ready,
    projectId: chosen?.id ?? null,
  };
}

/**
 * The same open Mine tasks due today or before (overdue plus due today): the sidebar badge. One
 * indexed count; 0 before migration 015 (no due dates yet).
 * @param {{ viewer: object, today: string }} args today: 'YYYY-MM-DD', the company's date
 * @returns {Promise<number>} 0 for anyone but an active PM or Admin
 */
export async function countMineDue({ viewer, today }) {
  const userId = myTasksViewerId(viewer);
  if (!userId || !/^\d{4}-\d{2}-\d{2}$/.test(String(today ?? ''))) return 0;
  return guardPlanRead(
    async () => {
      const row = await mineQuery(viewer, userId)
        .where('pt.dueDate', '<=', today)
        .count({ total: '*' })
        .first();
      return Number(row?.total ?? 0);
    },
    () => 0,
  );
}

/** Tests only: lets the next capped read warn again. */
export function resetMineWarningForTests() {
  warnedCapped = false;
}
