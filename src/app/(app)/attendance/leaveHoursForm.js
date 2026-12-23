// Leave by hours in the leave dialogs (CONTRACT 32, Modules, Client): the pure model Mark leave,
// Edit leave, Approve leave and Ask for leave share. The form after a part, From or To change
// (H2, F1), the From and To row (H42: shown for Hours, disabled until the person's shift is known,
// the dialog's own check with its first error per field), the preview query's times and the
// preview's hours lines. The shift is the preview answer's `shift: { start, end, own }`.
// Client-safe: LJ's leaveHours.js and @/lib/time only.
import { clockToMinutes, formatDuration, normalizeClock } from '@/lib/time';
import {
  checkHours,
  clockText,
  fromSteps,
  hoursHelp,
  hoursText,
  movedTo,
  toSteps,
  whoseHours,
} from '@/modules/attendance/leaveHours';

/** The length To starts at when Hours is picked (F1 step 2): two hours, or to the shift end. */
const FIRST_LENGTH_MINUTES = 120;
const TIME_FIELDS = ['fromTime', 'toTime'];

/** The muted note of hours in the middle of the shift (H43), also Today's third notice line. */
export const MIDDLE_NOTE = "Stay checked in through it, and stop your timer while you're away.";

/** What a fold (H7) is saved as: its main line and its note (Words, Preview box). */
const FOLDS = {
  first_half: ['Half a working day.', "That's the first half, so it's saved as First half."],
  second_half: ['Half a working day.', "That's the second half, so it's saved as Second half."],
  full: ['1 working day.', "That's the whole day, so it's saved as Full day."],
};

/** LJ's shift shape ({ shiftStart, shiftEnd }) from the preview's { start, end }. */
const stepsShift = (shift) => ({ shiftStart: shift.start, shiftEnd: shift.end });

/** The times Hours starts with: the shift start, and two hours later or the shift end. */
function firstTimes(shift) {
  const fromTime = normalizeClock(shift.start);
  const limit = clockToMinutes(fromTime) + FIRST_LENGTH_MINUTES;
  const steps = toSteps(stepsShift(shift), fromTime);
  const toTime = steps.filter((clock) => clockToMinutes(clock) <= limit).at(-1) ?? steps[0];
  return { fromTime, toTime: toTime ?? normalizeClock(shift.end) };
}

/**
 * The form after a part, From or To change (H2, F1 steps 2, 3 and 7). Picking Hours sets From to
 * the shift start and To to two hours later, or the shift end when sooner (kept times stay); a new
 * From moves To (`movedTo`); a new To never moves From. `keepPart` (`leaveForm.js`) sets Hours
 * back to Full day when the days differ, as the halves, and keeps the times.
 * @param {object} form the dialog form, which gains fromTime and toTime ('HH:mm' or '')
 * @param {{ field: 'part' | 'fromTime' | 'toTime', value: string }} change
 * @param {{ start: string, end: string } | null} shift the preview's `shift`
 * @returns {object} the next form
 */
export function withHoursChange(form, { field, value }, shift) {
  if (field === 'part') {
    const next = { ...form, part: value };
    if (value !== 'hours' || !shift || (form.fromTime && form.toTime)) return next;
    return { ...next, ...firstTimes(shift) };
  }
  if (field === 'fromTime') {
    const toTime = shift && value ? movedTo(stepsShift(shift), form, value) : form.toTime;
    return { ...form, fromTime: value, toTime };
  }
  return { ...form, toTime: value };
}

/** A select's options: the steps, the current value among them (F2), "9:30 AM" labels. */
function optionsOf(steps, value) {
  const list = value && !steps.includes(value) ? [...steps, value] : steps;
  const sorted = [...list].sort((a, b) => clockToMinutes(a) - clockToMinutes(b));
  const blank = value ? [] : [{ value: '', label: '' }];
  return [...blank, ...sorted.map((clock) => ({ value: clock, label: clockText(clock) }))];
}

/** checkHours' first failure as { [field]: message } when it names From or To, else {}. */
function checkErrors({ form, shift, split, whose }) {
  const check = checkHours({
    fromDate: form.fromDate,
    toDate: form.toDate,
    fromTime: form.fromTime,
    toTime: form.toTime,
    shiftStart: shift.start,
    shiftEnd: shift.end,
    split,
    whose,
  });
  return !check.ok && TIME_FIELDS.includes(check.field) ? { [check.field]: check.message } : {};
}

/** The server's VALIDATION_FAILED on From or To (the preview's or the save's), by field. */
function serverErrors(invalid) {
  return Object.fromEntries(
    TIME_FIELDS.filter((field) => invalid?.[field]).map((field) => [field, invalid[field]]),
  );
}

/**
 * The From and To row (H2, H42): shown while Hours is picked; disabled until the shift is known;
 * the options (`fromSteps`, `toSteps`, labels as `clockText`, the current value kept in its list);
 * the help (`hoursHelp`, hidden while an error shows); and `checkHours`' first error per field,
 * else the server's (`invalid`). `ok` is the dialog's own check only, so a server answer can't
 * hold the times back from the query that would clear it.
 * @param {{ form: object, shift: { start: string, end: string, own: boolean } | null,
 *   split: string | null, self: boolean, name?: string,
 *   invalid?: Record<string, string> | null }} input self = Ask for leave; name = the person
 * @returns {{ show: boolean, disabled: boolean, fromOptions: Array<{ value: string,
 *   label: string }>, toOptions: Array<{ value: string, label: string }>, help: string | null,
 *   errors: { fromTime?: string, toTime?: string }, ok: boolean }} ok = no time error
 */
export function hoursFieldsOf({ form, shift, split = null, self = false, name, invalid = null }) {
  const show = form.part === 'hours';
  const steps = shift ? stepsShift(shift) : null;
  const whose = shift ? whoseHours({ ownShift: Boolean(shift.own), self, name }) : null;
  const own = show && shift ? checkErrors({ form, shift, split, whose }) : {};
  const ok = Object.keys(own).length === 0;
  const errors = !show ? {} : ok ? serverErrors(invalid) : own;
  const quiet = Object.keys(errors).length === 0;
  return {
    show,
    disabled: !shift,
    fromOptions: optionsOf(steps ? fromSteps(steps) : [], form.fromTime),
    toOptions: optionsOf(steps ? toSteps(steps, form.fromTime || null) : [], form.toTime),
    help: show && shift && quiet ? hoursHelp({ ...steps, whose }) : null,
    errors,
    ok,
  };
}

/**
 * The preview query's hours fields (H42): `fromTime` and `toTime` only when the part is Hours, the
 * shift is known and `ok`; else none, so the query asks `part=hours` alone.
 * @param {object} form @param {{ ok: boolean, shiftKnown: boolean }} state
 * @returns {Record<string, string>} added to the URLSearchParams of `previewQuery`/`askPreviewQuery`
 */
export function hoursQuery(form, { ok, shiftKnown } = {}) {
  if (form.part !== 'hours' || !shiftKnown || !ok || !form.fromTime || !form.toTime) return {};
  return { fromTime: form.fromTime, toTime: form.toTime };
}

/** The note under the hours main line: the moved late mark, the day end, or the middle's. */
function noteOf(hours, shift) {
  if (hours.lateMark) return `Late after ${clockText(hours.lateMark)} that day.`;
  if (hours.dayEnd) return `The day ends at ${clockText(hours.dayEnd)}.`;
  const same = (a, b) => Boolean(a && b) && normalizeClock(a) === normalizeClock(b);
  const edge = shift && (same(hours.fromTime, shift.start) || same(hours.toTime, shift.end));
  return edge ? null : MIDDLE_NOTE;
}

/**
 * The preview's hours lines (Words, Preview box), for a preview answer with `hours`: the main line,
 * then the late, day-end or middle note, or a fold's main line and note; [] while a time error
 * shows. `previewLines` (`leaveForm.js`) and `selfPreviewLines` (`leaveAskForm.js`) put them
 * where the main line goes now.
 * @param {{ preview: object, ok: boolean }} input
 * @returns {Array<{ text: string, tone: 'main' | 'note' }>}
 */
export function hoursPreviewLines({ preview, ok = true }) {
  const hours = preview?.hours;
  if (!ok || !hours) return [];
  const fold = FOLDS[hours.folded];
  if (fold)
    return [
      { text: fold[0], tone: 'main' },
      { text: fold[1], tone: 'note' },
    ];
  const main = `${formatDuration(hours.minutes)} of leave: ${hoursText(hours)}.`;
  const note = noteOf(hours, preview.shift);
  return [{ text: main, tone: 'main' }, ...(note ? [{ text: note, tone: 'note' }] : [])];
}

/**
 * The form's times from a leave entry or request (`initialLeaveForm`): 'HH:mm', or '' for other
 * parts.
 * @param {{ fromTime?: string | null, toTime?: string | null } | null} source
 */
export function timesOf(source) {
  return { fromTime: source?.fromTime ?? '', toTime: source?.toTime ?? '' };
}

/**
 * A body's times (`leaveBody`, `askBody`): both for Hours only (H8), else none.
 * @param {object} form @returns {{ fromTime?: string, toTime?: string }}
 */
export function hoursBody(form) {
  return form.part === 'hours' ? { fromTime: form.fromTime, toTime: form.toTime } : {};
}

/**
 * The days of a leave with its times for hours: "Wed, 23 Dec, 9:30 AM to 11:30 AM" from a range
 * the server wrote ("Wed, 23 Dec"); halves and full days as given.
 * @param {string} days @param {{ part: string, fromTime?: string | null,
 *   toTime?: string | null }} leave
 */
export function withHoursText(days, leave) {
  return leave?.part === 'hours' && leave.fromTime && leave.toTime
    ? `${days}, ${hoursText(leave)}`
    : days;
}
