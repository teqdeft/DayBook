// What's new (CONTRACT 31, W2 and W3): who sees which slide, which versions a person hasn't seen,
// the deck (at most 6 slides, newest version first) and its title. Pure: the facts come from the
// session user and the two attendance answers the service reads (leaveReady, the approver).
// CONTRACT 33 adds the rules `handlesRequests` and `admin`, the fact `handles`, and slides retired
// from a later version on (`retiredIn`).
import { APP_VERSION } from '@/config/version';
import { can } from '@/lib/permissions';
import { compareVersions, isVersion } from '@/lib/versions';
import { kindsFor } from '@/modules/requests/kinds';

/** The slides' picture size (W8: 840 by 480, shown at 2x in the 430 by 246 box). */
export const PICTURE_WIDTH = 840;
export const PICTURE_HEIGHT = 480;
/** At most this many slides in one deck (W3). */
export const MAX_SLIDES = 6;
/** The rules a slide's `show` may name (W2). */
export const RULE_NAMES = Object.freeze([
  'teamView',
  'pm',
  'teamViewUntracked',
  'correctsAttendance',
  'hr',
  'projectManage',
  'asksLeave',
  'reports',
  'employee',
  'handlesRequests',
  'admin',
]);
/** The rules that need migration 022 (leave requests); they drop out without it. */
export const LEAVE_RULES = Object.freeze(['correctsAttendance', 'hr', 'asksLeave']);

/**
 * One slide as a person gets it (GET /api/whats-new, schemas.js `slideShape`).
 * @typedef {{ id: string, title: string, lines: [string, string],
 *   picture: { src: string, alt: string, width: 840, height: 480 } }} Slide
 */

const APPROVERS = new Set(['hr', 'admin', 'other-admin']);
const isActive = (user) => (user?.status ?? 'active') === 'active';

/**
 * CONTRACT 33: whether a slide no longer shows in this running version, because a later version
 * made it untrue (1.15's "Leave requests come to Attendance" once requests moved to Requests).
 * @param {{ retiredIn?: string }} slide a config slide
 * @param {string} current the running version (APP_VERSION)
 */
export function isRetired(slide, current) {
  return isVersion(slide?.retiredIn) && compareVersions(current, slide.retiredIn) >= 0;
}

/**
 * CONTRACT 33: which requests the person decides, for `{ edits, attendance }` pictures.
 * @returns {'attendance' | 'edits' | null}
 */
function handlesOf(user) {
  if (can(user, 'attendance.correct')) return 'attendance';
  if (can(user, 'report.approve_edit') || can(user, 'project_request.handle')) return 'edits';
  return null;
}

/**
 * The person's facts for W2's rules.
 * @param {{ role: string, status?: string, tracksAttendance?: boolean } | null} user the session user
 * @param {'hr' | 'admin' | 'other-admin' | null} approver attendance.leaveApproverOf(user)
 * @param {{ leaveReady?: boolean }} [options] leaveReady false while migration 022 isn't in
 * @returns {{ teamView: boolean, pm: boolean, teamViewUntracked: boolean,
 *   correctsAttendance: boolean, hr: boolean, projectManage: boolean, asksLeave: boolean,
 *   reports: boolean, employee: boolean, handlesRequests: boolean, admin: boolean,
 *   approver: 'hr' | 'admin' | 'other-admin' | null, handles: 'attendance' | 'edits' | null }}
 */
export function factsOf(user, approver, { leaveReady = true } = {}) {
  const active = isActive(user);
  const tracks = Boolean(user?.tracksAttendance);
  const teamView = can(user, 'team.view');
  const known = APPROVERS.has(approver) ? approver : null;
  return {
    teamView,
    pm: active && user?.role === 'pm',
    teamViewUntracked: teamView && !tracks,
    correctsAttendance: leaveReady && can(user, 'attendance.correct'),
    hr: leaveReady && active && user?.role === 'hr',
    projectManage: can(user, 'project.manage'),
    asksLeave: leaveReady && active && tracks && can(user, 'attendance.self') && known !== null,
    reports: active && tracks && can(user, 'report.self'),
    employee: active && user?.role === 'employee',
    handlesRequests: active && kindsFor(user).length > 0,
    admin: active && user?.role === 'admin',
    approver: known,
    handles: handlesOf(user),
  };
}

/**
 * W3: the versions of `entries` with seen < v <= current whose `since` is later than the day the
 * person's account was created (unknown counts as old), newest first.
 * @param {{ entries: ReadonlyArray<{ version: string, since: string }>, seen: string,
 *   current: string, joinedOn: string | null }} input joinedOn = the account's creation day
 *   ('YYYY-MM-DD', company zone) or null
 * @returns {string[]}
 */
export function unseenVersions({ entries, seen, current, joinedOn }) {
  return entries
    .filter(({ version, since }) => {
      if (!isVersion(version) || compareVersions(version, current) > 0) return false;
      if (compareVersions(version, seen) <= 0) return false;
      return !joinedOn || since > joinedOn;
    })
    .map(({ version }) => version)
    .sort((a, b) => compareVersions(b, a));
}

/**
 * One value for this person: a string or a pair as it is; an object by what they handle
 * (`edits`, `attendance`, CONTRACT 33), else by the approver's key, else the PM's or the Admin's
 * (W2: `teamView`'s picture is `pm` for a PM, else `admin`).
 */
function pick(value, facts) {
  if (typeof value === 'string' || Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  for (const key of [facts.handles, facts.approver]) {
    if (key && Object.hasOwn(value, key)) return value[key];
  }
  return value[facts.pm ? 'pm' : 'admin'] ?? null;
}

/** A config slide as the person sees it, or null when a part is missing. */
function toSlide(slide, version, facts) {
  const lines = pick(slide.lines, facts);
  const file = pick(slide.picture, facts);
  const alt = pick(slide.alt, facts);
  if (!Array.isArray(lines) || lines.length < 2 || !file || !alt) return null;
  return {
    id: slide.id,
    title: slide.title,
    lines: [lines[0], lines[1]],
    picture: {
      src: `/whats-new/${version}/${file}`,
      alt,
      width: PICTURE_WIDTH,
      height: PICTURE_HEIGHT,
    },
  };
}

/**
 * W1, W2, W3: the person's slides of these versions (newest version first, each version's slides
 * in the config's order, none retired in `current`), at most 6.
 * @param {{ entries: ReadonlyArray<object>, versions: string[],
 *   facts: ReturnType<typeof factsOf>, current?: string }} input current = the running version
 *   (APP_VERSION by default)
 * @returns {Slide[]}
 */
export function slidesFor({ entries, versions, facts, current = APP_VERSION }) {
  const slides = [];
  for (const version of versions) {
    const entry = entries.find((item) => item.version === version);
    for (const slide of entry?.slides ?? []) {
      if (slides.length >= MAX_SLIDES) return slides;
      if (facts[slide.show] !== true || isRetired(slide, current)) continue;
      const shown = toSlide(slide, version, facts);
      if (shown) slides.push(shown);
    }
  }
  return slides;
}

/**
 * The window's title (Words): one version "What's new in Daybook X", several "What's new in your
 * last N updates".
 * @param {string[]} versions newest first
 */
export function deckTitle(versions) {
  if (versions.length > 1) return `What's new in your last ${versions.length} updates`;
  return `What's new in Daybook ${versions[0] ?? ''}`.trim();
}

/**
 * Which of the leave rules some slide of these versions (not retired in `current`) could pass for
 * this person if 022 is in and they have an approver: the service reads attendance only for these
 * (Cost and limits).
 * @returns {Set<string>}
 */
export function leaveRulesIn({ entries, versions, user, current = APP_VERSION }) {
  const hopeful = factsOf(user, 'hr', { leaveReady: true });
  const found = new Set();
  for (const version of versions) {
    const entry = entries.find((item) => item.version === version);
    for (const slide of entry?.slides ?? []) {
      if (!LEAVE_RULES.includes(slide.show) || isRetired(slide, current)) continue;
      if (hopeful[slide.show]) found.add(slide.show);
    }
  }
  return found;
}
