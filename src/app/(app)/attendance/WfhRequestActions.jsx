'use client';
// Decline / Approve on a work-from-home request (CONTRACT 17; on Requests since 1.16, CONTRACT 33
// Q35). Approve applies right away: on those days the person can check in as WFH. Decline shows
// their whole reason and asks for one, which the person receives. A request someone else already
// handled (or that is gone, or whose days are over) refreshes the list. Pressing either counts as
// seeing the card (Seen, Q21); the decided card goes away with the refresh, so the focus moves on
// to the next card's title (Q36).
import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import Field from '@/components/Field';
import Textarea from '@/components/Textarea';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { focusAfterDecision } from '../requests/focusAfter';
import actions from '../requests/RequestActions.module.css';
import { useSeen } from '../requests/useSeen';
import styles from './WfhRequestsCard.module.css';

/**
 * The card no longer matches the database: someone handled the request, it is gone, or its days
 * ended while the page was open (CONFLICT).
 */
function isStale(error) {
  return ['REQUEST_ALREADY_HANDLED', 'CONFLICT'].includes(error?.code) || error?.status === 404;
}

/**
 * @param {{ id: number, name: string, days: string, reason: string, cardKey?: string }} props
 *   days: "Tue, 14 – Thu, 16 Oct"; reason: theirs, shown whole in the Decline dialog; cardKey =
 *   the card's `data-request-key` ('wfh-12')
 */
export default function WfhRequestActions({ id, name, days, reason: asked, cardKey }) {
  const router = useRouter();
  const toast = useToast();
  const { markSeen } = useSeen();
  const fieldId = useId();
  const [busy, setBusy] = useState(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);

  // The card leaves with the refresh: the focus goes on to the next card's title (Q36).
  function refreshCard() {
    focusAfterDecision(cardKey);
    router.refresh();
  }

  async function approve() {
    if (busy) return;
    markSeen(cardKey);
    setBusy('approve');
    try {
      await api.post(`/api/wfh-requests/${id}/approve`, {});
      toast({
        title: 'Working from home approved',
        body: `${name} can check in as WFH on ${days}.`,
      });
      refreshCard();
    } catch (err) {
      toast({ title: "Couldn't approve it", body: err.message, tone: 'error' });
      if (isStale(err)) refreshCard();
    } finally {
      setBusy(null);
    }
  }

  function openDecline() {
    markSeen(cardKey);
    setReason('');
    setError(null);
    setFormError(null);
    setDeclining(true);
  }

  async function decline(event) {
    event.preventDefault();
    if (busy) return;
    if (reason.trim().length < 2) {
      setError('Add a reason for them.');
      document.getElementById(`${fieldId}-reason`)?.focus();
      return;
    }
    setBusy('decline');
    setError(null);
    setFormError(null);
    try {
      await api.post(`/api/wfh-requests/${id}/decline`, { reason });
      setDeclining(false);
      toast({ title: 'Request declined', body: `${name} gets your reason.` });
      refreshCard();
    } catch (err) {
      if (err.fields?.reason) setError(err.fields.reason);
      else if (isStale(err)) {
        setDeclining(false);
        toast({ title: "Couldn't decline it", body: err.message, tone: 'error' });
        refreshCard();
      } else setFormError(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={actions.actions}>
      <Button variant="secondary" size="compact" onClick={openDecline} disabled={busy !== null}>
        Decline
      </Button>
      <Button
        size="compact"
        onClick={approve}
        loading={busy === 'approve'}
        disabled={busy !== null}
      >
        Approve
      </Button>
      <Dialog
        open={declining}
        onClose={() => (busy ? null : setDeclining(false))}
        title="Decline working from home?"
        description={`${name} asked to work from home on ${days}.`}
        onSubmit={decline}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeclining(false)}
              disabled={busy !== null}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy === 'decline'}>
              Decline
            </Button>
          </>
        }
      >
        <div className={styles.dialogFields}>
          <div className={styles.asked}>
            <p className={styles.askedLabel}>Their reason</p>
            <p className={styles.askedText}>{asked}</p>
          </div>
          <Field
            label="Reason"
            htmlFor={`${fieldId}-reason`}
            error={error}
            help={error ? null : 'They see this with the decision.'}
          >
            <Textarea
              id={`${fieldId}-reason`}
              rows={3}
              maxLength={300}
              value={reason}
              error={Boolean(error)}
              onChange={(event) => {
                setReason(event.target.value);
                setError(null);
              }}
              placeholder="For example: the team is at the client's office that day"
            />
          </Field>
          {formError ? (
            <p className={styles.formError} role="alert">
              {formError}
            </p>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
