// Dashboards: read models for the sidebar badges, the Team dashboard, the Employee detailed view,
// the Company overview, the hours export and the Daily reports page (CONTRACT 30). Nothing here
// writes to the database.
import { can } from '@/lib/permissions';
import { workDate } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { settings } from '@/modules/settings';
import { waitingCounts } from './requestCounts';

export { getHoursByProject, getHoursCard, getTeamToday } from './team';
export { getEmployeeDetail } from './employee';
export { getDailyReports } from './dailyReports';
export { daysInProgress, isStuckTask } from './employeeTasks';
export { getOverview } from './overview';
export { buildHoursExport } from './exportHours';
export { projectReportPeriod } from './projectReportPeriods';

/** Roles whose sidebar shows My tasks with its badge (CONTRACT 28). */
const MY_TASKS_ROLES = ['pm', 'admin'];

/** The company's day, from the settings cache (no query on a page load in the app). */
async function companyToday() {
  return workDate((await settings.getAll()).timezone);
}

/**
 * The My tasks badge (CONTRACT 28): the PM's or Admin's open tasks that are overdue or due today,
 * through projectTasks.countMineDue (one indexed count); 0 for everyone else.
 * @param {{ id: number, role: string, status?: string }} user
 * @returns {Promise<number>}
 */
async function myTasksDue(user) {
  if (!MY_TASKS_ROLES.includes(user.role) || !can(user, 'project.manage')) return 0;
  return projectTasks.countMineDue({ viewer: user, today: await companyToday() });
}

/**
 * Counts for the sidebar badges (CONTRACT 33, Q41): one badge, on Requests, for everything the
 * person may decide (requestCounts.waitingCounts: one SELECT of edits, projects not their own,
 * corrections and WFH from today, plus the guarded waiting leave count beside it; the Requests
 * subtitle and the Attendance line show the same number), and My tasks (CONTRACT 28) in one more
 * read for PMs and Admins, also when they have nothing to decide.
 * @param {{ id: number, role: string, status?: string } | null} user
 * @returns {Promise<{ requests: number, myTasks: number }>}
 */
export async function getNavBadges(user) {
  if (!user) return { requests: 0, myTasks: 0 };
  const [counts, myTasks] = await Promise.all([waitingCounts(user), myTasksDue(user)]);
  const requests = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return { requests, myTasks };
}
