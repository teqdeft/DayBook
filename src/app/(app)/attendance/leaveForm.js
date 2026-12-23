// The Mark leave dialog's model (CONTRACT 25, item 9), pure so LeaveDialog and the unit tests
// share it: the form's starting values, Last day following First day until the person picks one
// of its own (the WFH dialog's rule), the halves disabled while the days differ, the preview's
// query and its lines, and the body sent to the API; leave by hours through leaveHoursForm.js
// (CONTRACT 32). Client-safe: @/lib/time, the pure calendar constants and day range words.
import { formatClockShort } from '@/lib/time';
import { LEAVE_TYPE_LABELS, PART_LABELS } from '@/modules/attendance/calendar';
import { formatDayRange } from '@/modules/attendance/wording';
import { hoursBody, hoursPreviewLines, hoursQuery, timesOf, withHoursText } from './leaveHoursForm';

export const NOTE_MAX = 300;
export const REASON_MAX = 500;
/** The most a decline's reply may say (CONTRACT 30, item 1). */
export const REPLY_MAX = 300;
/** The field names the API's errors may name; anything else is toasted. */
export const LEAVE_FIELDS = new Set([
  'userId',
  'fromDate',
  'toDate',
  'part',
  'fromTime',
  'toTime',
  'paid',
  'leaveType',
  'note',
  'reason',
]);

export const TYPE_OPTIONS = Object.entries(LEAVE_TYPE_LABELS).map(([value, label]) => ({
  value,
  label,
}));
export const PAY_ITEMS = [
  { value: 'paid', label: 'Paid' },
  { value: 'unpaid', label: 'Unpaid' },
];

const MAX_OFF_NOTES = 3;
export const WAITING_LINE = 'Counting working days…';
export const ERROR_LINE = "Couldn't check these dates. Saving checks them again.";

/**
 * The days of a range as rows show them ("Tue, 14 Oct", "Tue, 14 – Thu, 16 Oct", "Fri, 30 Oct –
 * Mon, 2 Nov", with the years across a year end): the server's own formatDayRange, so both
 * write the same words. With the company's today, days in another year gain their year
 * ("Fri, 1 Jan 2027").
 * @param {string} from 'YYYY-MM-DD'
 * @param {string} [to] 'YYYY-MM-DD' (blank = `from`)
 * @param {string | null} [today] the company's date, from the page's server data
 */
export function dayRange(from, to = from, today = null) {
  return formatDayRange(from, to || from, today);
}

/**
 * "Mon, 23 – Wed, 25 Nov", "Fri, 20 Nov, second half" for a half day, "Wed, 23 Dec, 9:30 AM to
 * 11:30 AM" for hours (CONTRACT 32; the year as dayRange).
 * @param {{ fromDate: string, toDate?: string, part?: string }} days with fromTime and toTime
 * @param {string | null} [today] the company's date
 */
export function leaveDaysLabel(days, today = null) {
  const { fromDate, toDate, part } = days;
  const range = dayRange(fromDate, toDate, today);
  if (part === 'hours') return withHoursText(range, days);
  return part && part !== 'full' ? `${range}, ${PART_LABELS[part].toLowerCase()}` : range;
}

/**
 * The form a dialog opens with.
 * @param {{ entry?: object | null, request?: object | null, userId?: number | null,
 *   date?: string | null }} input entry = a LeaveEntry to edit; request = a waiting leave request
 *   to approve (CONTRACT 30: its person, days, part and type, Paid, no note); otherwise the person
 *   (preset from a row) and the day both dates start at (the row's date, or today from the Leave
 *   page and the card)
 */
export function initialLeaveForm({ entry, request, userId, date }) {
  if (request) {
    return {
      userId: String(request.user.id),
      fromDate: request.fromDate,
      toDate: request.toDate,
      toTouched: request.toDate !== request.fromDate,
      part: request.part,
      ...timesOf(request),
      pay: 'paid',
      leaveType: request.leaveType,
      note: '',
      reason: '',
    };
  }
  if (entry) {
    return {
      userId: String(entry.user.id),
      fromDate: entry.fromDate,
      toDate: entry.toDate,
      toTouched: entry.toDate !== entry.fromDate,
      part: entry.part,
      ...timesOf(entry),
      pay: entry.paid === false ? 'unpaid' : 'paid',
      leaveType: entry.leaveType,
      note: entry.note ?? '',
      reason: '',
    };
  }
  return {
    userId: userId ? String(userId) : '',
    fromDate: date ?? '',
    toDate: date ?? '',
    toTouched: false,
    part: 'full',
    ...timesOf(null),
    pay: 'paid',
    leaveType: 'casual',
    note: '',
    reason: '',
  };
}

/** True when the form covers one day (a half day is possible). */
export function isOneDay(form) {
  return Boolean(form.fromDate) && (!form.toDate || form.toDate === form.fromDate);
}

/** A half day or hours fall back to a full day once the days differ (the times are kept). */
function keepPart(form) {
  return isOneDay(form) || form.part === 'full' ? form : { ...form, part: 'full' };
}

/** First day changes: Last day follows it until picked by hand, and never stays before it. */
export function withFromDate(form, fromDate) {
  const follows = !form.toTouched || !form.toDate || (fromDate && form.toDate < fromDate);
  return keepPart({ ...form, fromDate, toDate: follows ? fromDate : form.toDate });
}

/** Last day changes: from now on it no longer follows First day. */
export function withToDate(form, toDate) {
  return keepPart({ ...form, toDate, toTouched: true });
}

/**
 * The "Part of the day" items: the halves and Hours are disabled while the days differ, and Hours
 * until the person's shift is known (CONTRACT 32, H42).
 */
export function partItems(form, { shiftKnown = false } = {}) {
  const oneDay = isOneDay(form);
  return Object.entries(PART_LABELS).map(([value, label]) => ({
    value,
    label,
    disabled: (value !== 'full' && !oneDay) || (value === 'hours' && !shiftKnown),
  }));
}

/**
 * The help under "Part of the day": "Half days and hours are for one day." while the days differ,
 * none for Hours (the times' help says it), else the person's split once the preview has told it
 * ("First half: until 2:00. Second half: from 2:00.").
 * @param {object} form
 * @param {string | null} split 'HH:mm'
 * @returns {string | null}
 */
export function partHelp(form, split) {
  if (!isOneDay(form)) return 'Half days and hours are for one day.';
  if (!split || form.part === 'hours') return null;
  const clock = formatClockShort(split);
  return `First half: until ${clock}. Second half: from ${clock}.`;
}

/**
 * The preview's query string, or null while the form can't be previewed (no person, no first
 * day, or Last day before First day). The times go as hoursQuery says (`hours`, CONTRACT 32).
 * @param {object} form
 * @param {{ excludeId?: number | null, hours?: { ok: boolean, shiftKnown: boolean } }} [options]
 * @returns {string | null}
 */
export function previewQuery(form, { excludeId, hours } = {}) {
  const toDate = form.toDate || form.fromDate;
  if (!form.userId || !form.fromDate || toDate < form.fromDate) return null;
  const params = new URLSearchParams({
    userId: form.userId,
    fromDate: form.fromDate,
    toDate,
    part: form.part,
    ...hoursQuery(form, hours),
  });
  if (excludeId) params.set('excludeId', String(excludeId));
  return params.toString();
}

/** The main line, or the hours' lines in its place (CONTRACT 32, hoursPreviewLines). */
function mainLines(preview, form, today) {
  const days = preview.workingDays;
  const line = (text) => [{ text, tone: 'main' }];
  if (form.part === 'hours') return hoursPreviewLines({ preview });
  if (form.part !== 'full') return line('Half a working day.');
  if (days === 1) return line('1 working day.');
  return line(`${days} working days: ${dayRange(form.fromDate, form.toDate, today)}.`);
}

/** One day's words, its year outside today's ("Fri, 1 Jan 2027"). */
const dayOf = (date, today) => dayRange(date, date, today);

function offLines(offDays, today) {
  const lines = offDays
    .slice(0, MAX_OFF_NOTES)
    .map((day) =>
      day.why === 'holiday'
        ? `${dayOf(day.date, today)} is a holiday (${day.name}) and isn't counted.`
        : `${dayOf(day.date, today)} isn't a working day and isn't counted.`,
    );
  const more = offDays.length - MAX_OFF_NOTES;
  if (more > 0) lines.push(`and ${more} more ${more === 1 ? 'day' : 'days'} off`);
  return lines;
}

function checkInLine(dates, firstName, today) {
  if (dates.length === 0) return null;
  if (dates.length === 1) {
    return `${firstName} checked in on ${dayOf(dates[0], today)}. The check-in stays.`;
  }
  if (dates.length === 2) {
    const [a, b] = dates.map((date) => dayOf(date, today));
    return `${firstName} checked in on ${a} and ${b}. The check-ins stay.`;
  }
  return `${firstName} checked in on ${dates.length} of these days. The check-ins stay.`;
}

/**
 * The live preview's lines (role="status"): the main line, then one muted note per day not
 * counted (at most 3), the check-ins (marigold), an overlap and no working days (red). While it
 * waits or after an error a single muted line; Save stays enabled then (saving checks again).
 * While From or To shows the dialog's own error, no lines and Save disabled (CONTRACT 32, H42).
 * @param {{ status: 'idle' | 'waiting' | 'ready' | 'error', preview?: object | null,
 *   form: object, personName?: string, today?: string | null, hoursOk?: boolean }} input
 *   today = the company's date (its year rule); hoursOk = hoursFieldsOf().ok
 * @returns {{ lines: Array<{ text: string, tone: 'main' | 'note' | 'muted' | 'warn' | 'bad' }>,
 *   blocked: boolean }} blocked = Save is disabled (an overlap, no working days, a time error)
 */
export function previewLines({ status, preview, form, personName = '', today = null, hoursOk }) {
  if (form.part === 'hours' && hoursOk === false) return { lines: [], blocked: true };
  if (status === 'waiting')
    return { lines: [{ text: WAITING_LINE, tone: 'muted' }], blocked: false };
  if (status === 'error') return { lines: [{ text: ERROR_LINE, tone: 'muted' }], blocked: false };
  if (status !== 'ready' || !preview) return { lines: [], blocked: false };
  const firstName = String(personName).trim().split(/\s+/)[0] || 'They';
  const lines = [];
  if (preview.workingDays > 0) lines.push(...mainLines(preview, form, today));
  for (const text of offLines(preview.offDays ?? [], today)) lines.push({ text, tone: 'muted' });
  const checkIns = checkInLine(preview.checkIns ?? [], firstName, today);
  if (checkIns) lines.push({ text: checkIns, tone: 'warn' });
  if (preview.overlap) {
    const day = dayOf(preview.overlap.firstDay ?? preview.overlap.fromDate, today);
    lines.push({ text: `${firstName} already has leave on ${day}.`, tone: 'bad' });
  }
  if (preview.workingDays === 0) {
    lines.push({ text: 'No working days in these dates.', tone: 'bad' });
  }
  return { lines, blocked: Boolean(preview.overlap) || preview.workingDays === 0 };
}

/**
 * The API body: POST /api/leave for a new entry, PATCH /api/leave/:id (with the reason) when
 * editing. A blank note is sent as null (it clears the note).
 * @param {object} form
 * @param {{ editing?: boolean }} [options]
 */
export function leaveBody(form, { editing = false } = {}) {
  const body = {
    fromDate: form.fromDate,
    toDate: form.toDate || form.fromDate,
    part: form.part,
    ...hoursBody(form),
    paid: form.pay !== 'unpaid',
    leaveType: form.leaveType,
    note: form.note.trim() || null,
  };
  if (editing) return { ...body, reason: form.reason };
  return { userId: Number(form.userId), ...body };
}

/**
 * A leave request someone handled meanwhile, or one that is gone (CONTRACT 30): the dialog
 * toasts the server's sentence and the card refreshes.
 */
export function isStaleDecision(error) {
  return error?.code === 'REQUEST_ALREADY_HANDLED' || error?.status === 404;
}

/**
 * POST /api/leave-requests/:id/approve's body (CONTRACT 30): Mark leave's body without the person
 * (the request names them); a blank note is left out.
 * @param {object} form
 */
export function approveBody(form) {
  const { userId: _person, note, ...body } = leaveBody(form);
  return note ? { ...body, note } : body;
}
