'use client';
// Holds "Marked done." and its Undo for the project page (CONTRACT 22), above the tabs' task rows:
// a row that was just ticked often leaves the list when the page refreshes, and the toast has to
// outlive it. Undo reopens the task exactly as it was (`{ status: 'open', undo: true }`, CONTRACT
// 29: its work status stays) and tells the board (TASK_REOPENED), whose tick hold would otherwise
// keep showing it done for a while (CONTRACT 28), and a task window still open on it reloads. Focus
// goes back to the checkbox, or, once it has left with its card or row, to the place read as it was
// ticked (tickFocus.js). Since 1.14 the toast's title and body come from `offer` ("Marked
// complete.", "Find it in the Completed tab."), with the provider's `undoBody` as the body when
// `offer` gives none (My tasks and the home card set it, the board doesn't), and unticking a box
// while that task's toast still shows is its Undo (usePendingUndo, TaskCheck).
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { forgetTaskDetails } from '@/components/task/useTaskDetails';
import { isShown } from './_board/table/tableDom';
import { sayReopened } from './taskEvents';
import UndoToast from './UndoToast';

const TaskUndoContext = createContext(null);
const PendingUndoContext = createContext(null);

/**
 * @returns {null | ((tick: { taskId: number, keyboard?: boolean, origin?: HTMLElement | null,
 *   place?: (() => HTMLElement | null) | null, title?: string, body?: string | null }) => void)}
 *   offers Undo for a task just marked done (place: tickFocus.placeAfterTick's; title "Marked
 *   done." unless given, "Marked complete." for Mark complete; body: the provider's `undoBody`
 *   unless given); null outside a TaskUndoProvider
 */
export function useTaskUndo() {
  return useContext(TaskUndoContext);
}

/**
 * The Undo of a task whose toast still shows (CONTRACT 29): unticking that task's box is its Undo,
 * not a Reopen. The function runs the Undo (the same request; the toast closes) and answers true,
 * or answers false when no toast for that task shows; `onSettled(ok)` is called once the request
 * has an answer (true when the server has it), so the box can hold its new state until then.
 * @returns {null | ((taskId: number, options?: { onSettled?: (ok: boolean) => void }) => boolean)}
 *   null outside a TaskUndoProvider
 */
export function usePendingUndo() {
  return useContext(PendingUndoContext);
}

/**
 * The Undo's request (CONTRACT 29): the task reopens exactly as it was (`undo: true`, its work
 * status stays), the board and My tasks hear it (TASK_REOPENED) and a task window still open on it
 * loads its details again. Throws the ApiError when refused. TaskCheck sends it too, for an untick
 * while the tick was still saving.
 * @param {number} taskId
 * @param {{ focus?: Element | null }} [options] focus: where a keyboard Undo put the focus while
 *   the box was away (My tasks gives it to the box once the row is back)
 */
export async function sendUndo(taskId, { focus = null } = {}) {
  await api.post(`/api/project-tasks/${taskId}/status`, { status: 'open', undo: true });
  sayReopened(taskId, { focus });
  // A task window still open on it loads its details again (Completed back to the buttons).
  forgetTaskDetails(taskId);
}

/**
 * Back to the checkbox, or, once it has left with its card or row, to the place read as it was
 * ticked (a box that isn't a control takes the focus where it is, without a scroll).
 * @returns {HTMLElement | null} where the focus went
 */
export function returnFocus({ origin, place }) {
  const target = isShown(origin) ? origin : (place?.() ?? null);
  target?.focus({ preventScroll: target.getAttribute('tabindex') === '-1' });
  return target ?? null;
}

/**
 * The toast now and its Undo: `offer` shows one, `undo` reopens its task, `undoFor` is the Undo
 * of a box unticked while its task's toast shows.
 */
function usePendingToast(undoBody) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState(null);
  const nextKey = useRef(0);

  const offer = useCallback(
    ({
      taskId,
      keyboard = false,
      origin = null,
      place = null,
      title = 'Marked done.',
      body = undoBody,
    }) => {
      nextKey.current += 1;
      const key = nextKey.current;
      setPending({ key, title, body: body ?? null, taskId, keyboard, origin, place });
    },
    [undoBody],
  );

  async function reopen(shown, { focus = true } = {}) {
    setPending(null);
    const put = focus && shown.keyboard ? returnFocus(shown) : null;
    try {
      await sendUndo(shown.taskId, { focus: put });
      router.refresh();
      return true;
    } catch (error) {
      toast({ title: "Couldn't reopen the task", body: error.message, tone: 'error' });
      return false;
    }
  }

  function undoFor(taskId, { onSettled } = {}) {
    if (!pending || Number(pending.taskId) !== Number(taskId)) return false;
    reopen(pending, { focus: false }).then((ok) => onSettled?.(ok));
    return true;
  }

  return { pending, setPending, offer, undo: () => (pending ? reopen(pending) : null), undoFor };
}

/**
 * @param {{ undoBody?: string, children: import('react').ReactNode }} props undoBody: the toast's
 *   body when `offer` gives none ("Find it in the Completed tab." on My tasks, "Find it in My
 *   tasks, in the Completed tab." on the home cards; none on the board)
 */
export function TaskUndoProvider({ undoBody, children }) {
  const { pending, setPending, offer, undo, undoFor } = usePendingToast(undoBody ?? null);
  return (
    <TaskUndoContext.Provider value={offer}>
      <PendingUndoContext.Provider value={undoFor}>
        {children}
        <UndoToast
          pending={pending}
          onUndo={undo}
          onEnd={() => setPending(null)}
          onLeave={() => {
            if (pending) returnFocus(pending);
          }}
        />
      </PendingUndoContext.Provider>
    </TaskUndoContext.Provider>
  );
}
