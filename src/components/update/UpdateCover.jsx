'use client';
// The cover while Daybook updates (CONTRACT 31, U12, Look, Motion, Accessibility): over the page
// (the sidebar stays in view at 1024 px and up), the mark, the title, a line and a track whose fill
// stands for the update; Keep working when the server takes long or the tab is offline. A status
// region that takes focus, with every other child of <body> inert while it shows. The landing
// (UpdateLanding) draws the same lockup in the server HTML. The motion helpers live here too.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Button from '@/components/Button';
import Logo from '@/components/Logo';
import { done, play } from '@/lib/motion/animate';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';
import { DUR, EASE } from '@/lib/motion/tokens';
import { UPDATE_WORDS } from './updateWords';
import styles from './UpdateCover.module.css';

export const TRACK_PX = 200;
export const HOLD = 0.8; // the fill while the page reloads
const LINE_ID = 'uc-line';

/** The fill and its dot at `p` (0 to 1), drawn at once. */
export function setFill(root, p) {
  const fill = root?.querySelector('[data-cover-fill]');
  const dot = root?.querySelector('[data-cover-dot]');
  if (fill) fill.style.transform = `scaleX(${p})`;
  if (dot) dot.style.transform = `translateX(${p * TRACK_PX}px)`;
}

/** The fill and its dot from `from` to `to`. Resolves when both end. */
export function fillTo(root, from, to, { duration, easing }) {
  const fill = root?.querySelector('[data-cover-fill]');
  const dot = root?.querySelector('[data-cover-dot]');
  setFill(root, to);
  const options = { duration, easing, id: 'cover-fill' };
  return Promise.all([
    done(play(fill, [{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], options)),
    done(
      play(
        dot,
        [
          { transform: `translateX(${from * TRACK_PX}px)` },
          { transform: `translateX(${to * TRACK_PX}px)` },
        ],
        options,
      ),
    ),
  ]);
}

/** Departure (Motion): the panel and the lockup come in under the leaving pop-up, the fill to 0.8. */
export function departIn(root) {
  const reduce = prefersReducedMotion();
  const panel = root?.querySelector('[data-cover-panel]');
  const lock = root?.querySelector('[data-cover-lock]');
  play(panel, [{ opacity: 0 }, { opacity: 1 }], {
    duration: reduce ? DUR.fade : DUR.glide,
    easing: EASE.standard,
  });
  play(
    lock,
    [
      { opacity: 0, transform: 'translateY(8px)' },
      { opacity: 1, transform: 'none' },
    ],
    {
      duration: reduce ? DUR.fade : DUR.glide,
      delay: reduce ? 0 : 100,
      easing: EASE.decelerate,
      fill: 'backwards',
    },
  );
  if (reduce) setFill(root, HOLD);
  else fillTo(root, 0, HOLD, { duration: 700, easing: EASE.standard });
}

/** Keep working, give up and the landing's end: the lockup rises away, then the panel fades. */
export function coverOut(root) {
  const reduce = prefersReducedMotion();
  const panel = root?.querySelector('[data-cover-panel]');
  const lock = root?.querySelector('[data-cover-lock]');
  return Promise.all([
    done(
      play(
        lock,
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(-8px)' },
        ],
        { duration: reduce ? DUR.fade : DUR.tick, easing: EASE.accelerate, fill: 'forwards' },
      ),
    ),
    done(
      play(panel, [{ opacity: 1 }, { opacity: 0 }], {
        duration: reduce ? DUR.fade : DUR.glide,
        delay: reduce ? 0 : 50,
        easing: EASE.standard,
        fill: 'forwards',
      }),
    ),
  ]);
}

/**
 * The mark, the title, the line, the track and Keep working: the cover's and the landing's.
 * @param {{ title: import('react').ReactNode, line: string, lineId?: string,
 *   keep?: import('react').ReactNode }} props
 */
export function CoverLockup({ title, line, lineId, keep = null }) {
  return (
    <div className={styles.panel} data-cover-panel="">
      <div className={styles.lock} data-cover-lock="">
        <span aria-hidden="true">
          <Logo size={48} wordmark={false} />
        </span>
        <p className={styles.title}>{title}</p>
        <p className={styles.line} id={lineId}>
          {line}
        </p>
        <div className={styles.track} aria-hidden="true">
          <span className={styles.fill} data-cover-fill="" />
          <span className={styles.dot} data-cover-dot="" />
        </div>
        {keep}
      </div>
    </div>
  );
}

/** Every other child of <body> inert while the cover shows; returns the undo. */
function inertOthers(own) {
  const changed = [...document.body.children].filter((el) => el !== own && !el.inert);
  changed.forEach((el) => {
    el.inert = true;
  });
  return () =>
    changed.forEach((el) => {
      el.inert = false;
    });
}

/** The line of each state: the trigger's line until the server takes long or the tab is offline. */
export function coverLine(state, line) {
  if (state === 'waiting') return UPDATE_WORDS.coverRestarting;
  if (state === 'offline') return UPDATE_WORDS.coverOffline;
  return line;
}

/** The cover's markup (UpdateCover portals it into <body>). */
export function CoverView({ state, title, line, onKeepWorking, rootRef, keepRef }) {
  const waiting = state === 'waiting' || state === 'offline';
  const keep = (
    <Button
      ref={keepRef}
      variant="secondary"
      className={styles.keep}
      onClick={onKeepWorking}
      tabIndex={waiting ? 0 : -1}
      aria-hidden={waiting ? undefined : 'true'}
      aria-describedby={LINE_ID}
    >
      {UPDATE_WORDS.keepWorking}
    </Button>
  );
  return (
    <div
      ref={rootRef}
      className={styles.cover}
      role="status"
      aria-live="polite"
      tabIndex={-1}
      data-state={state}
      data-update-cover=""
    >
      <CoverLockup title={title} line={coverLine(state, line)} lineId={LINE_ID} keep={keep} />
    </div>
  );
}

/**
 * @param {{ state: 'departing' | 'waiting' | 'offline', title: string, line: string,
 *   onKeepWorking: () => void, coverRef?: { current: HTMLElement | null } }} props  `line`: the
 *   trigger's line (Words); `coverRef` gets the root, for the engine's coverOut
 */
export default function UpdateCover({ state, title, line, onKeepWorking, coverRef }) {
  const rootRef = useRef(null);
  const keepRef = useRef(null);
  const waiting = state === 'waiting' || state === 'offline';

  useEffect(() => {
    const root = rootRef.current;
    if (coverRef) coverRef.current = root;
    const undo = inertOthers(root);
    root?.focus({ preventScroll: true });
    departIn(root);
    return () => {
      undo();
      if (coverRef?.current === root) coverRef.current = null;
    };
  }, [coverRef]);

  useEffect(() => {
    if (!waiting) return;
    keepRef.current?.focus({ preventScroll: true });
    play(keepRef.current, [{ opacity: 0 }, { opacity: 1 }], {
      duration: prefersReducedMotion() ? DUR.fade : DUR.in,
      easing: EASE.decelerate,
    });
  }, [waiting]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <CoverView
      state={state}
      title={title}
      line={line}
      onKeepWorking={onKeepWorking}
      rootRef={rootRef}
      keepRef={keepRef}
    />,
    document.body,
  );
}
