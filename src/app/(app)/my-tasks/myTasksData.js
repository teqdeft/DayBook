// What My tasks shows (CONTRACT 29, Modules, Client; Home cards), loaded on the server for the
// /my-tasks page and the home cards of /team (PMs) and /overview (Admins): one view of the
// viewer's tasks (projectTasks.listMine: the open part whole, the completed part of the period,
// exact counts per tab), the files on each row the viewer may see (the paperclip; own files and
// links), the company's date for the groups and the due tags, and the address as the page read
// it. The home card has the open Mine tasks and the number of Given by me's Reported done tasks.
// Server only. Nothing here goes to Slack or the AI.
import { workDate } from '@/lib/time';
import { projectFiles } from '@/modules/projectFiles';
import { projectTasks } from '@/modules/projectTasks';
import { settings } from '@/modules/settings';
import { parseMineParams } from './myTasksUrl';

/** The files on each task this viewer may see; {} when they can't be read (before 019). */
async function fileCounts(viewer, rows) {
  if (!rows?.length) return {};
  try {
    return (await projectFiles.countsForTasks({ viewer, tasks: rows })) ?? {};
  } catch {
    return {};
  }
}

/**
 * The address as the page shows it: what the server applied (the view, and the project listMine
 * held, null for All projects) and what the browser keeps (tab, group, task); `dropped` names the
 * keys the page writes out of the address on its first render.
 */
function stateOf(asked, list) {
  const dropped = [...asked.dropped];
  const lost = asked.projectId !== null && list.projectId !== asked.projectId;
  if (lost && !dropped.includes('project')) dropped.push('project');
  return {
    view: list.view,
    tab: asked.tab,
    period: asked.period,
    group: asked.group,
    projectId: list.projectId ?? null,
    taskId: asked.taskId,
    dropped,
  };
}

/**
 * The /my-tasks page's data.
 * @param {{ user: object, params?: URLSearchParams | Record<string, string | string[]> }} args
 *   params: the page's `searchParams` (Next 16, awaited)
 * @returns {Promise<{ view: 'mine' | 'given', rows: object[], counts: Record<string, number>,
 *   countsAllProjects: Record<string, number>,
 *   projects: Array<{ id: number, name: string, status: string }>, completedMore: boolean,
 *   openCapped: boolean, workStatusReady: boolean, projectId: number | null,
 *   fileCounts: Record<number, number>, today: string, viewerId: number,
 *   state: ReturnType<typeof stateOf> }>} listMine's MineList (without 1.13's `tasks` and
 *   `more`); nothing for anyone but a PM or an Admin; countsAllProjects: the counts before the
 *   project filter (a chosen project's empty tab); viewerId: the person's own id ("by you", the
 *   task window's "(you)")
 */
export async function loadMyTasks({ user, params }) {
  const asked = parseMineParams(params);
  const { timezone } = await settings.getAll();
  const today = workDate(timezone);
  const list = await projectTasks.listMine({
    viewer: user,
    view: asked.view,
    projectId: asked.projectId,
    period: asked.period,
    today,
    timeZone: timezone,
  });
  return {
    view: list.view,
    rows: list.rows,
    counts: list.counts,
    countsAllProjects: list.countsAllProjects ?? list.counts,
    projects: list.projects,
    completedMore: Boolean(list.completedMore),
    openCapped: Boolean(list.openCapped),
    workStatusReady: Boolean(list.workStatusReady),
    projectId: list.projectId ?? null,
    fileCounts: await fileCounts(user, list.rows),
    today,
    viewerId: Number(user.id),
    state: stateOf(asked, list),
  };
}

/**
 * The home card's data (CONTRACT 29, Home cards): Mine's open tasks (each with its `fileCount`),
 * how many, and how many tasks the viewer gave are Reported done (the "Reported done (2)" link);
 * null when it can't be read (the dashboard then shows without it).
 * @param {{ user: object }} args
 * @returns {Promise<{ tasks: object[], total: number, reportedDone: number, today: string,
 *   viewerId: number } | null>}
 */
export async function loadMyTasksCard({ user }) {
  try {
    const { timezone } = await settings.getAll();
    const today = workDate(timezone);
    const [list, reportedDone] = await Promise.all([
      projectTasks.listMine({
        viewer: user,
        view: 'mine',
        today,
        timeZone: timezone,
        completed: false,
      }),
      projectTasks.countReportedDone({ viewer: user }),
    ]);
    const open = list.rows.filter((row) => row.status === 'open');
    const counts = await fileCounts(user, open);
    return {
      tasks: open.map((row) => ({ ...row, fileCount: Number(counts?.[row.id]) || 0 })),
      total: open.length,
      reportedDone: Number(reportedDone) || 0,
      today,
      viewerId: Number(user.id),
    };
  } catch {
    return null;
  }
}
