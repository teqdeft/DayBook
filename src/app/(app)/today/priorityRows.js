// Today's "Priority tasks" card rows (CONTRACT 13, 27, 28, 29 and 30), split out of todayData.js
// (its size cap): every open priority task of the person, overdue first, then due today, then P1
// first, with the files on it the person may see, its due date, "For you", and since 1.14 its work
// status (`workStatus`, the Status column) as `projectTasks.workStatusFor` cuts it for the person
// (an Anyone task's chip from another member's line is the word only). Server only.
import { projectFiles } from '@/modules/projectFiles';
import { projectTasks } from '@/modules/projectTasks';
import { todayOrder } from './priorityOrder';

// The "Priority tasks" card shows this many; "Show more" opens the rest.
export const MAX_PRIORITY_TASKS = 6;

/**
 * The card's rows: every open priority task of the person, overdue first, then due today, then P1
 * first (CONTRACT 30: todayOrder over the order listOpenForUser gives; a Reported done row isn't
 * lifted); the card shows the first MAX_PRIORITY_TASKS and opens the rest with "Show more".
 * CONTRACT 27: each row carries the files on it this person may see (`fileCount`) and the card
 * gets the company's date for the task window. CONTRACT 28: its due date (null without one), and
 * a task a tracked Admin took is "For you". CONTRACT 29: its work status (null when unread: the
 * card reads Pending).
 * @param {object[]} tasks listOpenForUser's tasks
 * @param {number} userId
 * @param {Record<number, number>} fileCounts projectFiles.countsForTasks ({} when unread)
 * @param {string} today the company's date
 * @param {Record<number, object>} [workStatuses] projectTasks.workStatusFor ({} when unread)
 * @returns {{ rows: Array<{ id, priority, title, projectId, project, forYou, fileCount,
 *   dueDate, workStatus }>, initial: number, today: string, viewerId: number }} viewerId: the
 *   person, for the task window ("Set by you", "From your report")
 */
export function priorityRows(tasks, userId, fileCounts = {}, today = null, workStatuses = {}) {
  const rows = tasks.map((task) => ({
    id: task.id,
    priority: task.priority,
    title: task.title,
    projectId: Number(task.projectId ?? task.project?.id) || null,
    project: { name: task.project?.name ?? '', color: task.project?.color ?? null },
    forYou: Number(task.assigneeId ?? task.assignee?.id) === Number(userId),
    fileCount: Number(fileCounts?.[task.id]) || 0,
    dueDate: task.dueDate ?? null,
    workStatus: workStatuses?.[task.id] ?? null,
  }));
  return {
    rows: todayOrder(rows, today),
    initial: MAX_PRIORITY_TASKS,
    today,
    viewerId: Number(userId) || null,
  };
}

async function safe(read, fallback) {
  try {
    return (await read()) ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * What the rows need beside the tasks, read together: the files on them the person may see ({}
 * before migration 019) and their work statuses ({} when they can't be read; every row then
 * reads Pending).
 * @param {object} user the signed-in person
 * @param {object[]} tasks listOpenForUser's tasks
 * @returns {Promise<{ fileCounts: Record<number, number>, workStatuses: Record<number, object> }>}
 */
export async function priorityExtras(user, tasks) {
  if (!tasks.length) return { fileCounts: {}, workStatuses: {} };
  const taskIds = tasks.map((task) => Number(task.id));
  const [fileCounts, workStatuses] = await Promise.all([
    safe(() => projectFiles.countsForTasks({ viewer: user, tasks }), {}),
    safe(() => projectTasks.workStatusFor({ viewer: user, taskIds }), {}),
  ]);
  return { fileCounts, workStatuses };
}
