'use client';
// One transition for the whole My tasks page (CONTRACT 29, The address): page.js wraps the TopBar
// (its view switch) and the list in it, so the switch, the toolbar and the list share `pending`.
// It holds the tab and the group (they change in the browser at once), the view, period and
// project as the controls show them (an optimistic value while the server answers, put back if
// it fails), and the busy look: aria-busy while a change waits, the list at 0.6 after 200 ms. On
// the first render it drops what the address shouldn't hold (an unknown key or value, a default
// written out, a project this view may not hold) with replaceState. useMineUrl.js reads it.
import { createContext, useEffect, useOptimistic, useState, useTransition } from 'react';
import { mineHref } from './myTasksUrl';

export const MineUrlContext = createContext(null);

/** After this long, a change that still waits fades the list (CONTRACT 29). */
export const SLOW_MS = 200;

/** The task the address names now (the task window's `?task=`), kept when the address is written. */
export function addressTask() {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('task');
  return /^[1-9]\d{0,15}$/.test(value ?? '') ? Number(value) : null;
}

/** The server's state as one key: a new one (a link, a refresh after a change) resets the tab. */
const keyOf = (state) =>
  [state.view, state.tab, state.group, state.period, state.projectId ?? ''].join('|');

/** The tab and the group: the browser's, until the server's state changes. */
function useLocalParts(state) {
  const [local, setLocal] = useState(() => ({
    tab: state.tab,
    group: state.group,
    key: keyOf(state),
  }));
  if (local.key !== keyOf(state))
    setLocal({ tab: state.tab, group: state.group, key: keyOf(state) });
  return [local, setLocal];
}

/** True once a change has waited SLOW_MS. */
function useSlow(pending) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [pending]);
  return pending && slow;
}

/** The address without what it shouldn't hold, written once the page has drawn. */
function useCleanAddress(state, local) {
  const { dropped = [] } = state;
  const href = mineHref({
    view: state.view,
    tab: local.tab,
    period: state.period,
    group: local.group,
    projectId: state.projectId,
  });
  const needed = dropped.length > 0;
  useEffect(() => {
    if (!needed) return;
    const task = addressTask();
    const withTask = task ? `${href}${href.includes('?') ? '&' : '?'}task=${task}` : href;
    window.history.replaceState(null, '', withTask);
  }, [needed, href]);
}

/**
 * @param {{ state: { view: 'mine' | 'given', tab: string, period: string, group: string,
 *   projectId: number | null, taskId: number | null, dropped?: string[] },
 *   children: import('react').ReactNode }} props state: loadMyTasks' `state` (the address as the
 *   server read it, with the project it applied)
 */
export default function MineUrlProvider({ state, children }) {
  const [pending, startTransition] = useTransition();
  const [local, setLocal] = useLocalParts(state);
  const [wanted, setWanted] = useOptimistic({
    view: state.view,
    period: state.period,
    projectId: state.projectId ?? null,
  });
  const busy = useSlow(pending);
  useCleanAddress(state, local);
  const value = {
    server: state,
    view: wanted.view,
    period: wanted.period,
    projectId: wanted.projectId,
    tab: local.tab,
    group: local.group,
    pending,
    busy,
    setLocal,
    setWanted,
    startTransition,
  };
  return <MineUrlContext.Provider value={value}>{children}</MineUrlContext.Provider>;
}
