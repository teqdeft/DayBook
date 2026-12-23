'use client';
// The Sick today dialog (CONTRACT 30, Screens, the check-in card): "Sick today?", who will be
// told, an optional note only HR and Admins see, Not now and Tell HR (the focus starts on it).
// The send is a one-tap request for today, full day, type sick; the server picks the date. It
// renders inside the check-in card's form: Dialog portals to the body but React events follow the
// React tree, so this submit stops there and never reaches the check-in.
import { useId, useState } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import Field from '@/components/Field';
import Textarea from '@/components/Textarea';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { ASK_REASON_MAX } from './leaveAskForm';
import { askWords } from './leaveAskOptions';
import { useFreshOnOpen } from './useFreshOnOpen';
import styles from './SickToday.module.css';

/** Errors that mean the card is out of date (already asked, on leave or checked in meanwhile). */
const STALE = new Set(['REQUEST_ALREADY_PENDING', 'CONFLICT']);

/**
 * The note, its errors and the send. After a send: close, toast, refresh with the focus rule; an
 * out-of-date card also refreshes (without moving the focus) and keeps the error in the dialog.
 */
function useSickSend({ words, onClose, onRefresh }) {
  const toast = useToast();
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    setErrors({});
    const text = note.trim();
    try {
      await api.post('/api/leave-requests/sick-today', text ? { note: text } : {});
      setBusy(false);
      onClose();
      toast({ title: words.sickTitle, body: words.sickBody });
      onRefresh(true);
    } catch (error) {
      setBusy(false);
      setErrors(error.fields?.note ? { note: error.fields.note } : { _: error.message });
      if (STALE.has(error.code)) onRefresh(false);
    }
  }

  const reset = () => {
    setNote('');
    setErrors({});
  };
  return { note, setNote, errors, busy, submit, reset };
}

/** Note (optional), with who sees it until there is an error. */
function NoteField({ id, send, help }) {
  return (
    <Field
      label={
        <>
          Note <span className={styles.optional}>(optional)</span>
        </>
      }
      htmlFor={`${id}-note`}
      error={send.errors.note}
      help={send.errors.note ? null : help}
    >
      <Textarea
        id={`${id}-note`}
        rows={3}
        maxLength={ASK_REASON_MAX}
        value={send.note}
        onChange={(event) => send.setNote(event.target.value)}
      />
    </Field>
  );
}

/**
 * @param {{ open: boolean, approver: 'hr' | 'admin' | 'other-admin', onClose: () => void,
 *   onRefresh: (andRefocus: boolean) => void }} props onRefresh: refresh the page, moving a
 *   dropped focus to the asked-today line when `andRefocus`
 */
export default function SickTodayDialog({ open, approver, onClose, onRefresh }) {
  const id = useId();
  const words = askWords(approver);
  const send = useSickSend({ words, onClose, onRefresh });
  useFreshOnOpen(open, send.reset);
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={send.busy}>
        Not now
      </Button>
      <Button type="submit" loading={send.busy} data-autofocus>
        {words.tell}
      </Button>
    </>
  );

  return (
    <Dialog
      open={open}
      onClose={() => (send.busy ? null : onClose())}
      title="Sick today?"
      description={words.told}
      width={420}
      onSubmit={send.submit}
      footer={footer}
    >
      <div className={styles.fields}>
        <NoteField id={id} send={send} help={words.help} />
        {send.errors._ ? (
          <p className={styles.formError} role="alert">
            {send.errors._}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
