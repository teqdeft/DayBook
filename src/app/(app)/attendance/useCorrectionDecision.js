'use client';
// Approve and Decline of a correction request (CONTRACT 33, Q21, Q36, Q50): the state behind
// CorrectionActions' buttons and its Decline dialog. Approve applies it right away; Decline sends
// the note the person receives (the route and the stored status stay "reject"). Pressing either
// counts as seeing the card; a decided card goes away with the refresh, so the focus moves on to
// the next card's title. A request someone else decided meanwhile (or that is gone) closes the
// dialog, says so and refreshes the list.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { focusAfterDecision } from '../requests/focusAfter';
import { useSeen } from '../requests/useSeen';

/** The request no longer waits: someone decided it, or it is gone. */
const isStale = (error) => error?.code === 'REQUEST_ALREADY_HANDLED' || error?.status === 404;

/** Approve: applies the correction and says so. */
async function approveIt({ id, name, title, toast, setBusy, refreshList }) {
  setBusy('approve');
  try {
    await api.post(`/api/attendance-corrections/${id}/approve`, {});
    toast({ title: 'Correction approved', body: `${name}: ${title}` });
    refreshList();
  } catch (err) {
    toast({ title: "Couldn't approve it", body: err.message, tone: 'error' });
    if (isStale(err)) refreshList();
  } finally {
    setBusy(null);
  }
}

/** Decline: sends the note; a field error stays in the dialog. */
async function declineIt({ id, name, note, toast, setBusy, setError, setDeclining, refreshList }) {
  setBusy('decline');
  setError(null);
  try {
    await api.post(`/api/attendance-corrections/${id}/reject`, { note });
    setDeclining(false);
    toast({ title: 'Correction declined', body: `${name} gets your note.` });
    refreshList();
  } catch (err) {
    if (isStale(err)) {
      setDeclining(false);
      toast({ title: "Couldn't decline it", body: err.message, tone: 'error' });
      refreshList();
    } else setError(err.fields?.note ?? err.message);
  } finally {
    setBusy(null);
  }
}

/**
 * @param {{ id: number, name: string, title: string, cardKey?: string }} input title = their
 *   reason (the toast); cardKey = the card's `data-request-key`
 * @returns {{ busy: 'approve' | 'decline' | null, declining: boolean, note: string,
 *   error: string | null, setNote: (note: string) => void, approve: () => Promise<void>,
 *   openDecline: () => void, closeDecline: () => void, decline: (event) => Promise<void> }}
 */
export function useCorrectionDecision({ id, name, title, cardKey }) {
  const router = useRouter();
  const toast = useToast();
  const { markSeen } = useSeen();
  const [busy, setBusy] = useState(null);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const refreshList = () => {
    focusAfterDecision(cardKey);
    router.refresh();
  };
  const parts = { id, name, title, toast, setBusy, refreshList };
  return {
    busy,
    declining,
    note,
    error,
    setNote,
    approve: () => {
      markSeen(cardKey);
      return approveIt(parts);
    },
    openDecline: () => {
      markSeen(cardKey);
      setNote('');
      setError(null);
      setDeclining(true);
    },
    closeDecline: () => setDeclining(false),
    decline: (event) => {
      event.preventDefault();
      return declineIt({ ...parts, note, setError, setDeclining });
    },
  };
}
