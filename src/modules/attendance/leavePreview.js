// The Mark leave dialog's live line (CONTRACT 25, item 9, GET /api/leave/preview): how many
// working days the dates hold for the person, which days aren't counted and why, the days they
// already checked in, and leave that overlaps. It never writes. The person is checked first, in
// the write's order, with NOT_FOUND for someone the actor may not see, so HR can't read an Admin's
// check-in days, shift or leave through it. The reading itself (previewDays) also gives the
// person's own Ask for leave preview (CONTRACT 30, L10, leaveAskReads.js previewMyLeave). Leave by
// hours (CONTRACT 32, API, H42): every answer carries the person's `shift`, and `hours` once both
// times are given and pass the checks (H1 to H7); hours without both times answer `hours: null`
// and no error, so a dialog can ask before it knows the shift. It answers before 023 too.
import { eachDay } from '@/lib/time';
import { settings } from '@/modules/settings';
import { personDay } from './calendar';
import { dayPersonOf, loadCalendar } from './calendarReads';
import * as writeRepo from './calendarWriteRepo';
import { checkLeaveHours, hoursAnswer, shiftAnswer, shiftFor } from './leaveHoursWrite';
import { HIDDEN_FROM_PREVIEW, checkLeaveDays, checkLeavePerson } from './leaveRules';
import { guard018Write, updateNeededError } from './migration018';

/** A day's leave counted in working days (CONTRACT 30): 1 a day, halves 0.5, unfolded hours 1. */
const PER_DAY = { full: 1, first_half: 0.5, second_half: 0.5, hours: 1 };

/** The working days of a range for the person, and the days not counted and why. */
function countDays(calendar, person, range) {
  const offDays = [];
  let working = 0;
  for (const date of eachDay(range.from, range.to)) {
    const day = calendar.dayFor(person, date);
    if (day.isWorkingDay && day.employed) {
      working += 1;
    } else if (day.holiday && day.weekday) {
      offDays.push({ date, why: 'holiday', name: day.holiday.name });
    } else {
      offDays.push({ date, why: 'not_working' });
    }
  }
  return { working, offDays };
}

/**
 * The days of a leave for one person, read without writing or locking (L8): the working days
 * (halves for a half day), the person's half-day split, the days not counted and why, the days
 * they checked in, and their first leave entry sharing a day; the person's shift and the hours
 * (CONTRACT 32: checked first, so a failing time answers before any read). Mark leave's preview
 * and the person's own (previewMyLeave, CONTRACT 30) share it; the caller has checked the days
 * and the person.
 * @param {{ person: object, fromDate: string, toDate: string,
 *   part: 'full' | 'first_half' | 'second_half' | 'hours', fromTime?: string | null,
 *   toTime?: string | null, excludeId?: number | null, self?: boolean }} input self = the
 *   person's own preview ("your shift")
 * @returns {Promise<{ workingDays: number, split: string, offDays: Array<{ date: string,
 *   why: 'holiday' | 'not_working', name?: string }>, checkIns: string[],
 *   overlap: { fromDate: string, toDate: string, firstDay: string } | null,
 *   shift: { start: string, end: string, own: boolean }, hours: object | null }>} hours as the
 *   API says (leaveHoursWrite.js hoursAnswer)
 * @throws VALIDATION_FAILED (part, fromTime, toTime), UPDATE_NEEDED (before 018)
 */
export async function previewDays(input) {
  const { person, fromDate, toDate, part, fromTime, toTime, excludeId, self = false } = input;
  const current = await settings.getAll();
  const shift = shiftFor({ person, settings: current, self });
  const asked = { fromDate, toDate, part, fromTime, toTime };
  const checked = part === 'hours' && fromTime && toTime ? checkLeaveHours(asked, shift) : null;
  const range = { from: fromDate, to: toDate };
  const [calendar, clash, rows] = await guard018Write('calendar', () =>
    Promise.all([
      loadCalendar({ ...range, userIds: [person.id], withWfh: false }),
      writeRepo.findOverlappingLeave({ userId: person.id, fromDate, toDate, excludeId }),
      writeRepo.listCheckInDays({ userIds: [person.id], ...range }),
    ]),
  );
  if (!calendar.available) throw updateNeededError();
  const { working, offDays } = countDays(calendar, person, range);
  // The first day with the checked hours as its leave: the moved late mark and day end (H17, H19).
  const hoursDay =
    checked &&
    personDay({
      date: fromDate,
      person: dayPersonOf(person, current.timezone),
      settings: current,
      holiday: calendar.holidayOn(fromDate),
      leave: { id: 0, ...checked },
    });
  return {
    workingDays: working * (PER_DAY[checked?.part ?? part] ?? 1),
    split: calendar.dayFor(person, fromDate).split,
    offDays,
    checkIns: rows.map((row) => row.workDate).sort(),
    overlap: clash
      ? {
          fromDate: clash.fromDate,
          toDate: clash.toDate,
          firstDay: clash.fromDate > fromDate ? clash.fromDate : fromDate,
        }
      : null,
    shift: shiftAnswer(shift),
    hours: hoursAnswer({ asked, checked, day: hoursDay, shift }),
  };
}

/**
 * @param {{ actor: { id: number, role: string }, userId: number, fromDate: string,
 *   toDate?: string | null, part?: 'full' | 'first_half' | 'second_half' | 'hours',
 *   fromTime?: string | null, toTime?: string | null, excludeId?: number | null }} input
 *   excludeId = the entry being edited (only ever one of this person's: the overlap read is the
 *   person's own entries)
 * @returns {Promise<{ workingDays: number, split: string, offDays: Array<{ date: string,
 *   why: 'holiday' | 'not_working', name?: string }>, checkIns: string[],
 *   overlap: { fromDate: string, toDate: string, firstDay: string } | null,
 *   shift: { start: string, end: string, own: boolean }, hours: object | null }>} workingDays in
 *   halves for a half day (1 a day for unfolded hours); split = the person's half-day split
 *   'HH:mm'; firstDay = the first day both share; shift and hours as previewDays
 * @throws VALIDATION_FAILED (the days, the times), NOT_FOUND (missing, inactive, or not shown to
 *   the actor), FORBIDDEN (their own), CONFLICT (not tracked), UPDATE_NEEDED (before 018)
 */
export async function previewLeave({ actor, userId, part = 'full', excludeId, ...asked }) {
  const days = checkLeaveDays({ ...asked, part });
  const person = await checkLeavePerson({ actor, userId, hidden: HIDDEN_FROM_PREVIEW });
  return previewDays({ person, ...days, excludeId });
}
