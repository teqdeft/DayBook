'use client';
// Decline / Approve edit on a report edit request card. Pressing either counts as seeing the card
// (Seen, CONTRACT 33 Q21); the decided card goes away with the refresh, so the focus moves on to
// the next card's title (Q36). The Decline dialog closes and gives the focus back to Decline
// either way, so the hand-over starts there and does nothing when the card stays (Cancel).
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import DeclineDialog from './DeclineDialog';
import { focusAfterDecision } from './focusAfter';
import styles from './RequestActions.module.css';
import { useDeclining } from './useDeclining';
import { useSeen } from './useSeen';

/**
 * Approve edit: marks the card seen, approves, says so and hands the focus on; a request someone
 * else decided meanwhile (or that is gone) refreshes the list too.
 * @param {{ id: number, day: string, requesterName: string }} request
 * @param {string} [cardKey]
 */
function useApprove(request, cardKey) {
  const router = useRouter();
  const toast = useToast();
  const { markSeen } = useSeen();
  const [approving, setApproving] = useState(false);

  async function approve() {
    if (approving) return;
    markSeen(cardKey);
    setApproving(true);
    try {
      await api.post(`/api/report-edit-requests/${request.id}/approve`);
      toast({
        title: 'Edit approved',
        body: `${request.requesterName} can change the report for ${request.day} for 24 hours.`,
      });
      focusAfterDecision(cardKey);
      router.refresh();
    } catch (error) {
      toast({ title: "Couldn't approve the edit", body: error.message, tone: 'error' });
      if (error.code === 'REQUEST_ALREADY_HANDLED' || error.status === 404) {
        focusAfterDecision(cardKey);
        router.refresh();
      }
    } finally {
      setApproving(false);
    }
  }
  return { approving, approve };
}

/**
 * @param {{ request: { id: number, day: string, requesterName: string }, cardKey?: string }}
 *   props day = "Fri, 18 Dec"; cardKey = the card's `data-request-key` ('edit-9')
 */
export default function ReportEditActions({ request, cardKey }) {
  const decline = useDeclining(cardKey);
  const { approving, approve } = useApprove(request, cardKey);

  return (
    <div className={styles.actions}>
      <Button variant="secondary" size="compact" onClick={decline.open}>
        Decline
      </Button>
      <Button size="compact" loading={approving} onClick={approve}>
        Approve edit
      </Button>
      {decline.declining ? (
        <DeclineDialog
          title="Decline this edit request?"
          description={`${request.requesterName} wants to edit the report for ${request.day}.`}
          endpoint={`/api/report-edit-requests/${request.id}/decline`}
          personName={request.requesterName}
          onClose={decline.close}
        />
      ) : null}
    </div>
  );
}
