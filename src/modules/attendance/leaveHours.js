// Leave by hours (CONTRACT 32): the steps, checks, folds and stored shape of leave for some hours
// of one working day, the words of its times, and leave amounts (whole days plus minutes). Pure
// and client-safe (it imports only @/lib/time): the dialogs, the server and the tests share it.
import { clockToMinutes, formatClock, formatDuration, normalizeClock } from '@/lib/time';

/** Steps and the smallest leave by hours, in minutes (H2, H5). */
export const STEP_MINUTES = 30;
export const MIN_HOURS_MINUTES = 30;
/** A leave amount with nothing in it (H33). Frozen: add amounts with addAmounts. */
export const NO_LEAVE = Object.freeze({ days: 0, minutes: 0 });
/** The part error for a value the API doesn't know (Words; both zod enums and checkLeaveDays). */
export const PART_MESSAGE = 'Pick full day, first half, second half or hours.';
/** H1: hours on more than one day (on `part`). */
export const HOURS_ONE_DAY = 'Hours are for one day. Pick the same first and last day.';

const NBSP = '\u00a0';
const STEP_MESSAGE = 'Pick a time on the hour or half hour.';
// 'HH:mm', or 'HH:mm:00' as MySQL returns TIME.
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/;

const pad = (value) => String(value).padStart(2, '0');
/** 'HH:mm' for minutes after midnight. */
const clockOf = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
/** A time as 'HH:mm', or null when it is missing or not a clock. */
const timeOf = (value) =>
  typeof value === 'string' && CLOCK.test(value) ? normalizeClock(value) : null;
/** "9:30 AM to 6:30 PM" of a shift, for the words that name it. */
const shiftText = (shiftStart, shiftEnd) => `${clockText(shiftStart)} to ${clockText(shiftEnd)}`;

/**
 * The part of a stored row (H10): 'hours' with its times when both times are set, the row is one
 * day and its part isn't 'full'; else the stored part with null times.
 * @param {{ part: string, fromDate: string, toDate: string, fromTime?: string | null,
 *   toTime?: string | null }} row times as MySQL returns TIME ('09:30:00') or 'HH:mm'
 * @returns {{ part: 'full' | 'first_half' | 'second_half' | 'hours', fromTime: string | null,
 *   toTime: string | null }} times 'HH:mm'
 */
export function partOfRow(row) {
  const [fromTime, toTime] = [timeOf(row.fromTime), timeOf(row.toTime)];
  const oneDay = !row.toDate || row.toDate === row.fromDate;
  const hours = Boolean(fromTime && toTime) && oneDay && row.part !== 'full';
  if (hours) return { part: 'hours', fromTime, toTime };
  return { part: row.part, fromTime: null, toTime: null };
}

/**
 * The carrier half of hours (H9): the half holding more of the minutes from `fromTime` to `toTime`
 * (left of the split is the first half); a tie is 'first_half'.
 * @param {{ fromTime: string, toTime: string, split: string }} input 'HH:mm'
 * @returns {'first_half' | 'second_half'}
 */
export function carrierPart({ fromTime, toTime, split }) {
  const [from, to, at] = [fromTime, toTime, split].map(clockToMinutes);
  const before = Math.max(0, Math.min(to, at) - from);
  const after = Math.max(0, to - Math.max(from, at));
  return after > before ? 'second_half' : 'first_half';
}

/**
 * What a write stores (H8, H9): for hours the carrier half (`carrierPart`) and both times; else
 * the part and null times.
 * @param {{ part: string, fromTime?: string | null, toTime?: string | null, split: string }} leave
 * @returns {{ part: 'full' | 'first_half' | 'second_half', fromTime: string | null,
 *   toTime: string | null }}
 * @throws TypeError for hours without both times (checkHours runs first, so a caller's bug)
 */
export function storedPart({ part, fromTime, toTime, split }) {
  if (part !== 'hours') return { part, fromTime: null, toTime: null };
  const [from, to] = [timeOf(fromTime), timeOf(toTime)];
  if (!from || !to) throw new TypeError('Leave by hours needs both times to be stored.');
  return { part: carrierPart({ fromTime: from, toTime: to, split }), fromTime: from, toTime: to };
}

/**
 * Every step of a shift (H2): each :00 and :30 inside it plus its start and end.
 * @param {{ shiftStart: string, shiftEnd: string }} shift 'HH:mm'
 * @returns {string[]} ascending 'HH:mm' ([] for a shift that doesn't end after it starts)
 */
export function timeSteps({ shiftStart, shiftEnd }) {
  const start = clockToMinutes(shiftStart);
  const end = clockToMinutes(shiftEnd);
  if (!(end > start)) return [];
  const steps = [start];
  const first = Math.floor(start / STEP_MINUTES) * STEP_MINUTES + STEP_MINUTES;
  for (let minutes = first; minutes < end; minutes += STEP_MINUTES) steps.push(minutes);
  steps.push(end);
  return steps.map(clockOf);
}

/**
 * From's options (H2): the steps up to 30 minutes before the shift end.
 * @param {{ shiftStart: string, shiftEnd: string }} shift @returns {string[]} ascending 'HH:mm'
 */
export function fromSteps(shift) {
  const last = clockToMinutes(shift.shiftEnd) - MIN_HOURS_MINUTES;
  return timeSteps(shift).filter((clock) => clockToMinutes(clock) <= last);
}

/**
 * To's options (H2): the steps after the shift start and at least 30 minutes after `fromTime`
 * (every step after the start when `fromTime` is null).
 * @param {{ shiftStart: string, shiftEnd: string }} shift
 * @param {string | null} fromTime
 * @returns {string[]} ascending 'HH:mm'
 */
export function toSteps(shift, fromTime) {
  const from = timeOf(fromTime);
  const after = from ? clockToMinutes(from) + MIN_HOURS_MINUTES : 0;
  const least = Math.max(clockToMinutes(shift.shiftStart) + 1, after);
  return timeSteps(shift).filter((clock) => clockToMinutes(clock) >= least);
}

/**
 * To after a new From (H2): the latest To step not after newFrom + the old length (at least 30
 * minutes; 30 without old times); the first To step when none is (so at least 30 minutes, at
 * most the shift end); the shift end when no To step is left (the check then says why).
 * @param {{ shiftStart: string, shiftEnd: string }} shift
 * @param {{ fromTime: string, toTime: string }} old the times before the change
 * @param {string} newFrom @returns {string} 'HH:mm'
 */
export function movedTo(shift, { fromTime, toTime }, newFrom) {
  const [from, to] = [timeOf(fromTime), timeOf(toTime)];
  const old = from && to ? clockToMinutes(to) - clockToMinutes(from) : 0;
  const limit = clockToMinutes(newFrom) + Math.max(MIN_HOURS_MINUTES, old);
  const steps = toSteps(shift, newFrom);
  const fits = steps.filter((clock) => clockToMinutes(clock) <= limit);
  return fits.at(-1) ?? steps[0] ?? normalizeClock(shift.shiftEnd);
}

/** H6 and H2: both times there, each on a step (:00, :30, or the shift's start or end). */
function shapeFailure({ fromTime, toTime, shiftStart, shiftEnd }) {
  if (!fromTime) return { field: 'fromTime', message: 'Pick when the leave starts.' };
  if (!toTime) return { field: 'toTime', message: 'Pick when the leave ends.' };
  const edges = [clockToMinutes(shiftStart), clockToMinutes(shiftEnd)];
  const onStep = (value) => {
    const clock = timeOf(value);
    if (!clock) return false;
    const minutes = clockToMinutes(clock);
    return minutes % STEP_MINUTES === 0 || edges.includes(minutes);
  };
  if (!onStep(fromTime)) return { field: 'fromTime', message: STEP_MESSAGE };
  if (!onStep(toTime)) return { field: 'toTime', message: STEP_MESSAGE };
  return null;
}

/** H3, H4, H5 and H1 on times that passed shapeFailure. */
function rangeFailure({ fromDate, toDate, fromTime, toTime, shiftStart, shiftEnd, whose }) {
  const [start, end] = [clockToMinutes(shiftStart), clockToMinutes(shiftEnd)];
  const [from, to] = [clockToMinutes(fromTime), clockToMinutes(toTime)];
  const within = (what) => `Pick ${what} within ${whose}, ${shiftText(shiftStart, shiftEnd)}.`;
  if (from < start || from >= end) return { field: 'fromTime', message: within('a start') };
  if (to <= start || to > end) return { field: 'toTime', message: within('an end') };
  if (to <= from) return { field: 'toTime', message: 'The leave must end after it starts.' };
  if (to - from < MIN_HOURS_MINUTES) {
    return { field: 'toTime', message: 'Leave by hours is at least 30 minutes.' };
  }
  if ((toDate || fromDate) !== fromDate) return { field: 'part', message: HOURS_ONE_DAY };
  return null;
}

/** H7: exactly a half or the whole shift is saved as that part, with null times. */
function foldedPart({ fromTime, toTime, shiftStart, shiftEnd, split }) {
  const [from, to] = [clockToMinutes(fromTime), clockToMinutes(toTime)];
  const [start, end, at] = [shiftStart, shiftEnd, split].map(clockToMinutes);
  if (from === start && to === end) return 'full';
  if (from === start && to === at) return 'first_half';
  if (from === at && to === end) return 'second_half';
  return null;
}

/**
 * Checks hours (H1 to H6, in H6's order) and folds a whole half or day (H7). The dialogs run it
 * on every change (H42); the preview runs it only with both times (H6).
 * @param {{ fromDate: string, toDate?: string | null, fromTime?: string | null,
 *   toTime?: string | null, shiftStart: string, shiftEnd: string, split: string,
 *   whose: string }} input whose: 'office hours' | 'your shift' | "Aman's shift"
 * @returns {{ ok: true, part: 'full' | 'first_half' | 'second_half' | 'hours',
 *   fromTime: string | null, toTime: string | null, folded: boolean }
 *   | { ok: false, field: 'part' | 'fromTime' | 'toTime', message: string }}
 */
export function checkHours(input) {
  const values = { ...input, whose: input.whose || 'office hours' };
  const failure = shapeFailure(values) ?? rangeFailure(values);
  if (failure) return { ok: false, ...failure };
  const times = { ...values, fromTime: timeOf(values.fromTime), toTime: timeOf(values.toTime) };
  const folded = foldedPart(times);
  if (folded) return { ok: true, part: folded, fromTime: null, toTime: null, folded: true };
  return { ok: true, part: 'hours', fromTime: times.fromTime, toTime: times.toTime, folded: false };
}

/**
 * Whose hours the words name (Words): 'office hours' without an own shift; 'your shift' for the
 * person themselves; "{first name}'s shift" for HR (the first word of `name`; "their shift"
 * without a name).
 * @param {{ ownShift: boolean, self: boolean, name?: string }} input
 * @returns {string} 'office hours' | 'your shift' | "Aman's shift"
 */
export function whoseHours({ ownShift, self, name }) {
  if (!ownShift) return 'office hours';
  if (self) return 'your shift';
  const first = /\S+/.exec(String(name ?? ''))?.[0];
  return first ? `${first}'s shift` : 'their shift';
}

/**
 * The window of a day's leave, clipped to the shift (H11, H14, H16), or null (no leave, or hours
 * wholly outside the shift). Hours without both times, like an unknown part, are the whole shift.
 * @param {{ leave: { part: string, fromTime?: string | null, toTime?: string | null } | null,
 *   shiftStart: string, shiftEnd: string, split: string }} input
 * @returns {{ from: string, to: string, minutes: number } | null}
 */
export function leaveWindow({ leave, shiftStart, shiftEnd, split }) {
  if (!leave) return null;
  const [start, end, at] = [shiftStart, shiftEnd, split].map(clockToMinutes);
  let [from, to] = [start, end];
  if (leave.part === 'first_half') to = at;
  else if (leave.part === 'second_half') from = at;
  else if (leave.part === 'hours' && timeOf(leave.fromTime) && timeOf(leave.toTime)) {
    from = Math.max(start, clockToMinutes(leave.fromTime));
    to = Math.min(end, clockToMinutes(leave.toTime));
  }
  if (!(to > from)) return null;
  return { from: clockOf(from), to: clockOf(to), minutes: to - from };
}

/**
 * True when window `inner` lies inside `outer`, ends included (H14).
 * @param {{ from: string, to: string }} inner 'HH:mm'
 * @param {{ from: string, to: string }} outer 'HH:mm' @returns {boolean}
 */
export function windowInside(inner, outer) {
  const [from, to, outerFrom, outerTo] = [inner.from, inner.to, outer.from, outer.to].map(
    clockToMinutes,
  );
  return from >= outerFrom && to <= outerTo;
}

/**
 * One clock as the Words write it: "11:30 AM" (U+00A0 before AM and PM; `plain` a space, H41).
 * For the "until 11:30 AM" forms (Today's notice, the board tag, Remind, the HR summary).
 * @param {string} clock 'HH:mm' @returns {string}
 */
export function clockText(clock, { plain = false } = {}) {
  const text = formatClock(clock);
  return plain ? text : text.replace(' ', NBSP);
}

/**
 * "9:30 AM to 11:30 AM": `clockText` of both, joined by " to " (H41).
 * @param {{ fromTime: string, toTime: string }} times 'HH:mm' @returns {string}
 */
export function hoursText({ fromTime, toTime }, { plain = false } = {}) {
  return `${clockText(fromTime, { plain })} to ${clockText(toTime, { plain })}`;
}

/**
 * "Within office hours, 9:30 AM to 6:30 PM, in steps of 30 minutes." (Words; `whose` from
 * `whoseHours`; U+00A0 between "30" and "minutes", as the mock).
 * @param {{ shiftStart: string, shiftEnd: string, whose: string }} input @returns {string}
 */
export function hoursHelp({ shiftStart, shiftEnd, whose }) {
  const range = shiftText(shiftStart, shiftEnd);
  return `Within ${whose}, ${range}, in steps of ${STEP_MINUTES}${NBSP}minutes.`;
}

/**
 * Adds amounts (H33); minutes never become days. A missing amount counts as nothing.
 * @param {{ days: number, minutes: number }} a @param {{ days: number, minutes: number }} b
 * @returns {{ days: number, minutes: number }}
 */
export function addAmounts(a, b) {
  const sum = (key) => (a?.[key] ?? 0) + (b?.[key] ?? 0);
  return { days: sum('days'), minutes: sum('minutes') };
}

/**
 * "2 days, 3h", "1 day", "4h 30m", "1 day, 30m"; "0" for nothing (H34). Callers that show "—"
 * for nothing test `isNoLeave` first.
 * @param {{ days: number, minutes: number }} amount @returns {string}
 */
export function formatAmount({ days, minutes } = NO_LEAVE) {
  const parts = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (minutes > 0) parts.push(formatDuration(minutes));
  return parts.length > 0 ? parts.join(', ') : '0';
}

/** True when an amount has no days and no minutes. @returns {boolean} */
export function isNoLeave({ days, minutes } = NO_LEAVE) {
  return !(days > 0) && !(minutes > 0);
}

/**
 * Hours as Excel's number: 270 minutes → 4.5 (H36), to 2 decimals as monthExport's other hours.
 * @param {number} minutes @returns {number}
 */
export function amountHours(minutes) {
  return Math.round(((minutes ?? 0) / 60) * 100) / 100;
}
