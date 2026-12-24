// The kinds of request on the Requests page (CONTRACT 33, Q26, Q29, Q34), pure and client-safe:
// imports only @/lib/permissions and @/config/whatsNew (which imports nothing, so What's new's
// rules can import kindsFor without a cycle).
import { WHATS_NEW } from '@/config/whatsNew';
import { can } from '@/lib/permissions';

/** The five kinds, in filter order. */
export const REQUEST_KINDS = Object.freeze(['leave', 'wfh', 'correction', 'edit', 'project']);
/** The kinds of attendance.correct (an Admin's are only for Admins). */
export const ATTENDANCE_KINDS = Object.freeze(['leave', 'wfh', 'correction']);
/** `?type=` keys, their kind and pill label (Words). */
export const TYPE_FILTERS = Object.freeze({
  leave: { kind: 'leave', label: 'Leave' },
  wfh: { kind: 'wfh', label: 'Work from home' },
  corrections: { kind: 'correction', label: 'Corrections' },
  edits: { kind: 'edit', label: 'Report edits' },
  projects: { kind: 'project', label: 'New projects' },
});
/** Days Handled reaches back (Q33), and the most of one kind in a view (Q32, Q33). */
export const HANDLED_DAYS = 30;
export const KIND_LIMIT = 100;

/** The permission that lets a person decide each kind (Q29). */
const KIND_PERMISSIONS = Object.freeze({
  leave: 'attendance.correct',
  wfh: 'attendance.correct',
  correction: 'attendance.correct',
  edit: 'report.approve_edit',
  project: 'project_request.handle',
});

/**
 * Q29: the kinds a person may decide, in REQUEST_KINDS order.
 * @param {{ role: string, status?: string } | null} viewer
 * @returns {Array<'leave' | 'wfh' | 'correction' | 'edit' | 'project'>} [] for nobody
 */
export function kindsFor(viewer) {
  if (!viewer) return [];
  return REQUEST_KINDS.filter((kind) => can(viewer, KIND_PERMISSIONS[kind]));
}

/**
 * Q34: a `?type=` value to its kind when the viewer has it.
 * @param {string | undefined} type @param {string[]} kinds kindsFor(viewer)
 * @returns {string | null} null = All
 */
export function kindOfType(type, kinds) {
  if (typeof type !== 'string' || !Object.hasOwn(TYPE_FILTERS, type)) return null;
  const { kind } = TYPE_FILTERS[type];
  return kinds.includes(kind) ? kind : null;
}

/**
 * Q26: the day "Not seen yet" starts: the 1.16 entry's `since`.
 * @param {ReadonlyArray<{ version: string, since: string }>} [entries] WHATS_NEW
 * @returns {string | null} 'YYYY-MM-DD', null without a 1.16 entry
 */
export function seenSinceOf(entries = WHATS_NEW) {
  return entries.find((entry) => entry.version === '1.16')?.since ?? null;
}
