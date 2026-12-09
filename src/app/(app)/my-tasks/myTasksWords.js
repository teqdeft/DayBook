// The words of My tasks (CONTRACT 29, Every message): the tabs' hidden count words, the live
// region's "8 tasks shown.", the completed row's "Completed 5 Dec by Arvind", Given by me's
// "Simran says it is done · Mon, 7 Dec", and every empty state. Pure and safe in the browser:
// today comes in as an argument ('YYYY-MM-DD', the company's date). myTasksView.js re-exports them.
import { statusDay } from '@/components/task/workStatusLook';
import { formatDayMonthShort } from '@/lib/time';
import { plural } from '@/lib/text';

/** "Simran" from "Simran Kaur" (the name itself when it has one word). */
export const firstName = (name) =>
  String(name ?? '')
    .trim()
    .split(/\s+/)[0] ?? '';

/** The period as words: "in the last 30 days", or null for All time. */
export function periodWords(period) {
  const days = { '7d': 7, '30d': 30, '90d': 90 }[period];
  return days ? `in the last ${days} days` : null;
}

/** "8 tasks", "1 task", "no tasks". */
export const taskCount = (count) => (count > 0 ? `${count} ${plural(count, 'task')}` : 'no tasks');

/**
 * A tab's visually hidden words after its name: ", 8 tasks"; Completed also names the period
 * (", 8 tasks in the last 30 days"; none for All time).
 * @param {string} tab
 * @param {number} count
 * @param {string} period
 */
export function tabHiddenWords(tab, count, period) {
  const words = periodWords(period);
  return `, ${taskCount(count)}${tab === 'completed' && words ? ` ${words}` : ''}`;
}

/** The live region: "8 tasks shown.", "1 task shown.", "No tasks match.". */
export const shownWords = (count) =>
  count > 0 ? `${count} ${plural(count, 'task')} shown.` : 'No tasks match.';

/** "5 Dec", with the year outside the company's year ("5 Dec 2025"). */
function shortDay(date, today) {
  const words = formatDayMonthShort(date);
  const year = String(date).slice(0, 4);
  return !today || year === String(today).slice(0, 4) ? words : `${words} ${year}`;
}

const isViewer = (id, viewerId) =>
  id !== null && id !== undefined && viewerId !== null && Number(id) === Number(viewerId);

/**
 * A completed row's line under its title: "Completed 5 Dec by Arvind" ("by you"; "Completed 5
 * Dec" when nobody is named; "5 Dec 2025" in another year).
 * @param {{ on: string, byId: number | null, byName: string | null } | null} done
 * @param {{ viewerId?: number | null, today?: string }} [options]
 * @returns {string | null}
 */
export function completedLine(done, { viewerId = null, today } = {}) {
  if (!done?.on) return null;
  const day = `Completed ${shortDay(done.on, today)}`;
  if (isViewer(done.byId, viewerId)) return `${day} by you`;
  const name = firstName(done.byName);
  return name ? `${day} by ${name}` : day;
}

/**
 * Given by me's line under a Reported done row's title: "Simran says it is done · Mon, 7 Dec"
 * ("You say it is done · …" for the viewer's own statement; no day when it is hidden); null when
 * the row isn't Reported done or nobody is named.
 * @param {{ status: string, on: string | null, byId: number | null, byName: string | null }
 *   | null} workStatus
 * @param {{ viewerId?: number | null, today?: string }} [options]
 * @returns {string | null}
 */
export function saysDoneLine(workStatus, { viewerId = null, today } = {}) {
  if (workStatus?.status !== 'done') return null;
  const mine = isViewer(workStatus.byId, viewerId);
  const name = firstName(workStatus.byName);
  if (!mine && !name) return null;
  const who = mine ? 'You say' : `${name} says`;
  return `${who} it is done${workStatus.on ? ` · ${statusDay(workStatus.on, today)}` : ''}`;
}

const GIVEN_LINE = 'Tasks you add for other people on your projects show here.';
const MINE_LINE =
  'Use Assign to me on any task to see it here. Tasks you gave are under Given by me.';

/** The words of a tab with no rows, before any search or project (CONTRACT 29, Empty states). */
function tabEmpty({ view, tab, period }) {
  const given = view === 'given';
  const words = periodWords(period);
  if (tab === 'all' && !words) {
    return given
      ? { text: `No tasks given by you yet. ${GIVEN_LINE}`, second: null }
      : { text: 'No tasks for you. Use Assign to me on any task to see it here.', second: null };
  }
  if (tab === 'all') {
    const text = `Nothing open, and nothing completed ${words}.`;
    return { text, second: given ? GIVEN_LINE : MINE_LINE, givenLink: !given };
  }
  if (tab === 'completed') {
    return {
      text: words ? `No tasks completed ${words}.` : 'No completed tasks yet.',
      second: null,
    };
  }
  const own = {
    pending: 'Nothing pending.',
    'in-progress': 'Nothing in progress.',
    blocked: 'Nothing blocked.',
    'reported-done': given
      ? 'Nothing to complete. When someone says a task is done, it shows here.'
      : 'Nothing waiting to be completed.',
  };
  return { text: own[tab] ?? 'Nothing pending.', second: null };
}

/**
 * The panel's empty state.
 * @param {{ view: 'mine' | 'given', tab: string, period: string, filtered?: boolean,
 *   newest?: boolean }} args filtered: the search or the project select left nothing on a tab
 *   that has rows ("No tasks match."); newest: and the search covered only the newest 200
 *   completed tasks of the period
 * @returns {{ text: string, second: string | null, givenLink?: boolean }} second: a muted second
 *   line; givenLink: its last words "Given by me" are a button that switches the view
 */
export function emptyText({ view, tab, period, filtered = false, newest = false }) {
  if (filtered && newest) {
    return {
      text: 'No match in the newest 200 completed tasks. Pick a shorter period or a project.',
      second: null,
    };
  }
  if (filtered) return { text: 'No tasks match.', second: null };
  return { givenLink: false, ...tabEmpty({ view, tab, period }) };
}
