// Shared set-up for the 1.14 work status service tests (CONTRACT 29): the demo's people on small
// projects, tasks straight into the table, report lines with their times set, and hand statuses.
// The reads only look at rows, so the history goes straight into the test database; the writes go
// through the services.
import { db } from '@/lib/db';
import { createUser } from '../helpers/db.js';
import { addMembers, createProject } from './dashboardKit.js';

export const TZ = 'Asia/Kolkata';

/** A moment as a Date. */
export const at = (iso) => new Date(iso);

/**
 * The people and projects: acme-store (Riya's: Simran, Vishal, Neha of HR, Meera as members),
 * side (Sanjay's: Riya and Simran members), paused (Riya's, On hold), finished (Riya's,
 * Completed). Arvind (the CEO) and another PM (Sanjay) are on none of Riya's projects.
 * @returns {Promise<{ people: Record<string, object>, projects: Record<string, object> }>}
 */
export async function makeWorld() {
  const people = {
    ceo: await createUser({ name: 'Arvind Menon', role: 'admin', tracksAttendance: false }),
    meera: await createUser({ name: 'Meera Pillai', role: 'admin' }),
    riya: await createUser({ name: 'Riya Kapoor', role: 'pm', tracksAttendance: false }),
    sanjay: await createUser({ name: 'Sanjay Kulkarni', role: 'pm', tracksAttendance: false }),
    simran: await createUser({ name: 'Simran Kaur' }),
    vishal: await createUser({ name: 'Vishal Saini' }),
    rohit: await createUser({ name: 'Rohit Verma' }),
    neha: await createUser({ name: 'Neha Kapoor', role: 'hr' }),
    hrOff: await createUser({ name: 'Hari HR', role: 'hr' }),
  };
  const { riya, sanjay, simran, vishal, neha, meera } = people;
  const projects = {
    acme: await createProject(riya, { name: 'acme-store', color: 'teal' }),
    side: await createProject(sanjay, { name: 'side' }),
    paused: await createProject(riya, { name: 'paused', status: 'on_hold' }),
    finished: await createProject(riya, { name: 'finished', status: 'completed' }),
  };
  await addMembers(projects.acme, [simran, vishal, neha, meera]);
  await addMembers(projects.side, [riya, simran]);
  await addMembers(projects.paused, [simran]);
  await addMembers(projects.finished, [simran]);
  return { people, projects };
}

/** A task row straight into the table (created by the project's PM, open, for nobody). */
export async function addTask(project, title, overrides = {}) {
  const [id] = await db('projectTasks').insert({
    projectId: project.id,
    title,
    priority: 'p2',
    status: 'open',
    assigneeId: null,
    createdBy: project.pmId,
    updatedBy: project.pmId,
    createdAt: at('2026-11-01T05:00:00Z'),
    updatedAt: at('2026-11-01T05:00:00Z'),
    ...overrides,
  });
  return id;
}

/** A status set by hand, straight into the row. */
export async function setHand(taskId, status, by, when) {
  await db('projectTasks')
    .where({ id: taskId })
    .update({ workStatus: status, workStatusAt: at(when), workStatusBy: by.id });
}

/**
 * A daily report of one project with linked lines. Submitted at 13:00 UTC of its day unless told
 * otherwise; each line's updated_at defaults to the first submit.
 * @param {object} user
 * @param {string} date 'YYYY-MM-DD'
 * @param {{ project: object, minutes?: number, status?: 'draft' | 'submitted',
 *   submittedAt?: string, firstSubmittedAt?: string, locksAt?: string,
 *   lines: Array<{ taskId?: number | null, status?: string, title?: string,
 *   updatedAt?: string }> }} options
 * @returns {Promise<{ id: number, entryId: number, lineIds: number[] }>}
 */
export async function addReport(user, date, options) {
  const { project, minutes = 60, status = 'submitted', lines } = options;
  const submittedAt = status === 'submitted' ? (options.submittedAt ?? `${date}T13:00:00Z`) : null;
  const firstSubmittedAt =
    status === 'submitted' ? (options.firstSubmittedAt ?? submittedAt) : null;
  const [id] = await db('dailyReports').insert({
    userId: user.id,
    workDate: date,
    status,
    totalMinutes: minutes,
    revision: status === 'submitted' ? 1 : 0,
    submittedAt: submittedAt && at(submittedAt),
    firstSubmittedAt: firstSubmittedAt && at(firstSubmittedAt),
    locksAt: at(options.locksAt ?? '2027-01-01T00:00:00Z'),
  });
  const [entryId] = await db('reportEntries').insert({
    reportId: id,
    projectId: project.id,
    minutes,
    sortOrder: 0,
  });
  const lineIds = [];
  for (const [index, line] of lines.entries()) {
    const updated = line.updatedAt ?? firstSubmittedAt ?? `${date}T12:00:00Z`;
    const [lineId] = await db('reportTasks').insert({
      entryId,
      title: line.title ?? `Line ${index + 1}`,
      status: line.status ?? 'done',
      projectTaskId: line.taskId ?? null,
      firstReportedOn: date,
      sortOrder: index,
      updatedAt: at(updated),
    });
    lineIds.push(lineId);
  }
  return { id, entryId, lineIds };
}

/** The session-like user row (what the routes and services get). */
export const viewer = (row) => ({ ...row, status: row.status ?? 'active' });

/** The notifications of a type, oldest first. */
export function noticesOf(type = 'project_task.reported_done') {
  return db('notifications')
    .where({ type })
    .orderBy('id')
    .select('userId', 'title', 'body', 'link');
}
