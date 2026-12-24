// What's new (CONTRACT 31, W2 to W5): the person's slides for GET /api/whats-new and the "seen"
// they store with POST /api/whats-new/seen. Reads the person's preferences, when their account was
// created and, only when the deck may hold a leave slide, two small attendance answers (whether
// migration 022 is in, who decides their leave). Writes only their own `whatsNewSeen` preference.
// Nothing goes to Slack, Gemini, the bell, push or the audit log.
import { z } from 'zod';
import { APP_VERSION } from '@/config/version';
import { WHATS_NEW } from '@/config/whatsNew';
import { AppError, validationError } from '@/lib/errors';
import { can } from '@/lib/permissions';
import { workDate } from '@/lib/time';
import { VERSION_PATTERN, compareVersions } from '@/lib/versions';
import { attendance } from '@/modules/attendance';
import { preferences } from '@/modules/preferences';
import { settings } from '@/modules/settings';
import { users } from '@/modules/users';
import { deckTitle, factsOf, leaveRulesIn, slidesFor, unseenVersions } from './rules';

const NOT_A_VERSION = "That isn't a Daybook version.";

/** POST /api/whats-new/seen: a version of WHATS_NEW, not above APP_VERSION. */
export const seenSchema = z
  .object({
    version: z
      .string({ error: NOT_A_VERSION })
      .regex(VERSION_PATTERN, { error: NOT_A_VERSION })
      .refine((v) => WHATS_NEW.some((entry) => entry.version === v), { error: NOT_A_VERSION })
      .refine((v) => compareVersions(v, APP_VERSION) <= 0, { error: NOT_A_VERSION }),
  })
  .strict();

function requireUserId(user) {
  const id = Number(user?.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('UNAUTHENTICATED');
  return id;
}

function parseInput(schema, input) {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields = Object.create(null);
  for (const issue of result.error.issues) {
    const path = issue.path.join('.') || '_';
    if (!Object.hasOwn(fields, path)) fields[path] = issue.message;
  }
  throw validationError(fields, Object.values(fields)[0]);
}

/** The newest version of WHATS_NEW not above APP_VERSION (what "seen" becomes), or APP_VERSION. */
function newestListed() {
  const listed = WHATS_NEW.map((entry) => entry.version)
    .filter((version) => compareVersions(version, APP_VERSION) <= 0)
    .sort((a, b) => compareVersions(b, a));
  return listed[0] ?? APP_VERSION;
}

/** Without unseen versions: APP_VERSION's own slides (See them), unless the person is newer. */
function ownVersions(joinedOn) {
  const entry = WHATS_NEW.find((item) => item.version === APP_VERSION);
  if (!entry || (joinedOn && entry.since <= joinedOn)) return [];
  return [APP_VERSION];
}

/** Whether migration 022 is in, by the read the person's own screens make (W2, leaveReady). */
async function leaveReadyFor(user) {
  if (can(user, 'attendance.correct')) {
    return (await attendance.listLeaveRequests({ viewer: user, limit: 1 })) !== null;
  }
  return (await attendance.listMyLeaveRequests({ user })) !== null;
}

/** W2's facts, reading attendance only when a leave slide of these versions could apply. */
async function factsFor(user, versions) {
  const leaveRules = leaveRulesIn({ entries: WHATS_NEW, versions, user, current: APP_VERSION });
  if (leaveRules.size === 0) return factsOf(user, null, { leaveReady: false });
  const [leaveReady, approver] = await Promise.all([
    leaveReadyFor(user),
    leaveRules.has('asksLeave') ? attendance.leaveApproverOf(user) : null,
  ]);
  return factsOf(user, approver, { leaveReady });
}

/** The day the person's account was created, in the company's zone, or null when unknown. */
async function createdOn(userId) {
  const [createdAt, current] = await Promise.all([users.createdAtOf(userId), settings.getAll()]);
  return createdAt ? workDate(current.timezone, createdAt) : null;
}

/**
 * The person's What's new (GET /api/whats-new): the versions they haven't seen (newest first, at
 * most 6 slides of their own), or, once seen, APP_VERSION's own slides for See them.
 * @param {object} user the session user
 * @returns {Promise<{ version: string, title: string, unseen: boolean,
 *   slides: import("./rules").Slide[] }>} version = the newest version of the deck (the one
 *   to mark as seen); unseen false: APP_VERSION's own slides, or [] when none
 * @throws UNAUTHENTICATED (no user)
 */
export async function listFor(user) {
  const userId = requireUserId(user);
  const [prefs, joinedOn] = await Promise.all([preferences.getFor(userId), createdOn(userId)]);
  const seen = prefs.whatsNewSeen ?? '';
  const unseen = unseenVersions({ entries: WHATS_NEW, seen, current: APP_VERSION, joinedOn });
  const versions = unseen.length > 0 ? unseen : ownVersions(joinedOn);
  const facts = await factsFor(user, versions);
  const slides = slidesFor({ entries: WHATS_NEW, versions, facts, current: APP_VERSION });
  const version = unseen[0] ?? newestListed();
  return {
    version,
    title: deckTitle(unseen.length > 0 ? unseen : [version]),
    unseen: unseen.length > 0,
    slides,
  };
}

/**
 * Stores the higher of the person's `whatsNewSeen` and `version` (W4); never lowers it.
 * @param {{ user: object, version: unknown }} input
 * @returns {Promise<{ seen: string }>} the stored value after the change
 * @throws VALIDATION_FAILED (field version, "That isn't a Daybook version."), UNAUTHENTICATED,
 *   PREFERENCES_UNAVAILABLE (503, the preferences table is missing)
 */
export async function markSeen({ user, ...input }) {
  const userId = requireUserId(user);
  const { version } = parseInput(seenSchema, input);
  const stored = (await preferences.getFor(userId)).whatsNewSeen ?? '';
  if (compareVersions(version, stored) <= 0) return { seen: stored };
  const after = await preferences.update({
    user: { id: userId },
    values: { whatsNewSeen: version },
  });
  return { seen: after.whatsNewSeen };
}
