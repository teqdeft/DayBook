// My leave's list and header words (CONTRACT 33, Words "My leave", Rules Q9 to Q13 and Q20): the
// status pills with their counts and links, the groups (Waiting, Coming up, Earlier) in the
// current year's All view, 20 rows at a time across the groups, the list title and empty words,
// the year switch, the subtitle, how often the page refreshes, the list's key and who the waiting
// words name. Pure and client-safe; the server (attendance.getLeavePage) has already filtered and
// ordered the rows (Q10, Q11).

/** The filters, in pill order (Q11). */
export const STATUSES = Object.freeze([
  'all',
  'waiting',
  'approved',
  'declined',
  'cancelled',
  'removed',
]);

/** Rows shown at first, and added by each Show more (Q12). */
export const PAGE_SIZE = 20;

const LABELS = {
  all: 'All',
  waiting: 'Waiting',
  approved: 'Approved',
  declined: 'Declined',
  cancelled: 'Cancelled',
  removed: 'Removed',
};

/** Q10: the groups of the current year's All view, in order. */
const GROUPS = [
  ['waiting', 'Waiting'],
  ['coming', 'Coming up'],
  ['earlier', 'Earlier'],
];

const EMPTY_NOW = {
  waiting: 'Nothing waiting.',
  approved: 'No approved leave yet.',
  declined: 'No declined requests.',
  cancelled: 'No cancelled requests.',
  removed: 'No removed leave.',
};

const EMPTY_PAST = {
  approved: 'No approved leave in {year}.',
  declined: 'No declined requests in {year}.',
  cancelled: 'No cancelled requests in {year}.',
  removed: 'No removed leave in {year}.',
};

/** Q11: a filter the page knows, and never `waiting` in a past year (both read as All). */
export function shownStatus(status, isCurrent) {
  if (!STATUSES.includes(status)) return 'all';
  return status === 'waiting' && !isCurrent ? 'all' : status;
}

/**
 * The page's address: `/leave`, `/leave?status=waiting`, `/leave?year=2025&status=declined`
 * (the current year has no `year`, All no `status`).
 * @param {{ year?: number | null, status?: string }} [input] year null or absent = the current one
 */
export function leaveHref({ year = null, status = 'all' } = {}) {
  const query = new URLSearchParams();
  if (year) query.set('year', String(year));
  if (status && status !== 'all') query.set('status', status);
  const text = query.toString();
  return text ? `/leave?${text}` : '/leave';
}

/** Q11: whether a row shows under a filter (Marked counts as Approved). */
export function inFilter(row, status) {
  if (status === 'all') return true;
  if (status === 'approved') return row.status === 'approved' || row.status === 'marked';
  return row.status === status;
}

/**
 * Q11: the pills. All always; another one when its count is above 0 or it is the chosen one
 * (then `(0)`); links that keep the year.
 * @param {{ all: number, waiting: number, approved: number, declined: number,
 *   cancelled: number, removed: number }} counts getLeavePage's counts (the window's rows)
 * @param {{ status: string, year: number, isCurrent: boolean }} input
 * @returns {Array<{ value: string, label: string, href: string }>}
 */
export function filterItems(counts, { status, year, isCurrent }) {
  const chosen = shownStatus(status, isCurrent);
  return STATUSES.filter((key) => key === 'all' || (counts?.[key] ?? 0) > 0 || key === chosen)
    .filter((key) => isCurrent || key !== 'waiting')
    .map((key) => ({
      value: key,
      label: `${LABELS[key]} (${counts?.[key] ?? 0})`,
      href: leaveHref({ year: isCurrent ? null : year, status: key }),
    }));
}

/**
 * Q10: rows to `[{ group, heading, rows }]`: the three groups of the current year's All view
 * (none empty), else one untitled group, in the server's order.
 * @param {object[]} rows LeaveRow[] (ordered) @param {{ status: string, isCurrent: boolean }} input
 * @returns {Array<{ group: string | null, heading: string | null, rows: object[] }>}
 */
export function groupRows(rows, { status, isCurrent }) {
  const chosen = shownStatus(status, isCurrent);
  const shown = (rows ?? []).filter((row) => inFilter(row, chosen));
  if (chosen !== 'all' || !isCurrent) return [{ group: null, heading: null, rows: shown }];
  return GROUPS.map(([group, heading]) => ({
    group,
    heading,
    rows: shown.filter((row) => row.group === group),
  })).filter((group) => group.rows.length > 0);
}

/**
 * Q12: the first `limit` rows across the groups (a group cut short keeps its heading; a group
 * with nothing left is dropped).
 * @returns {{ groups: Array<{ group, heading, rows }>, shown: number, total: number }}
 */
export function pageGroups(groups, limit) {
  let left = limit;
  const kept = [];
  for (const group of groups) {
    if (left <= 0) break;
    const rows = group.rows.slice(0, left);
    left -= rows.length;
    if (rows.length > 0 || group.group === null) kept.push({ ...group, rows });
  }
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0);
  return { groups: kept, shown: Math.min(limit, total), total };
}

/**
 * Q17: how many rows to reveal so the deep-linked row shows: whole pages of 20.
 * @param {Array<{ rows: object[] }>} groups groupRows() @param {string | null} target a row key
 * @returns {number} at least PAGE_SIZE
 */
export function revealLimit(groups, target) {
  const keys = groups.flatMap((group) => group.rows.map((row) => row.key));
  const index = target ? keys.indexOf(target) : -1;
  return index < 0 ? PAGE_SIZE : Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE;
}

/** "Showing 20 of 34" beside Show more (the rows of the chosen filter). */
export function showingText(shown, total) {
  return `Showing ${shown} of ${total}`;
}

/**
 * Words: the list title, and the empty words: All's EmptyState (title and body), or one
 * filter's sentence (emptyTitle null).
 * @param {{ status: string, year: number, isCurrent: boolean }} input
 * @returns {{ title: string, emptyTitle: string | null, emptyText: string }}
 */
export function listWords({ status, year, isCurrent }) {
  const chosen = shownStatus(status, isCurrent);
  if (chosen === 'all') {
    return isCurrent
      ? {
          title: 'Your leave',
          emptyTitle: 'No leave yet',
          emptyText: 'Leave you ask for, and leave marked for you, shows here.',
        }
      : {
          title: 'Your leave',
          emptyTitle: `No leave in ${year}`,
          emptyText: 'Nothing was asked for or marked that year.',
        };
  }
  const text = isCurrent ? EMPTY_NOW[chosen] : EMPTY_PAST[chosen].replace('{year}', year);
  return { title: LABELS[chosen], emptyTitle: null, emptyText: text };
}

/** Words, the subtitle: "Your leave from 1 Jan 2026"; a past year "Your leave in 2025". */
export function leaveSubtitle({ year, isCurrent }) {
  return isCurrent ? `Your leave from 1 Jan ${year}` : `Your leave in ${year}`;
}

/**
 * Q13: the year switch (DateSwitcher props): "2026", arrows "Leave in 2025" and "Leave in 2027";
 * ‹ off on the first year, › off on the current year (no href: aria-disabled).
 * @param {{ year: number, firstYear: number, currentYear: number }} input
 * @returns {{ label: string, prevHref: string | null, nextHref: string | null,
 *   prevLabel: string, nextLabel: string }}
 */
export function yearSwitch({ year, firstYear, currentYear }) {
  const hrefOf = (to) => leaveHref({ year: to === currentYear ? null : to });
  return {
    label: String(year),
    prevHref: year > firstYear ? hrefOf(year - 1) : null,
    nextHref: year < currentYear ? hrefOf(year + 1) : null,
    prevLabel: `Leave in ${year - 1}`,
    nextLabel: `Leave in ${year + 1}`,
  };
}

/**
 * Q20: AutoRefresh's seconds: 30 while a request waits (a decision shows within about 30
 * seconds), else 60.
 * @param {object[]} rows the shown rows
 * @param {{ waiting?: number }} [counts] the window's counts: a waiting request outside the
 *   chosen filter counts too
 * @returns {30 | 60}
 */
export function refreshSeconds(rows, counts = {}) {
  const waits = (rows ?? []).some((row) => row.status === 'waiting') || (counts.waiting ?? 0) > 0;
  return waits ? 30 : 60;
}

/**
 * The list's key below the pills: a new year, filter or deep link starts the list afresh (20 rows,
 * its own deep link and Cancel); the pills are outside it, so they keep the focus.
 * @param {{ year: number, status: string, target: string | null }} input
 * @returns {string} "2026-declined-", "2026-all-r41"
 */
export function listKey({ year, status, target }) {
  return `${year}-${status}-${target ?? ''}`;
}

/**
 * Who the page's waiting words name (the Waiting step, the Waiting number and the Cancel dialog):
 * getLeavePage's approver. An Admin's approver is null when no other Admin is active (the only
 * Admin, or the other one deactivated after the ask); their words stay "another Admin", the only
 * role that can ever decide it (HR never sees an Admin's request), never askWords' HR default.
 * @param {'hr' | 'admin' | 'other-admin' | null} approver getLeavePage's
 * @param {{ role?: string }} user the session user
 * @returns {'hr' | 'admin' | 'other-admin' | null}
 */
export function wordsApprover(approver, user) {
  if (approver) return approver;
  return user?.role === 'admin' ? 'other-admin' : null;
}
