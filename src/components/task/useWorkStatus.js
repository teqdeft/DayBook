'use client';
// A press of the task window's Status control (CONTRACT 29, Task window): every button, for every
// role, posts `POST /api/project-tasks/[id]/work-status` (never the status route: "Done" reports
// the task done, a manager still completes it). The pressed status shows at once (`busyStatus`);
// on the answer the window's details load again (forgetTaskDetails), the page refreshes in a
// transition and the toast says what happened ("Status changed to Blocked.", or "Reported as
// done." with who was told). The answer's work status is shown until the details come back, so
// the buttons never step back for a moment. On an error the pressed state goes back and the toast
// gives the API's words. The swap (the work status shown before the answer and the answer's) lets
// the rail crossfade its source line (CONTRACT 29, Motion); it stays until its fade has played
// (`swap.end`, or at the latest four fades later, so a fade cut short never plays again).
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { DUR } from '@/lib/motion/tokens';
import { sayStatusChanged } from '@/app/(app)/projects/[id]/taskEvents';
import { forgetTaskDetails } from './useTaskDetails';
import { statusToast } from './workStatusView';

/**
 * @param {{ id: number, workStatus?: object | null }} task the task shown (TaskDetails); its
 *   `workStatus` is a new object once its details load again
 * @returns {[string | null, (status: string) => void, object | undefined,
 *   { from: object | null, to: object | null, end: () => void } | null]} the status being saved
 *   (null when none), the press, the work status to show instead of the task's (the answer of
 *   the last save, until the details load again; undefined otherwise), and the last answer's swap
 *   (the work status shown at the press and the answer's) until `end` is called
 */
export function useWorkStatus(task) {
  const router = useRouter();
  const toast = useToast();
  const [busyStatus, setBusyStatus] = useState(null);
  const [answered, setAnswered] = useState(null);
  const [swap, setSwap] = useState(null);
  const [, startTransition] = useTransition();

  // The details loaded again bring a new workStatus object; until then the answer's shows.
  const fresh = answered && answered.id === task.id && answered.before === task.workStatus;
  const shown = fresh ? answered.workStatus : undefined;

  async function set(status) {
    if (busyStatus) return;
    setBusyStatus(status);
    const from = shown === undefined ? (task.workStatus ?? null) : shown;
    try {
      const { data } = await api.post(`/api/project-tasks/${task.id}/work-status`, { status });
      const to = data?.workStatus ?? null;
      setAnswered({ id: task.id, before: task.workStatus, workStatus: to });
      const next = { id: task.id, from, to };
      next.end = () => setSwap((now) => (now === next ? null : now));
      setSwap(next);
      setTimeout(next.end, DUR.tag * 4);
      forgetTaskDetails(task.id);
      sayStatusChanged(task.id); // My tasks crossfades the counts of the refresh
      toast(statusToast(status, data?.toldNames));
      startTransition(() => router.refresh());
    } catch (error) {
      toast({ title: "Couldn't change the status", body: error.message, tone: 'error' });
    } finally {
      setBusyStatus(null);
    }
  }

  return [busyStatus, set, shown, swap?.id === task.id ? swap : null];
}
