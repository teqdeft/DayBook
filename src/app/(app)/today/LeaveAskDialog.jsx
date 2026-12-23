'use client';
// Ask for leave (CONTRACT 30, Screens, the Ask dialog), from "Taking leave?" on Today: First day
// (today or later, opening on the next working day), Last day (follows First day until picked),
// Part of the day (halves for one day only), Type and an optional reason only HR and Admins see
// (LeaveAskFields). The live preview (GET /api/leave-requests/preview, 300 ms after the last
// change) counts the working days and blocks Send on an overlap or no working days; its
// VALIDATION_FAILED shows under the field it names. The approver's words come from askWords().
// Leave by hours (CONTRACT 32): Hours and From and To from the person's shift in each preview
// answer; the dialog's own time check blocks Send and hides the preview's lines (H42).
import { useId, useState } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import { useToast } from '@/components/ToastProvider';
import { hoursFieldsOf } from '@/app/(app)/attendance/leaveHoursForm';
import { useLeavePreview } from '@/app/(app)/attendance/useLeavePreview';
import { api } from '@/lib/apiClient';
import {
  ASK_FIELDS,
  askBody,
  askPreviewQuery,
  initialAskForm,
  partHelp,
  selfPreviewLines,
} from './leaveAskForm';
import LeaveAskFields from './LeaveAskFields';
import { askWords } from './leaveAskOptions';
import { useFreshOnOpen } from './useFreshOnOpen';
import styles from './LeaveAskDialog.module.css';

const PREVIEW_PATH = '/api/leave-requests/preview';

/**
 * The preview box (role="status", always in the page so its changes are announced), then the
 * form's error line when there is one.
 */
function AskOutcome({ lines, error }) {
  return (
    <>
      <div className={lines.length ? styles.preview : undefined} role="status">
        {lines.map((line) => (
          <p
            key={line.text}
            className={
              line.tone === 'main'
                ? styles.previewMain
                : `${styles.note} ${styles[line.tone] ?? ''}`
            }
          >
            {line.text}
          </p>
        ))}
      </div>
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** The API's field errors this dialog shows under a field; null when there are none. */
function fieldErrorsOf(error) {
  const entries = Object.entries(error.fields ?? {}).filter(([key]) => ASK_FIELDS.has(key));
  return entries.length ? Object.fromEntries(entries) : null;
}

/**
 * The send and its errors: field errors under their fields, any other in the form's error line.
 * A saved request is toasted, then `onSent` (the caller closes and refreshes).
 */
function useAskSend({ form, blocked, words, onSent }) {
  const toast = useToast();
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy || blocked) return;
    setBusy(true);
    setErrors({});
    try {
      await api.post('/api/leave-requests', askBody(form));
      setBusy(false);
      toast({ title: words.sentTitle, body: words.sentBody });
      onSent();
    } catch (error) {
      setBusy(false);
      setErrors(fieldErrorsOf(error) ?? { _: error.message });
    }
  }
  return { errors, setErrors, busy, submit };
}

/**
 * The live preview and its lines (CONTRACT 30, L10): the times go to it once the shift is known
 * and the dialog's own check passes (CONTRACT 32, H42). `timesOf` gives the From and To row for
 * the errors shown.
 */
function useAskPreview({ open, form, today, approver }) {
  const timesOf = (known, invalid) => hoursFieldsOf({ form, ...known, self: true, invalid });
  const query = (known) =>
    open
      ? askPreviewQuery(form, { ok: timesOf(known).ok, shiftKnown: Boolean(known.shift) })
      : null;
  const preview = useLeavePreview({ query, userId: 'me', path: PREVIEW_PATH });
  const known = { shift: preview.shift, split: preview.split };
  const hoursOk = timesOf(known).ok;
  const outcome = selfPreviewLines({ ...preview, form, today, approver, hoursOk });
  return {
    ...outcome,
    split: preview.split,
    shift: preview.shift,
    timesOf: (invalid) => timesOf(known, invalid),
  };
}

/** Cancel and Send request (Send waits while the preview blocks it). */
function AskFooter({ busy, blocked, onCancel }) {
  return (
    <>
      <Button variant="secondary" onClick={onCancel} disabled={busy}>
        Cancel
      </Button>
      <Button type="submit" loading={busy} disabled={blocked}>
        Send request
      </Button>
    </>
  );
}

/**
 * @param {{ open: boolean, onClose: () => void, onSent: () => void, today: string,
 *   nextDay: string, approver: 'hr' | 'admin' | 'other-admin', split: string }} props today =
 *   the company date (First day's minimum); nextDay = where both days start; split = "2:00" until
 *   the preview tells it; onSent after a request is saved (the caller closes and refreshes)
 */
export default function LeaveAskDialog({ open, onClose, onSent, today, nextDay, approver, split }) {
  const id = useId();
  const words = askWords(approver);
  const [form, setForm] = useState(() => initialAskForm(nextDay));
  const preview = useAskPreview({ open, form, today, approver });
  const { lines, blocked, fieldErrors } = preview;
  const send = useAskSend({ form, blocked, words, onSent });
  // Each opening starts fresh (the page refreshes every minute, so the next day can move on).
  useFreshOnOpen(open, () => {
    setForm(initialAskForm(nextDay));
    send.setErrors({});
  });
  const shown = { ...fieldErrors, ...send.errors };

  function update(change) {
    setForm((current) => change(current));
    send.setErrors({});
  }

  const close = () => (send.busy ? null : onClose());
  return (
    <Dialog
      open={open}
      onClose={close}
      title="Ask for leave"
      description={words.description}
      width={520}
      onSubmit={send.submit}
      footer={<AskFooter busy={send.busy} blocked={blocked} onCancel={close} />}
    >
      <div className={styles.fields}>
        <LeaveAskFields
          id={id}
          form={form}
          update={update}
          errors={shown}
          today={today}
          help={partHelp(form, preview.split ?? split)}
          hours={{ fields: preview.timesOf(shown), shift: preview.shift }}
          reasonHelp={words.help}
        />
        <AskOutcome lines={lines} error={shown._} />
      </div>
    </Dialog>
  );
}
