'use client';
// The check-in card's leave line (CONTRACT 30, Screens, the check-in card): "Not feeling well?
// Sick today" and its dialog (SickTodayDialog), a one-tap request for today, full day, type sick;
// or, once a waiting request covers today, the muted asked-today line in its place. The card
// renders it after its form: Dialog portals to the body but React events follow the React tree,
// so the dialog's submit also stops there and never reaches the check-in. After a send the button
// goes away on the refresh; a dropped focus moves to the asked-today line, which now sits where
// the button was.
import { useRef, useState } from 'react';
import Button from '@/components/Button';
import { askedTodayText } from './leaveAskOptions';
import SickTodayDialog from './SickTodayDialog';
import { useRefreshFocus } from './useRefreshFocus';
import styles from './SickToday.module.css';

/**
 * @param {import('./todayLeave').LeaveAsk} props the whole `loadLeaveAsk` answer (CheckInCard
 *   spreads it); this uses approver, sickToday, askedToday, askedHours (CONTRACT 32) and split
 */
export default function SickToday({ approver, sickToday, askedToday, askedHours = null, split }) {
  const [open, setOpen] = useState(false);
  const askedRef = useRef(null);
  const refresh = useRefreshFocus(askedRef, askedToday);

  let line = null;
  if (askedToday) {
    line = (
      <p ref={askedRef} id="leave-asked-today" tabIndex={-1} className={styles.line}>
        {askedTodayText(askedToday, split, askedHours)}
      </p>
    );
  } else if (sickToday) {
    line = (
      <p className={styles.line}>
        Not feeling well?{' '}
        <Button variant="text" size="compact" className={styles.hit} onClick={() => setOpen(true)}>
          Sick today
        </Button>
      </p>
    );
  }

  return (
    <>
      {line}
      <SickTodayDialog
        open={open}
        approver={approver}
        onClose={() => setOpen(false)}
        onRefresh={refresh}
      />
    </>
  );
}
