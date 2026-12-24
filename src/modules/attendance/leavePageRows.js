// My leave's rows (CONTRACT 33, Q4 to Q11), pure: the person's own requests and leave entries
// (leaveAskPersonRepo.js) as one list. A request and the entry it points at make one row; an entry
// no request points at is a Marked row; an approved request whose entry is gone is a Removed row.
// When several requests point at one entry (Mark leave answers every waiting request it covers),
// the earliest sent is the entry's row and each other one an Approved "part of" row. An approved
// row takes the entry's days (as HR approved them, or changed them since); every other row keeps
// the request's own. Rows carry the type and pay only from an entry, never HR's note.
import { firstNameOf } from '@/lib/text';
import { differenceOf } from './leaveAskRules';

/** The filter keys of `?status=` (Q11), in pill order. */
export const STATUS_KEYS = Object.freeze([
  'all',
  'waiting',
  'approved',
  'declined',
  'cancelled',
  'removed',
]);

const GROUP_RANK = { waiting: 0, coming: 1, earlier: 2 };

/** "Neha" from "Neha Gupta" (names in steps are first names, Words); "[PM name]" stays whole. */
const firstOf = firstNameOf;

/** The days of a row as leaveDaysText reads them. */
const daysOf = (row) => ({
  fromDate: row.fromDate,
  toDate: row.toDate,
  part: row.part,
  fromTime: row.fromTime ?? null,
  toTime: row.toTime ?? null,
});

/** The linked entry of a request row, from the join (requestRows, requestRowOf). */
const joinedEntryOf = (request) => ({
  id: Number(request.entryId),
  fromDate: request.entryFromDate,
  toDate: request.entryToDate,
  part: request.entryPart,
  fromTime: request.entryFromTime ?? null,
  toTime: request.entryToTime ?? null,
  leaveType: request.entryLeaveType,
  paid: request.entryPaid !== false,
});

const BLANK = {
  requestId: null,
  entryId: null,
  asked: null,
  entry: null,
  difference: null,
  typeChanged: false,
  alsoFor: [],
  partOf: null,
  amount: null,
  reason: null,
  createdAt: null,
  decidedAt: null,
  decidedBy: null,
  reply: null,
  marked: null,
  group: null,
  canCancel: false,
};

/** A request's own row (Q5): waiting, declined, cancelled, removed, or approved (filled in). */
function requestRow(request, status) {
  const days = daysOf(request);
  const decider = request.decidedBy ? request.deciderName : null;
  return {
    ...BLANK,
    key: `r${request.id}`,
    status,
    requestId: Number(request.id),
    days,
    asked: { days, leaveType: request.leaveType },
    reason: request.reason ?? null,
    createdAt: request.createdAt ?? null,
    decidedAt: status === 'waiting' ? null : (request.decidedAt ?? null),
    decidedBy: decider ? { first: firstOf(decider), name: decider } : null,
    reply: status === 'declined' ? (request.reply ?? null) : null,
    canCancel: status === 'waiting',
  };
}

/** The entry's own fields on its row (Q6): its days, type and pay. */
const entryOf = (entry) => ({
  days: daysOf(entry),
  leaveType: entry.leaveType,
  paid: entry.paid !== false,
});

/** The row of an entry and the earliest request it answers (Q4, Q7), with the Also days. */
function entryRow(request, entry, others) {
  const row = requestRow(request, 'approved');
  const days = daysOf(entry);
  return {
    ...row,
    entryId: entry.id,
    days,
    entry: entryOf(entry),
    difference: differenceOf(row.asked.days, days),
    typeChanged: request.leaveType !== entry.leaveType,
    alsoFor: others.map(daysOf),
  };
}

/** A later request the same entry answers (Q4): its own days, the entry's days as Part of. */
function partRow(request, entry) {
  return { ...requestRow(request, 'approved'), entryId: entry.id, partOf: daysOf(entry) };
}

/** An entry no request points at (Q5): Marked, with who marked it. */
function markedRow(entry) {
  return {
    ...BLANK,
    key: `e${entry.id}`,
    status: 'marked',
    entryId: Number(entry.id),
    days: daysOf(entry),
    entry: entryOf(entry),
    marked: { first: firstOf(entry.createdByName), at: entry.createdAt ?? null },
  };
}

const timeOf = (value) => (value ? new Date(value).getTime() : 0);
const bySent = (a, b) => timeOf(a.createdAt) - timeOf(b.createdAt) || a.id - b.id;

/** The status of a request that no entry answers now (Q5). */
const STATUS_OF = { waiting: 'waiting', approved: 'removed', declined: 'declined' };

/**
 * Q4 to Q7: requests and entries to rows, one per request plus one per entry no request points at.
 * @param {{ requests: object[], entries: object[] }} input listRequestsOf, listEntriesOf
 * @returns {LeaveRow[]} unordered, without amounts or groups (see the typedef in CONTRACT 33)
 */
export function mergeLeave({ requests, entries }) {
  const known = new Map(entries.map((entry) => [Number(entry.id), entry]));
  const linked = new Map();
  const rows = [];
  for (const request of [...requests].sort(bySent)) {
    if (request.status === 'approved' && request.entryId) {
      const id = Number(request.entryId);
      linked.set(id, [...(linked.get(id) ?? []), request]);
    } else {
      rows.push(requestRow(request, STATUS_OF[request.status] ?? 'cancelled'));
    }
  }
  for (const [id, asks] of linked) {
    const entry = known.get(id) ?? joinedEntryOf(asks[0]);
    const [first, ...others] = asks;
    rows.push(entryRow(first, { ...entry, id }, others));
    for (const other of others) rows.push(partRow(other, { ...entry, id }));
  }
  for (const entry of entries) if (!linked.has(Number(entry.id))) rows.push(markedRow(entry));
  return rows;
}

/** Q8: the days that place a row (an approved row's are the entry's, a part of row's too). */
const placeDays = (row) => row.partOf ?? row.days;

/**
 * Q9: a year's window, 1 Jan to 31 Dec; the current year has no end (later years show in it).
 * @param {number} year @param {number} currentYear
 * @returns {{ from: string, to: string | null }} to null = no end
 */
export function yearWindow(year, currentYear) {
  return { from: `${year}-01-01`, to: year >= currentYear ? null : `${year}-12-31` };
}

const inWindow = (days, { from, to }) => days.toDate >= from && (!to || days.fromDate <= to);

/** Q10: the group of a placed row; "part of" rows share their entry's days, so its group. */
function groupOf(row, today) {
  if (row.status === 'waiting') return 'waiting';
  const kept = row.entry || row.partOf;
  return kept && placeDays(row).toDate > today ? 'coming' : 'earlier';
}

/**
 * Q8, Q9: the rows of a window, with `group` set. The current year keeps every waiting row (a
 * waiting sick day of last year too); a past year never shows one.
 * @param {LeaveRow[]} rows @param {{ year: number, currentYear: number, today: string }} options
 * @returns {LeaveRow[]}
 */
export function placeRows(rows, { year, currentYear, today }) {
  const window = yearWindow(year, currentYear);
  const current = year >= currentYear;
  return rows
    .filter((row) => (row.status === 'waiting' ? current : inWindow(placeDays(row), window)))
    .map((row) => ({ ...row, group: groupOf(row, today) }));
}

const sentAt = (row) => timeOf(row.createdAt ?? row.marked?.at);
const idOf = (row) => row.requestId ?? row.entryId ?? 0;

/** Q10's order inside one group. */
function inGroup(a, b) {
  const [dayA, dayB] = [a.days.fromDate, b.days.fromDate];
  if (a.group === 'earlier') {
    return dayB.localeCompare(dayA) || sentAt(b) - sentAt(a) || idOf(b) - idOf(a);
  }
  return dayA.localeCompare(dayB) || sentAt(a) - sentAt(b) || idOf(a) - idOf(b);
}

/**
 * Q10: Waiting (soonest first day, then oldest sent), Coming up (soonest first day), Earlier
 * (newest first day, then newest sent); "part of" rows right after their entry's row, oldest sent
 * first. The same order with no headings in a past year or under one filter.
 * @param {LeaveRow[]} rows placed rows @returns {LeaveRow[]} a new array
 */
export function orderRows(rows) {
  const heads = new Set(rows.filter((row) => row.entry).map((row) => row.entryId));
  const follows = (row) => Boolean(row.partOf) && heads.has(row.entryId);
  const main = rows
    .filter((row) => !follows(row))
    .sort((a, b) => GROUP_RANK[a.group] - GROUP_RANK[b.group] || inGroup(a, b));
  const parts = rows.filter(follows).sort((a, b) => sentAt(a) - sentAt(b) || idOf(a) - idOf(b));
  return main.flatMap((row) =>
    row.entry ? [row, ...parts.filter((part) => part.entryId === row.entryId)] : [row],
  );
}

/** Q11: the filter a row counts under (Marked under approved). */
const filterOf = (row) => (row.status === 'marked' ? 'approved' : row.status);

/**
 * Q11: the rows of each filter; Marked counts under approved.
 * @param {LeaveRow[]} rows @returns {{ all: number, waiting: number, approved: number,
 *   declined: number, cancelled: number, removed: number }}
 */
export function countRows(rows) {
  const counts = {
    all: rows.length,
    waiting: 0,
    approved: 0,
    declined: 0,
    cancelled: 0,
    removed: 0,
  };
  for (const row of rows) counts[filterOf(row)] += 1;
  return counts;
}

/** Q11: the rows of one filter ('all' keeps every row). @returns {LeaveRow[]} */
export function filterRows(rows, status) {
  return status === 'all' ? rows : rows.filter((row) => filterOf(row) === status);
}

/**
 * Q17: the year a deep-linked row shows in: a waiting row the current year, else the year its
 * days end in (later years show in the current one).
 * @param {LeaveRow} row @param {number} currentYear @returns {number}
 */
export function rowYear(row, currentYear) {
  if (row.status === 'waiting') return currentYear;
  return Math.min(Number(placeDays(row).toDate.slice(0, 4)), currentYear);
}

/**
 * Q17: the row of `?request=` or `?entry=` (the person's own rows only; `?entry=` picks the
 * entry's row, the earliest request of a shared entry).
 * @param {LeaveRow[]} rows @param {{ requestId?: number | null, entryId?: number | null }} link
 * @returns {LeaveRow | null}
 */
export function targetOf(rows, { requestId = null, entryId = null }) {
  if (requestId) return rows.find((row) => row.requestId === requestId) ?? null;
  if (entryId) return rows.find((row) => row.entryId === entryId && !row.partOf) ?? null;
  return null;
}
