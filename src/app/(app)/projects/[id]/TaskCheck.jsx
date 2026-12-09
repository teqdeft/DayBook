'use client';
// The real checkbox on a task (CONTRACT 22): only the box ticks, never the title beside it. It shows
// the new state at once, while the request and the page refresh run, and goes back by itself if the
// request fails. Marking done offers Undo; unticking a done task just reopens it. Show it only to
// people who can manage the project: the status route refuses anyone else. Since 1.13 (CONTRACT
// 28, Motion) a box with `onChange` carries a check that draws (an inline SVG path, pathLength 1):
// the board's round tick shows it and draws it only while the card is `data-ticking`, so it never
// draws on load for tasks already done. `onChange(next, saved, { el, undo })` lets the board, the
// Table and My tasks play the tick (saved resolves true once the server has it, a Reopen's to the
// status route's answer `{ ...task, workStatus }`, false when it failed; `undo`: the untick is an
// Undo, not a Reopen, so My tasks places only a Reopen by the answer). Since 1.14 (CONTRACT 29)
// unticking a box while its task's "Marked done." toast still shows is that toast's Undo
// (`{ status: 'open', undo: true }`, the toast closes): the task comes back exactly as it was.
// Any other untick is a Reopen. An untick while the tick is still saving is never dropped
// (Motion, Holds: it cancels the move): the box and the motion take it at once and the Undo
// follows the tick's answer, with no toast. A tick while a request runs is dropped.
import { useOptimistic, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { sendUndo, usePendingUndo, useTaskUndo } from './TaskUndoProvider';
import { placeAfterTick } from './tickFocus';
import styles from './TaskCheck.module.css';

/** The check that draws (CONTRACT 28): `pathLength="1"`, so `stroke-dashoffset` 1 → 0 draws it. */
function DrawnCheck() {
  return (
    <svg
      className={styles.check}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20 6 9 17l-5-5" pathLength="1" />
    </svg>
  );
}

/**
 * The untick that is the Undo of the task's toast (CONTRACT 29): the box shows unticked until
 * the provider's request has its answer; false when no toast for the task shows.
 */
function undoInstead({ taskId, undoPending, settle, setChecked, startTransition }) {
  let release = () => {};
  const answered = new Promise((resolve) => (release = resolve));
  const asUndo = undoPending?.(taskId, {
    onSettled: (ok) => {
      settle(ok);
      release();
    },
  });
  if (!asUndo) return false;
  startTransition(async () => {
    setChecked(false);
    await answered;
  });
  return true;
}

/**
 * A tick whose request is still out, kept in `saving` until the answer: `answered` resolves true
 * once the server has it, false when it failed; `untick` is set by an untick meanwhile.
 */
function startTick(saving) {
  const tick = { untick: false };
  tick.answered = new Promise((resolve) => {
    tick.answer = (ok) => {
      if (saving.current === tick) saving.current = null;
      resolve(ok);
    };
  });
  saving.current = tick;
  return tick;
}

/**
 * An untick while the box's own tick is still saving (CONTRACT 29, Motion, Holds: an untick within
 * the 600 ms cancels the move): the box shows unticked at once (the motion heard it already); once
 * the tick has its answer the Undo follows (the toast's request; the tick offers no toast), or
 * nothing when the tick failed and the task stayed open.
 */
function untickWhileSaving({ taskId, tick, settle, setChecked, startTransition, refresh, toast }) {
  tick.untick = true;
  startTransition(async () => {
    setChecked(false);
    if (!(await tick.answered)) {
      settle(true); // the tick failed: the task stayed open
      return;
    }
    let ok = true;
    try {
      await sendUndo(taskId);
    } catch (error) {
      toast({ title: "Couldn't reopen the task", body: error.message, tone: 'error' });
      ok = false;
    }
    startTransition(() => refresh());
    settle(ok);
  });
}

/**
 * A tick's or a Reopen's request, then the tick's Undo toast (unless it was unticked meanwhile)
 * and the refresh; the state goes back by itself when the request fails.
 */
function send({ taskId, next, tick, offer, settle, setChecked, startTransition, refresh, toast }) {
  startTransition(async () => {
    setChecked(next);
    let ok = true;
    let answer = null;
    try {
      answer = await api.post(`/api/project-tasks/${taskId}/status`, {
        status: next ? 'done' : 'open',
      });
      // Unticked meanwhile: its Undo refreshes once the server has it.
      if (!tick?.untick) {
        if (next) offer();
        startTransition(() => refresh());
      }
    } catch (error) {
      toast({ title: "Couldn't change the task", body: error.message, tone: 'error' });
      ok = false;
    }
    tick?.answer(ok);
    // My tasks places a Reopen by the answer's workStatus (CONTRACT 29).
    settle(ok && (next || (answer?.data ?? true)));
  });
}

/**
 * The save behind the box: the new state at once, then the request, Undo and the refresh; the
 * state goes back by itself when the request fails.
 * @returns {{ checked: boolean, busy: boolean, change: (event: Event) => void }}
 */
function useStatusSave({ taskId, done, onChange }) {
  const router = useRouter();
  const toast = useToast();
  const offerUndo = useTaskUndo();
  const undoPending = usePendingUndo();
  const [checked, setChecked] = useOptimistic(done);
  const [busy, startTransition] = useTransition();
  const saving = useRef(null); // the tick whose request is still out

  function change(event) {
    const next = event.target.checked;
    if (busy && next) return;
    const origin = event.target;
    // A checkbox ticked with the space bar arrives as a click with no pointer behind it.
    const keyboard = event.nativeEvent?.detail === 0;
    // Read now: the card or row has often left by the time the server answers.
    const place = next ? placeAfterTick(origin) : null;
    let settle = () => {};
    const saved = new Promise((resolve) => (settle = resolve));
    const ctx = {
      taskId,
      settle,
      setChecked,
      startTransition,
      refresh: () => router.refresh(),
      toast,
    };
    // The motion hears whether an untick is an Undo or a Reopen (CONTRACT 29).
    const tell = (undo) => onChange?.(next, saved, { el: origin, undo });
    if (!next && saving.current) {
      tell(true);
      untickWhileSaving({ ...ctx, tick: saving.current });
      return;
    }
    const undo = !next && undoInstead({ ...ctx, undoPending });
    tell(undo);
    if (undo) return;
    const offer = () => offerUndo?.({ taskId, keyboard, origin, place });
    send({ ...ctx, next, tick: next ? startTick(saving) : null, offer });
  }
  return { checked, busy, change };
}

/**
 * @param {{ taskId: number, title: string, done?: boolean, className?: string,
 *   onChange?: (next: boolean, saved: Promise<object | boolean>,
 *     options: { el: HTMLInputElement, undo: boolean }) => void }} props
 *   title: names the box for screen readers ("Done: Scope signed off by Acme"); onChange: called
 *   at once, before the request (`el`: the box, so the motion finds its card or row); the drawn
 *   check comes with it (the board, the Table and My tasks), the plain box keeps the browser's
 */
export default function TaskCheck({ taskId, title, done = false, className, onChange }) {
  const { checked, busy, change } = useStatusSave({ taskId, done, onChange });
  return (
    <label className={[styles.hit, className].filter(Boolean).join(' ')}>
      <input
        type="checkbox"
        className={styles.box}
        aria-label={`Done: ${title}`}
        aria-busy={busy || undefined}
        checked={checked}
        onChange={change}
      />
      {onChange ? <DrawnCheck /> : null}
    </label>
  );
}
