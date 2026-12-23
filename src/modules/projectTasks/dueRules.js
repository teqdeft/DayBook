// The due bell's rules (CONTRACT 30, Rules, The due bell): which page the bell opens for a person
// (Today for people with Today, My tasks for PMs and Admins without it), which of their due tasks
// that page would list (the page rule, so the bell's count matches the list it opens), who is off
// this morning, and the overdue and due-today split. Pure: no database, no other module.
import { can } from '@/lib/permissions';

// The project statuses each page lists: Today's card Active only, My tasks Active and On hold.
const PAGE_STATUSES = { today: ['active'], mine: ['active', 'on_hold'] };

/**
 * The page the due bell opens for this person: 'today' when they have Today (attendance.self, and
 * not an Admin who doesn't track attendance: the sidebar's rule), 'mine' when they have My tasks
 * instead (project.manage: PMs and untracked Admins), else null (no bell). Inactive people: null.
 * @param {{ role: string, status?: string, tracksAttendance?: boolean } | null} person
 * @returns {'today' | 'mine' | null}
 */
export function duePageOf(person) {
  if (!person || person.status !== 'active') return null;
  const untrackedAdmin = person.role === 'admin' && !person.tracksAttendance;
  if (can(person, 'attendance.self') && !untrackedAdmin) return 'today';
  if (can(person, 'project.manage')) return 'mine';
  return null;
}

/**
 * Whether the page the bell opens lists this due task for its person. Today rule (Today's
 * Priority card): an Active project the person is a member of, or any Active project for an
 * Admin. Mine rule (My tasks and its "due now" badge): an Active or On hold project, any for an
 * Admin, else one whose pm_id they hold or they are a member of. Completed projects never count.
 * @param {'today' | 'mine' | null} page
 * @param {{ person: { id: number, role: string }, row: { projectStatus: string,
 *   pmId: number | null, isMember: number | boolean } }} args
 * @returns {boolean}
 */
export function countsOnPage(page, { person, row }) {
  if (!PAGE_STATUSES[page]?.includes(row?.projectStatus)) return false;
  const admin = person.role === 'admin';
  const member = Number(row.isMember) === 1 || row.isMember === true;
  if (page === 'today') return admin || member;
  return admin || member || Number(row.pmId) === Number(person.id);
}

/**
 * Off this morning (CONTRACT 30 Words): a full day or the first half off; the second half still
 * works the morning. The same rule as attendance's, kept here so projectTasks reads no attendance
 * internals.
 * @param {string | null | undefined} part
 * @returns {boolean}
 */
export function offThisMorning(part) {
  return part === 'full' || part === 'first_half';
}

/**
 * The person's due tasks split into overdue (due before today) and due today, each in the read's
 * order.
 * @template {{ dueDate: string }} T
 * @param {T[]} rows
 * @param {string} today the company's date
 * @returns {{ overdue: T[], dueToday: T[] }}
 */
export function splitDue(rows, today) {
  return {
    overdue: rows.filter((row) => row.dueDate < today),
    dueToday: rows.filter((row) => row.dueDate === today),
  };
}

/**
 * True when the person joins after today (they get no bell yet).
 * @param {{ joinedOn?: string | null }} person
 * @param {string} today
 * @returns {boolean}
 */
export function notYetJoined(person, today) {
  return Boolean(person?.joinedOn) && person.joinedOn > today;
}
