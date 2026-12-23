// Leave amounts of a period (CONTRACT 32 H33 to H36): whole days plus minutes, per person and for
// the company, and the People sheet's leave cells. A full leave day not overruled by a check-in is
// a day; a half day and leave by hours count their minutes; minutes never become days. Pure:
// summarizePerson (monthRules.js), monthTotals (month.js) and the month Excel (monthExport.js)
// count with it, so the month view, the person page and the Excel agree.
import { leaveFraction } from './calendar';
import { leaveAmountOf } from './calendarHours';
import { NO_LEAVE, addAmounts, amountHours } from './leaveHours';

/** The sum of the amounts `pick` gives for each item (nothing for an empty list). */
function sumAmounts(list, pick) {
  return list.reduce((total, item) => addAmounts(total, pick(item)), { ...NO_LEAVE });
}

/**
 * A person's leave of the period (H33): paid and unpaid from the days up to `through`
 * (`counts.leavePaidAmount`, `counts.leaveUnpaidAmount`), total = their sum, planned = the leave
 * of their own working days after `through` (`leaveAmountOf({ day, leave: leaveFraction(day) })`
 * of each, so a check-in never overrules it). Replaces `summarizePerson`'s numbers.
 * @param {{ soFar: Array<MonthDay & { counts: object }>, later: Array<MonthDay> }} input later =
 *   the person's own working days after `through` (summarizePerson picks them)
 * @returns {{ paid: Amount, unpaid: Amount, total: Amount, planned: Amount }}
 *   Amount = { days: number, minutes: number }
 */
export function personLeave({ soFar, later }) {
  const paid = sumAmounts(soFar, (item) => item.counts?.leavePaidAmount);
  const unpaid = sumAmounts(soFar, (item) => item.counts?.leaveUnpaidAmount);
  const planned = sumAmounts(
    later,
    ({ day }) => leaveAmountOf({ day, leave: leaveFraction(day) }).leaveAmount,
  );
  return { paid, unpaid, total: addAmounts(paid, unpaid), planned };
}

/**
 * The company's leave of the period: `leave` = every person's total, `unpaidLeave` = every
 * person's unpaid (`monthTotals`, month.js).
 * @param {MonthPerson[]} people @returns {{ leave: Amount, unpaidLeave: Amount }}
 */
export function companyLeave(people) {
  return {
    leave: sumAmounts(people, (person) => person.leave?.total),
    unpaidLeave: sumAmounts(people, (person) => person.leave?.unpaid),
  };
}

/**
 * The People sheet's leave cells (H36): the three "(whole days)" columns take `amount.days`; the
 * three "(hours)" columns take `amountHours(amount.minutes)`.
 * @param {{ paid: Amount, unpaid: Amount, planned: Amount }} leave
 * @returns {{ paidDays: number, unpaidDays: number, plannedDays: number, paidHours: number,
 *   unpaidHours: number, plannedHours: number }}
 */
export function leaveCells({ paid, unpaid, planned }) {
  const days = (amount) => amount?.days ?? 0;
  const hours = (amount) => amountHours(amount?.minutes ?? 0);
  return {
    paidDays: days(paid),
    unpaidDays: days(unpaid),
    plannedDays: days(planned),
    paidHours: hours(paid),
    unpaidHours: hours(unpaid),
    plannedHours: hours(planned),
  };
}
