// Attendance rules for the person: reading rows, today's state, check-in (guide 7.2, CONTRACT 17)
// and the nightly missing check-out job. Check-out (7.3) lives in checkout.js, breaks in
// breaks.js, HR's side in hr.js and corrections.js, the day view in day.js, work-from-home
// requests in wfh.js, the auto check-out of inactive people (CONTRACT 19) in autoCheckout.js.
import { db } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { emit } from '@/lib/events';
import { logger } from '@/lib/logger';
import { formatDayShort, now, nowDate } from '@/lib/time';
import { audit } from '@/modules/audit';
import { notifications } from '@/modules/notifications';
import { settings } from '@/modules/settings';
import { users } from '@/modules/users';
import { getDay } from './calendarReads';
import { myTodayExtras } from './myToday';
import { loadRecipientPools, pickRecipients, recipientsAbout } from './recipients';
import * as repo from './repo';
import { computeLateMinutes, dayTime, hidesAdmins, todayFor, workingDayFlag } from './rules';
import { assertWfhAllowed, getWfhForDay } from './wfh';

export { checkOut } from './checkout';
export { breakMinutesWithin, lateMarkFor, presentMinutes, workedMinutes } from './rules';

/**
 * One person's attendance row for a work date.
 * @param {number} userId
 * @param {string} workDate 'YYYY-MM-DD'
 * @returns {Promise<AttendanceRow | null>} AttendanceRow = { id, userId, workDate, checkInAt,
 *   checkOutAt, location, officeVerified, checkInIp, checkOutIp, note, lateMinutes, isWorkingDay,
 *   checkoutStatus, source }
 */
export async function getForUserOnDate(userId, workDate) {
  return (await repo.findByUserAndDate(userId, workDate)) ?? null;
}

/**
 * One person's rows from `from` to `to` (inclusive), oldest first.
 * @returns {Promise<AttendanceRow[]>}
 */
export function listForUserRange(userId, from, to) {
  return repo.listByUserRange(userId, from, to);
}

/**
 * Every row for a work date (all people, whatever their status), by user id.
 * @returns {Promise<AttendanceRow[]>}
 */
export function listForDate(workDate) {
  return repo.listByDate(workDate);
}

/**
 * Today's state for the signed-in person (GET /api/attendance/me/today and the Today page).
 * @param {{ user: { id: number, role?: string, status?: string }, ip?: string | null }} input
 * @returns {Promise<{ workDate: string, row: AttendanceRow | null, onOfficeNetwork: boolean,
 *   allowUnverifiedOffice: boolean, presentMinutes: number, breaks: BreakRow[],
 *   openBreak: BreakRow | null, breakMinutes: number, workedMinutes: number,
 *   officeAnywhere: boolean, wfh: { required: boolean, approved: object | null,
 *   pending: object[] }, wfhNeedsApproval: boolean, day: PersonDay, upcoming: object,
 *   missing: { items: object[], autoOpen: boolean } }>} breaks are today's, oldest first;
 *   breakMinutes counts only break time inside the present window and workedMinutes =
 *   presentMinutes - breakMinutes (CONTRACT 15; leave hours are neither, CONTRACT 32 H20:
 *   rules.dayTime with today's day); officeAnywhere is the officeCheckinAnywhere
 *   setting, wfh is getWfhForDay() for today and wfhNeedsApproval = wfh.required (CONTRACT 17);
 *   day, upcoming and missing come from myToday.js (CONTRACT 25: the person's own leave type and
 *   pay, never HR's note)
 */
export async function getMyToday({ user, ip }) {
  const current = await settings.getAll();
  const workDate = todayFor(current);
  const [row, onOfficeNetwork, breaks, wfh, extras] = await Promise.all([
    getForUserOnDate(user.id, workDate),
    settings.isOfficeIp(ip),
    repo.listBreaksByUserDate(user.id, workDate),
    getWfhForDay(user.id, workDate, { user, current }),
    myTodayExtras({ user, workDate }),
  ]);
  const time = dayTime({ row, breaks, day: extras.day, at: now(), tz: current.timezone });
  return {
    workDate,
    row,
    onOfficeNetwork,
    allowUnverifiedOffice: current.allowUnverifiedOffice,
    presentMinutes: time.presentMinutes,
    breaks,
    openBreak: breaks.find((item) => !item.endedAt) ?? null,
    breakMinutes: time.breakMinutes,
    workedMinutes: time.workedMinutes,
    officeAnywhere: current.officeCheckinAnywhere,
    wfh,
    wfhNeedsApproval: wfh.required,
    ...extras,
  };
}

/**
 * Where a check-in is saved, from the network, the settings and what the person picked (guide
 * 7.2.2-3, CONTRACT 17). With office_checkin_anywhere, Office is the default and is verified from
 * any network (verification is switched off); otherwise WFH is the default off the network.
 */
function decideLocation({ onOfficeNetwork, location, unverifiedOffice, current }) {
  if (onOfficeNetwork) return { location: 'office', officeVerified: true };
  const picked = location ?? (current.officeCheckinAnywhere ? 'office' : 'wfh');
  if (picked !== 'office') return { location: 'wfh', officeVerified: true };
  if (current.officeCheckinAnywhere) return { location: 'office', officeVerified: true };
  if (!unverifiedOffice) throw new AppError('OFFICE_NETWORK_REQUIRED');
  if (!current.allowUnverifiedOffice) throw new AppError('UNVERIFIED_OFFICE_DISABLED');
  return { location: 'office', officeVerified: false };
}

/**
 * Checks the person in for today at the server's time.
 * On the office network the only option is Office (verified). With office_checkin_anywhere,
 * Office (the default) is saved verified from any network. Otherwise the default off the network
 * is WFH, and Office needs unverifiedOffice = true and the allow_unverified_office setting, is
 * saved with office_verified = 0 and notifies HR (an Admin's: the other Admins, recipients.js).
 * With wfh_requires_approval, WFH needs an approved request covering today unless the person has
 * attendance.correct (wfh.js). Late minutes and the working-day flag follow the person's day
 * (CONTRACT 25: their shift start or late_after; none on a holiday or full-day leave, the split
 * plus the grace on first-half leave).
 * @param {{ user: { id: number, name: string, role: string, status?: string,
 *   shiftStart?: string | null }, ip?: string | null, location?: 'office' | 'wfh',
 *   unverifiedOffice?: boolean, note?: string | null }} input
 * @returns {Promise<AttendanceRow>}
 * @throws ALREADY_CHECKED_IN, OFFICE_NETWORK_REQUIRED, UNVERIFIED_OFFICE_DISABLED,
 *   WFH_NOT_APPROVED
 */
export async function checkIn({ user, ip, location, unverifiedOffice = false, note = null }) {
  const current = await settings.getAll();
  const workDate = todayFor(current);
  if (await repo.findByUserAndDate(user.id, workDate)) throw new AppError('ALREADY_CHECKED_IN');
  const placed = decideLocation({
    onOfficeNetwork: await settings.isOfficeIp(ip),
    location,
    unverifiedOffice,
    current,
  });
  if (placed.location === 'wfh') await assertWfhAllowed({ user, workDate, current });
  const day = await getDay({ person: user, date: workDate });
  const at = nowDate();
  const cleanNote = note ? String(note).trim().slice(0, 255) || null : null;
  const row = {
    userId: user.id,
    workDate,
    checkInAt: at,
    location: placed.location,
    officeVerified: placed.officeVerified,
    checkInIp: ip ? String(ip).slice(0, 45) : null,
    note: cleanNote,
    lateMinutes: computeLateMinutes({
      checkInAt: at,
      workDate,
      shiftStart: user.shiftStart,
      settings: current,
      day,
    }),
    isWorkingDay: workingDayFlag(workDate, current, day),
    checkoutStatus: 'open',
    source: 'self',
    createdAt: at,
    updatedAt: at,
  };
  let id;
  try {
    id = await db.transaction(async (trx) => {
      const newId = await repo.insertRow(row, trx);
      if (!placed.officeVerified) await reportUnverifiedOffice({ user, id: newId, row, ip }, trx);
      return newId;
    });
  } catch (error) {
    // Two taps at once: the unique key (user_id, work_date) stops the second one.
    if (error?.errno === 1062) throw new AppError('ALREADY_CHECKED_IN');
    throw error;
  }
  const saved = await repo.findById(id);
  await emit('attendance.checked_in', { row: saved, userId: user.id });
  return saved;
}

async function reportUnverifiedOffice({ user, id, row, ip }, trx) {
  const hr = await recipientsAbout(user);
  await notifications.notify(
    {
      userIds: hr.map((person) => person.id),
      type: 'attendance.unverified_office',
      title: `${user.name} checked in at the office, unverified`,
      body: row.note,
      link: '/attendance?filter=unverified',
    },
    trx,
  );
  await audit.log(
    {
      actorId: user.id,
      action: 'attendance.unverified_office',
      entityType: 'attendance',
      entityId: id,
      after: { location: 'office', officeVerified: false, workDate: row.workDate },
      reason: row.note,
      ip,
    },
    trx,
  );
}

/**
 * Worker job (00:05): marks every check-in still open from an earlier day as missing (audited)
 * and tells HR (about an Admin: the other Admins, recipients.js) and the person. Only people the Attendance screen shows (active, tracking
 * attendance) are announced: a leaver deactivated after checking in, or someone who doesn't
 * track attendance, has nowhere to fix it, so their row is marked quietly. Rows already closed
 * ('checked_out', 'auto', 'corrected') are never touched. Does nothing when
 * auto_mark_missing_checkout is off.
 * @returns {Promise<{ marked: number }>}
 */
export async function markMissingCheckouts() {
  const current = await settings.getAll();
  if (!current.autoMarkMissingCheckout) return { marked: 0 };
  const today = todayFor(current);
  const marked = await db.transaction(async (trx) => {
    const rows = await repo.listOpenBefore(today, trx);
    if (rows.length === 0) return [];
    const count = await repo.markMissing(
      rows.map((row) => row.id),
      nowDate(),
      trx,
    );
    if (count !== rows.length)
      logger.warn({ count, rows: rows.length }, 'missing check-outs raced');
    const [people, pools] = await Promise.all([
      users.findByIds(rows.map((row) => row.userId)),
      loadRecipientPools(),
    ]);
    const byId = new Map(people.map((person) => [person.id, person]));
    for (const row of rows) {
      const person = byId.get(row.userId);
      const shown = person?.status === 'active' && person.tracksAttendance;
      const hr = shown ? pickRecipients(pools, person) : [];
      await notifyMissing({ row, person: shown ? person : null, hr }, trx);
    }
    return rows;
  });
  if (marked.length > 0) logger.info({ marked: marked.length }, 'missing check-outs marked');
  return { marked: marked.length };
}

/** Audits one marked row; tells HR and the person when `person` is given. */
async function notifyMissing({ row, person, hr }, trx) {
  if (person) {
    const day = formatDayShort(row.workDate);
    await notifications.notify(
      {
        userIds: hr.map((recipient) => recipient.id),
        type: 'attendance.missing_checkout',
        title: `${person.name} didn't check out on ${day}`,
        body: 'Marked as a missing check-out at midnight.',
        link: '/attendance',
      },
      trx,
    );
    await notifications.notify(
      {
        userIds: [row.userId],
        type: 'attendance.missing_checkout',
        title: `You didn't check out on ${day}`,
        body: 'Add the time you left on Today.',
        link: '/today?checkout=missing', // opens the missing check-out pop-up (CONTRACT 25)
      },
      trx,
    );
  }
  await audit.log(
    {
      actorId: null,
      action: 'attendance.mark_missing',
      entityType: 'attendance',
      entityId: row.id,
      before: { checkoutStatus: 'open' },
      after: { checkoutStatus: 'missing' },
    },
    trx,
  );
}

/**
 * How many correction requests wait for HR (the Attendance nav badge). Requests from Admins
 * count only for an Admin viewer.
 * @param {{ viewer?: { role: string } }} [options] the signed-in person; none = all requests
 * @returns {Promise<number>}
 */
export function countPendingCorrections({ viewer } = {}) {
  return repo.countCorrections({ status: 'pending', hideAdmins: hidesAdmins(viewer) });
}
