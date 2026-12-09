// The My tasks address (CONTRACT 29, The address): which view, tab, period, group, project and
// task the page shows, read from `?view=given&tab=reported-done&…` and written back with the
// defaults left out (the plain /my-tasks is Mine, All, Last 30 days, When, All projects). The
// server reads it on the first paint (page.js, myTasksData.js) and the browser on every change
// (useMineUrl.js); the keys and defaults are mineKeys.js's, which listMine reads too. Pure and
// safe in the browser.
import {
  DEFAULTS,
  MINE_GROUPS,
  MINE_PERIODS,
  MINE_TABS,
  MINE_VIEWS,
} from '@/modules/projectTasks/mineKeys';

/** The address's keys, in the order mineHref writes them. */
export const MINE_KEYS = Object.freeze(['view', 'tab', 'period', 'group', 'project', 'task']);

const WHOLE = /^[1-9]\d{0,15}$/;
const PERIODS = Object.keys(MINE_PERIODS);

/** A reader of one key's values, for a URLSearchParams or the page's plain `searchParams`. */
function valuesOf(params) {
  if (params && typeof params.getAll === 'function') return (key) => params.getAll(key);
  return (key) => {
    const value = params?.[key];
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value.map(String) : [String(value)];
  };
}

/** The keys the address holds. */
function keysOf(params) {
  if (!params) return [];
  if (typeof params.keys === 'function') return [...new Set(params.keys())];
  return Object.keys(params).filter((key) => params[key] !== undefined);
}

/** A key out of a list: its value, or the default (left out) when it's missing or not allowed. */
function pick(values, allowed, fallback) {
  const value = values[0];
  if (value === undefined) return { value: fallback, drop: false };
  const known = allowed.includes(value);
  return {
    value: known ? value : fallback,
    drop: !known || value === fallback || values.length > 1,
  };
}

/** A positive whole number, or null (dropped) when it's anything else. */
function wholeOf(values) {
  const value = values[0];
  if (value === undefined) return { value: null, drop: false };
  const ok = WHOLE.test(value) && Number.isSafeInteger(Number(value));
  return { value: ok ? Number(value) : null, drop: !ok || values.length > 1 };
}

/**
 * The page's state from its address. An unknown key, a value it doesn't know, a default written
 * out and a key given twice are named in `dropped`, so the page writes the address again without
 * them (replaceState); for a key given twice the first value counts.
 * @param {URLSearchParams | Record<string, string | string[] | undefined> | null | undefined}
 *   params
 * @returns {{ view: 'mine' | 'given', tab: string, period: string, group: string,
 *   projectId: number | null, taskId: number | null, dropped: string[] }} projectId: a positive
 *   whole number or null (listMine checks the viewer may hold it); taskId: the task window's
 */
export function parseMineParams(params) {
  const read = valuesOf(params);
  const parts = {
    view: pick(read('view'), MINE_VIEWS, DEFAULTS.view),
    tab: pick(read('tab'), MINE_TABS, DEFAULTS.tab),
    period: pick(read('period'), PERIODS, DEFAULTS.period),
    group: pick(read('group'), MINE_GROUPS, DEFAULTS.group),
    project: wholeOf(read('project')),
    task: wholeOf(read('task')),
  };
  const dropped = MINE_KEYS.filter((key) => parts[key].drop);
  for (const key of keysOf(params)) if (!MINE_KEYS.includes(key)) dropped.push(key);
  return {
    view: parts.view.value,
    tab: parts.tab.value,
    period: parts.period.value,
    group: parts.group.value,
    projectId: parts.project.value,
    taskId: parts.task.value,
    dropped,
  };
}

/**
 * The address of a state: the keys in order (view, tab, period, group, project, task), each left
 * out at its default; the plain path when every one is.
 * @param {{ view?: string, tab?: string, period?: string, group?: string,
 *   projectId?: number | null, taskId?: number | null }} state
 * @param {string} [pathname]
 * @returns {string} '/my-tasks?view=given&tab=reported-done'
 */
export function mineHref(state = {}, pathname = '/my-tasks') {
  const query = new URLSearchParams();
  for (const key of ['view', 'tab', 'period', 'group']) {
    const value = state[key];
    if (value && value !== DEFAULTS[key]) query.set(key, value);
  }
  if (Number(state.projectId) > 0) query.set('project', String(Number(state.projectId)));
  if (Number(state.taskId) > 0) query.set('task', String(Number(state.taskId)));
  const text = query.toString();
  return text ? `${pathname}?${text}` : pathname;
}

/**
 * The state after the view switch: tab, group and period stay; the project stays too, and the
 * server answers All projects when the new view may not hold it (the page then drops it).
 * @param {ReturnType<typeof parseMineParams>} state
 * @param {'mine' | 'given'} view
 */
export function switchView(state, view) {
  return { ...state, view: MINE_VIEWS.includes(view) ? view : DEFAULTS.view };
}
