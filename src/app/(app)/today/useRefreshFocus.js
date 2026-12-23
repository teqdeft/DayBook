'use client';
// Refresh, then give a dropped focus back (CONTRACT 30, Today's leave lines and the check-in
// card's leave line; the WfhLinks pattern). After a send or a cancel the button or line the person
// used can go away with the refresh: once the refresh is in, the focus moves to `targetRef`, but
// only when it was dropped to the page, never when the person has moved on meanwhile.
import { useEffect, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/**
 * @param {{ current: HTMLElement | null }} targetRef where a dropped focus goes
 * @param {unknown} watched what the refresh brings (the leave lines, the asked-today part): the
 *   check runs again when it changes, so a target drawn by the refresh is there to take the focus
 * @returns {(andRefocus?: boolean) => void} refresh: `router.refresh()` in a transition, then the
 *   focus rule above when `andRefocus` (the default)
 */
export function useRefreshFocus(targetRef, watched) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const refocus = useRef(false);

  useEffect(() => {
    if (refreshing || !refocus.current) return;
    refocus.current = false;
    const focused = document.activeElement;
    if (!focused || focused === document.body) targetRef.current?.focus();
  }, [refreshing, watched, targetRef]);

  return (andRefocus = true) => {
    refocus.current = andRefocus;
    startRefresh(() => router.refresh());
  };
}
