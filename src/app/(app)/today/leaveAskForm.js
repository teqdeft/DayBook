// The Ask for leave dialog's model (CONTRACT 30, Screens and L10), pure so LeaveAskDialog and the
// unit tests share it: the form it opens with, the preview's query, the preview's lines (the
// person's own words: their check-in today, their own leave or request on a day) and the body
// sent to POST /api/leave-requests. Last day following First day and the halves come from Mark
// leave's model (attendance/leaveForm.js), leave by hours from leaveHoursForm.js (CONTRACT 32).
// Client-safe.
import { WAITING_LINE, dayRange, isOneDay } from '@/app/(app)/attendance/leaveForm';
import { hoursBody, hoursPreviewLines, hoursQuery } from '@/app/(app)/attendance/leaveHoursForm';
import { askWords } from './leaveAskOptions';

export { partHelp, partItems, withFromDate, withToDate } from '@/app/(app)/attendance/leaveForm';

export const ASK_REASON_MAX = 500;
/** The fields the API's errors may name; anything else shows in the dialog's form error. */
export const ASK_FIELDS = new Set([
  'fromDate',
  'toDate',
  'part',
  'fromTime',
  'toTime',
  'leaveType',
  'reason',
]);
/** The fields a preview's VALIDATION_FAILED may name (L10): shown under them, Send blocked. */
const PREVIEW_FIELDS = ['fromDate', 'toDate', 'part', 'fromTime', 'toTime'];
export const ASK_ERROR_LINE = "Couldn't check these dates. Sending checks them again.";

const MAX_OFF_NOTES = 3;

/**
 * The form the dialog opens with: both days on the next working day, a full casual day (no times
 * until Hours is picked).
 * @param {string} nextDay 'YYYY-MM-DD'
 */
export function initialAskForm(nextDay) {
  return {
    fromDate: nextDay ?? '',
    toDate: nextDay ?? '',
    toTouched: false,
    part: 'full',
    fromTime: '',
    toTime: '',
    leaveType: 'casual',
    reason: '',
  };
}

/**
 * GET /api/leave-requests/preview's query string, or null without a first day. A Last day before
 * the First day is still asked, so the server's sentence shows under Last day. The times go as
 * hoursQuery says (`hours`: once the shift is known and the dialog's own check passes).
 * @param {object} form
 * @param {{ ok: boolean, shiftKnown: boolean }} [hours]
 * @returns {string | null}
 */
export function askPreviewQuery(form, hours) {
  if (!form.fromDate) return null;
  return new URLSearchParams({
    fromDate: form.fromDate,
    toDate: form.toDate || form.fromDate,
    part: form.part,
    ...hoursQuery(form, hours),
  }).toString();
}

/** The main line, or the hours' lines in its place (CONTRACT 32). */
function mainLines(preview, form, today) {
  const line = (text) => [{ text, tone: 'main' }];
  if (form.part === 'hours') return hoursPreviewLines({ preview });
  if (form.part !== 'full') return line('Half a working day.');
  if (preview.workingDays === 1) return line('1 working day.');
  const range = dayRange(form.fromDate, form.toDate, today);
  return line(`${preview.workingDays} working days: ${range}.`);
}

/** One day's words, its year outside today's ("Fri, 1 Jan 2027"), as Mark leave's preview. */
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

function checkedInLine(preview, form) {
  if (!preview.checkedInToday || form.part === 'second_half') return null;
  if (form.part === 'hours') return "You checked in today. Time on leave won't count as worked.";
  return isOneDay(form)
    ? 'You checked in today. To go home early, ask for the second half or for hours.'
    : "You checked in today. To go home early today, ask for today's second half or hours on its own, then the other days.";
}

/** The overlap (red); with a leave entry, who can change it (muted, CONTRACT 32, H46). */
function overlapLines(overlap, today, approver) {
  const day = dayOf(overlap.firstDay, today);
  if (overlap.kind === 'request')
    return [{ text: `You already asked for leave on ${day}.`, tone: 'bad' }];
  return [
    { text: `You already have leave on ${day}.`, tone: 'bad' },
    { text: `To change it, ask ${askWords(approver).who}.`, tone: 'muted' },
  ];
}

/** The preview's VALIDATION_FAILED fields that show under a date or the part, or null. */
function previewFieldErrors(invalid) {
  const entries = Object.entries(invalid ?? {}).filter(([key]) => PREVIEW_FIELDS.includes(key));
  return entries.length ? Object.fromEntries(entries) : null;
}

/**
 * The preview box's lines (role="status"): the main line (or "No working days", red), one muted
 * note per day not counted (at most 3), the check-in today (marigold), an overlap (red). While it
 * waits or after an error a single muted line, and Send stays enabled (sending checks again). A
 * VALIDATION_FAILED from the preview has no line: its sentence shows under its field. While From
 * or To shows the dialog's own error, no lines and Send disabled (CONTRACT 32, H42).
 * @param {{ status: 'idle' | 'waiting' | 'ready' | 'error', preview?: object | null,
 *   form: object, invalid?: Record<string, string> | null, today?: string | null,
 *   approver?: 'hr' | 'admin' | 'other-admin', hoursOk?: boolean }} input preview = AskPreview
 *   (L10); invalid = the fields of the preview's VALIDATION_FAILED (useLeavePreview); today = the
 *   company's date (days in another year gain their year); hoursOk = hoursFieldsOf().ok
 * @returns {{ lines: Array<{ text: string, tone: 'main' | 'note' | 'muted' | 'warn' | 'bad' }>,
 *   blocked: boolean, fieldErrors: Record<string, string> | null }} blocked = Send is disabled
 */
export function selfPreviewLines(input) {
  const { status, preview, form, invalid = null, today = null, approver = 'hr' } = input;
  const none = { lines: [], blocked: false, fieldErrors: null };
  if (!form.fromDate) return { ...none, blocked: true };
  if (form.part === 'hours' && input.hoursOk === false) {
    return {
      ...none,
      blocked: true,
      fieldErrors: status === 'error' ? previewFieldErrors(invalid) : null,
    };
  }
  if (status === 'waiting') return { ...none, lines: [{ text: WAITING_LINE, tone: 'muted' }] };
  if (status === 'error') {
    const fieldErrors = previewFieldErrors(invalid);
    if (fieldErrors) return { lines: [], blocked: true, fieldErrors };
    return { ...none, lines: [{ text: ASK_ERROR_LINE, tone: 'muted' }] };
  }
  if (status !== 'ready' || !preview) return none;
  const lines = [];
  if (preview.workingDays > 0) lines.push(...mainLines(preview, form, today));
  else lines.push({ text: 'No working days in these dates.', tone: 'bad' });
  for (const text of offLines(preview.offDays ?? [], today)) lines.push({ text, tone: 'muted' });
  const checkedIn = checkedInLine(preview, form);
  if (checkedIn) lines.push({ text: checkedIn, tone: 'warn' });
  if (preview.overlap) lines.push(...overlapLines(preview.overlap, today, approver));
  return {
    lines,
    blocked: Boolean(preview.overlap) || !(preview.workingDays > 0),
    fieldErrors: null,
  };
}

/**
 * POST /api/leave-requests' body. A blank reason is left out (the server stores none); the times
 * go for Hours only (CONTRACT 32).
 * @param {object} form
 * @returns {{ fromDate: string, toDate: string, part: string, fromTime?: string,
 *   toTime?: string, leaveType: string, reason?: string }}
 */
export function askBody(form) {
  const body = {
    fromDate: form.fromDate,
    toDate: form.toDate || form.fromDate,
    part: form.part,
    ...hoursBody(form),
    leaveType: form.leaveType,
  };
  const reason = form.reason.trim();
  return reason ? { ...body, reason } : body;
}
