'use client';
// The address of My tasks for its controls (CONTRACT 29, The address): what the view switch, the
// tabs, the toolbar and the list show, and the setters. Tab and group change in the browser at
// once and write the address with history.replaceState (Next 16 keeps useSearchParams in step; no
// server round trip, no history entry). View, project and period ask the server for new data with
// router.replace inside MineUrlProvider's transition: the control shows its new value at once and
// the list waits (`pending`, `busy`). The task window's `?task=` is kept by tab and group changes
// and dropped by the others.
import { useContext } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { MineUrlContext, addressTask } from './MineUrlProvider';
import { mineHref, switchView } from './myTasksUrl';

/** The page's state as the controls show it now. */
const shownState = (ctx) => ({
  view: ctx.view,
  tab: ctx.tab,
  period: ctx.period,
  group: ctx.group,
  projectId: ctx.projectId,
});

/** Writes the address without a server round trip, keeping the task window's task. */
function writeAddress(state, pathname) {
  const href = mineHref({ ...state, taskId: addressTask() }, pathname);
  window.history.replaceState(null, '', href);
}

/**
 * @returns {{ view: 'mine' | 'given', tab: string, period: string, group: string,
 *   projectId: number | null, server: object, pending: boolean, busy: boolean,
 *   setTab: (tab: string) => void, setGroup: (group: string) => void,
 *   setView: (view: 'mine' | 'given') => void, setProject: (projectId: number | null) => void,
 *   setPeriod: (period: string) => void }} server: the state the data on screen was read with;
 *   pending: a view, project or period change waits; busy: it has waited over 200 ms
 */
export function useMineUrl() {
  const ctx = useContext(MineUrlContext);
  const router = useRouter();
  const pathname = usePathname() || '/my-tasks';
  if (!ctx) throw new Error('useMineUrl() needs a MineUrlProvider around it.');
  const now = shownState(ctx);

  const setLocalPart = (part) => {
    ctx.setLocal((local) => ({ ...local, ...part }));
    writeAddress({ ...now, ...part }, pathname);
  };

  const navigate = (part) => {
    const next = part.view ? { ...switchView(now, part.view), ...part } : { ...now, ...part };
    ctx.startTransition(() => {
      ctx.setWanted({ view: next.view, period: next.period, projectId: next.projectId ?? null });
      router.replace(mineHref(next, pathname), { scroll: false });
    });
  };

  return {
    ...now,
    server: ctx.server,
    pending: ctx.pending,
    busy: ctx.busy,
    setTab: (tab) => setLocalPart({ tab }),
    setGroup: (group) => setLocalPart({ group }),
    setView: (view) => (view === now.view ? undefined : navigate({ view })),
    setProject: (projectId) =>
      navigate({ projectId: Number(projectId) > 0 ? Number(projectId) : null }),
    setPeriod: (period) => navigate({ period }),
  };
}
