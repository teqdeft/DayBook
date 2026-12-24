// The words of one My leave row (CONTRACT 33, Words "My leave", Rules Q4 to Q7, Q25, Q26 and
// Q48): its title (the entry's days for Approved and Marked rows, the request's for the rest), the
// kind line (type and pay only on an entry's row), the steps (Sent, Seen, then the decision with
// its lines and the decider's reply), the status pill and Cancel's name. Pure and client-safe:
// @/lib/time, the day words of leaveForm (the server's leaveDaysText, the same text), the leave
// type labels and amounts, and the approver words of Today (askWords). The person sees roles in
// Seen, never a name; deciders' names show in decisions, first names in steps and the full name
// in the reply line, as Today.
import { addDays, formatTimeAmPm, workDate } from '@/lib/time';
import { leaveDaysLabel } from '@/app/(app)/attendance/leaveForm';
import { askWords } from '@/app/(app)/today/leaveAskOptions';
import { LEAVE_TYPE_LABELS } from '@/modules/attendance/calendar';
import { formatAmount, isNoLeave } from '@/modules/attendance/leaveHours';
import { formatDayRange } from '@/modules/attendance/wording';

/** The status pill: its StatusCell status (the fill) and its word (never colour alone). */
const PILLS = {
  waiting: { status: 'pending', label: 'Waiting' },
  approved: { status: 'approved', label: 'Approved' },
  marked: { status: 'approved', label: 'Marked' },
  declined: { status: 'declined', label: 'Declined' },
  cancelled: { status: 'cancelled', label: 'Cancelled' },
  removed: { status: 'removed', label: 'Removed' },
};

/** The decision step's dot takes the pill's colour. */
const TONES = {
  waiting: 'marigold',
  approved: 'green',
  marked: 'green',
  declined: 'neutral',
  cancelled: 'neutral',
  removed: 'neutral',
};

/** The Asked line's second sentence, by differenceOf (Q7). */
const DIFFERS = {
  days: ' The days differ from your request.',
  hours: ' The hours differ from your request.',
};

/**
 * Words `{when}`: "today at 10:12", "yesterday at 6:20 PM", "Mon, 21 Dec at 9:30", "Mon, 14 Dec
 * 2025 at 11:05" (the Requests cards' sentLabel with its year, without "Sent "; morning times
 * without "AM").
 * @param {Date | string} at @param {string} tz the company's zone
 * @param {string} today the company's date 'YYYY-MM-DD'
 * @returns {string}
 */
export function whenLabel(at, tz, today) {
  const day = workDate(tz, at);
  const time = formatTimeAmPm(at, tz).replace(' AM', '');
  if (day === today) return `today at ${time}`;
  if (day === addDays(today, -1)) return `yesterday at ${time}`;
  return `${formatDayRange(day, day, today)} at ${time}`;
}

/** "Casual", "Sick" or "Other" (an unknown type reads Other). */
const typeLabel = (leaveType) => LEAVE_TYPE_LABELS[leaveType] ?? LEAVE_TYPE_LABELS.other;

/** "A", "A and B", "A, B and C". */
function listWords(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/**
 * Q6, Q15: "Casual leave, paid · 1 day" on an entry's row (its type, pay and amount); "Casual
 * leave · 2h" (the asked type and the request's amount) on the rest; "Casual leave" on a "part
 * of" row, which has no amount.
 */
function kindText(row) {
  const pay = row.entry ? `, ${row.entry.paid === false ? 'unpaid' : 'paid'}` : '';
  const type = row.entry?.leaveType ?? row.asked?.leaveType;
  const amount = row.amount && !isNoLeave(row.amount) ? ` · ${formatAmount(row.amount)}` : '';
  return `${typeLabel(type)} leave${pay}${amount}`;
}

/** "Neha, " or nothing when the decider isn't known (the step then reads "Approved, …"). */
const byWords = (person) => (person?.first ? ` by ${person.first}` : '');

/** "…, today at 10:12" or nothing without a time. */
const atWords = (at, ctx) => (at ? `, ${whenLabel(at, ctx.tz, ctx.today)}` : '');

/** The decision step's words (Words, the step rows). */
function decisionText(row, ctx) {
  if (row.status === 'waiting') return askWords(ctx.approver).waiting;
  if (row.status === 'marked') {
    return `Marked${byWords(row.marked)}${atWords(row.marked?.at, ctx)}`;
  }
  if (row.status === 'cancelled') return `Cancelled by you${atWords(row.decidedAt, ctx)}`;
  const verb = row.status === 'declined' ? 'Declined' : 'Approved';
  return `${verb}${byWords(row.decidedBy)}${atWords(row.decidedAt, ctx)}`;
}

/** Sent, then (a waiting row only, once Seen is ready) Seen by the approver's role or Not seen yet. */
function stepsOf(row, ctx) {
  const steps = [];
  if (row.createdAt) {
    steps.push({ key: 'sent', text: `Sent ${whenLabel(row.createdAt, ctx.tz, ctx.today)}` });
  }
  if (row.status !== 'waiting' || !ctx.seenReady) return steps;
  if (ctx.seen?.seenAt) {
    const who = askWords(ctx.approver).who;
    const when = whenLabel(ctx.seen.seenAt, ctx.tz, ctx.today);
    steps.push({ key: 'seen', text: `Seen by ${who}, ${when}` });
  } else if (ctx.seenSince && row.createdAt && workDate(ctx.tz, row.createdAt) >= ctx.seenSince) {
    steps.push({ key: 'seen', text: 'Not seen yet' });
  }
  return steps;
}

/** Q7: what the person asked for, when HR approved other days, hours or a type. */
function askedLine(row, today) {
  if (!row.entry || !row.asked) return null;
  const differs = row.difference === 'days' || row.difference === 'hours';
  if (!differs && !row.typeChanged) return null;
  const type = typeLabel(row.asked.leaveType).toLowerCase();
  const days = leaveDaysLabel(row.asked.days, today);
  return `You asked for ${type} leave on ${days}.${DIFFERS[row.difference] ?? ''}`;
}

/** The lines under the decision: Asked, Also (Q4), Part of (Q4) or Removed. */
function linesOf(row, today) {
  const lines = [];
  const asked = askedLine(row, today);
  if (asked) lines.push(asked);
  const also = (row.alsoFor ?? []).map((days) => leaveDaysLabel(days, today));
  if (also.length === 1) lines.push(`Also answers your request for ${also[0]}.`);
  if (also.length > 1) lines.push(`Also answers your requests for ${listWords(also)}.`);
  if (row.partOf) {
    lines.push(`Approved as part of your leave for ${leaveDaysLabel(row.partOf, today)}.`);
  }
  if (row.status === 'removed') lines.push('Approved, then removed.');
  return lines;
}

/** The reply line of a declined request: the decider's full name, as Today. */
function replyOf(row) {
  const reply = row.status === 'declined' ? row.reply?.trim() : '';
  if (!reply) return null;
  return `${row.decidedBy?.name ?? 'They'} said: “${reply}”`;
}

/**
 * Row words (Words, My leave).
 * @param {object} row a LeaveRow (CONTRACT 33, Modules) with its `amount`
 * @param {{ tz: string, today: string, approver: 'hr' | 'admin' | 'other-admin' | null,
 *   seen: { seenAt: Date | string } | null, seenReady: boolean, seenSince: string | null }} ctx
 *   seen = the earliest view by one of the person's approvers (seenForPerson), null for none
 * @returns {{ key: string, id: string, titleId: string, title: string, kind: string,
 *   reason: string | null, steps: Array<{ key: string, text: string }>, decision: { text: string,
 *   tone: 'marigold' | 'green' | 'neutral' }, lines: string[], reply: string | null,
 *   pill: { status: string, label: string, id: string }, cancelLabel: string | null,
 *   cancelLine: { id: number, days: string } | null }} id = the article's id; cancelLine = the
 *   Cancel dialog's line (LeaveAskCancelDialog), with cancelLabel only on a waiting request
 */
export function leaveRowView(row, ctx) {
  const id = `leave-${row.key}`;
  const title = leaveDaysLabel(row.days, ctx.today);
  const pill = PILLS[row.status] ?? PILLS.cancelled;
  const cancels = row.status === 'waiting' && row.canCancel !== false && row.requestId;
  return {
    key: row.key,
    id,
    titleId: `${id}-title`,
    title,
    kind: kindText(row),
    reason: row.reason?.trim() || null,
    steps: stepsOf(row, ctx),
    decision: { text: decisionText(row, ctx), tone: TONES[row.status] ?? 'neutral' },
    lines: linesOf(row, ctx.today),
    reply: replyOf(row),
    pill: { ...pill, id: `${id}-status` },
    cancelLabel: cancels ? `Cancel your leave request for ${title}` : null,
    cancelLine: cancels ? { id: row.requestId, days: title } : null,
  };
}
