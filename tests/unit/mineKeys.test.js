// The keys of My tasks (CONTRACT 29, The address and Tabs, `mineKeys.js`): the views, tabs, groups
// and periods in their order, the defaults, and the tab of a row (tabOfRow), which the server's
// counts and the page's tabs both use.
import { describe, expect, it } from 'vitest';
import {
  DEFAULTS,
  MINE_GROUPS,
  MINE_PERIODS,
  MINE_TABS,
  MINE_VIEWS,
  tabOfRow,
} from '@/modules/projectTasks/mineKeys';

const open = (status) => ({
  status: 'open',
  workStatus: { status, source: 'none', on: null, byId: null, byName: null },
});

describe('the keys', () => {
  it('lists the views, tabs, groups and periods in their order, frozen', () => {
    expect(MINE_VIEWS).toEqual(['mine', 'given']);
    expect(MINE_TABS).toEqual([
      'all',
      'pending',
      'in-progress',
      'blocked',
      'reported-done',
      'completed',
    ]);
    expect(MINE_GROUPS).toEqual(['when', 'project', 'status']);
    expect(MINE_PERIODS).toEqual({ '7d': 7, '30d': 30, '90d': 90, all: null });
    expect(Object.keys(MINE_PERIODS)).toEqual(['7d', '30d', '90d', 'all']);
    for (const value of [MINE_VIEWS, MINE_TABS, MINE_GROUPS, MINE_PERIODS, DEFAULTS]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
  });

  it('defaults to Mine, All, Last 30 days and When, each one of its list', () => {
    expect(DEFAULTS).toEqual({ view: 'mine', tab: 'all', period: '30d', group: 'when' });
    expect(MINE_VIEWS).toContain(DEFAULTS.view);
    expect(MINE_TABS).toContain(DEFAULTS.tab);
    expect(Object.keys(MINE_PERIODS)).toContain(DEFAULTS.period);
    expect(MINE_GROUPS).toContain(DEFAULTS.group);
  });
});

describe('tabOfRow', () => {
  it('puts a done task in Completed, whatever its work status', () => {
    expect(tabOfRow({ status: 'done', workStatus: null })).toBe('completed');
    expect(tabOfRow({ ...open('done'), status: 'done' })).toBe('completed');
    expect(tabOfRow({ ...open('blocked'), status: 'done' })).toBe('completed');
  });

  it('puts an open task in the tab of its work status', () => {
    expect(tabOfRow(open('pending'))).toBe('pending');
    expect(tabOfRow(open('in_progress'))).toBe('in-progress');
    expect(tabOfRow(open('blocked'))).toBe('blocked');
    expect(tabOfRow(open('done'))).toBe('reported-done');
  });

  it('reads Pending for an open task without a work status or with one it does not know', () => {
    expect(tabOfRow({ status: 'open', workStatus: null })).toBe('pending');
    expect(tabOfRow({ status: 'open' })).toBe('pending');
    expect(tabOfRow(open('to_do'))).toBe('pending');
    expect(tabOfRow(open('toString'))).toBe('pending');
    expect(tabOfRow(null)).toBe('pending');
  });

  it('answers a tab key every time (never All)', () => {
    const rows = [open('pending'), open('in_progress'), open('blocked'), open('done')];
    for (const row of [...rows, { status: 'done' }]) {
      const tab = tabOfRow(row);
      expect(MINE_TABS).toContain(tab);
      expect(tab).not.toBe('all');
    }
  });
});
