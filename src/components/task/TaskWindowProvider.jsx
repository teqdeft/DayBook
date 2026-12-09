'use client';
// Opens the task window from anywhere under it (CONTRACT 27 and 28, Task window). On a project page
// (`projectId`) it also opens the task a link names (`?task=<id>`: task notifications, Today's
// "Open project", the Files tab) over whichever tab loads, without its entrance (a deep link never
// animates), and closing that window takes the parameter away with router.replace (no history
// entry). There it also holds the file X's Undo toast ("File removed.", "Removed from this task.
// It stays in Files."), so a closed window never cuts it short. Today's Priority card mounts it in
// `today` mode, with its to-do card's "Add to to-do"; My tasks in `mine` mode, where `deepLink`
// (CONTRACT 29) opens the task `?task=` names the same way (the reported-done notice's link) and
// closing it drops the parameter with history.replaceState, keeping every other key; focus then
// goes to that task's title when it is listed (`data-task-title`), else to the selected tab. A
// closed window stays drawn while its exit plays.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useFileRemoval } from '@/components/files/useFileRemoval';
import TaskWindow from './TaskWindow';

const WindowContext = createContext(null);

const taskIdOf = (value) => (/^[1-9]\d{0,17}$/.test(value ?? '') ? Number(value) : null);

/** The page's address without `?task=`. */
function withoutTask(pathname, params) {
  const next = new URLSearchParams(params?.toString() ?? '');
  next.delete('task');
  const query = next.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * The window opened from a card, a row or a button: `{ taskId, origin, title, returnFocus, key }`
 * or null.
 */
function useOpened() {
  const [opened, setOpened] = useState(null);
  const count = useRef(0);
  const open = useCallback((taskId, { origin = null, title = null, returnFocus = null } = {}) => {
    const id = Number(taskId);
    if (!(id > 0)) return;
    count.current += 1;
    setOpened({ taskId: id, origin, title, returnFocus, key: `open:${count.current}` });
  }, []);
  return [opened, open, setOpened];
}

/** The window shown now, else the one that just closed (drawn while its exit plays). */
function useLastShown(shown) {
  const [last, setLast] = useState(shown);
  if (shown && shown.key !== last?.key) setLast(shown);
  return shown ?? last;
}

function Provider({ value, shown, close, windowProps, children, after = null }) {
  const drawn = useLastShown(shown);
  return (
    <WindowContext.Provider value={value}>
      {children}
      {drawn ? (
        <TaskWindow
          key={drawn.key}
          taskId={drawn.taskId}
          open={Boolean(shown)}
          onClose={close}
          origin={drawn.origin}
          title={drawn.title}
          returnFocus={drawn.returnFocus}
          instant={Boolean(drawn.instant)}
          {...windowProps}
        />
      ) : null}
      {after}
    </WindowContext.Provider>
  );
}

/** A project page: cards, rows and `?task=`. */
function ProjectWindows({ windowProps, children }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const removal = useFileRemoval();
  const asked = taskIdOf(params?.get('task'));
  const [opened, open, setOpened] = useOpened();
  // The `?task=` window closed by hand while the address still names it.
  const [dismissed, setDismissed] = useState(null);
  if (dismissed !== null && asked !== dismissed) setDismissed(null);
  const fromLink = asked && asked !== dismissed ? asked : null;
  const shown =
    opened ??
    (fromLink ? { taskId: fromLink, origin: null, key: `link:${fromLink}`, instant: true } : null);

  const close = useCallback(() => {
    if (opened) {
      setOpened(null);
      return;
    }
    if (!fromLink) return;
    setDismissed(fromLink);
    router.replace(withoutTask(pathname, params), { scroll: false });
  }, [opened, setOpened, fromLink, router, pathname, params]);

  const value = useMemo(() => ({ open, close }), [open, close]);
  return (
    <Provider
      value={value}
      shown={shown}
      close={close}
      windowProps={{ ...windowProps, removal }}
      after={removal.toast}
    >
      {children}
    </Provider>
  );
}

/** Drawn now (not under a `display: none` table or list). */
const isShown = (el) => Boolean(el?.isConnected) && el.getClientRects().length > 0;

/**
 * Where focus goes when a window opened by `?task=` closes (CONTRACT 29, Look and accessibility):
 * the task's title when it is listed (`data-task-title="<id>"`), else the selected tab.
 */
export function linkedReturn(taskId) {
  const titles = document.querySelectorAll(`[data-task-title="${Number(taskId)}"]`);
  const tabs = document.querySelectorAll('[role="tab"][aria-selected="true"]');
  return [...titles].find(isShown) ?? [...tabs].find(isShown) ?? null;
}

/**
 * The task `?task=` names on a page without a project (`deepLink`), until its window is closed by
 * hand; `dismiss` drops the parameter with history.replaceState (no server round trip), keeping
 * every other key as the address has it then.
 */
function useLinkedTask() {
  const pathname = usePathname();
  const params = useSearchParams();
  const asked = taskIdOf(params?.get('task'));
  const [dismissed, setDismissed] = useState(null);
  if (dismissed !== null && asked !== dismissed) setDismissed(null);
  const fromLink = asked && asked !== dismissed ? asked : null;
  const dismiss = useCallback(() => {
    if (!fromLink) return;
    setDismissed(fromLink);
    const now = new URLSearchParams(window.location.search);
    window.history.replaceState(null, '', withoutTask(pathname, now));
  }, [fromLink, pathname]);
  return [fromLink, dismiss];
}

const noDismiss = () => {};

/**
 * Anywhere else (Today, My tasks): rows and buttons, and with `fromLink` the task `?task=` names
 * (LinkedWindows); `dismiss` drops it when that window closes.
 */
function PlainWindows({ windowProps, fromLink = null, dismiss = noDismiss, children }) {
  const [opened, open, setOpened] = useOpened();
  const shown =
    opened ??
    (fromLink
      ? {
          taskId: fromLink,
          origin: null,
          returnFocus: () => linkedReturn(fromLink),
          key: `link:${fromLink}`,
          instant: true,
        }
      : null);
  const close = useCallback(() => {
    if (opened) setOpened(null);
    else dismiss();
  }, [opened, setOpened, dismiss]);
  const value = useMemo(() => ({ open, close }), [open, close]);
  return (
    <Provider value={value} shown={shown} close={close} windowProps={windowProps}>
      {children}
    </Provider>
  );
}

/** `deepLink` (My tasks): PlainWindows with the task `?task=` names (only these read the URL). */
function LinkedWindows({ windowProps, children }) {
  const [fromLink, dismiss] = useLinkedTask();
  return (
    <PlainWindows windowProps={windowProps} fromLink={fromLink} dismiss={dismiss}>
      {children}
    </PlainWindows>
  );
}

/**
 * @param {{ mode: 'manage' | 'team' | 'member' | 'today' | 'mine', projectId?: number,
 *   currentPhase?: string | null, today?: string,
 *   todo?: { has: (taskId: number) => boolean, add: (task: object) => void } | null,
 *   todoOpen?: boolean, viewerId?: number | null, deepLink?: boolean,
 *   children: import('react').ReactNode }} props viewerId: the signed-in person, for "(you)"
 *   and Assign to me (managers fall back to the task editor's); projectId: the page's
 *   project (a task of another project shows the window's error state; reads `?task=`);
 *   currentPhase: the project's phase, for the header's "Current" tag; today: the company's date
 *   for the due tag and the report line (the browser's date when left out); todo: Today's to-do
 *   card, for "Add to to-do" and "In to-do" in `today` mode; todoOpen: in `member` mode, "Add to
 *   to-do" shows only while today's to-do takes lines (`head.todoOpen`); deepLink: without a
 *   project, open the task `?task=` names (instantly) and drop the parameter on close (My tasks)
 */
export function TaskWindowProvider({
  mode,
  projectId,
  currentPhase,
  today,
  todo,
  todoOpen = false,
  viewerId = null,
  deepLink = false,
  children,
}) {
  const windowProps = {
    mode,
    projectId: projectId ?? null,
    currentPhase: currentPhase ?? null,
    today,
    todo: todo ?? null,
    todoOpen: Boolean(todoOpen),
    viewerId: viewerId ?? null,
  };
  if (projectId) return <ProjectWindows windowProps={windowProps}>{children}</ProjectWindows>;
  if (deepLink) return <LinkedWindows windowProps={windowProps}>{children}</LinkedWindows>;
  return <PlainWindows windowProps={windowProps}>{children}</PlainWindows>;
}

/**
 * @returns {null | { open: (taskId: number, opts?: { origin?: HTMLElement | null,
 *   title?: string, returnFocus?: () => HTMLElement | null }) => void, close: () => void }} null
 *   outside a TaskWindowProvider; origin: where focus returns; title: shown while the task loads;
 *   returnFocus: where focus returns when the opener is gone from the page (a card drawn again in
 *   another list after Mark done)
 */
export function useTaskWindow() {
  return useContext(WindowContext);
}
