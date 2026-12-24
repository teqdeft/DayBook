'use client';
// The Decline dialog of a report edit or project request card (CONTRACT 33, Q21, Q36): opening it
// counts as seeing the card, and closing it (declined or Cancel) starts the focus hand-over, which
// moves on to the next card's title once the card has gone with the refresh and does nothing when
// it stays. The dialog gives the focus back to Decline as it closes, so the hand-over starts there.
import { useState } from 'react';
import { focusAfterDecision } from './focusAfter';
import { useSeen } from './useSeen';

/**
 * @param {string} [cardKey] the card's `data-request-key` ('edit-9', 'project-5')
 * @returns {{ declining: boolean, open: () => void, close: () => void }}
 */
export function useDeclining(cardKey) {
  const { markSeen } = useSeen();
  const [declining, setDeclining] = useState(false);
  return {
    declining,
    open: () => {
      markSeen(cardKey);
      setDeclining(true);
    },
    close: () => {
      focusAfterDecision(cardKey);
      setDeclining(false);
    },
  };
}
