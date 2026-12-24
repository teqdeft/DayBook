'use client';
// Decline / Approve on a correction request (on Requests since 1.16, CONTRACT 33 Q35). Approve
// applies it right away (the person's reason is saved with it); Decline asks for a note, which the
// person receives (the route and the stored status stay "reject", Q50). Pressing either counts
// as seeing the card (Seen, Q21); a request someone else decided meanwhile closes the dialog,
// says so and refreshes the list; the decided card goes away with the refresh, so the focus moves
// on to the next card's title (Q36). The state and the sends are in useCorrectionDecision.
import Button from '@/components/Button';
import actions from '../requests/RequestActions.module.css';
import CorrectionDeclineDialog from './CorrectionDeclineDialog';
import { useCorrectionDecision } from './useCorrectionDecision';

/**
 * @param {{ id: number, name: string, title: string, cardKey?: string }} props title = their
 *   reason (the dialog's description and the toast); cardKey = the card's `data-request-key`
 */
export default function CorrectionActions({ id, name, title, cardKey }) {
  const decision = useCorrectionDecision({ id, name, title, cardKey });
  const { busy } = decision;
  return (
    <div className={actions.actions}>
      <Button
        variant="secondary"
        size="compact"
        onClick={decision.openDecline}
        disabled={busy !== null}
      >
        Decline
      </Button>
      <Button
        size="compact"
        onClick={decision.approve}
        loading={busy === 'approve'}
        disabled={busy !== null}
      >
        Approve
      </Button>
      <CorrectionDeclineDialog
        open={decision.declining}
        name={name}
        title={title}
        note={decision.note}
        error={decision.error}
        busy={busy}
        onNote={decision.setNote}
        onSubmit={decision.decline}
        onClose={decision.closeDecline}
      />
    </div>
  );
}
