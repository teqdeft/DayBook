'use client';
// The update engine's state machine (CONTRACT 31, U6 to U12), so UpdateEngine stays short: when
// the pop-up opens by itself, Later, Update now and what isn't saved yet (U10), the departure, the
// server wait and the reload (U11 to U13). `createFlow` holds the actions over refs, so a timer or
// an answer that comes late never acts on an old state; each new step ends the ones before it.
import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';
import { now } from '@/lib/time';
import { lastToast } from '@/components/ToastProvider';
import { isCalm } from './calmMoment';
import { writeHandoff } from './handoff';
import { WAIT, waitForServer, warmCache } from './serverWait';
import { findUnsaved, holdUpdating } from './unsavedWork';
import { UPDATE_WORDS as W } from './updateWords';
import {
  chooseLater,
  clearAgain,
  getUpdate,
  markShown,
  noteBuild,
  onWritesSettled,
} from './updateStore';
import { coverOut } from './UpdateCover';
import { createDeckActions } from './flowDeck';

// popup: open; mode: as UpdateDialog's; cover: { state, line } while updating; inTab: the tab
// shows in this tab (Go back, Keep working, a failed try); deck, folded, slide: What's new (U7).
export const INITIAL_FLOW = Object.freeze({ popup: false, mode: 'ask', label: null, stuck: false });
const FLOW = { ...INITIAL_FLOW, cover: null, inTab: false, deck: null, folded: false, slide: 0 };
const SAVING_LIMIT_MS = 10000;
const UPLOAD_EVERY_MS = 500;
const WARM_CAP_MS = 1500;
const LINES = new Set(['button', 'anyway', 'saved', 'report']);
const lineOf = (trigger) =>
  trigger === 'save' ? 'saved' : LINES.has(trigger) ? trigger : 'button';
const REPORT_MODE = { failed: 'report-failed', invalid: 'report-invalid', held: 'held' };
const clock = () => now().valueOf();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const focusQuietly = (el) => el?.focus({ preventScroll: true });

/**
 * @param {{ setFlow: Function, flow: { current: object }, toast: Function, userId: number,
 *   seen: string, coverRef: { current: HTMLElement | null },
 *   tabRef: { current: HTMLElement | null } }} ctx
 */
export function createFlow(ctx) {
  const r = { run: 0, stops: [], controller: null, release: null, carry: null };
  Object.assign(r, { entry: null, field: null, focusAfter: null, deck: null, serverFetch: null });
  const set = (patch) =>
    ctx.setFlow((flow) => ({ ...flow, ...(typeof patch === 'function' ? patch(flow) : patch) }));
  const alive = (run) => run === r.run;
  function newRun() {
    r.run += 1;
    r.stops.splice(0).forEach((stop) => stop());
    return r.run;
  }
  const focusTab = () => focusQuietly(ctx.tabRef.current);
  const whatsNew = createDeckActions({ ctx, r, set });

  /** U8: slides folded if seen (here or in another tab), else at the slide they were on. */
  function open() {
    newRun();
    whatsNew.loadDeck();
    set((flow) => ({
      popup: true,
      mode: 'ask',
      label: null,
      stuck: false,
      ...whatsNew.seenFold(flow),
    }));
  }

  function close(focusAfter = null) {
    newRun();
    r.carry = null;
    r.focusAfter = focusAfter;
    set({ popup: false, inTab: true, stuck: false });
  }

  /** Later, X, Escape (U8): the key for every tab of this browser; the tab shows. */
  function later() {
    chooseLater();
    close(() => {
      const active = document.activeElement;
      if (!active || active === document.body) focusTab();
    });
  }

  function goBack() {
    const { mode } = ctx.flow.current;
    const field = r.field;
    const entry = r.entry;
    close(() => {
      if (mode === 'typing' && field?.isConnected) {
        field.focus();
        const end = field.value?.length;
        if (typeof end === 'number') field.setSelectionRange?.(end, end);
      } else if (mode === 'held' || mode === 'report-invalid') entry?.focus();
      else if (document.activeElement === document.body) focusTab();
    });
  }

  function notice(mode, extra = {}) {
    set({ popup: true, mode, stuck: false, label: null, ...extra });
  }

  /** A save on its way: wait for its answer (U10 `saving`), at most 10 s before Anyway shows. */
  function waitForWrites(run) {
    notice('saving');
    const timer = setTimeout(() => alive(run) && set({ stuck: true }), SAVING_LIMIT_MS);
    const stop = onWritesSettled(() => alive(run) && runUpdate('saved'));
    r.stops.push(stop, () => clearTimeout(timer));
  }

  function waitForUpload(run, trigger) {
    notice('upload');
    const timer = setInterval(() => {
      if (alive(run) && findUnsaved(document)?.kind !== 'upload') runUpdate(trigger);
    }, UPLOAD_EVERY_MS);
    r.stops.push(() => clearInterval(timer));
  }

  /** The report's save (U10 `report`): flush, then on; or the notice its state asks for. */
  async function flushReport(run, entry) {
    notice('report-saving');
    const saved = await entry.flush().catch(() => false);
    if (!alive(run)) return;
    const state = entry.state();
    if (saved || state === 'saved') runUpdate('report');
    else notice(REPORT_MODE[state] ?? 'report-failed');
  }

  /** U10: the first thing not saved yet, in its order; nothing → the departure. */
  function runUpdate(trigger = 'button') {
    const run = newRun();
    const found = trigger === 'anyway' ? null : findUnsaved(document);
    if (!found) return depart(lineOf(trigger));
    if (found.kind === 'saving') return waitForWrites(run);
    if (found.kind === 'upload') return waitForUpload(run, trigger);
    if (found.kind === 'report') {
      r.entry = found.entry;
      if (found.state === 'waiting' || found.state === 'saving')
        return flushReport(run, found.entry);
      return notice(REPORT_MODE[found.state] ?? 'report-failed');
    }
    if (found.kind === 'changes') return notice('changes');
    r.field = found.field;
    return notice('typing', { label: found.label });
  }

  function updateNow() {
    chooseLater(); // U16: the other tabs show only the tab
    runUpdate('button');
  }

  function tryAgain() {
    const run = newRun();
    if (r.entry) flushReport(run, r.entry);
    else runUpdate('button');
  }

  /** A refresh met the guard (U9b): the save's toast rides along. */
  function guardedRefresh() {
    if (ctx.flow.current.cover) return;
    r.carry = lastToast();
    runUpdate('save');
  }

  /** U12: the cover, the server wait, the warm cache, the flag and the reload. */
  async function depart(lineKey) {
    const run = newRun();
    r.release?.();
    r.release = holdUpdating();
    const line = W.coverLines[lineKey] ?? W.coverLines.button;
    set({ popup: false, mode: 'updating', cover: { state: 'departing', line }, inTab: false });
    const shown = wait(prefersReducedMotion() ? WAIT.minShownReducedMs : WAIT.minShownMs);
    const controller = new AbortController();
    r.controller = controller;
    const result = await waitForServer(serverOptions(controller.signal));
    if (!alive(run) || result === 'stopped') return;
    if (result === 'gave-up') return lift({ gaveUp: true });
    const warm = warmCache({ fetch: (...args) => window.fetch(...args), href: location.href });
    await Promise.all([shown, Promise.race([warm, wait(WARM_CAP_MS)])]);
    if (!alive(run)) return;
    reload(lineKey);
  }

  function serverOptions(signal) {
    const update = getUpdate();
    const setCover = (state) =>
      set((flow) => (flow.cover ? { cover: { ...flow.cover, state } } : {}));
    return {
      target: update.build,
      own: update.own,
      fetch: r.serverFetch ?? ((...args) => window.fetch(...args)),
      now: clock,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (timer) => clearTimeout(timer),
      signal,
      visible: () => document.visibilityState === 'visible',
      online: () => navigator.onLine !== false,
      onSlow: () => setCover('waiting'),
      onOffline: () => setCover('offline'),
      onReady: noteBuild, // a newer build than the target: the hand-off's `to` is that one (U3)
    };
  }

  function reload(lineKey) {
    const update = getUpdate();
    const { deck, folded, slide } = ctx.flow.current;
    const carried = lineKey === 'saved' ? (r.carry ?? lastToast()) : null;
    const flag = {
      from: update.own,
      to: update.build,
      version: update.version,
      kind: update.kind ?? 'fix',
      at: clock(),
      path: location.pathname + location.search + location.hash,
      scrollY: window.scrollY,
      slide: update.kind === 'version' && deck && !folded ? slide : null,
      toast: carried,
    };
    writeHandoff(window.sessionStorage, flag, lineKey); // the line: the landing keeps it (U14)
    location.reload();
  }

  /** Keep working and give up: the cover lifts, the hold ends, the tab shows (U12). */
  async function lift({ gaveUp = false } = {}) {
    newRun();
    r.controller?.abort();
    await coverOut(ctx.coverRef.current);
    r.release?.();
    r.release = null;
    r.focusAfter = focusTab;
    set({ cover: null, mode: 'ask', inTab: true });
    if (gaveUp) ctx.toast({ ...W.gaveUp, tone: 'error' });
  }

  /** U6: at a calm moment, after the deck (U7) and a calm second more; once per build (U15). */
  async function tryAutoOpen(stillWanted) {
    if (!isCalm(document)) return;
    await whatsNew.loadDeck();
    if (!stillWanted() || !isCalm(document)) return;
    await wait(1000);
    if (!stillWanted() || !isCalm(document)) return;
    const again = getUpdate().again;
    if (!markShown() && !again) return;
    if (again) clearAgain();
    open();
  }

  return {
    r,
    open,
    later,
    goBack,
    updateNow,
    anyway: () => runUpdate('anyway'),
    tryAgain,
    guardedRefresh,
    keepWorking: () => lift(),
    dismiss: () => close(),
    keepTab: () => set({ inTab: true }),
    seenSlides: whatsNew.seenSlides,
    unfold: whatsNew.unfold,
    foldIfSeen: whatsNew.foldIfSeen,
    setSlide: (slide) => set({ slide }),
    tryAutoOpen,
    takeFocusAfter() {
      const focus = r.focusAfter;
      r.focusAfter = null;
      focus?.();
    },
  };
}

/** The flow's state and its actions, made once. */
export function useUpdateFlow({ userId, seen, toast }) {
  const [flow, setFlow] = useState(FLOW);
  const flowRef = useRef(flow);
  const coverRef = useRef(null);
  const tabRef = useRef(null);
  const [ctx] = useState(() => ({ setFlow, flow: flowRef, toast, userId, seen, coverRef, tabRef }));
  const [actions] = useState(() => createFlow(ctx));
  useEffect(() => {
    flowRef.current = flow;
    Object.assign(ctx, { toast, userId, seen });
  });
  return { flow, actions, coverRef, tabRef };
}
