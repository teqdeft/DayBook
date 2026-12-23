// Sentences about correction requests: the second line of HR's cards and what the person is told.
// Also the days of a work-from-home request (CONTRACT 17) and of leave (CONTRACT 25 and 30).
import { dayjs, formatDayShort, formatTime, formatTimeAmPm } from '@/lib/time';

/**
 * The days of a request, as rows show them: "Tue, 14 Oct", "Tue, 14 – Thu, 16 Oct",
 * "Fri, 30 Oct – Mon, 2 Nov", or with the years when it crosses a year end. Given the company's
 * today, days wholly in another year gain that year once, at the end ("Fri, 1 Jan 2027",
 * "Mon, 4 – Fri, 8 Jan 2027", CONTRACT 30 Copy, the CONTRACT 29 rule); without it, no year.
 * @param {string} from 'YYYY-MM-DD'
 * @param {string} [to] 'YYYY-MM-DD', same as `from` when left out
 * @param {string | null} [today] the company's date 'YYYY-MM-DD'
 */
export function formatDayRange(from, to = from, today = null) {
  const [first, last] = [dayjs(from, 'YYYY-MM-DD'), dayjs(to, 'YYYY-MM-DD')];
  if (first.year() !== last.year()) {
    return `${first.format('ddd, D MMM YYYY')} – ${last.format('ddd, D MMM YYYY')}`;
  }
  const year = today && String(last.year()) !== String(today).slice(0, 4) ? ` ${last.year()}` : '';
  if (to === from) return `${formatDayShort(from)}${year}`;
  if (first.month() !== last.month()) {
    return `${formatDayShort(from)} – ${formatDayShort(to)}${year}`;
  }
  return `${first.format('ddd, D')} – ${formatDayShort(to)}${year}`;
}

/**
 * The second line of a correction card: what the person says happened.
 * "Says they left at 6:40 PM on Tue, 29 Sep." / "Says they arrived at 9:35 but checked in at
 * 10:08." / "Says they were in the office from 9:30 to 6:30 PM on Mon, 28 Sep."
 */
export function describeCorrection(correction, row, tz) {
  const day = formatDayShort(correction.workDate);
  if (correction.type === 'check_out') {
    return `Says they left at ${formatTimeAmPm(correction.requestedTime, tz)} on ${day}.`;
  }
  if (correction.type === 'check_in') {
    const arrived = formatTime(correction.requestedTime, tz);
    return row?.checkInAt
      ? `Says they arrived at ${arrived} but checked in at ${formatTime(row.checkInAt, tz)}.`
      : `Says they arrived at ${arrived} on ${day}.`;
  }
  const where = correction.requestedLocation === 'wfh' ? 'working from home' : 'in the office';
  return `Says they were ${where} from ${formatTime(correction.requestedTime, tz)} to ${formatTimeAmPm(correction.requestedEndTime, tz)} on ${day}.`;
}

/** What changed, for the person whose correction was approved. */
export function approvedDetail(correction, tz) {
  const day = formatDayShort(correction.workDate);
  if (correction.type === 'check_in') {
    return `Your check-in on ${day} is now ${formatTime(correction.requestedTime, tz)}.`;
  }
  if (correction.type === 'check_out') {
    return `Your check-out on ${day} is now ${formatTimeAmPm(correction.requestedTime, tz)}.`;
  }
  const where = correction.requestedLocation === 'wfh' ? 'working from home' : 'in the office';
  return `${day} is saved: ${formatTime(correction.requestedTime, tz)} to ${formatTimeAmPm(correction.requestedEndTime, tz)}, ${where}.`;
}
