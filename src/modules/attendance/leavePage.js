// My leave (CONTRACT 33, Q1 to Q20): the signed-in person's own leave on one page, every request
// they sent (Sick today and hours too) with its steps, and the leave HR marked for them, in one
// list placed by year (leavePageRows.js), with three numbers (leaveNumbers.js). Only people who
// can ask for leave have the page (canAsk); the sidebar item also needs someone to approve an
// Admin's asks. Every read names the person's own id and none selects HR's note
// (leaveAskPersonRepo.js); the type and pay come only from an entry. One read each: settings, the
// approver pools, firstLeaveYear and createdAtOf, then the entries, the requests, one holiday read
// and one check-in read. Before migrations 018 and 022 the page shows what exists (nothing).
import { addDays, formatClockShort, isWorkingDay, workDate } from '@/lib/time';
import { settings } from '@/modules/settings';
import { users } from '@/modules/users';
import { halfDayAt } from './calendar';
import { dayPersonOf } from './calendarReads';
import * as calendarRepo from './calendarRepo';
import * as writeRepo from './calendarWriteRepo';
import * as personRepo from './leaveAskPersonRepo';
import { leaveApproverOf } from './leaveAskReads';
import { approverOf, canAsk } from './leaveAskRules';
import { leaveNumbers } from './leaveNumbers';
import {
  STATUS_KEYS,
  countRows,
  filterRows,
  mergeLeave,
  orderRows,
  placeRows,
  rowYear,
  targetOf,
  yearWindow,
} from './leavePageRows';
import { guard018Read } from './migration018';
import { loadRecipientPools, pickWfhApprovers } from './recipients';
import { todayFor } from './rules';

// The Ask dialog's first day looks this far ahead for a working day (as today/todayLeave.js).
const LOOK_AHEAD_DAYS = 14;
const ID_RE = /^\d{1,15}$/;
const YEAR_RE = /^\d{4}$/;

/** A positive id from the address, or null (anything else is ignored, Q17). */
function idOf(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  const id = ID_RE.test(text) ? Number(text) : 0;
  return id > 0 ? id : null;
}

const given = (value) => typeof value === 'string' && value.trim() !== '';

/** Q13: `?year=` from firstYear to the current year; any other value is the current year. */
function yearOf(value, { firstYear, currentYear }) {
  const text = given(value) ? value.trim() : '';
  const year = YEAR_RE.test(text) ? Number(text) : 0;
  return year >= firstYear && year <= currentYear ? year : currentYear;
}

/** Q11: `?status=` as a filter key; 'waiting' in a past year, or anything else, is 'all'. */
function statusOf(value, isCurrent) {
  if (!STATUS_KEYS.includes(value)) return 'all';
  return value === 'waiting' && !isCurrent ? 'all' : value;
}

/** Q13: the earlier of the account's creation year and the year of the first leave row. */
function firstYearOf({ firstLeave, createdAt, tz, currentYear }) {
  const created = createdAt ? Number(workDate(tz, createdAt).slice(0, 4)) : currentYear;
  return Math.min(created, firstLeave ?? created, currentYear);
}

/**
 * The person's rows of a window: the entries first, then the requests placed in it or linked to
 * one of those entries (an approved request is placed by its entry's days, Q8).
 */
async function readRows({ userId, from, to, withWaiting }) {
  const entries = await personRepo.listEntriesOf({ userId, from, to });
  const entryIds = entries.map((entry) => Number(entry.id));
  const requests = await personRepo.listRequestsOf({ userId, from, to, entryIds, withWaiting });
  return mergeLeave({ requests, entries });
}

/** One holiday read over every row's days and the Ask dialog's next 14 days (Q14). */
async function holidaysFor(rows, today) {
  const days = rows.map((row) => row.days);
  const first = addDays(today, 1);
  const last = addDays(today, LOOK_AHEAD_DAYS);
  const from = days.reduce((min, item) => (item.fromDate < min ? item.fromDate : min), first);
  const to = days.reduce((max, item) => (item.toDate > max ? item.toDate : max), last);
  const list = await guard018Read(
    'calendar',
    () => calendarRepo.listHolidays(from, to),
    () => [],
  );
  return new Map(list.map((row) => [row.date, { id: row.id, name: row.name }]));
}

/** One check-in read for the window up to today (H33: a checked-in full leave day is present). */
async function checkInsFor({ userId, rows, year, currentYear, today }) {
  if (!rows.some((row) => row.entry?.days.part === 'full')) return new Set();
  const to = year < currentYear ? `${year}-12-31` : today;
  const found = await writeRepo.listCheckInDays({ userIds: [userId], from: `${year}-01-01`, to });
  return new Set(found.map((row) => row.workDate));
}

/** Q2: the Ask dialog's first day, the first working day after today that isn't a holiday. */
function nextDayOf(today, current, holidays) {
  for (let step = 1; step <= LOOK_AHEAD_DAYS; step += 1) {
    const date = addDays(today, step);
    if (isWorkingDay(date, current.workingDays ?? [], holidays)) return date;
  }
  return addDays(today, 1);
}

/**
 * Q2: what the Ask dialog opens with, or null without an approver or in a past year: its first
 * day and the half-day split ("2:00", the LeaveAsk `split`).
 */
function askOf({ user, approver, isCurrent, today, current, holidays }) {
  if (!approver || !isCurrent) return null;
  const split = formatClockShort(halfDayAt({ person: user, settings: current }));
  return { nextDay: nextDayOf(today, current, holidays), split };
}

/** The year, filter and deep-linked row the address asks for, once the rows are read (Q11, Q17). */
async function viewOf(input, { userId, firstYear, currentYear }) {
  const link = { requestId: idOf(input.request), entryId: idOf(input.entry) };
  const linked = Boolean(link.requestId || link.entryId);
  // A deep link without a year reads every year once, then shows the row's own year.
  const wide = linked && !given(input.year);
  const asked = wide ? currentYear : yearOf(input.year, { firstYear, currentYear });
  const window = wide ? { from: `${firstYear}-01-01`, to: null } : yearWindow(asked, currentYear);
  const rows = await readRows({ userId, ...window, withWaiting: asked >= currentYear });
  const found = linked ? targetOf(rows, link) : null;
  const year = wide && found ? rowYear(found, currentYear) : asked;
  return { rows, year, found };
}

/**
 * My leave (Q3 to Q20). One read each: settings, the approver pools, the entries, the requests,
 * firstLeaveYear, createdAtOf, one listHolidays (the rows' first day to the later of their last
 * day and today + 14) and one listCheckInDays.
 * @param {{ user: object, year?: string, status?: string, request?: string,
 *   entry?: string }} input the session user and the address
 * @returns {Promise<LeavePage | null>} null when canAsk(user) is false (the page redirects);
 *   LeavePage as CONTRACT 33 Modules: rows = the chosen filter's rows of the window in Q10's
 *   order, each with its amount; counts = every row of the window
 */
export async function getLeavePage({ user, ...input }) {
  if (!canAsk(user)) return null;
  const [current, pools, firstLeave, createdAt] = await Promise.all([
    settings.getAll(),
    loadRecipientPools(),
    personRepo.firstLeaveYear(user.id),
    users.createdAtOf(user.id),
  ]);
  const tz = current.timezone;
  const today = todayFor(current);
  const currentYear = Number(today.slice(0, 4));
  const firstYear = firstYearOf({ firstLeave, createdAt, tz, currentYear });
  const view = await viewOf(input, { userId: user.id, firstYear, currentYear });
  const { year } = view;
  const isCurrent = year >= currentYear;
  const placed = placeRows(view.rows, { year, currentYear, today });
  const target = view.found && placed.some((row) => row.key === view.found.key);
  const status = target ? 'all' : statusOf(input.status, isCurrent);
  const [holidays, checkedIn] = await Promise.all([
    holidaysFor(placed, today),
    checkInsFor({ userId: user.id, rows: placed, year, currentYear, today }),
  ]);
  const base = { person: dayPersonOf(user, tz), settings: current, holidays, checkedIn, today };
  const { numbers, amounts } = leaveNumbers({ ...base, rows: placed, year, currentYear });
  const rows = placed.map((row) => ({ ...row, amount: amounts.get(row.key) ?? null }));
  const approvers = pickWfhApprovers(pools, user);
  const approver = approverOf(user, approvers);
  return {
    year,
    firstYear,
    currentYear,
    today,
    tz,
    approver,
    approverIds: approvers.map((person) => Number(person.id)),
    numbers,
    counts: countRows(rows),
    status,
    rows: orderRows(filterRows(rows, status)),
    target: target ? view.found.key : null,
    ask: askOf({ user, approver, isCurrent, today, current, holidays }),
  };
}

/**
 * Q1: the My leave item: people who can ask, and an Admin only when another Admin can approve
 * (employees and HR always have someone, so only Admins read the pools).
 * @param {object} user the session user
 * @returns {Promise<boolean>}
 */
export async function hasLeavePage(user) {
  if (!canAsk(user)) return false;
  if (user.role !== 'admin') return true;
  return (await leaveApproverOf(user)) !== null;
}
