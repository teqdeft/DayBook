'use client';
// Decline / Approve on a waiting leave request (CONTRACT 30, item 1). Approve opens Mark leave
// prefilled from the request (LeaveDialog, approve mode: HR may change the days or the type and
// picks paid or unpaid); Decline asks for an optional reply the person sees. A decided tile goes
// away with the refresh, so the focus moves to the card first instead of dropping to the page.
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button';
import LeaveDeclineDialog from './LeaveDeclineDialog';
import LeaveDialog from './LeaveDialog';
import wfh from './WfhRequestsCard.module.css';

/**
 * Which dialog is open ('decline', 'approve' or null) and `decided`: close, refresh, and once the
 * dialog has given the focus back to its button, move it over to the card (the tile goes away with
 * the refresh), unless the person has moved on meanwhile.
 */
function useDecision() {
  const router = useRouter();
  const [open, setOpen] = useState(null);
  const toCard = useRef(false);
  const buttonsRef = useRef(null);

  useEffect(() => {
    if (!toCard.current || open) return;
    toCard.current = false;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !buttonsRef.current?.contains(focused)) return;
    document.getElementById('leave-requests')?.focus({ preventScroll: true });
  }, [open]);

  function decided() {
    toCard.current = true;
    setOpen(null);
    router.refresh();
  }
  return { open, setOpen, decided, buttonsRef };
}

/**
 * @param {{ request: { id: number, user: { id: number, name: string }, fromDate: string,
 *   toDate: string, part: string, leaveType: string, reason: string | null }, days: string,
 *   today: string }} props days: "Mon, 23 – Wed, 25 Nov" or "Fri, 20 Nov, first half"; today =
 *   the company's date (the Approve dialog's words)
 */
export default function LeaveRequestActions({ request, days, today }) {
  const { open, setOpen, decided, buttonsRef } = useDecision();
  const name = request.user.name;
  return (
    <div className={wfh.buttons} ref={buttonsRef}>
      <Button
        variant="secondary"
        size="medium"
        aria-label={`Decline leave for ${name}, ${days}`}
        onClick={() => setOpen('decline')}
      >
        Decline
      </Button>
      <Button
        size="medium"
        aria-label={`Approve leave for ${name}, ${days}`}
        onClick={() => setOpen('approve')}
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
