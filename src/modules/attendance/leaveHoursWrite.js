// Leave by hours on the server (CONTRACT 32, H1 to H9): the shift hours are checked against, the
// check after the days check (checkLeaveDays, or checkAskDays for Ask), the part and times a write
// stores, a change merged with the stored entry (PATCH, H6), and the preview's `shift` and `hours`
// (API). Pure (no database): leave.js, leaveAsks.js, leaveAskDecisions.js, leavePreview.js and
// leaveAskReads.js share it, so every caller checks and stores hours the same way.
import { validationError } from '@/lib/errors';
import { normalizeClock } from '@/lib/time';
import { halfDayAt, shiftOf } from './calendar';
import { checkHours, leaveWindow, storedPart, whoseHours } from './leaveHours';

/**
 * The shift leave hours are checked against (H3): the person's own (`shiftOf`), else office
 * hours; the split (`halfDayAt`); `whose` from `whoseHours` (`self` for Ask). Shifts aren't dated,
 * so a write uses the shift as it is now (H11 clips later reads).
 * @param {{ person: { name: string, shiftStart?: string | null, shiftEnd?: string | null },
 *   settings: object, self: boolean }} input
 * @returns {{ shiftStart: string, shiftEnd: string, split: string, own: boolean,
 *   whose: string }} own = the person has their own shift (`Boolean(person.shiftStart)`)
 */
export function shiftFor({ person, settings, self }) {
  const { start, end } = shiftOf(person, settings);
  const own = Boolean(person?.shiftStart);
  return {
    shiftStart: start,
    shiftEnd: end,
    split: halfDayAt({ person, settings }),
    own,
    whose: whoseHours({ ownShift: own, self: Boolean(self), name: person?.name }),
  };
}

/**
 * H1 to H7 after the days check (`checkLeaveDays`, or `checkAskDays` for Ask; both pass the times
 * on). For hours it runs `checkHours({ ...days, ...shift })` and throws `fieldError(field,
 * message)` on its failure; other parts get null times (H8).
 * @param {{ fromDate: string, toDate: string, part: string, fromTime: string | null,
 *   toTime: string | null }} days
 * @param {ReturnType<typeof shiftFor>} shift
 * @returns {{ fromDate: string, toDate: string, part: 'full' | 'first_half' | 'second_half' |
 *   'hours', fromTime: string | null, toTime: string | null, folded: boolean }}
 * @throws VALIDATION_FAILED on part, fromTime or toTime
 */
export function checkLeaveHours(days, shift) {
  const { fromDate, toDate, part } = days;
  if (part !== 'hours')
    return { fromDate, toDate, part, fromTime: null, toTime: null, folded: false };
  const { shiftStart, shiftEnd, split, whose } = shift;
  const result = checkHours({ ...days, shiftStart, shiftEnd, split, whose });
  if (!result.ok) throw validationError({ [result.field]: result.message }, result.message);
  const { fromTime, toTime, folded } = result;
  return { fromDate, toDate, part: result.part, fromTime, toTime, folded };
}

/**
 * The part and both times to write (H9): `storedPart({ ...leave, split: shift.split })`.
 * @param {{ part: string, fromTime: string | null, toTime: string | null }} leave checked
 * @param {{ split: string }} shift
 * @returns {{ part: 'full' | 'first_half' | 'second_half', fromTime: string | null,
 *   toTime: string | null }}
 */
export function storedRow(leave, shift) {
  const { part, fromTime = null, toTime = null } = leave;
  return storedPart({ part, fromTime, toTime, split: shift.split });
}

/**
 * The columns a leave entry write stores (H9): its days, the carrier part and both times
 * (`storedRow`), and its pay, type and note.
 * @param {{ fromDate: string, toDate: string, part: string, fromTime: string | null,
 *   toTime: string | null, paid: boolean, leaveType: string, note: string | null }} leave checked
 * @param {{ split: string }} shift
 * @returns {object} for calendarWriteRepo insertLeave and updateLeave
 */
export function storedLeave(leave, shift) {
  const { fromDate, toDate, paid, leaveType, note } = leave;
  return { fromDate, toDate, ...storedRow(leave, shift), paid, leaveType, note };
}

/**
 * The days of a leave after a change (PATCH /api/leave/:id, H6): the body over the stored entry.
 * A time left out keeps the entry's; null clears it (so hours without it fail H6 next).
 * @param {{ fromDate: string, toDate: string, part: string, fromTime?: string | null,
 *   toTime?: string | null }} entry as the repositories read it (part 'hours' with its times)
 * @param {{ fromDate?: string, toDate?: string, part?: string, fromTime?: string | null,
 *   toTime?: string | null }} changes
 * @returns {{ fromDate: string, toDate: string, part: string, fromTime: string | null,
 *   toTime: string | null }} for checkLeaveDays, then checkLeaveHours
 */
export function mergedDays(entry, changes) {
  const pick = (key) => (changes[key] === undefined ? (entry[key] ?? null) : changes[key]);
  return {
    fromDate: changes.fromDate ?? entry.fromDate,
    toDate: changes.toDate ?? entry.toDate,
    part: changes.part ?? entry.part,
    fromTime: pick('fromTime'),
    toTime: pick('toTime'),
  };
}

/** True when two leaves have the same days, part and times (H29, leave.js's sameDays). */
export function sameLeaveDays(a, b) {
  const time = (value) => (value ? String(value).slice(0, 5) : null);
  return (
    a.fromDate === b.fromDate &&
    a.toDate === b.toDate &&
    a.part === b.part &&
    time(a.fromTime) === time(b.fromTime) &&
    time(a.toTime) === time(b.toTime)
  );
}

/** The preview's `shift` for its person (H42): { start, end, own }. */
export function shiftAnswer(shift) {
  return { start: shift.shiftStart, end: shift.shiftEnd, own: shift.own };
}

/**
 * The preview's `hours` (API): null unless hours with both times passed `checkLeaveHours`. A fold
 * keeps the asked times and minutes, names its part and has no late mark or day end; else the
 * minutes (clipped to the shift, H11), the moved late mark when the hours start the shift (H17)
 * and the day end when they end it (H19), from the first day's PersonDay with them as its leave.
 * @param {{ asked: { part: string, fromTime?: string | null, toTime?: string | null },
 *   checked: ReturnType<typeof checkLeaveHours> | null, day: PersonDay | null,
 *   shift: ReturnType<typeof shiftFor> }} input
 * @returns {{ fromTime: string, toTime: string, minutes: number,
 *   folded: null | 'first_half' | 'second_half' | 'full', lateMark: string | null,
 *   dayEnd: string | null } | null}
 */
export function hoursAnswer({ asked, checked, day, shift }) {
  if (!checked || asked.part !== 'hours') return null;
  const times = checked.folded
    ? { fromTime: normalizeClock(asked.fromTime), toTime: normalizeClock(asked.toTime) }
    : { fromTime: checked.fromTime, toTime: checked.toTime };
  const { shiftStart, shiftEnd, split } = shift;
  const window = leaveWindow({ leave: { part: 'hours', ...times }, shiftStart, shiftEnd, split });
  const minutes = window ? window.minutes : 0;
  if (checked.folded)
    return { ...times, minutes, folded: checked.part, lateMark: null, dayEnd: null };
  const working = Boolean(day?.isWorkingDay && day.employed);
  const lateMark = working && times.fromTime === shiftStart ? day.lateMark : null;
  const dayEnd = working && times.toTime === shiftEnd ? day.dayEnd : null;
  return { ...times, minutes, folded: null, lateMark, dayEnd };
}
