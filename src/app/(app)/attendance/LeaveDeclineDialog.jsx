'use client';
// Decline leave? (CONTRACT 30, item 1): their whole reason, then an optional reply the person
// sees with the decision. A request someone handled (or that is gone) meanwhile toasts the
// server's sentence, closes and refreshes the card.
import { useId, useState } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import Field from '@/components/Field';
import Textarea from '@/components/Textarea';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { useFreshOnOpen } from '@/app/(app)/today/useFreshOnOpen';
import { firstName } from '@/app/(app)/today/wfhOptions';
import { REPLY_MAX, isStaleDecision } from './leaveForm';
import wfh from './WfhRequestsCard.module.css';
import styles from './LeaveRequestsCard.module.css';

/**
 * The reply, its errors and the decline: a reply error under Reply, an out-of-date request (its
 * sentence toasted) closes and refreshes through `onDone`, any other error in the dialog.
 */
function useDeclineSend({ request, onDone }) {
  const toast = useToast();
  const [reply, setReply] = useState('');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setFormError(null);
    const text = reply.trim();
    try {
      await api.post(`/api/leave-requests/${request.id}/decline`, text ? { reply: text } : {});
      setBusy(false);
      toast({ title: 'Request declined', body: `${request.user.name} gets a notification.` });
      onDone();
    } catch (err) {
      setBusy(false);
      if (err.fields?.reply) setError(err.fields.reply);
      else if (isStaleDecision(err)) {
        toast({ title: err.message });
        onDone();
      } else setFormError(err.message);
    }
  }

  const reset = () => {
    setReply('');
    setError(null);
    setFormError(null);
  };
  const edit = (text) => {
    setReply(text);
    setError(null);
  };
  return { reply, edit, error, formError, busy, submit, reset };
}

/** Their whole reason (when they gave one), the optional reply, and the dialog's error line. */
function DeclineFields({ id, request, send }) {
  return (
    <div className={wfh.dialogFields}>
      {request.reason ? (
        <div className={wfh.asked}>
          <p className={wfh.askedLabel}>Their reason</p>
          <p className={wfh.askedText}>{request.reason}</p>
        </div>
      ) : null}
      <Field
        label={
          <>
            Reply <span className={styles.optional}>(optional)</span>
          </>
        }
        htmlFor={`${id}-reply`}
        error={send.error}
        help={send.error ? null : `${firstName(request.user.name)} sees this.`}
      >
        <Textarea
          id={`${id}-reply`}
          rows={3}
          maxLength={REPLY_MAX}
          value={send.reply}
          onChange={(event) => send.edit(event.target.value)}
        />
      </Field>
      {send.formError ? (
        <p className={wfh.formError} role="alert">
          {send.formError}
        </p>
      ) : null}
    </div>
  );
}

/**
 * @param {{ open: boolean, request: { id: number, user: { name: string },
 *   reason: string | null }, days: string, onClose: () => void, onDone: () => void }} props
 *   onDone after a decline, or when the card is out of date (the caller closes and refreshes)
 */
export default function LeaveDeclineDialog({ open, request, days, onClose, onDone }) {
  const id = useId();
  const send = useDeclineSend({ request, onDone });
  // Each opening starts empty.
  useFreshOnOpen(open, send.reset);

  function close() {
    if (!send.busy) onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Decline leave?"
      description={`${request.user.name} asked for leave on ${days}.`}
      width={460}
      tone="danger"
      onSubmit={send.submit}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={send.busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={send.busy}>
            Decline
          </Button>
        </>
      }
    >
      <DeclineFields id={id} request={request} send={send} />
    </Dialog>
  );
}
