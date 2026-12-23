// Today's leave request words (CONTRACT 30, L13 and Screens), kept pure so the server read
// (todayLeave.js), the help lines, the dialogs and the unit tests share them: every sentence that
// names who decides ('hr', 'admin' or 'other-admin'), the check-in card's asked-today line and
// the person's request lines under "Taking leave?". Client-safe: @/lib/time, leaveForm and the
// leave by hours words (leaveHours.js, CONTRACT 32) only.
import { addDays, workDate } from '@/lib/time';
import { leaveDaysLabel } from '@/app/(app)/attendance/leaveForm';
import { clockText, hoursText } from '@/modules/attendance/leaveHours';

/** The person's lines show at most this many requests. */
export const MAX_LINES = 10;
/** Approved and declined lines stay this many company days (today and the 2 days before). */
export const DECIDED_DAYS = 3;

const WORDS = {
  hr: {
    who: 'HR',
    ask: 'Ask HR',
    waiting: 'Waiting for HR',
    description: 'HR approves or declines it. You get a notification either way.',
    help: 'Only HR and Admins see this.',
    sentTitle: 'Request sent to HR',
    nobody: "HR won't need to decide on it.",
    told: 'HR will be told.',
    tell: 'Tell HR',
    sickTitle: 'HR has been told',
  },
  admin: {
    who: 'an Admin',
    ask: 'Ask an Admin',
    waiting: 'Waiting for an Admin',
    description: 'An Admin approves or declines it. You get a notification either way.',
    help: 'Only HR and Admins see this.',
    sentTitle: 'Request sent',
    nobody: 'No one will need to decide on it.',
    told: 'An Admin will be told.',
    tell: 'Send',
    sickTitle: 'Request sent',
  },
  'other-admin': {
    who: 'another Admin',
    ask: 'Ask another Admin',
    waiting: 'Waiting for another Admin',
    description: 'Another Admin approves or declines it. You get a notification either way.',
    help: 'Only other Admins see this.',
    sentTitle: 'Request sent',
    nobody: 'No one will need to decide on it.',
    told: 'Another Admin will be told.',
    tell: 'Send',
    sickTitle: 'Request sent',
  },
};

/**
 * Every sentence on Today that names who decides (Words, Approver words).
 * @param {'hr' | 'admin' | 'other-admin'} approver
 * @returns {{ who: string, ask: string, askLabel: string, waiting: string, description: string,
 *   help: string, sentTitle: string, sentBody: string, nobody: string, told: string, tell: string,
 *   sickTitle: string, sickBody: string }} who = "HR", "an Admin" or "another Admin" (the Ask
 *   preview's "To change it, ask HR.", CONTRACT 32); ask = the link ("Ask HR"), askLabel its name
 *   ("Ask HR for leave"), help = under Reason and Note, nobody = the Cancel dialog's second
 *   sentence, told and tell = the Sick today dialog's description and button
 */
export function askWords(approver) {
  const words = WORDS[approver] ?? WORDS.hr;
  return {
    ...words,
    askLabel: `${words.ask} for leave`,
    sentBody: "You'll get a notification when they decide.",
    sickBody: "Get well soon. You'll get a notification when they decide.",
  };
}

/**
 * The check-in card's line when a waiting request covers today and there is no check-in yet.
 * Hours (CONTRACT 32): "You asked for today off until 11:30 AM. Check in when you start." when
 * they start the shift, else "You asked for 2:00 PM to 4:00 PM off today. Check in as usual."
 * @param {'full' | 'first_half' | 'second_half' | 'hours'} part
 * @param {string} split the person's split, "2:00"
 * @param {{ fromTime: string, toTime: string, startsShift: boolean } | null} [hours] the waiting
 *   hours request of today (todayLeave.js askedHours)
 */
export function askedTodayText(part, split, hours = null) {
  if (part === 'hours' && hours) {
    return hours.startsShift
      ? `You asked for today off until ${clockText(hours.toTime)}. Check in when you start.`
      : `You asked for ${hoursText(hours)} off today. Check in as usual.`;
  }
  if (part === 'first_half') {
    return `You asked for the first half of today off, until ${split}. Check in when you start.`;
  }
  if (part === 'second_half') {
    return `You asked for the second half of today off, from ${split}. Check in for the morning.`;
  }
  return "You asked for leave today. Check in only if you're working.";
}

const time = (value) => (value ? new Date(value).getTime() : 0);
const sameDays = (a, b) =>
  Boolean(a && b) && a.fromDate === b.fromDate && a.toDate === b.toDate && a.part === b.part;
const covers = (range, date) => range.fromDate <= date && date <= range.toDate;

/** Decided on today or one of the 2 days before (company dates). */
function recent(request, { today, tz }) {
  if (!request.decidedAt) return false;
  return workDate(tz, request.decidedAt) >= addDays(today, -(DECIDED_DAYS - 1));
}

function lineOf(request, words, today) {
  const base = { id: request.id, status: request.status, cancelLabel: null };
  if (request.status === 'waiting') {
    const days = leaveDaysLabel(request, today);
    return {
      ...base,
      days,
      text: `${words.waiting}: Leave on ${days}.`,
      cancelLabel: `Cancel your leave request for ${days}`,
    };
  }
  if (request.status === 'approved') {
    const days = leaveDaysLabel(request.entry, today);
    return { ...base, days, text: `Leave approved for ${days}.` };
  }
  const days = leaveDaysLabel(request, today);
  const reply = request.reply?.trim();
  const said = reply ? ` ${request.decidedBy?.name ?? 'They'} said: “${reply}”` : '';
  return { ...base, days, text: `Leave declined for ${days}.${said}` };
}

/**
 * The person's request lines under "Taking leave?" (L13): every waiting request (soonest first),
 * then approved ones whose leave entry still exists, then declined ones, both decided in the last
 * 3 company days, newest first; at most 10. Cancelled ones never show. An approved line is left
 * out when its entry is `upcomingLeave` ("Leave coming up" says it) or covers today (the day
 * notice says it), so the days never show twice. Days outside today's year show their year.
 * @param {object[]} requests attendance.listMyLeaveRequests() (LeaveRequest, own view)
 * @param {{ today: string, tz: string, approver: 'hr' | 'admin' | 'other-admin',
 *   upcomingLeave?: { fromDate: string, toDate: string, part: string } | null }} ctx
 * @returns {Array<{ id: number, status: 'waiting' | 'approved' | 'declined', days: string,
 *   text: string, cancelLabel: string | null }>}
 */
export function leaveAskLines(requests, { today, tz, approver, upcomingLeave = null }) {
  const words = askWords(approver);
  const list = requests ?? [];
  const newest = (a, b) => time(b.decidedAt) - time(a.decidedAt);
  const waiting = list
    .filter((request) => request.status === 'waiting')
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate) || time(a.createdAt) - time(b.createdAt));
  const approved = list
    .filter((request) => request.status === 'approved' && request.entry)
    .filter((request) => recent(request, { today, tz }))
    .filter((request) => !sameDays(request.entry, upcomingLeave) && !covers(request.entry, today))
    .sort(newest);
  const declined = list
    .filter((request) => request.status === 'declined' && recent(request, { today, tz }))
    .sort(newest);
  return [...waiting, ...approved, ...declined]
    .slice(0, MAX_LINES)
    .map((request) => lineOf(request, words, today));
}
