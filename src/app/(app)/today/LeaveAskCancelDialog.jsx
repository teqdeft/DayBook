'use client';
// Cancel this request? (CONTRACT 30, Screens): a waiting leave request from Today's lines. Keep it
// has the focus first. A request someone decided (or cancelled) meanwhile is out of date: the
// server's sentence is toasted, the dialog closes and the page refreshes, so the line shows the
// decision.
import { useState } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { askWords } from './leaveAskOptions';
import styles from './LeaveAskDialog.module.css';

/** Errors that mean the line is out of date (handled, cancelled or gone meanwhile). */
function isStale(error) {
  return ['REQUEST_ALREADY_HANDLED', 'CONFLICT'].includes(error?.code) || error?.status === 404;
}

/**
 * The cancel and its error. A cancel, or an error meaning the line is out of date (its sentence
 * toasted), closes the dialog and refreshes; any other error stays in the dialog.
 */
function useCancelSend({ line, onClose, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const done = () => {
    onClose();
    onDone();
  };

  async function submit(event) {
    event.preventDefault();
    if (busy || !line) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/leave-requests/${line.id}/cancel`, {});
      setBusy(false);
      toast({ title: 'Request cancelled' });
      done();
    } catch (err) {
      setBusy(false);
      if (!isStale(err)) {
        setError(err.message);
        return;
      }
      toast({ title: err.message });
      done();
    }
  }
  return { busy, error, setError, submit };
}

/**
 * @param {{ line: { id: number, days: string } | null, approver: 'hr' | 'admin' | 'other-admin',
 *   onClose: () => void, onDone: () => void }} props line: the request to cancel (null: closed),
 *   a line of leaveAskLines(); onDone after a cancel, or an error that means the page is out of
 *   date (refresh it)
 */
export default function LeaveAskCancelDialog({ line, approver, onClose, onDone }) {
  const send = useCancelSend({ line, onClose, onDone });
  // Each opening starts without the last one's error.
  const [shown, setShown] = useState(line);
  if (line !== shown) {
    setShown(line);
    if (line) send.setError(null);
  }

  const days = line?.days ?? shown?.days ?? '';
  return (
    <Dialog
      open={Boolean(line)}
      onClose={() => (send.busy ? null : onClose())}
      title="Cancel this request?"
      description={`You asked for leave on ${days}. ${askWords(approver).nobody}`}
      width={420}
      tone="danger"
      onSubmit={send.submit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={send.busy} data-autofocus>
            Keep it
          </Button>
          <Button type="submit" variant="danger" loading={send.busy}>
            Cancel request
          </Button>
        </>
      }
    >
      {send.error ? (
        <p className={styles.formError} role="alert">
          {send.error}
        </p>
      ) : null}
    </Dialog>
  );
}
