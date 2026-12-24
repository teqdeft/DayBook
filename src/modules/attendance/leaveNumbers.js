// My leave's numbers (CONTRACT 33, Q14, Q15), pure: Taken this year, Coming up and Waiting, and
// each row's amount, all as leave amounts { days, minutes } (CONTRACT 32 H33) that formatAmount
// writes ("2 days, 4h 30m"; a half day is its minutes, never "0.5 days"). Every amount is the
// working days of the leave for the person (leaveDaysIn: holidays, days the company doesn't work,
// and days before joining or after leaving left out), from one holiday read; a full leave day the
// person checked in on counts as present, not taken (H33, as HR's Leave list). Each entry and each
// waiting request counts once, whatever rows show it.
import { addDays } from '@/lib/time';
import { NO_LEAVE, addAmounts } from './leaveHours';
import { leaveDaysIn } from './leaveRules';

/**
 * The leave of `days` from `from` to `to` (each clipped to the days themselves), less the full
 * days the person checked in on.
 * @returns {{ dates: string[], amount: { days: number, minutes: number } }}
 */
function leaveOf(days, { person, settings, holidays, checkedIn }, from, to) {
  const found = leaveDaysIn({ entry: days, person, settings, holidays, from, to });
  if (days.part !== 'full' || !checkedIn || checkedIn.size === 0) return found;
  const dates = found.dates.filter((date) => !checkedIn.has(date));
  const present = found.dates.length - dates.length;
  return { dates, amount: { ...found.amount, days: found.amount.days - present } };
}

const sum = (amounts) => amounts.reduce((total, amount) => addAmounts(total, amount), NO_LEAVE);

/**
 * Q15: each row's amount by key: an entry's row its entry's whole leave; a waiting, declined,
 * cancelled or removed row the request's whole leave; a "part of" row none.
 */
function rowAmounts(rows, ctx) {
  const whole = (days) => leaveDaysIn({ entry: days, ...ctx }).amount;
  return new Map(rows.map((row) => [row.key, row.partOf ? null : whole(row.days)]));
}

/** Coming up (Q14): the entries' leave from tomorrow on, and its first counted day. */
function comingUpOf(entries, ctx, today) {
  const tomorrow = addDays(today, 1);
  const found = entries.map((row) => leaveOf(row.days, ctx, tomorrow));
  const firsts = found.map((item) => item.dates[0]).filter(Boolean);
  const next = firsts.length > 0 ? [...firsts].sort()[0] : null;
  return { amount: sum(found.map((item) => item.amount)), next };
}

/**
 * Q14, Q15: the three numbers (one in a past year) and each row's amount.
 * @param {{ rows: LeaveRow[], person: object, settings: object,
 *   holidays: Map<string, { id: number, name: string }>, checkedIn: Set<string>,
 *   today: string, year: number, currentYear: number }} input rows = placeRows() of the window
 *   (every status); person = dayPersonOf(user, tz); checkedIn = the person's check-in days
 *   ('YYYY-MM-DD') in the window
 * @returns {{ numbers: { taken: Amount, comingUp: Amount | null, waiting: Amount | null,
 *   next: string | null, waitingCount: number }, amounts: Map<string, Amount | null> }}
 *   comingUp, waiting and next null in a past year; next = the first counted day of the
 *   soonest leave coming up
 */
export function leaveNumbers({
  rows,
  person,
  settings,
  holidays,
  checkedIn,
  today,
  year,
  currentYear,
}) {
  const ctx = { person, settings, holidays, checkedIn };
  const amounts = rowAmounts(rows, { person, settings, holidays });
  // The entry's own row only: a "part of" row shares its entry, so it never counts again.
  const entries = rows.filter((row) => row.entry);
  const from = `${year}-01-01`;
  if (year < currentYear) {
    const taken = sum(entries.map((row) => leaveOf(row.days, ctx, from, `${year}-12-31`).amount));
    const numbers = { taken, comingUp: null, waiting: null, next: null, waitingCount: 0 };
    return { numbers, amounts };
  }
  const taken = sum(entries.map((row) => leaveOf(row.days, ctx, from, today).amount));
  const coming = comingUpOf(entries, ctx, today);
  const waitingRows = rows.filter((row) => row.status === 'waiting');
  const numbers = {
    taken,
    comingUp: coming.amount,
    waiting: sum(waitingRows.map((row) => amounts.get(row.key) ?? NO_LEAVE)),
    next: coming.next,
    waitingCount: waitingRows.length,
  };
  return { numbers, amounts };
}
