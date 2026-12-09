'use client';
// The two hooks under useMineTick (CONTRACT 29, Motion, Holds): what its actions read when they
// run (the rows, the holds, the tab, the toast), and the page events it hears: the toast's Undo
// and the task window's Reopen (TASK_REOPENED, a move back when the row is ours), a change in the
// window (TASK_STATUS_CHANGED: the counts of the next refresh crossfade), and the end of the page
// (its waits stop).
import { useEffect, useRef } from 'react';
import { TASK_REOPENED, TASK_STATUS_CHANGED } from '@/app/(app)/projects/[id]/taskEvents';

/** What the actions read when they run, kept fresh after every render. */
export function useLive(values) {
  const live = useRef(null);
  if (live.current === null) live.current = { ...values, timers: new Map(), befores: new Map() };
  useEffect(() => {
    Object.assign(live.current, values);
  });
  return live;
}

/**
 * The waits end with the page; an Undo from the toast or the task window comes back here, and a
 * change in the window (a reopen that isn't ours to move back, a status) waits for its counts.
 */
export function useHeard(live, { heard, expectCounts }) {
  useEffect(() => {
    const onReopened = (event) => {
      const { taskId, focus } = event.detail ?? {};
      if (!heard(taskId, { focusAt: focus ?? null })) expectCounts();
    };
    window.addEventListener(TASK_REOPENED, onReopened);
    window.addEventListener(TASK_STATUS_CHANGED, expectCounts);
    return () => {
      window.removeEventListener(TASK_REOPENED, onReopened);
      window.removeEventListener(TASK_STATUS_CHANGED, expectCounts);
    };
  }, [heard, expectCounts]);
  useEffect(() => {
    const { timers } = live.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, [live]);
}
