// Shapes the "Leave requests" card on Attendance (CONTRACT 30, item 1), for HR and Admins: the
// waiting requests (soonest first day, then the oldest sent) with Decline and Approve, then the
// ones handled in the last 7 days. Also the people whose waiting request covers a date, for the
// Everyone table's "Asked for leave" line (no extra query). Pure (no database or server
// modules), so the wording is unit tested; attendanceData.js loads the list. Reuses the WFH
// card's sent label, own-request note and handled line, with their days in another year gaining
// that year (`withYear`, CONTRACT 30 Copy: "Sent Tue, 15 Dec 2026 at 10:12"). Leave by hours
// (CONTRACT 32): the days text with the times, the times for Approve, and askedOn's request.
import { LEAVE_TYPE_LABELS } from '@/modules/attendance/calendar';
import { leaveDaysLabel } from './leaveForm';
import { handledLine, ownRequestNote, sentLabel } from './wfhCard';

const time = (value) => (value ? new Date(value).getTime() : 0);
const covers = (request, date) => request.fromDate <= date && date <= request.toDate;

function person(request) {
  const { id, name, initials, role, status, avatarUrl } = request.user;
  return { id, name, initials, role, status, avatarUrl };
}

/** "Today" (blue) when it covers today, "Past" (neutral) when its last day is over, else null. */
function tagOf(request, today) {
  if (covers(request, today)) return { label: 'Today', tone: 'blue' };
  if (request.toDate < today) return { label: 'Past', tone: 'neutral' };
  return null;
}

function waitingTile(request, { viewer, tz, today }) {
  const own = request.user.id === viewer.id;
  return {
    id: request.id,
    user: person(request),
    days: leaveDaysLabel(request, today),
    kind: `${LEAVE_TYPE_LABELS[request.leaveType] ?? 'Other'} leave`,
    reason: request.reason ?? null,
    sent: sentLabel(request.createdAt, tz, today, { withYear: true }),
    tag: tagOf(request, today),
    own,
    ownNote: own ? ownRequestNote(viewer) : null,
    // What the dialogs need: Approve opens Mark leave prefilled from these.
    request: {
      id: request.id,
      user: { id: request.user.id, name: request.user.name },
      fromDate: request.fromDate,
      toDate: request.toDate,
      part: request.part,
      fromTime: request.fromTime ?? null,
      toTime: request.toTime ?? null,
      leaveType: request.leaveType,
      reason: request.reason ?? null,
    },
  };
}

function handledRow(request, { viewer, tz, today }) {
  // An approved request shows the days HR marked (they may differ from the ask).
  const days = leaveDaysLabel(
    request.status === 'approved' && request.entry ? request.entry : request,
    today,
  );
  const line = handledLine(
    {
      status: request.status,
      user: request.user,
      handledBy: request.decidedBy,
      handledAt: request.decidedAt,
      declineReason: request.reply,
    },
    { viewerId: viewer.id, tz, today, withYear: true },
  );
  return { id: request.id, user: person(request), days, status: request.status, line };
}

/**
 * The card's data, or null when there is nothing to show (no waiting request and nothing handled
 * in the last 7 days: the card is left out).
 * @param {{ items: object[], total: number, waiting: number } | null} list
 *   attendance.listLeaveRequests({ viewer, limit: 30 }) (null before migration 022)
 * @param {{ viewer: { id: number, role: string }, tz: string, today: string }} ctx
 * @returns {{ waiting: number, pending: object[], handled: object[], more: number,
 *   askedOn: (date: string) => Map<number, object>, today: string } | null} waiting = the Badge
 *   number (never the viewer's own); pending = the waiting tiles; more = rows cut by the limit;
 *   askedOn(date) = each person whose waiting request covers that date, to that request (its
 *   part and times: "Asked for leave, 4:00 PM to 5:00 PM", CONTRACT 32 H45); today = the
 *   company's date (Approve's dialog writes its days with it; days in another year gain their
 *   year)
 */
export function leaveRequestsCard(list, { viewer, tz, today }) {
  if (!list || !list.items?.length) return null;
  const waitingItems = list.items
    .filter((request) => request.status === 'waiting')
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate) || time(a.createdAt) - time(b.createdAt));
  const handled = list.items
    .filter((request) => request.status !== 'waiting')
    .sort((a, b) => time(b.decidedAt) - time(a.decidedAt))
    .map((request) => handledRow(request, { viewer, tz, today }));
  return {
    waiting: list.waiting ?? 0,
    pending: waitingItems.map((request) => waitingTile(request, { viewer, tz, today })),
    handled,
    more: Math.max(0, (list.total ?? 0) - list.items.length),
    today,
    askedOn: (date) =>
      new Map(
        waitingItems
          .filter((request) => covers(request, date))
          .map((request) => [request.user.id, request]),
      ),
  };
}
