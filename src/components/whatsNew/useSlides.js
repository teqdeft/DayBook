'use client';
// The slides' behaviour (CONTRACT 31, W7 and Motion), so WhatsNewSlides stays short: one step at a
// time with its motion (the old content fades out, the new one comes in 8 px from the side it
// moves to), the arrow keys while focus isn't in a field, a swipe of 40 px or more on the picture,
// the next picture fetched while a slide shows, and buttons that ignore presses for 600 ms after
// the slides appear (a click meant for the page or a double press does nothing).
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { done, play } from '@/lib/motion/animate';
import { EASE, duration } from '@/lib/motion/tokens';

/** A swipe moves a slide only past this many pixels sideways (W7). */
export const SWIPE_PX = 40;
/** Presses on the slides' buttons count only this long after they appear (U6). */
export const ARM_MS = 600;
const SHIFT_PX = 8; // --shift-in
const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/**
 * W7: a control that had focus and went with the step (Skip on the last slide) hands focus to the
 * window's title, as the binding prototype does; focus that is still in the page stays.
 */
function keepFocus(active, content) {
  if (!active || active === document.body || active.isConnected) return;
  const dialog = content?.closest('[role="dialog"]');
  dialog?.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
}

/** The latest props, for handlers that outlive a render. */
function useLatest(value) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * `step(dir)`: one slide on (1) or back (-1), with the Motion table's swap; ignored at either end
 * and while a swap runs. The index stays the parent's (`onIndex`).
 * @param {{ index: number, count: number, onIndex: (index: number) => void,
 *   contentRef: { current: HTMLElement | null } }} options
 * @returns {(dir: 1 | -1) => Promise<void>}
 */
export function useSlideSteps({ index, count, onIndex, contentRef }) {
  const latest = useLatest({ index, count, onIndex });
  const busy = useRef(false);
  const pending = useRef(null);

  useLayoutEffect(() => {
    const swap = pending.current;
    if (!swap) return;
    pending.current = null;
    play(
      contentRef.current,
      [
        { opacity: 0, transform: `translateX(${SHIFT_PX * swap.dir}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: duration('in'), easing: EASE.decelerate, id: 'slide-in' },
    );
    swap.out?.cancel(); // same task as the fade-in: no frame at opacity 0
  }, [index, contentRef]);

  return useCallback(
    async (dir) => {
      const { index: from, count: total } = latest.current;
      const to = Math.max(0, Math.min(total - 1, from + dir));
      if (to === from || busy.current) return;
      busy.current = true;
      try {
        const out = play(contentRef.current, [{ opacity: 1 }, { opacity: 0 }], {
          duration: duration('fade'),
          easing: EASE.accelerate,
          fill: 'forwards',
          id: 'slide-out',
        });
        await done(out);
        pending.current = { dir: to > from ? 1 : -1, out };
        const active = document.activeElement;
        flushSync(() => latest.current.onIndex(to));
        keepFocus(active, contentRef.current);
        if (pending.current) pending.current.out?.cancel(); // the parent kept the slide
        pending.current = null;
      } finally {
        busy.current = false;
      }
    },
    [latest, contentRef],
  );
}

/** ArrowLeft and ArrowRight move while focus is in the slides' window and not in a field. */
export function useArrowKeys({ rootRef, step }) {
  useEffect(() => {
    function onKeyDown(event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const root = rootRef.current;
      const scope = root?.closest('[role="dialog"]') ?? root;
      const target = event.target instanceof Element ? event.target : null;
      if (!scope || !target || !scope.contains(target) || target.closest(FIELD)) return;
      event.preventDefault();
      step(event.key === 'ArrowRight' ? 1 : -1);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [rootRef, step]);
}

/** Pointer handlers for the picture: a sideways swipe of SWIPE_PX or more steps once. */
export function useSwipe(step) {
  const start = useRef(null);
  return {
    onPointerDown: (event) => {
      if (event.isPrimary !== false) start.current = event.clientX;
    },
    onPointerUp: (event) => {
      const from = start.current;
      start.current = null;
      if (from === null || from === undefined) return;
      const dx = event.clientX - from;
      if (Math.abs(dx) >= SWIPE_PX) step(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}

/** W7: the next slide's picture is fetched while this one shows (nothing before they open). */
export function usePrefetch(src) {
  useEffect(() => {
    if (!src || typeof Image === 'undefined') return;
    const picture = new Image();
    picture.decoding = 'async';
    picture.src = src;
  }, [src]);
}

/**
 * `armed(handler)`: the handler, ignoring presses in the first `ms` after mount, and after `shown`
 * turns true again (a window that opens again) (U6).
 * @param {number} [ms]
 * @param {boolean} [shown]
 * @returns {(handler: Function) => Function}
 */
export function useArmed(ms = ARM_MS, shown = true) {
  const since = useRef(Infinity);
  useEffect(() => {
    since.current = shown ? performance.now() : Infinity;
  }, [shown]);
  return useCallback(
    (handler) =>
      (...args) => {
        if (performance.now() - since.current < ms) return;
        handler?.(...args);
      },
    [ms],
  );
}
