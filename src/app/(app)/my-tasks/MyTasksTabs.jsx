'use client';
// The status tabs of My tasks (CONTRACT 29, My tasks page, Look and accessibility): All, Pending,
// In progress, Blocked, Reported done and Completed, each with its count in a pill, in the look of
// the project page's tabs. A tablist ("Task status") of buttons with roving tabIndex: Left and
// Right select the previous and next tab (the list changes at once, so selection follows focus),
// Home and End the first and last. The row scrolls sideways inside itself when it doesn't fit,
// with the board's 24 px fade on the side that has more; the selected tab is brought into view by
// the tablist's own scrollLeft (never scrollIntoView), at once.
import { useEffect, useRef } from 'react';
import { moreSides } from '@/app/(app)/projects/[id]/_board/useBoardScroll';
import CountSwap from './CountSwap';
import { tabHiddenWords } from './myTasksWords';
import styles from './MyTasksTabs.module.css';

export const TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'in-progress', label: 'In progress' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'reported-done', label: 'Reported done' },
  { key: 'completed', label: 'Completed' },
];

/** The id of a tab's button (the panel's aria-labelledby). */
export const tabId = (key) => `mt-tab-${key}`;

/**
 * Where the tablist scrolls so a tab is in full view with 24 px to spare (it moves as little as
 * it can).
 * @param {{ offsetLeft: number, width: number }} tab
 * @param {{ scrollLeft: number, clientWidth: number }} list
 * @returns {number} the new scrollLeft
 */
export function scrollToTab({ offsetLeft, width }, { scrollLeft, clientWidth }, pad = 24) {
  if (offsetLeft < scrollLeft + pad) return Math.max(0, offsetLeft - pad);
  if (offsetLeft + width > scrollLeft + clientWidth - pad) {
    return offsetLeft + width - clientWidth + pad;
  }
  return scrollLeft;
}

/** The tab a key press picks: Left and Right (around the ends), Home and End; else null. */
export function tabAfterKey(key, current) {
  const at = TABS.findIndex((tab) => tab.key === current);
  const last = TABS.length - 1;
  const to = {
    ArrowLeft: at <= 0 ? last : at - 1,
    ArrowRight: at >= last ? 0 : at + 1,
    Home: 0,
    End: last,
  }[key];
  return to === undefined ? null : TABS[to].key;
}

/** Keeps the selected tab in view and the wrapper's `data-more` in step with the scroll. */
function useTabScroll(listRef, wrapRef, tab) {
  useEffect(() => {
    const list = listRef.current;
    const button = list?.querySelector(`#${tabId(tab)}`);
    if (!list || !button) return;
    const to = scrollToTab({ offsetLeft: button.offsetLeft, width: button.offsetWidth }, list);
    if (to !== list.scrollLeft) list.scrollLeft = to;
  }, [listRef, tab]);
  useEffect(() => {
    const list = listRef.current;
    const wrap = wrapRef.current;
    if (!list || !wrap) return undefined;
    const mark = () => {
      const sides = moreSides(list);
      if (wrap.dataset.more !== sides) wrap.dataset.more = sides;
    };
    mark();
    list.addEventListener('scroll', mark, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark);
    observer?.observe(list);
    return () => {
      list.removeEventListener('scroll', mark);
      observer?.disconnect();
    };
  }, [listRef, wrapRef]);
}

/**
 * @param {{ tab: string, counts: Record<string, number>, period: string, stamp?: number,
 *   onPick: (tab: string) => void }} props counts: the tabs' (with the viewer's own changes);
 *   period: the period of the data, for Completed's hidden words; stamp: useMineTick's
 */
export default function MyTasksTabs({ tab, counts, period, stamp = 0, onPick }) {
  const listRef = useRef(null);
  const wrapRef = useRef(null);
  useTabScroll(listRef, wrapRef, tab);

  const onKeyDown = (event) => {
    const next = tabAfterKey(event.key, tab);
    if (!next) return;
    event.preventDefault();
    onPick(next);
    listRef.current?.querySelector(`#${tabId(next)}`)?.focus();
  };

  return (
    <div ref={wrapRef} className={styles.wrap} data-more="">
      <div
        ref={listRef}
        role="tablist"
        aria-label="Task status"
        className={styles.tabs}
        onKeyDown={onKeyDown}
      >
        {TABS.map(({ key, label }) => {
          const selected = key === tab;
          const count = Number(counts?.[key]) || 0;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={tabId(key)}
              aria-selected={selected}
              aria-controls="mt-panel"
              tabIndex={selected ? 0 : -1}
              className={styles.tab}
              onClick={() => onPick(key)}
            >
              {label}
              <span className="visually-hidden">{tabHiddenWords(key, count, period)}</span>
              <span className={styles.count} aria-hidden="true">
                <CountSwap value={count} stamp={stamp} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
