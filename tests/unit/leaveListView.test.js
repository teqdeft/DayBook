// My leave's list words (CONTRACT 33, Words "My leave"; Rules Q10 to Q13, Q17, Q20): the groups
// only in the current year's All view and never an empty one, one untitled group under a filter
// or in a past year; the pills (All always, the others with a count or when chosen, the chosen
// one at (0), `waiting` in a past year falling back to All) and their links; 20 rows at a time
// across the groups and the deep link's pages; the titles and the empty words; the year switch,
// the subtitle and the refresh seconds.
import { describe, expect, it } from 'vitest';
import {
  PAGE_SIZE,
  filterItems,
  groupRows,
  leaveHref,
  leaveSubtitle,
  listWords,
  pageGroups,
  refreshSeconds,
  revealLimit,
  shownStatus,
  showingText,
  yearSwitch,
} from '@/app/(app)/leave/leaveListView';

/** The mock's Harsh 2026 set (shot 03), as getLeavePage orders it. */
const HARSH = [
  { key: 'r41', status: 'waiting', group: 'waiting' },
  { key: 'r38', status: 'approved', group: 'coming' },
  { key: 'r36', status: 'approved', group: 'coming' },
  { key: 'r39', status: 'declined', group: 'earlier' },
  { key: 'e17', status: 'marked', group: 'earlier' },
  { key: 'r35', status: 'approved', group: 'earlier' },
  { key: 'r31', status: 'cancelled', group: 'earlier' },
  { key: 'r29', status: 'removed', group: 'earlier' },
  { key: 'r22', status: 'approved', group: 'earlier' },
];
const COUNTS = { all: 9, waiting: 1, approved: 5, declined: 1, cancelled: 1, removed: 1 };
const keysOf = (groups) => groups.map((group) => group.rows.map((row) => row.key));

describe('groupRows [Q10]', () => {
  it("heads the current year's All view Waiting, Coming up, Earlier in the server's order", () => {
    const groups = groupRows(HARSH, { status: 'all', isCurrent: true });
    expect(groups.map((group) => group.heading)).toEqual(['Waiting', 'Coming up', 'Earlier']);
    expect(keysOf(groups)).toEqual([
      ['r41'],
      ['r38', 'r36'],
      ['r39', 'e17', 'r35', 'r31', 'r29', 'r22'],
    ]);
  });

  it('leaves out a group without rows', () => {
    const groups = groupRows(
      HARSH.filter((row) => row.group !== 'coming'),
      { status: 'all', isCurrent: true },
    );
    expect(groups.map((group) => group.group)).toEqual(['waiting', 'earlier']);
    expect(groupRows([], { status: 'all', isCurrent: true })).toEqual([]);
  });

  it('has one untitled group in a past year and under one filter', () => {
    const past = groupRows(HARSH.slice(1), { status: 'all', isCurrent: false });
    expect(past).toHaveLength(1);
    expect(past[0]).toMatchObject({ group: null, heading: null });
    const approved = groupRows(HARSH, { status: 'approved', isCurrent: true });
    expect(approved).toHaveLength(1);
    expect(approved[0].heading).toBeNull();
    expect(keysOf(approved)).toEqual([['r38', 'r36', 'e17', 'r35', 'r22']]);
    expect(groupRows([], { status: 'waiting', isCurrent: true })).toEqual([
      { group: null, heading: null, rows: [] },
    ]);
  });
});

describe('filterItems [Q11]', () => {
  it('shows every pill with a count, All first, as links', () => {
    expect(filterItems(COUNTS, { status: 'all', year: 2026, isCurrent: true })).toEqual([
      { value: 'all', label: 'All (9)', href: '/leave' },
      { value: 'waiting', label: 'Waiting (1)', href: '/leave?status=waiting' },
      { value: 'approved', label: 'Approved (5)', href: '/leave?status=approved' },
      { value: 'declined', label: 'Declined (1)', href: '/leave?status=declined' },
      { value: 'cancelled', label: 'Cancelled (1)', href: '/leave?status=cancelled' },
      { value: 'removed', label: 'Removed (1)', href: '/leave?status=removed' },
    ]);
  });

  it('hides a pill at 0 unless it is the chosen one, which stays at (0) [Q16]', () => {
    const counts = { all: 4, waiting: 0, approved: 4, declined: 0, cancelled: 0, removed: 0 };
    const labels = (status) =>
      filterItems(counts, { status, year: 2026, isCurrent: true }).map((item) => item.label);
    expect(labels('all')).toEqual(['All (4)', 'Approved (4)']);
    expect(labels('waiting')).toEqual(['All (4)', 'Waiting (0)', 'Approved (4)']);
  });

  it('keeps the year in a past year and lets waiting fall back to All', () => {
    const counts = { all: 6, waiting: 0, approved: 5, declined: 1, cancelled: 0, removed: 0 };
    const items = filterItems(counts, { status: 'waiting', year: 2025, isCurrent: false });
    expect(items).toEqual([
      { value: 'all', label: 'All (6)', href: '/leave?year=2025' },
      { value: 'approved', label: 'Approved (5)', href: '/leave?year=2025&status=approved' },
      { value: 'declined', label: 'Declined (1)', href: '/leave?year=2025&status=declined' },
    ]);
    expect(shownStatus('waiting', false)).toBe('all');
    expect(shownStatus('waiting', true)).toBe('waiting');
    expect(shownStatus('later', true)).toBe('all');
  });

  it('builds the addresses', () => {
    expect(leaveHref()).toBe('/leave');
    expect(leaveHref({ year: 2025 })).toBe('/leave?year=2025');
    expect(leaveHref({ status: 'removed' })).toBe('/leave?status=removed');
  });
});

describe('paging [Q12, Q17]', () => {
  const many = Array.from({ length: 45 }, (_, i) => ({
    key: `r${i + 1}`,
    status: i < 3 ? 'waiting' : 'approved',
    group: i < 3 ? 'waiting' : 'earlier',
  }));
  const groups = groupRows(many, { status: 'all', isCurrent: true });

  it('shows 20 rows across the groups, then 20 more', () => {
    const first = pageGroups(groups, PAGE_SIZE);
    expect(first.shown).toBe(20);
    expect(first.total).toBe(45);
    expect(first.groups.map((group) => group.rows.length)).toEqual([3, 17]);
    expect(pageGroups(groups, 40).groups.map((group) => group.rows.length)).toEqual([3, 37]);
    expect(pageGroups(groups, 60).shown).toBe(45);
    expect(showingText(20, 34)).toBe('Showing 20 of 34');
  });

  it("drops a group the page doesn't reach", () => {
    const first = pageGroups(groups, 2);
    expect(first.groups.map((group) => group.group)).toEqual(['waiting']);
  });

  it('reveals whole pages until the deep-linked row shows', () => {
    expect(revealLimit(groups, null)).toBe(20);
    expect(revealLimit(groups, 'r20')).toBe(20);
    expect(revealLimit(groups, 'r21')).toBe(40);
    expect(revealLimit(groups, 'r45')).toBe(60);
    expect(revealLimit(groups, 'e99')).toBe(20);
  });
});

describe('listWords', () => {
  it('titles the list Your leave for All, else the filter', () => {
    expect(listWords({ status: 'all', year: 2026, isCurrent: true }).title).toBe('Your leave');
    expect(listWords({ status: 'declined', year: 2026, isCurrent: true }).title).toBe('Declined');
  });

  it('has the empty state of All, this year and a past one', () => {
    expect(listWords({ status: 'all', year: 2026, isCurrent: true })).toEqual({
      title: 'Your leave',
      emptyTitle: 'No leave yet',
      emptyText: 'Leave you ask for, and leave marked for you, shows here.',
    });
    expect(listWords({ status: 'all', year: 2025, isCurrent: false })).toEqual({
      title: 'Your leave',
      emptyTitle: 'No leave in 2025',
      emptyText: 'Nothing was asked for or marked that year.',
    });
  });

  it("has each filter's sentence, this year and a past one", () => {
    const now = (status) => listWords({ status, year: 2026, isCurrent: true }).emptyText;
    const past = (status) => listWords({ status, year: 2025, isCurrent: false }).emptyText;
    expect(['waiting', 'approved', 'declined', 'cancelled', 'removed'].map(now)).toEqual([
      'Nothing waiting.',
      'No approved leave yet.',
      'No declined requests.',
      'No cancelled requests.',
      'No removed leave.',
    ]);
    expect(['approved', 'declined', 'cancelled', 'removed'].map(past)).toEqual([
      'No approved leave in 2025.',
      'No declined requests in 2025.',
      'No cancelled requests in 2025.',
      'No removed leave in 2025.',
    ]);
    expect(listWords({ status: 'waiting', year: 2025, isCurrent: false }).emptyTitle).toBe(
      'No leave in 2025',
    );
  });
});

describe('the header', () => {
  it('says the subtitle of this year and a past one', () => {
    expect(leaveSubtitle({ year: 2026, isCurrent: true })).toBe('Your leave from 1 Jan 2026');
    expect(leaveSubtitle({ year: 2025, isCurrent: false })).toBe('Your leave in 2025');
  });

  it('switches years from the first year to the current one [Q13]', () => {
    expect(yearSwitch({ year: 2026, firstYear: 2024, currentYear: 2026 })).toEqual({
      label: '2026',
      prevHref: '/leave?year=2025',
      nextHref: null,
      prevLabel: 'Leave in 2025',
      nextLabel: 'Leave in 2027',
    });
    expect(yearSwitch({ year: 2025, firstYear: 2025, currentYear: 2026 })).toEqual({
      label: '2025',
      prevHref: null,
      nextHref: '/leave',
      prevLabel: 'Leave in 2024',
      nextLabel: 'Leave in 2026',
    });
  });
});

describe('refreshSeconds [Q20]', () => {
  it('is 30 while a request waits, else 60', () => {
    expect(refreshSeconds(HARSH)).toBe(30);
    expect(refreshSeconds(HARSH.slice(1))).toBe(60);
    expect(refreshSeconds([])).toBe(60);
    expect(refreshSeconds(HARSH.slice(1), { waiting: 1 })).toBe(30);
  });
});
