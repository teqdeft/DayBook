'use client';
// Each opening of a dialog starts fresh (CONTRACT 30, the leave dialogs): the page refreshes every
// minute, so what a dialog showed last time (a typed note, an error, the next working day) can be
// out of date by the next opening. React's "adjust state while rendering" pattern: no effect, so
// the dialog never draws one frame with the old values.
import { useState } from 'react';

/**
 * Calls `reset` (which sets the caller's own state) during the render in which `open` turns true.
 * @param {boolean} open whether the dialog is open
 * @param {() => void} reset puts the dialog's state back to its start
 */
export function useFreshOnOpen(open, reset) {
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) reset();
  }
}
