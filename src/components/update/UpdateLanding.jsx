'use client';
// The landing after an update (CONTRACT 31, U13, U14): in the root layout's server HTML on every
// page, shown only under html[data-update='landing'] (the launch script sets it before the first
// paint when a fresh hand-off flag is there), so the new page starts under the same cover the old
// one left, with the same line (all four lines are in the HTML; CSS shows the one of
// html[data-update-line], the button's when it is missing). On mount it takes the flag, waits
// until the page has its content and its fonts, puts the scroll back, fills the line, lifts the
// cover, focuses #main and hands the landing to the engine (`setLanded`), which shows the toasts.
import { useEffect, useRef } from 'react';
import { APP_VERSION } from '@/config/version';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';
import { DUR, EASE } from '@/lib/motion/tokens';
import { now } from '@/lib/time';
import { CoverLockup, HOLD, coverOut, fillTo, setFill } from './UpdateCover';
import { HANDOFF_LINES, arriving, setArriving, setLanded, takeHandoff } from './handoff';
import { UPDATE_WORDS } from './updateWords';
import styles from './UpdateCover.module.css';

const READY_CAP_MS = 3000;
const BUSY = '#main[aria-busy="true"], #main [aria-busy="true"]';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let taken = false; // once per page load (React's Strict Mode mounts effects twice)

/** Resolves once #main is there and holds no aria-busy (every loading.js root has it), 3 s cap. */
function pageReady() {
  const ready = () => document.getElementById('main') && !document.querySelector(BUSY);
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (!ready()) return;
      observer.disconnect();
      clearTimeout(cap);
      resolve();
    });
    const cap = setTimeout(() => {
      observer.disconnect();
      resolve();
    }, READY_CAP_MS);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  });
}

/** The scroll as the old page had it, when the browser didn't put it there itself. */
function restoreScroll(scrollY) {
  const target = Math.max(
    0,
    Math.min(scrollY, document.documentElement.scrollHeight - window.innerHeight),
  );
  if (Math.abs(window.scrollY - target) > 1) window.scrollTo(0, target);
}

/** Motion's landing: from where the creep is to full, a beat, then the cover lifts. */
async function playLanding(root) {
  const fill = root?.querySelector('[data-cover-fill]');
  if (prefersReducedMotion()) {
    setFill(root, 1);
    await wait(300);
  } else {
    const from = fill ? new DOMMatrix(getComputedStyle(fill).transform).a || HOLD : HOLD;
    root?.querySelectorAll('[data-cover-fill], [data-cover-dot]').forEach((el) => {
      el.style.animation = 'none';
    });
    setFill(root, from);
    await fillTo(root, from, 1, { duration: DUR.fold, easing: EASE.standard });
    await wait(100);
  }
  await coverOut(root);
}

/** The landing's whole run, once the flag is taken. */
async function land(flag, root) {
  const html = document.documentElement;
  if (html.getAttribute('data-update') === 'landing') {
    await pageReady();
    await Promise.race([document.fonts?.ready, wait(READY_CAP_MS)]);
    restoreScroll(flag.scrollY);
    await playLanding(root);
    html.removeAttribute('data-update');
    document.getElementById('main')?.focus({ preventScroll: true });
  }
  const { kind, version, slide, to, toast } = flag;
  setLanded({ kind, version, slide, to, toast });
}

/** The landing cover and its hand-off to the engine (root layout, every page). */
export default function UpdateLanding() {
  const rootRef = useRef(null);
  useEffect(() => {
    if (taken) return;
    taken = true;
    clearTimeout(window.__daybookLandingFailsafe);
    const here = location.pathname + location.search + location.hash;
    let flag = null;
    try {
      flag = takeHandoff(window.sessionStorage, { now: now().valueOf(), path: here });
    } catch {
      flag = null; // storage blocked
    }
    const html = document.documentElement;
    if (!flag) {
      html.removeAttribute('data-update');
      return;
    }
    setArriving(flag);
    const failsafe = setTimeout(() => html.removeAttribute('data-update'), 6000);
    land(arriving(), rootRef.current).finally(() => clearTimeout(failsafe));
  }, []);

  return (
    <div ref={rootRef} className={styles.landing} aria-hidden="true" data-update-landing="">
      <CoverLockup
        title={
          <>
            <span className={styles.titleVersion}>{UPDATE_WORDS.coverVersion(APP_VERSION)}</span>
            <span className={styles.titleFix}>{UPDATE_WORDS.coverFix}</span>
          </>
        }
        line={HANDOFF_LINES.map((key) => (
          <span key={key} className={styles.landingLine} data-line={key}>
            {UPDATE_WORDS.coverLines[key]}
          </span>
        ))}
      />
    </div>
  );
}
