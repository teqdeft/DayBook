'use client';
// Decline / Approve on a waiting leave request (CONTRACT 30, item 1; on Requests since 1.16,
// CONTRACT 33 Q35). Approve opens Mark leave prefilled from the request (LeaveDialog, approve
// mode: HR may change the days or the type and picks paid or unpaid); Decline asks for an
// optional reply the person sees. Pressing either counts as seeing the card (Seen, Q21). A decided
// card goes away with the refresh, so the focus moves on to the next card's title (Q36).
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button';
import { focusAfterDecision } from '../requests/focusAfter';
import actions from '../requests/RequestActions.module.css';
import { useSeen } from '../requests/useSeen';
import LeaveDeclineDialog from './LeaveDeclineDialog';
import LeaveDialog from './LeaveDialog';

/**
 * Which dialog is open ('decline', 'approve' or null); `press` opens one and marks the card seen;
 * `decided` (done, or decided by someone else meanwhile) closes it, hands the focus on once the
 * card has gone and refreshes.
 */
function useDecision(cardKey) {
  const router = useRouter();
  const { markSeen } = useSeen();
  const [open, setOpen] = useState(null);

  function press(which) {
    markSeen(cardKey);
    setOpen(which);
  }

  function decided() {
    focusAfterDecision(cardKey);
    setOpen(null);
    router.refresh();
  }
  return { open, setOpen, press, decided };
}

/**
 * @param {{ request: { id: number, user: { id: number, name: string }, fromDate: string,
 *   toDate: string, part: string, leaveType: string, reason: string | null }, days: string,
 *   today: string, cardKey?: string }} props days: "Mon, 23 – Wed, 25 Nov" or "Fri, 20 Nov,
 *   first half"; today = the company's date (the Approve dialog's words); cardKey = the card's
 *   `data-request-key` ('leave-41')
 */
export default function LeaveRequestActions({ request, days, today, cardKey }) {
  const { open, setOpen, press, decided } = useDecision(cardKey);
  const name = request.user.name;
  return (
    <div className={actions.actions}>
      <Button
        variant="secondary"
        size="compact"
        aria-label={`Decline leave for ${name}, ${days}`}
        onClick={() => press('decline')}
      >
        Decline
      </Button>
      <Button
        size="compact"
        aria-label={`Approve leave for ${name}, ${days}`}
        onClick={() => press('approve')}
      >
        Approve
      </Button>
      <LeaveDeclineDialog
        open={open === 'decline'}
        request={request}
        days={days}
        onClose={() => setOpen(null)}
        onDone={decided}
      />
      <LeaveDialog
        open={open === 'approve'}
        request={request}
        today={today}
        onClose={() => setOpen(null)}
        onDone={decided}
      />
    </div>
  );
}
