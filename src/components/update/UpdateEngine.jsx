'use client';
// The update engine (CONTRACT 31, UP): AppShell's `notice` slot. It watches the page (activity,
// typing, Later from other tabs, refreshes that meet the guard), opens the Update ready pop-up at
// a calm moment, shows the tab after Later, the cover while Daybook updates, and after a landing
// the toasts (the carried save toast first). In an automated browser it also gives the test hook
// (U19). The steps themselves are in useUpdateFlow.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, X } from 'lucide-react';
import { useToast, useToastSlot } from '@/components/ToastProvider';
import { onSeenElsewhere, openWhatsNew, seenValue } from '@/components/whatsNew/whatsNewClient';
import { compareVersions } from '@/lib/versions';
import { watchActivity } from './calmMoment';
import { setCompanyZone } from './companyZone';
import { landed, onLanded } from './handoff';
import { onGuardedRefresh, setPopupOpen } from './routerGuard';
import { UPDATE_WORDS as W } from './updateWords';
import {
  getUpdate,
  markShown,
  noteBuild,
  simulateUpdate,
  startUpdateStore,
  useUpdate,
  wasShown,
} from './updateStore';
import UpdateCover from './UpdateCover';
import UpdateDialog from './UpdateDialog';
import UpdateTab from './UpdateTab';
import { useUpdateFlow } from './useUpdateFlow';
import styles from './UpdateEngine.module.css';

const CALM_EVERY_MS = 2000;

/** The answers the server wait reads after the test hook's simulate (U19). */
export const simulatedFetch = (ready, build) => async () =>
  ready === 'now'
    ? { status: 200, json: async () => ({ build }) }
    : { status: 503, json: async () => null };
const TOAST_MS = 5000;

/**
 * The page watchers, the guard's listener, "seen" from another tab (Flow 6: the slides fold) and
 * the test hook (U19), while the shell is there.
 */
function useWatchers(actions, stateRef, userId) {
  useEffect(() => {
    const stops = [
      startUpdateStore(window),
      watchActivity(document),
      onGuardedRefresh(() => actions.guardedRefresh()),
      onSeenElsewhere(userId, () => actions.foldIfSeen()),
    ];
    if (navigator.webdriver === true) {
      window.__daybookUpdate = {
        simulate({ build, version = null, ready = 'now' } = {}) {
          actions.r.serverFetch = simulatedFetch(ready, build);
          simulateUpdate({ build, version });
        },
        showWhatsNew: () => openWhatsNew({ slide: 0 }),
        state: () => stateRef.current(),
      };
      stops.push(() => delete window.__daybookUpdate);
    }
    return () => stops.forEach((stop) => stop());
  }, [actions, stateRef, userId]);
}

/** U6: tries every 2 s and on focus and visibility while the pop-up may open by itself. */
function useAutoOpen(actions, want) {
  useEffect(() => {
    if (!want) return undefined;
    let stopped = false;
    let busy = false;
    const attempt = async () => {
      if (stopped || busy) return;
      busy = true;
      await actions
        .tryAutoOpen(() => !stopped)
        .finally(() => {
          busy = false;
        });
    };
    const timer = setInterval(attempt, CALM_EVERY_MS);
    window.addEventListener('focus', attempt);
    document.addEventListener('visibilitychange', attempt);
    attempt();
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', attempt);
      document.removeEventListener('visibilitychange', attempt);
    };
  }, [actions, want]);
}

/**
 * U14: the landing's toasts, once the landing ran and its `to` is this build (in a test, after
 * simulate); a page still older than `to` shows only the tab (U15).
 */
function useLandedToasts({ own, userId, seen, toast, onOlder }) {
  const [landing, setLanding] = useState(() => landed());
  const [dismissed, setDismissed] = useState(false);
  const shown = useRef(false);
  useEffect(() => onLanded(setLanding), []);
  const ready = Boolean(landing) && (landing.to === null || landing.to === own);
  const offer = ready && offersSlides(landing, userId, seen);
  useEffect(() => {
    if (!landing || shown.current) return;
    if (landing.to !== null && landing.to !== own) {
      if (own === 'local') return; // a local build waits for the test hook's simulate (U19)
      shown.current = true;
      onOlder(landing);
      return;
    }
    shown.current = true;
    if (landing.toast) toast(landing.toast);
    if (landing.kind !== 'version' || !landing.version) toast(W.upToDate);
    else if (!offersSlides(landing, userId, seen)) toast(W.updated(landing.version));
  }, [landing, own, userId, seen, toast, onOlder]);
  const action = offer && !dismissed ? { version: landing.version, slide: landing.slide } : null;
  return [action, () => setDismissed(true)];
}

/** "See what's new" when the slides of a new version weren't finished (U14). */
function offersSlides(landing, userId, seen) {
  if (landing.kind !== 'version' || !landing.version || landing.slide === null) return false;
  return compareVersions(seenValue(userId, seen), landing.version) < 0;
}

/** "Updated to Daybook X" with See what's new: the engine's own toast, under the others. */
function LandedToast({ action, onGone }) {
  const slot = useToastSlot();
  const held = useRef(new Set());
  const timer = useRef(null);
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  // 5 s, stopped while the pointer or focus is on it (WCAG 2.2.1), as the bell's Undo.
  const arm = useCallback(() => {
    clearTimeout(timer.current);
    if (held.current.size === 0) timer.current = setTimeout(() => gone.current(), TOAST_MS);
  }, []);
  const hold = (reason, on) => {
    if (on) held.current.add(reason);
    else held.current.delete(reason);
    arm();
  };
  useEffect(() => {
    arm();
    return () => clearTimeout(timer.current);
  }, [arm]);
  const words = W.updated(action.version);
  return createPortal(
    <div className={slot ? styles.stacked : styles.region} role="status" aria-live="polite">
      <div
        className={styles.toast}
        onPointerEnter={() => hold('pointer', true)}
        onPointerLeave={() => hold('pointer', false)}
        onFocus={() => hold('focus', true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) hold('focus', false);
        }}
      >
        <CircleCheck className={styles.icon} size={20} strokeWidth={1.8} aria-hidden="true" />
        <div className={styles.text}>
          <p className={styles.title}>{words.title}</p>
          <p className={styles.body}>{words.body}</p>
          <button
            type="button"
            className={styles.action}
            onClick={() => {
              openWhatsNew({ slide: action.slide });
              onGone();
            }}
          >
            {W.seeWhatsNew}
          </button>
        </div>
        <button type="button" className={styles.close} onClick={onGone} aria-label="Dismiss">
          <X size={16} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </div>,
    slot ?? document.body,
  );
}

/**
 * @param {{ userId: number, version: string, seen: string, tz?: string }} props  `version` is
 *   APP_VERSION, `seen` the person's `whatsNewSeen` preference ('' or a version), `tz` the
 *   company's time zone (AutoRefresh's company day, U8).
 */
export default function UpdateEngine({ userId, seen, tz }) {
  useEffect(() => setCompanyZone(tz), [tz]);
  const toast = useToast();
  const update = useUpdate();
  const { flow, actions, coverRef, tabRef } = useUpdateFlow({ userId, seen, toast });
  const showTab = update.pending && !flow.popup && !flow.cover && (update.later || flow.inTab);
  const stateRef = useRef(null);
  useEffect(() => {
    stateRef.current = () => ({
      ...['pending', 'build', 'version', 'kind', 'later'].reduce(
        (picked, key) => ({ ...picked, [key]: getUpdate()[key] }),
        {},
      ),
      popup: flow.popup,
      mode: flow.mode,
      cover: flow.cover?.state ?? null,
      tab: showTab,
    });
  });
  useWatchers(actions, stateRef, userId);
  const want =
    update.pending &&
    !flow.popup &&
    !flow.cover &&
    (update.again || (!update.later && !wasShown()));
  useAutoOpen(actions, want);
  useEffect(() => setPopupOpen(flow.popup), [flow.popup]);
  useEffect(() => actions.takeFocusAfter(), [actions, flow.popup, flow.cover]);
  useEffect(() => {
    if (!update.pending && flow.popup && flow.mode !== 'updating') actions.dismiss();
  }, [actions, update.pending, flow.popup, flow.mode]);
  const [onOlder] = useState(() => (value) => {
    noteBuild({ build: value.to, version: value.version });
    markShown();
    actions.keepTab();
  });
  const [action, clearAction] = useLandedToasts({ own: update.own, userId, seen, toast, onOlder });
  const view = { kind: update.kind, version: update.version, refreshes: update.refreshes };
  return (
    <>
      {showTab ? <UpdateTab ref={tabRef} update={view} onOpen={actions.open} /> : null}
      <UpdateDialog
        open={flow.popup}
        update={view}
        mode={flow.mode}
        deck={flow.deck}
        slide={flow.slide}
        folded={flow.folded}
        label={flow.label}
        stuck={flow.stuck}
        onSlide={actions.setSlide}
        onLater={actions.later}
        onUpdate={actions.updateNow}
        onAnyway={actions.anyway}
        onGoBack={actions.goBack}
        onTryAgain={actions.tryAgain}
        onSeen={actions.seenSlides}
        onUnfold={actions.unfold}
      />
      {flow.cover ? (
        <UpdateCover
          state={flow.cover.state}
          title={
            view.kind === 'version' && view.version ? W.coverVersion(view.version) : W.coverFix
          }
          line={flow.cover.line}
          onKeepWorking={actions.keepWorking}
          coverRef={coverRef}
        />
      ) : null}
      {action ? <LandedToast action={action} onGone={clearAction} /> : null}
    </>
  );
}
