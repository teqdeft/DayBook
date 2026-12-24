// The words of the Requests page (CONTRACT 33, Words, Requests): a waiting RequestItem to its card
// (kind tag, day tag, title, the correction's detail, reason, when it was sent, New and "Seen by
// Neha"), a handled one to its row ("Harsh Vardhan, leave for Fri, 1 Jan 2027" / "Declined by
// Neha, yesterday at 11:35" with its pill), and the empty words of each view and type. Pure and
// client-safe (RequestsList, HandledList and RecentlyHandled use it), so it is unit tested. The
// day tag has its own lines here: a file under requests/ never imports the Attendance card's
// leave helpers (the word rule of tests/unit/leaveAskPrivacy.test.js).
import { firstNameOf } from '@/lib/text';
import { formatDayMonthShort, formatDayShort } from '@/lib/time';
import { formatDayRange } from '@/modules/attendance/wording';
import { leaveDaysLabel } from '@/app/(app)/attendance/leaveForm';
import { sentLabel } from '@/app/(app)/attendance/wfhCard';

/** The kind tag of each card (Look: Leave pink, Work from home violet, Correction orange). */
const KIND_TAGS = Object.freeze({
  leave: { label: 'Leave', tone: 'pink' },
  wfh: { label: 'Work from home', tone: 'violet' },
  correction: { label: 'Correction', tone: 'orange' },
  edit: { label: 'Report edit', tone: 'primary' },
  project: { label: 'Project request', tone: 'teal' },
});

/** What a correction asks for: its card title and its handled row. */
const CORRECTION_WORDS = Object.freeze({
  check_in: { ask: 'Asked to fix the check-in for', row: 'check-in for' },
  check_out: { ask: 'Asked to fix the check-out for', row: 'check-out for' },
  missing_day: { ask: 'Asked to add a missed day for', row: 'missed day for' },
});

/** The handled pills (Approved and Created green; the rest neutral, StatusCell's fills). */
const HANDLED_LABELS = Object.freeze({
  approved: 'Approved',
  declined: 'Declined',
  cancelled: 'Cancelled',
  created: 'Created',
  expired: 'Expired',
});

const HANDLED_VERBS = Object.freeze({
  approved: 'Approved',
  declined: 'Declined',
  cancelled: 'Cancelled',
  created: 'Created',
});

/** Waiting, empty (HR and Admin; edits and projects keep 1.15's words). */
const WAITING_EMPTY = Object.freeze({
  all: ['You are all caught up', 'Requests from your team show up here.'],
  leave: ['No leave requests waiting', 'Leave requests from your team show up here.'],
  wfh: [
    'No work from home requests waiting',
    'Work from home requests from your team show up here.',
  ],
  correction: ['No corrections waiting', 'Attendance corrections from your team show up here.'],
  edit: ['No report edits waiting', 'Edit requests from your team show up here.'],
  project: [
    'No new project requests',
    'When someone asks for a missing project, it shows up here.',
  ],
});

/** The PM's All (1.15, `RequestsView.jsx` emptyCopy). */
const PM_ALL_EMPTY = [
  'You are all caught up',
  'Report edits and new project requests show up here.',
];

const HANDLED_EMPTY = Object.freeze({
  all: 'Nothing handled in the last 30 days.',
  leave: 'No leave requests handled in the last 30 days.',
  wfh: 'No work from home requests handled in the last 30 days.',
  correction: 'No corrections handled in the last 30 days.',
  edit: 'No report edits handled in the last 30 days.',
  project: 'No project requests handled in the last 30 days.',
});

/** The card's ids (Q35): the article and its title. */
export const cardIdOf = (key) => `request-${key}`;
export const titleIdOf = (key) => `request-${key}-title`;

// The first word of a name ("Neha" of "Neha Gupta"), as in every step of CONTRACT 33; a
// placeholder like "[PM name]" stays whole (lib/text.js).
export { firstNameOf };

/** Words `{when}`: "today at 10:12", "Mon, 21 Dec at 9:30", "Mon, 14 Dec 2025 at 11:05". */
function whenOf(at, tz, today) {
  return sentLabel(at, tz, today, { withYear: true }).replace(/^Sent /, '');
}

/** "Neha", "Neha and Anjali", "Neha, Anjali and 2 more" (Q24, earliest first). */
export function namesText(names) {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/** A day in the year rule of CONTRACT 30: "Wed, 23 Dec", "Wed, 31 Dec 2025". */
const dayText = (date, today) => formatDayRange(date, date, today);

/** The leave's days: an approved one shows the days HR marked (the entry), else the asked days. */
function leaveDays(detail, today, { approved = false } = {}) {
  return leaveDaysLabel(approved && detail.entry ? detail.entry : detail, today);
}

/**
 * The day tag: leave "Today" blue (it covers today) or "Past" neutral (its last day is over), work
 * from home "Today" blue; else null.
 * @param {{ kind: string, detail: { fromDate?: string, toDate?: string } }} item
 * @param {string} today the company's date
 * @returns {{ label: string, tone: string } | null}
 */
export function dayTagOf(item, today) {
  if (item.kind !== 'leave' && item.kind !== 'wfh') return null;
  const { fromDate, toDate } = item.detail ?? {};
  if (!fromDate || !toDate) return null;
  if (fromDate <= today && today <= toDate) return { label: 'Today', tone: 'blue' };
  if (item.kind === 'leave' && toDate < today) return { label: 'Past', tone: 'neutral' };
  return null;
}

/** The card title per kind (Words, Requests). */
function cardTitle(item, today) {
  const detail = item.detail ?? {};
  if (item.kind === 'leave') {
    return `Asked for ${detail.leaveType} leave on ${leaveDays(detail, today)}`;
  }
  if (item.kind === 'wfh') {
    return `Asked to work from home on ${formatDayRange(detail.fromDate, detail.toDate, today)}`;
  }
  if (item.kind === 'correction') {
    const words = CORRECTION_WORDS[detail.type] ?? CORRECTION_WORDS.check_in;
    return `${words.ask} ${dayText(detail.workDate, today)}`;
  }
  if (item.kind === 'edit')
    return `Wants to edit the report for ${formatDayShort(detail.workDate)}`;
  return `Asked to add a project: ${detail.name}`;
}

/** The reason box: theirs (a project request's note). */
function reasonOf(item) {
  const text = item.kind === 'project' ? item.detail?.note : item.detail?.reason;
  return text ? String(text) : null;
}

/**
 * A waiting RequestItem to card words (Words, Requests).
 * @param {{ kind: string, id: number, key: string, createdAt: Date | string, detail: object }} item
 *   a RequestItem (requests.listFor)
 * @param {{ tz: string, today: string, seen?: { ready: boolean, byKey: Record<string, { mine:
 *   boolean, others: string[] }> } }} ctx seen = listFor's `seen` (off before 024)
 * @returns {{ id: string, titleId: string, key: string, tag: { label: string, tone: string },
 *   dayTag: { label: string, tone: string } | null, title: string, detail: string | null,
 *   reason: string | null, sent: string, seenBy: string | null, isNew: boolean }}
 */
export function requestCardView(item, { tz, today, seen }) {
  const key = item.key ?? `${item.kind}-${item.id}`;
  const ready = Boolean(seen?.ready);
  const mine = ready ? seen.byKey?.[key] : null;
  const others = ready ? (mine?.others ?? []) : [];
  return {
    id: cardIdOf(key),
    titleId: titleIdOf(key),
    key,
    tag: KIND_TAGS[item.kind] ?? KIND_TAGS.project,
    dayTag: dayTagOf(item, today),
    title: cardTitle(item, today),
    detail: item.kind === 'correction' ? (item.detail?.summary ?? null) : null,
    reason: reasonOf(item),
    sent: sentLabel(item.createdAt, tz, today, { withYear: true }),
    seenBy: others.length > 0 ? `Seen by ${namesText(others)}` : null,
    isNew: ready && !mine?.mine,
  };
}

/** Line 1 of a handled row: "Harsh Vardhan, leave for Thu, 31 Dec, first half". */
function handledText(item, today) {
  const detail = item.detail ?? {};
  const name = item.person?.name ?? '';
  if (item.kind === 'leave') {
    return `${name}, leave for ${leaveDays(detail, today, { approved: item.status === 'approved' })}`;
  }
  if (item.kind === 'wfh') {
    return `${name}, work from home for ${formatDayRange(detail.fromDate, detail.toDate, today)}`;
  }
  if (item.kind === 'correction') {
    const words = CORRECTION_WORDS[detail.type] ?? CORRECTION_WORDS.check_in;
    return `${name}, ${words.row} ${dayText(detail.workDate, today)}`;
  }
  if (item.kind === 'edit') return `${name}, report for ${formatDayMonthShort(detail.workDate)}`;
  return `${name}, project ${detail.projectName ?? detail.name}`;
}

/** Line 2: "Approved by Neha, Tue, 15 Dec at 9:40", "Cancelled by Meena, …", "Not decided in time". */
function handledLine(item, { tz, today, viewerId }) {
  if (item.status === 'expired') return 'Not decided in time';
  // A cancelled request was cancelled by its person (WFH stores them as its handler).
  const actor = item.decidedBy ?? (item.status === 'cancelled' ? item.person : null);
  const by = actor ? ` by ${actor.id === viewerId ? 'you' : firstNameOf(actor.name)}` : '';
  const when = item.decidedAt ? `, ${whenOf(item.decidedAt, tz, today)}` : '';
  return `${HANDLED_VERBS[item.status] ?? 'Declined'}${by}${when}`;
}

/**
 * A handled RequestItem to its row (Handled, Recently handled).
 * @param {object} item a RequestItem whose status isn't 'waiting'
 * @param {{ tz: string, today: string, viewerId: number }} ctx
 * @returns {{ text: string, line: string, pill: { status: string, label: string } }}
 */
export function handledRowView(item, { tz, today, viewerId }) {
  const status = Object.hasOwn(HANDLED_LABELS, item.status) ? item.status : 'declined';
  return {
    text: handledText(item, today),
    line: handledLine({ ...item, status }, { tz, today, viewerId }),
    pill: { status, label: HANDLED_LABELS[status] },
  };
}

/**
 * Q32, Q37: the empty words of a view and type.
 * @param {{ view: 'waiting' | 'handled', kind: string | null, role: string }} input kind null =
 *   All; role 'pm' keeps 1.15's All words
 * @returns {{ title: string, body: string | null }} Handled has one sentence (title)
 */
export function emptyWords({ view, kind, role }) {
  if (view === 'handled') {
    return { title: HANDLED_EMPTY[kind] ?? HANDLED_EMPTY.all, body: null };
  }
  const [title, body] =
    !kind && role === 'pm' ? PM_ALL_EMPTY : (WAITING_EMPTY[kind] ?? WAITING_EMPTY.all);
  return { title, body };
}

/** "12 requests", "1 request": the Handled card's count. */
export function requestCount(count) {
  return `${count} ${count === 1 ? 'request' : 'requests'}`;
}

/** What each kind's card, row and action buttons read of `detail` (nothing else leaves the server). */
const DETAIL_FIELDS = Object.freeze({
  leave: ['fromDate', 'toDate', 'part', 'fromTime', 'toTime', 'leaveType', 'reason'],
  wfh: ['fromDate', 'toDate', 'reason'],
  correction: ['type', 'workDate', 'reason', 'summary'],
  edit: ['workDate', 'reason'],
  project: ['name', 'note', 'projectName', 'hasEntries'],
});

const DAYS_FIELDS = ['fromDate', 'toDate', 'part', 'fromTime', 'toTime'];

const pick = (source, fields) =>
  Object.fromEntries(fields.map((field) => [field, source?.[field] ?? null]));

/**
 * A RequestItem as the page sends it to the browser: the person, the times and the few detail
 * fields the cards use. A correction's attendance row (with its IP addresses), a leave's reply
 * and the rest of the reads stay on the server.
 * @param {object} item a RequestItem (requests.listFor)
 * @returns {object} the same shape with a smaller `detail`
 */
export function clientItem(item) {
  const person = item.person ?? {};
  const detail = pick(item.detail, DETAIL_FIELDS[item.kind] ?? []);
  if (item.kind === 'leave')
    detail.entry = item.detail?.entry ? pick(item.detail.entry, DAYS_FIELDS) : null;
  return {
    kind: item.kind,
    id: item.id,
    key: item.key ?? `${item.kind}-${item.id}`,
    person: pick(person, ['id', 'name', 'initials', 'designation', 'avatarUrl', 'role', 'status']),
    createdAt: item.createdAt ?? null,
    status: item.status,
    decidedAt: item.decidedAt ?? null,
    decidedBy: item.decidedBy ? { id: item.decidedBy.id, name: item.decidedBy.name ?? null } : null,
    detail,
  };
}
