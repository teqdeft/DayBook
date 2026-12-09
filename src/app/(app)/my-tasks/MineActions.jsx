'use client';
// A My tasks row's button (CONTRACT 29, Tick, Mark complete, Reopen and Undo): "Mark complete" on
// Given by me's Reported done rows and "Reopen" on completed rows the viewer manages on a project
// that isn't Completed. Not optimistic: the button is busy until the answer, then the row's hold
// and move (useMineTick) with "Marked complete." and Undo, or "Reopened." (no Undo, as 1.13); an
// error says "Couldn't change the task" with the API's message and the row stays as it was.
// Compact (36 px, 13 px) in the table, 44 px in the stacked list.
import { startTransition, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, RotateCcw } from 'lucide-react';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import BusyButton from '@/app/(app)/projects/[id]/BusyButton';
import { useTaskUndo } from '@/app/(app)/projects/[id]/TaskUndoProvider';
import { rowControls } from './myTasksView';
import { nextFocus } from './useMineTick';
import styles from './MyTaskRow.module.css';

/** The press: the request, then the hold, the toast and the refresh. */
function usePress({ row, action, moves }) {
  const router = useRouter();
  const toast = useToast();
  const offer = useTaskUndo();
  const [busy, setBusy] = useState(false);
  async function press(event) {
    const button = event.currentTarget;
    const complete = action === 'complete';
    const focusTo = nextFocus(button, action); // read when pressed
    setBusy(true);
    try {
      const answer = await api.post(`/api/project-tasks/${row.id}/status`, {
        status: complete ? 'done' : 'open',
      });
      setBusy(false);
      if (complete) {
        moves?.marked(row, { focusTo });
        offer?.({ taskId: row.id, origin: button, place: focusTo, title: 'Marked complete.' });
      } else {
        moves?.reopened(row, answer?.data?.workStatus ?? null, { focusTo });
        toast({ title: 'Reopened.' });
      }
      startTransition(() => router.refresh());
    } catch (error) {
      setBusy(false);
      toast({ title: "Couldn't change the task", body: error.message, tone: 'error' });
    }
  }
  return { busy, press };
}

/**
 * @param {{ row: object, view: 'mine' | 'given', moves?: { marked: Function,
 *   reopened: Function }, tall?: boolean }} props moves: useMineTick's; tall: the stacked list's
 *   44 px button
 */
export default function MineActions({ row, view, moves, tall = false }) {
  const { action } = rowControls(row, view);
  const { busy, press } = usePress({ row, action, moves });
  if (!action) return null;
  const complete = action === 'complete';
  const Icon = complete ? Check : RotateCcw;
  return (
    <BusyButton
      variant="secondary"
      size="small"
      busy={busy}
      onClick={press}
      icon={<Icon size={16} strokeWidth={1.8} aria-hidden="true" />}
      aria-label={complete ? `Mark ${row.title} complete` : `Reopen ${row.title}`}
      data-mine-action={action}
      className={[styles.rowButton, tall ? styles.rowButtonTall : null].filter(Boolean).join(' ')}
    >
      {complete ? 'Mark complete' : 'Reopen'}
    </BusyButton>
  );
}
