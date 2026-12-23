// The due bell's words and link (CONTRACT 30, Rules, The due bell): "Due today: Go live" · "On
// acme-store.", "Overdue: Login page" · "On acme-store. It was due Mon, 7 Dec.", "3 tasks due
// today", "2 tasks overdue", "2 tasks overdue, 1 due today", with up to three titles per group in
// the body. Task titles and project names only. Pure.
import { formatDayShort } from '@/lib/time';
import { plural } from '@/lib/text';
import { fit, titleList } from './messages';

const TITLE_MAX = 200;
const BODY_MAX = 500;

/** Where the bell opens: Today's Priority tasks card, or My tasks (Mine, grouped by When). */
export const DUE_LINKS = { today: '/today#priority-tasks', mine: '/my-tasks' };

/** "Mon, 7 Dec", with the year when it isn't today's ("Fri, 5 Dec 2025"). */
function dueDay(date, today) {
  const year = date.slice(0, 4);
  const day = formatDayShort(date);
  return year === today.slice(0, 4) ? day : `${day} ${year}`;
}

/** "2 tasks overdue, 1 due today", "3 tasks due today", or the one task's own title. */
function titleOf(overdue, dueToday) {
  const [late, now] = [overdue.length, dueToday.length];
  if (late === 1 && now === 0) return `Overdue: ${overdue[0].title}`;
  if (late === 0 && now === 1) return `Due today: ${dueToday[0].title}`;
  if (late && now) return `${late} ${plural(late, 'task')} overdue, ${now} due today`;
  return late ? `${late} tasks overdue` : `${now} tasks due today`;
}

/** "On acme-store." (with "It was due Mon, 7 Dec." when late), or the titles per group. */
function bodyOf(overdue, dueToday, today) {
  if (overdue.length + dueToday.length === 1) {
    const [task] = overdue.length ? overdue : dueToday;
    const late = overdue.length ? ` It was due ${dueDay(task.dueDate, today)}.` : '';
    return `On ${task.projectName}.${late}`;
  }
  const titles = (tasks) => titleList(tasks.map((task) => task.title));
  return [
    overdue.length ? `Overdue: ${titles(overdue)}.` : null,
    dueToday.length ? `Due today: ${titles(dueToday)}.` : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The due bell's title and body for one person, cut to the notifications table's sizes.
 * @param {{ overdue: Array<{ title: string, projectName: string, dueDate: string }>,
 *   dueToday: Array<{ title: string, projectName: string, dueDate: string }>,
 *   today: string }} args at least one task, each list in the read's order
 * @returns {{ title: string, body: string }}
 */
export function dueText({ overdue, dueToday, today }) {
  return {
    title: fit(titleOf(overdue, dueToday), TITLE_MAX),
    body: fit(bodyOf(overdue, dueToday, today), BODY_MAX),
  };
}

/**
 * The bell's link for the page it opens.
 * @param {'today' | 'mine'} page
 * @returns {string}
 */
export function dueLink(page) {
  return DUE_LINKS[page];
}
