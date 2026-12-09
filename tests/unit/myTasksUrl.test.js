// The My tasks address (CONTRACT 29, The address; Tests, M): the defaults, every invalid value
// dropped, the defaults left out of mineHref, a URLSearchParams and the page's plain searchParams
// (with an array value) read the same, a project that isn't a positive whole number dropped, the
// task kept, and the view switch keeping tab, group and period.
import { describe, expect, it } from 'vitest';
import {
  MINE_KEYS,
  mineHref,
  parseMineParams,
  switchView,
} from '@/app/(app)/my-tasks/myTasksUrl.js';

const PLAIN = {
  view: 'mine',
  tab: 'all',
  period: '30d',
  group: 'when',
  projectId: null,
  taskId: null,
  dropped: [],
};

describe('parseMineParams', () => {
  it('reads nothing as Mine, All, Last 30 days, When, All projects', () => {
    expect(parseMineParams(undefined)).toEqual(PLAIN);
    expect(parseMineParams({})).toEqual(PLAIN);
    expect(parseMineParams(new URLSearchParams(''))).toEqual(PLAIN);
  });

  it('reads every key it knows', () => {
    const params = new URLSearchParams(
      'view=given&tab=reported-done&period=7d&group=status&project=12&task=88',
    );
    expect(parseMineParams(params)).toEqual({
      view: 'given',
      tab: 'reported-done',
      period: '7d',
      group: 'status',
      projectId: 12,
      taskId: 88,
      dropped: [],
    });
  });

  it('drops every invalid value, and unknown keys', () => {
    const state = parseMineParams(
      new URLSearchParams('view=theirs&tab=done&period=14d&group=person&project=abc&task=-1&x=1'),
    );
    expect(state).toEqual({
      ...PLAIN,
      dropped: ['view', 'tab', 'period', 'group', 'project', 'task', 'x'],
    });
  });

  it('drops a default written out, so the address stays short', () => {
    const state = parseMineParams(new URLSearchParams('view=mine&tab=all&period=30d&group=when'));
    expect(state.dropped).toEqual(['view', 'tab', 'period', 'group']);
    expect(mineHref(state)).toBe('/my-tasks');
  });

  it('reads a URLSearchParams and a plain object with arrays the same (the first counts)', () => {
    const fromUrl = parseMineParams(new URLSearchParams('tab=completed&tab=blocked&project=4'));
    const fromObject = parseMineParams({ tab: ['completed', 'blocked'], project: '4' });
    expect(fromUrl).toEqual(fromObject);
    expect(fromUrl.tab).toBe('completed');
    expect(fromUrl.dropped).toEqual(['tab']); // given twice: written again once
  });

  it('keeps a project only when it is a positive whole number', () => {
    for (const bad of ['0', '-3', '1.5', '12abc', '', '99999999999999999999']) {
      const state = parseMineParams({ project: bad });
      expect(state.projectId).toBeNull();
      expect(state.dropped).toEqual(['project']);
    }
    expect(parseMineParams({ project: '7' }).projectId).toBe(7);
  });

  it('keeps the task for the task window', () => {
    const state = parseMineParams({ view: 'given', tab: 'reported-done', task: '88' });
    expect(state.taskId).toBe(88);
    expect(mineHref(state)).toBe('/my-tasks?view=given&tab=reported-done&task=88');
  });
});

describe('mineHref', () => {
  it('leaves every default out', () => {
    expect(mineHref({ view: 'mine', tab: 'all', period: '30d', group: 'when' })).toBe('/my-tasks');
    expect(mineHref({})).toBe('/my-tasks');
  });

  it('writes the keys in order', () => {
    expect(
      mineHref({
        task: undefined,
        taskId: 5,
        projectId: 12,
        group: 'project',
        period: 'all',
        tab: 'completed',
        view: 'given',
      }),
    ).toBe('/my-tasks?view=given&tab=completed&period=all&group=project&project=12&task=5');
    expect(MINE_KEYS).toEqual(['view', 'tab', 'period', 'group', 'project', 'task']);
  });

  it('reads back what it writes', () => {
    const state = { view: 'given', tab: 'blocked', period: '90d', group: 'status', projectId: 3 };
    const href = mineHref(state);
    const back = parseMineParams(new URLSearchParams(href.split('?')[1]));
    expect(back).toEqual({ ...state, taskId: null, dropped: [] });
  });
});

describe('switchView', () => {
  it('keeps tab, group, period and the project (the server checks it)', () => {
    const state = parseMineParams({
      tab: 'completed',
      group: 'status',
      period: '7d',
      project: '4',
    });
    expect(switchView(state, 'given')).toMatchObject({
      view: 'given',
      tab: 'completed',
      group: 'status',
      period: '7d',
      projectId: 4,
    });
    expect(mineHref(switchView(state, 'given'))).toBe(
      '/my-tasks?view=given&tab=completed&period=7d&group=status&project=4',
    );
    expect(switchView(state, 'nobody').view).toBe('mine');
  });
});
