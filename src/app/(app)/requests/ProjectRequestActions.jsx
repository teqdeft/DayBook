'use client';
// Decline / Create project on a project request card. Create project opens the New project
// drawer filled from the request. Pressing either counts as seeing the card (Seen, CONTRACT 33
// Q21). The dialog and the drawer give the focus back to their button when they close; from
// there it moves on to the next card's title once the card has gone with the refresh (Q36), and
// stays when the card stays (Cancel).
import { useRef } from 'react';
import Button from '@/components/Button';
import { useProjectEditor } from '../projects/ProjectEditorProvider';
import DeclineDialog from './DeclineDialog';
import { focusAfterDecision } from './focusAfter';
import styles from './RequestActions.module.css';
import { useDeclining } from './useDeclining';
import { useSeen } from './useSeen';

/**
 * @param {{ request: { id: number, name: string, note: string | null, hasEntries: boolean,
 *   requester: object }, moveTargets: Array<{ value: number, label: string }>, cardKey?: string }}
 *   props moveTargets when hours were logged to the request; cardKey = the card's
 *   `data-request-key` ('project-5')
 */
export default function ProjectRequestActions({ request, moveTargets, cardKey }) {
  const { openFromRequest } = useProjectEditor();
  const { markSeen } = useSeen();
  const decline = useDeclining(cardKey);
  // Create project was pressed: the drawer's return of the focus starts the hand-over.
  const creating = useRef(false);
  const personName = request.requester?.name ?? 'The requester';

  function create() {
    markSeen(cardKey);
    creating.current = true;
    openFromRequest(request);
  }

  function onFocus() {
    if (!creating.current) return;
    creating.current = false;
    focusAfterDecision(cardKey);
  }

  return (
    <div className={styles.actions} onFocus={onFocus}>
      <Button variant="secondary" size="compact" onClick={decline.open}>
        Decline
      </Button>
      <Button size="compact" onClick={create}>
        Create project
      </Button>
      {decline.declining ? (
        <DeclineDialog
          title="Decline this project request?"
          description={`${personName} asked to add a project: ${request.name}.`}
          endpoint={`/api/project-requests/${request.id}/decline`}
          personName={personName}
          moveTargets={moveTargets}
          onClose={decline.close}
        />
      ) : null}
    </div>
  );
}
