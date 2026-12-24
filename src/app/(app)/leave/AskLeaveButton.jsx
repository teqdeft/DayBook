'use client';
// My leave's "Ask for leave" (CONTRACT 33, Words and Look "My leave"): the TopBar's primary button
// opening Today's 1.15 ask dialog with the page's ask data. The dialog toasts "Request sent to
// HR"; the page then refreshes, so the new request shows under Waiting, and the focus, if the
// dialog dropped it, comes back to this button.
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import Button from '@/components/Button';
import LeaveAskDialog from '@/app/(app)/today/LeaveAskDialog';
import { useRefreshFocus } from '@/app/(app)/today/useRefreshFocus';

/**
 * @param {{ today: string, approver: 'hr' | 'admin' | 'other-admin', nextDay: string,
 *   split: string }} props getLeavePage's today and approver, and its `ask` (nextDay, split)
 */
export default function AskLeaveButton({ today, approver, nextDay, split }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const refresh = useRefreshFocus(buttonRef, open);

  function sent() {
    setOpen(false);
    refresh();
  }

  return (
    <>
      <Button
        ref={buttonRef}
        icon={<Plus size={18} strokeWidth={1.8} aria-hidden="true" />}
        onClick={() => setOpen(true)}
      >
        Ask for leave
      </Button>
      <LeaveAskDialog
        open={open}
        onClose={() => setOpen(false)}
        onSent={sent}
        today={today}
        nextDay={nextDay}
        approver={approver}
        split={split}
      />
    </>
  );
}
