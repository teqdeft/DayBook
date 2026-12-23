// Leave days (CONTRACT 25, item 9): HR or an Admin marks a range of dates as leave for one person
// (full day, or the first or second half of one day; paid or unpaid; casual, sick or other; an
// optional note only HR and Admins see). Only the working days inside it are leave days. Each
// write checks the input and the person first (leaveRules.js), then runs in one REPEATABLE READ
// transaction: the overlap read locks the gap a double tap would use (the WFH pattern, a deadlock
// retried up to 3 times), the day rules fix the late marks of the days it changes, it is audited
// and the person is told (never the note). After the commit the days are re-checked once and the
// Needs a look cache is cleared. No balances. People ask for leave themselves since 1.15 (CONTRACT
// 30, item 1, leaveAsk*.js): an approval inserts its entry through insertLeaveIn here, and Mark
// leave answers the waiting requests it wholly covers (closeCoveredWaiting). Hours (CONTRACT 32):
// checked against the shift and stored with the carrier half (leaveHoursWrite.js, H1 to H9).
import { AppError, validationError } from '@/lib/errors';
import { addDays, nowDate } from '@/lib/time';
import { audit } from '@/modules/audit';
import { notifications } from '@/modules/notifications';
import { settings } from '@/modules/settings';
import { afterCalendarWrite, distinctScopes, withDayRules } from './calendarEffects';
import { loadCalendar } from './calendarReads';
import * as writeRepo from './calendarWriteRepo';
import { closeCoveredWaiting } from './leaveAskClose';
import * as hours from './leaveHoursWrite';
import { getLeaveEntry } from './leaveList';
import {
  HIDDEN_ENTRY,
  checkLeaveDays,
  checkLeaveDetails,
  checkLeavePerson,
  checkLeaveReason,
  leaveDaysText,
  leaveKindText,
  leaveSnapshot,
} from './leaveRules';
import { guard018Write, updateNeededError } from './migration018';
import { previewLeave } from './leavePreview';
import * as repo from './repo';
import { nowToSecond, todayFor } from './rules';
import { formatDayRange } from './wording';

export { previewLeave };

const REPEATABLE = { isolationLevel: 'repeatable read' };
const PLAIN = { plain: true }; // audit reasons: a plain space before AM and PM (H41)

function goneError() {
  return new AppError('NOT_FOUND', { message: 'That leave no longer exists.' });
}

/** VALIDATION_FAILED when the days hold no working day for the person; UPDATE_NEEDED before 018. */
export async function checkWorkingDays(person, { fromDate, toDate }) {
  const range = { from: fromDate, to: toDate, userIds: [person.id], withWfh: false };
  const calendar = await loadCalendar(range);
  if (!calendar.available) throw updateNeededError();
  const working = (date) => {
    const day = calendar.dayFor(person, date);
    return day.isWorkingDay && day.employed;
  };
  let date = fromDate;
  while (date <= toDate) {
    if (working(date)) return;
    date = addDays(date, 1);
  }
  const message = 'No working days in these dates.';
  throw validationError({ fromDate: message }, message);
}

/** CONFLICT "Priya Sharma already has leave on Mon, 23 Nov." (the first overlapping day). */
export async function checkNoOverlap({ person, fromDate, toDate, excludeId, today }, trx) {
  const clash = await writeRepo.findOverlappingLeave(
    { userId: person.id, fromDate, toDate, excludeId },
    trx,
    { forUpdate: true },
  );
  if (!clash) return;
  const first = clash.fromDate > fromDate ? clash.fromDate : fromDate;
  const message = `${person.name} already has leave on ${formatDayRange(first, first, today)}.`;
  throw new AppError('CONFLICT', { message, fields: { fromDate: message } });
}

/** The bell to the person (leave.marked, leave.changed, leave.removed): never the note. */
async function tellPerson({ person, type, title, entry, body, today }, trx) {
  const link = entry.toDate >= today ? '/today' : `/log?month=${entry.fromDate.slice(0, 7)}`;
  await notifications.notify({ userIds: [person.id], type, title, body, link }, trx);
}

/**
 * The insert of one leave inside the caller's transaction (L8; Mark leave and the approval of a
 * leave request): the overlap check (locking), the insert with the day rules, audit leave.create
 * and, with `tell`, the leave.marked bell (an approval tells the person its own way instead).
 * @param {import('knex').Knex.Transaction} trx a REPEATABLE READ transaction
 * @param {{ actor: { id: number, name: string }, person: object, days: object,
 *   extra: { paid: boolean, leaveType: string, note: string | null }, scopes: object[],
 *   ip?: string | null, tell?: boolean, today: string, shift: object }} input days as
 *   checkLeaveHours gives them; shift = shiftFor's (H9); today = the company's date
 * @returns {Promise<number>} the new entry's id
 * @throws CONFLICT (overlaps their leave), UPDATE_NEEDED (hours before migration 023)
 */
export async function insertLeaveIn(trx, input) {
  const { actor, person, days, extra, scopes, ip, tell = true, today, shift } = input;
  await checkNoOverlap({ person, ...days, today }, trx);
  const record = { userId: person.id, ...days, ...extra };
  const at = nowDate();
  const row = { userId: person.id, ...hours.storedLeave(record, shift), createdBy: actor.id };
  const { result } = await withDayRules(scopes, trx, (tx) =>
    writeRepo.insertLeave({ ...row, updatedBy: actor.id, createdAt: at, updatedAt: at }, tx),
  );
  await audit.log(
    {
      actorId: actor.id,
      action: 'leave.create',
      entityType: 'leave',
      entityId: result,
      after: leaveSnapshot(record),
      ip,
    },
    trx,
  );
  if (tell) {
    const title = `${actor.name} marked leave for you: ${leaveDaysText(days, today)}`;
    const body = leaveKindText(extra);
    await tellPerson({ person, type: 'leave.marked', title, entry: record, body, today }, trx);
  }
  return result;
}

/**
 * HR or an Admin marks leave for a person (POST /api/leave). Waiting requests of the person that
 * the new leave wholly covers are answered by it (closeCoveredWaiting, L8, H14).
 * @param {{ actor: { id: number, name: string, role: string }, userId: number, fromDate: string,
 *   toDate?: string | null, part?: 'full' | 'first_half' | 'second_half' | 'hours',
 *   fromTime?: string | null, toTime?: string | null, paid?: boolean,
 *   leaveType?: 'casual' | 'sick' | 'other', note?: string | null, ip?: string | null }} input
 * @returns {Promise<LeaveEntry>} as listLeave() items (entryAmount = the whole entry's)
 * @throws VALIDATION_FAILED (the days, the times, the note, no working days), NOT_FOUND
 *   (person), FORBIDDEN (an Admin's leave for a non-Admin, their own), CONFLICT (not tracked,
 *   overlaps their leave), UPDATE_NEEDED (before 018; hours before 023)
 */
export async function createLeave({ actor, userId, ip, ...values }) {
  const asked = checkLeaveDays(values);
  const extra = checkLeaveDetails(values);
  const person = await checkLeavePerson({ actor, userId });
  const current = await settings.getAll();
  const shift = hours.shiftFor({ person, settings: current, self: false });
  const days = hours.checkLeaveHours(asked, shift);
  await checkWorkingDays(person, days);
  const today = todayFor(current);
  const since = nowToSecond();
  const reason = `Leave marked: ${leaveDaysText(days, today, PLAIN)}`;
  const scopes = [
    { userIds: [person.id], from: days.fromDate, to: days.toDate, reason, actorId: actor.id },
  ];
  const input = { actor, person, days, extra, scopes, ip, today, shift };
  const id = await guard018Write('calendar', () =>
    repo.transaction(async (trx) => {
      const entryId = await insertLeaveIn(trx, input);
      await closeCoveredWaiting(trx, { actor, userId: person.id, ...days, shift, entryId, ip });
      return entryId;
    }, REPEATABLE),
  );
  await afterCalendarWrite({ scopes, since });
  return getLeaveEntry(id, { viewer: actor });
}

/** The entry (unlocked) and its person, once the actor may change it. */
async function entryAndPerson({ actor, id }) {
  const entry = await guard018Write('calendar', () => writeRepo.findLeave(id));
  if (!entry) throw goneError();
  const person = await checkLeavePerson({ actor, userId: entry.userId, hidden: HIDDEN_ENTRY });
  return { entry, person };
}

/** The entry after the change: the body over the stored entry, then checked (H6). */
function nextOf(entry, changes, shift) {
  const days = hours.checkLeaveHours(checkLeaveDays(hours.mergedDays(entry, changes)), shift);
  const extra = checkLeaveDetails({
    paid: changes.paid ?? entry.paid !== false,
    leaveType: changes.leaveType ?? entry.leaveType,
    note: changes.note === undefined ? entry.note : changes.note,
  });
  return { ...days, ...extra };
}

/** The day-rule scopes of a change: the old and the new days (none when only the details change). */
function changeScopes(before, next, { person, actor, today }) {
  if (hours.sameLeaveDays(before, next)) return [];
  const reason = `Leave changed: ${leaveDaysText(next, today, PLAIN)}`;
  const ranges = [before, next].map((days) => ({
    userIds: [person.id],
    from: days.fromDate,
    to: days.toDate,
    reason,
    actorId: actor.id,
  }));
  return distinctScopes(ranges);
}

/**
 * HR or an Admin changes a leave entry (PATCH /api/leave/:id), with a reason. The day rules run
 * over the old and the new days only when the days, the part or the times change; a change of
 * pay, type or note alone leaves the late minutes as stored.
 * @param {{ actor: object, id: number, fromDate?: string, toDate?: string, part?: string,
 *   fromTime?: string | null, toTime?: string | null, paid?: boolean, leaveType?: string,
 *   note?: string | null, reason: string, ip?: string | null }} input
 * @returns {Promise<LeaveEntry>}
 * @throws VALIDATION_FAILED, NOT_FOUND ("That leave no longer exists.", also an Admin's for a
 *   non-Admin), FORBIDDEN (their own), CONFLICT, UPDATE_NEEDED
 */
export async function updateLeave({ actor, id, reason, ip, ...changes }) {
  const why = checkLeaveReason(reason);
  const { entry, person } = await entryAndPerson({ actor, id });
  const current = await settings.getAll();
  const shift = hours.shiftFor({ person, settings: current, self: false });
  const planned = nextOf(entry, changes, shift);
  if (!hours.sameLeaveDays(entry, planned)) await checkWorkingDays(person, planned);
  const today = todayFor(current);
  const since = nowToSecond();
  const scopes = await guard018Write('calendar', () =>
    repo.transaction(async (trx) => {
      const locked = await writeRepo.findLeave(id, trx, { forUpdate: true });
      if (!locked) throw goneError();
      const next = nextOf(locked, changes, shift);
      const ranges = changeScopes(locked, next, { person, actor, today });
      if (ranges.length > 0) await checkNoOverlap({ person, ...next, excludeId: id, today }, trx);
      const saved = {
        ...hours.storedLeave(next, shift),
        updatedBy: actor.id,
        updatedAt: nowDate(),
      };
      await withDayRules(ranges, trx, (tx) => writeRepo.updateLeave(id, saved, tx));
      await audit.log(
        {
          actorId: actor.id,
          action: 'leave.update',
          entityType: 'leave',
          entityId: id,
          before: leaveSnapshot(locked),
          after: leaveSnapshot({ userId: locked.userId, ...next }),
          reason: why,
          ip,
        },
        trx,
      );
      const title = `${actor.name} changed your leave: ${leaveDaysText(next, today)}`;
      const body = leaveKindText(next);
      await tellPerson({ person, type: 'leave.changed', title, entry: next, body, today }, trx);
      return ranges;
    }, REPEATABLE),
  );
  await afterCalendarWrite({ scopes, since });
  return getLeaveEntry(id, { viewer: actor });
}

/**
 * HR or an Admin deletes a leave entry (DELETE /api/leave/:id), with a reason: its days count as
 * working days again. A hard delete, audited with the whole entry in `before`.
 * @param {{ actor: object, id: number, reason: string, ip?: string | null }} input
 * @returns {Promise<{ id: number }>}
 * @throws VALIDATION_FAILED (reason), NOT_FOUND, FORBIDDEN (their own), CONFLICT (not tracked),
 *   UPDATE_NEEDED
 */
export async function deleteLeave({ actor, id, reason, ip }) {
  const why = checkLeaveReason(reason);
  const { person } = await entryAndPerson({ actor, id });
  const today = todayFor(await settings.getAll());
  const since = nowToSecond();
  const scopes = await guard018Write('calendar', () =>
    repo.transaction(async (trx) => {
      const locked = await writeRepo.findLeave(id, trx, { forUpdate: true });
      if (!locked) throw goneError();
      const ranges = [
        {
          userIds: [person.id],
          from: locked.fromDate,
          to: locked.toDate,
          reason: `Leave removed: ${leaveDaysText(locked, today, PLAIN)}`,
          actorId: actor.id,
        },
      ];
      await withDayRules(ranges, trx, (tx) => writeRepo.deleteLeave(id, tx));
      await audit.log(
        {
          actorId: actor.id,
          action: 'leave.delete',
          entityType: 'leave',
          entityId: id,
          before: leaveSnapshot(locked),
          reason: why,
          ip,
        },
        trx,
      );
      const title = `${actor.name} removed your leave on ${leaveDaysText(locked, today)}`;
      const removed = { person, type: 'leave.removed', title, entry: locked, body: null, today };
      await tellPerson(removed, trx);
      return ranges;
    }),
  );
  await afterCalendarWrite({ scopes, since });
  return { id };
}
