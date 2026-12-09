// My tasks as the page and the home cards show them (CONTRACT 29, Tabs, counts and the period;
// Groups and order; Search): the rows of a status tab, the groups by when a task is due (the
// company's Monday-to-Sunday week, then Completed), by project or by status, the 200 rows a tab
// shows, the search, the tab counts after the viewer's own action, the project select, the row's
// tick and button, and the home card's first 6 rows. A held row (useMineTick) is drawn with its
// new look but keeps the place it had (`place`) until its move. Pure and safe in the browser.
import { tabOfRow } from '@/modules/projectTasks/mineKeys';
import { phaseLabel, isPhase } from '@/modules/projectPlan/phases';
import { weekRange } from '@/lib/time';

export {
  completedLine,
  emptyText,
  firstName,
  periodWords,
  saysDoneLine,
  shownWords,
  tabHiddenWords,
} from './myTasksWords';

/** The open rows' groups by date, in order, with their headings. */
export const WHEN_GROUPS = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'later', label: 'Later' },
  { key: 'none', label: 'No date' },
];

/** The groups by status, in order (a row's tab). */
export const STATUS_GROUPS = [
  { key: 'pending', label: 'Pending' },
  { key: 'in-progress', label: 'In progress' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'reported-done', label: 'Reported done' },
  { key: 'completed', label: 'Completed' },
];

/** How many rows the home card shows, and a tab at most. */
export const CARD_ROWS = 6;
export const TAB_LIMIT = 200;

/** The project select's first choice. */
export const ALL_PROJECTS = 'all';

/** Where a row is listed: its own state, or the one it had while its hold lasts. */
export const placeOf = (row) => row?.place ?? row;

/** True for a row listed with the completed ones. */
const isDone = (row) => placeOf(row)?.status === 'done';

/**
 * When a task is due, as its group: before today, today, after today up to this week's Sunday,
 * later, or no date. On a Sunday nothing is "This week" (Monday's tasks are "Later").
 * @param {string | null | undefined} dueDate 'YYYY-MM-DD'
 * @param {string} today the company's date
 * @returns {'overdue' | 'today' | 'week' | 'later' | 'none'}
 */
export function whenOf(dueDate, today) {
  if (!dueDate) return 'none';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return dueDate <= weekRange(today).to ? 'week' : 'later';
}

/** The rows a tab holds: all of them on All, else the rows whose place is that tab. */
export function tabRows(rows, tab) {
  if (!tab || tab === 'all') return rows;
  return rows.filter((row) => tabOfRow(placeOf(row)) === tab);
}

const byName = (a, b) =>
  String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' }) ||
  Number(a.id) - Number(b.id);

const group = (key, label, rows, tone = null) => ({ key, label, tone, rows });

function byWhen(rows, today) {
  const open = rows.filter((row) => !isDone(row));
  return [
    ...WHEN_GROUPS.map(({ key, label }) =>
      group(
        key,
        label,
        open.filter((row) => whenOf(row.dueDate, today) === key),
        key === 'overdue' ? 'red' : null,
      ),
    ),
    group('completed', 'Completed', rows.filter(isDone)),
  ];
}

function byProject(rows) {
  const projects = new Map();
  for (const row of rows)
    if (!projects.has(row.project.id)) projects.set(row.project.id, row.project);
  return [...projects.values()].sort(byName).map((project) => {
    const own = rows.filter((row) => row.project.id === project.id);
    const ordered = [...own.filter((row) => !isDone(row)), ...own.filter(isDone)];
    return group(`project-${project.id}`, project.name, ordered);
  });
}

function byStatus(rows) {
  return STATUS_GROUPS.map(({ key, label }) =>
    group(
      key,
      label,
      rows.filter((row) => tabOfRow(placeOf(row)) === key),
    ),
  );
}

/**
 * The rows in groups, each keeping the order it was given, the empty ones left out: When
 * (Overdue in red, Today, This week, Later, No date, then Completed), Project (A to Z; open rows
 * first, then completed) or Status (Pending, In progress, Blocked, Reported done, Completed).
 * @param {object[]} rows a tab's rows, in listMine's order (open, then completed)
 * @param {{ by?: 'when' | 'project' | 'status', today: string }} options
 * @returns {Array<{ key: string, label: string, tone: 'red' | null, rows: object[] }>}
 */
export function groupsFor(rows, { by = 'when', today }) {
  const groups =
    by === 'project' ? byProject(rows) : by === 'status' ? byStatus(rows) : byWhen(rows, today);
  return groups.filter(({ rows: own }) => own.length > 0);
}

/**
 * At most `limit` rows, taken in group order; `cut` when some were left out.
 * @returns {{ groups: Array<{ key, label, tone, rows }>, cut: boolean, count: number }}
 */
export function cutGroups(groups, limit = TAB_LIMIT) {
  let left = limit;
  let cut = false;
  const kept = [];
  for (const one of groups) {
    const rows = one.rows.slice(0, Math.max(left, 0));
    if (rows.length < one.rows.length) cut = true;
    left -= rows.length;
    if (rows.length) kept.push({ ...one, rows });
  }
  return { groups: kept, cut, count: limit - Math.max(left, 0) };
}

const fold = (text) =>
  String(text ?? '')
    .normalize('NFC')
    .toLowerCase();

/** In Given by me, the person's name contains the text; an Anyone row is "Anyone". */
function personMatches(row, text) {
  if (!row.assignee) return 'anyone'.includes(text);
  return fold(row.assignee.name).includes(text);
}

/**
 * Whether a row matches the search (case does not matter): "#88" task #88 only; else the title
 * or the project's name contains the text, digits only ("88") also task #88, and in Given by me
 * the person's name (an Anyone row is "Anyone").
 * @param {object} row
 * @param {string} query
 * @param {{ view?: 'mine' | 'given' }} [options]
 */
export function searchMatches(row, query, { view = 'mine' } = {}) {
  const text = fold(query).trim();
  if (!text) return true;
  if (/^#\s*\d+$/.test(text)) return Number(text.slice(1).trim()) === Number(row.id);
  if (fold(row.title).includes(text) || fold(row.project?.name).includes(text)) return true;
  if (/^\d+$/.test(text) && Number(text) === Number(row.id)) return true;
  return view === 'given' && personMatches(row, text);
}

const TAB_KEYS = ['pending', 'in-progress', 'blocked', 'reported-done', 'completed'];

/**
 * The tab counts after the viewer's own action, before the refresh brings the server's: the row's
 * tab before −1, its tab after +1, All unchanged (never below 0). Marked done (a tick, Mark
 * complete): `{ kind: 'done', from }`; Reopen and Undo: `{ kind: 'reopen' | 'undo', to }`; any
 * other move: `{ from, to }`.
 * @param {Record<string, number>} counts
 * @param {{ kind?: 'done' | 'reopen' | 'undo', from?: string, to?: string }} change
 */
export function countsAfter(counts, change) {
  const from = change.kind === 'done' ? change.from : (change.from ?? 'completed');
  const to = change.kind === 'done' ? 'completed' : change.to;
  if (!TAB_KEYS.includes(from) || !TAB_KEYS.includes(to) || from === to) return counts;
  return {
    ...counts,
    [from]: Math.max(0, (counts[from] ?? 0) - 1),
    [to]: (counts[to] ?? 0) + 1,
  };
}

const STATE_WORDS = { completed: ' (Completed)', on_hold: ' (On hold)' };

/**
 * The project select's choices: "All projects", then the view's projects A to Z ("Proposals
 * (Completed)", "Portal (On hold)").
 * @param {Array<{ id: number, name: string, status: string }>} projects listMine's `projects`
 */
export function projectChoices(projects = []) {
  return [
    { value: ALL_PROJECTS, label: 'All projects' },
    ...[...projects].sort(byName).map((project) => ({
      value: String(project.id),
      label: `${project.name}${STATE_WORDS[project.status] ?? ''}`,
    })),
  ];
}

/** The Actions column shows on All and Completed in Mine, and always in Given by me. */
export const showsActions = (view, tab) => view === 'given' || tab === 'all' || tab === 'completed';

/**
 * What a row offers the viewer: the tick (Mine: a box on rows they manage, a plain check on a
 * Completed project's completed rows) and the row button (Reopen on completed rows they manage
 * on a project that isn't Completed; Mark complete on Given by me's Reported done rows).
 * @param {object} row
 * @param {'mine' | 'given'} view
 * @returns {{ tick: 'box' | 'check' | null, action: 'reopen' | 'complete' | null }}
 */
export function rowControls(row, view) {
  if (!row?.canManage) return { tick: null, action: null };
  const done = row.status === 'done';
  const closed = row.project?.status === 'completed';
  const tick = view === 'given' ? null : done && closed ? 'check' : 'box';
  if (done) return { tick, action: closed ? null : 'reopen' };
  const reported = view === 'given' && row.workStatus?.status === 'done';
  return { tick, action: reported ? 'complete' : null };
}

/** The phase's name, or "No phase yet". */
export const phaseName = (key) => (isPhase(key) ? phaseLabel(key) : 'No phase yet');

const PRIORITY_RANK = { p1: 1, p2: 2, p3: 3 };

/** listMine's order of open rows: due date (none last), then P1 to P3, then the oldest first. */
export function mineOrder(a, b) {
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  const rank = (PRIORITY_RANK[a.priority] ?? 3) - (PRIORITY_RANK[b.priority] ?? 3);
  if (rank) return rank;
  const made = String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));
  return made || Number(a.id) - Number(b.id);
}

/**
 * listMine's order of completed rows (newest done_at first, then the higher id), as far as the
 * rows tell: the newest done day first; within a day a row the viewer marked done on this page
 * (`doneHere`, mineHolds.doneRow) first, the latest first, as it is the newest done_at; then the
 * higher id.
 */
export function doneOrder(a, b) {
  const day = String(b.done?.on ?? '').localeCompare(String(a.done?.on ?? ''));
  const here = (b.doneHere ?? 0) - (a.doneHere ?? 0);
  return day || here || Number(b.id) - Number(a.id);
}

/** listMine's order of any two rows by their places: open first, then completed. */
export function listOrder(a, b) {
  const doneA = isDone(a);
  if (doneA !== isDone(b)) return doneA ? 1 : -1;
  return doneA ? doneOrder(placeOf(a), placeOf(b)) : mineOrder(placeOf(a), placeOf(b));
}

/**
 * The home card: the first `limit` open rows by date, under the headings of the groups they fall
 * in (each heading counts its whole group, as the page does), and how many more there are.
 * @returns {{ groups: Array<{ key, label, tone, count: number, rows: object[] }>,
 *   total: number, more: number }}
 */
export function cardRows(rows, limit = CARD_ROWS, today) {
  let left = limit;
  const groups = [];
  for (const one of groupsFor(rows, { by: 'when', today })) {
    if (one.key === 'completed') continue;
    const shown = one.rows.slice(0, Math.max(left, 0));
    left -= shown.length;
    if (shown.length) groups.push({ ...one, count: one.rows.length, rows: shown });
  }
  return { groups, total: rows.length, more: Math.max(rows.length - limit, 0) };
}
