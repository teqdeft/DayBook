'use client';
// My leave's focus moves (CONTRACT 33, Accessibility, Q16 and Q17): a deep link's row
// (`?request=` or `?entry=`) is scrolled to the middle, its title focused and the row tinted for
// 2 s; after a cancel, once the refresh is in, the focus goes to that row's title, or to the list
// title when the row left the filter; Show more moves it to the first row it adds.
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/** The list card's title (h2, tabIndex -1). */
export const LIST_TITLE_ID = 'leave-list-title';

/** Q17: the deep-linked row's tint. */
const TINT_MS = 2000;

/** The id of a row's title (leaveRowView's titleId). */
const titleIdOf = (key) => `leave-${key}-title`;

/**
 * Q17: on load, the deep-linked row in the middle of the screen, its title focused (no scroll of
 * its own) and tinted for 2 s.
 * @param {string | null} target getLeavePage's target ('r41', 'e17')
 * @returns {string | null} the key of the row to tint now
 */
export function useDeepLink(target) {
  const [tinted, setTinted] = useState(target);
  useEffect(() => {
    if (!target) return undefined;
    document.getElementById(`leave-${target}`)?.scrollIntoView({ block: 'center' });
    document.getElementById(titleIdOf(target))?.focus({ preventScroll: true });
    const timer = setTimeout(() => setTinted(null), TINT_MS);
    return () => clearTimeout(timer);
  }, [target]);
  return tinted;
}

/**
 * Q16: the Cancel dialog's line and what follows it: the page refreshes in a transition, then the
 * focus goes to the cancelled row's title, or the list title when it left the filter. Never when
 * the person moved the focus on meanwhile.
 * @param {object[]} rows the page's rows (the check runs again when a refresh brings new ones)
 * @returns {{ line: { id: number, days: string } | null, open: (line, key: string) => void,
 *   close: () => void, done: () => void }}
 */
export function useCancelFocus(rows) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [line, setLine] = useState(null);
  const pending = useRef(null);
  const asked = useRef(null);

  useEffect(() => {
    const key = pending.current;
    if (refreshing || !key) return;
    const row = rows.find((item) => item.key === key);
    if (row?.status === 'waiting') return;
    pending.current = null;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    document.getElementById(row ? titleIdOf(key) : LIST_TITLE_ID)?.focus();
  }, [refreshing, rows]);

  return {
    line,
    open: (next, key) => {
      asked.current = key;
      setLine(next);
    },
    close: () => setLine(null),
    done: () => {
      pending.current = asked.current;
      startRefresh(() => router.refresh());
    },
  };
}

/**
 * Q12: Show more adds rows; the focus moves to the first one it added, as the button may go.
 * @param {string[]} keys the keys of every row of the filter, in order
 * @param {number} limit how many show now
 * @returns {() => void} mark: call before raising the limit
 */
export function useMoreFocus(keys, limit) {
  const next = useRef(null);
  useEffect(() => {
    const key = next.current;
    if (!key) return;
    next.current = null;
    document.getElementById(titleIdOf(key))?.focus();
  }, [limit]);
  return () => {
    next.current = keys[limit] ?? null;
  };
}
