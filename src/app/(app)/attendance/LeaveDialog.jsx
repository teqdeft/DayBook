'use client';
// Mark leave and Edit leave (CONTRACT 25, item 9), shared by the Leave page, the Attendance row
// menu and the "Leave and holidays" card: the person, the first and last day (Last day follows
// First day until picked), the part of the day (halves only for one day), type, pay, an optional
// note only HR and Admins see, and when editing a reason and "Delete leave". A live preview counts
// the working days. Field errors show under their field; other errors are toasted. Approve leave
// (CONTRACT 30, `request`): the same fields prefilled from a leave request, their reason above,
// the person as text, POST /api/leave-requests/:id/approve, other errors in the dialog. The state
// and the save are in useLeaveDialog.js. Leave by hours (CONTRACT 32): From and To under the
// part, from the person's shift in each preview answer (leaveHoursForm.js, H42).
import { useId } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import LeaveDeleteDialog from './LeaveDeleteDialog';
import LeaveFields from './LeaveFields';
import { partHelp, previewLines, previewQuery } from './leaveForm';
import { hoursFieldsOf } from './leaveHoursForm';
import styles from './LeaveDialog.module.css';
import { useLeaveForm, useLeaveSave } from './useLeaveDialog';
import { useLeavePreview } from './useLeavePreview';
import wfh from './WfhRequestsCard.module.css';

/** The dialog's title, description and main button, by mode. */
function wordsFor({ editing, request, entry }) {
  if (request) {
    return {
      title: 'Approve leave',
      description: `${request.user.name} asked for this. Change the days, hours or type if needed, and pick paid or unpaid.`,
      confirm: 'Approve',
    };
  }
  if (editing) return { title: 'Edit leave', description: entry.user.name, confirm: 'Save' };
  return { title: 'Mark leave', description: undefined, confirm: 'Mark leave' };
}

/**
 * Approving a request: their reason (when they gave one) above the fields, and the dialog's own
 * error line under them.
 */
function ApproveBody({ reason, error, children }) {
  return (
    <div className={styles.fields}>
      {reason ? (
        <div className={wfh.asked}>
          <p className={wfh.askedLabel}>Their reason</p>
          <p className={wfh.askedText}>{reason}</p>
        </div>
      ) : null}
      {children}
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Delete leave (editing only), Cancel and the main button (it waits while the preview blocks). */
function LeaveFooter({ state, busy, blocked, confirm, onCancel }) {
  return (
    <>
      {state.editing ? (
        <span className={styles.footStart}>
          <Button
            variant="text"
            size="compact"
            className={styles.danger}
            onClick={() => state.setDeleting(true)}
            disabled={busy}
          >
            Delete leave
          </Button>
        </span>
      ) : null}
      <Button variant="secondary" onClick={onCancel} disabled={busy}>
        Cancel
      </Button>
      <Button type="submit" loading={busy} disabled={blocked}>
        {confirm}
      </Button>
    </>
  );
}

/** The fields (LeaveFields), inside ApproveBody when approving a request. */
function FormFields({ id, state, preview, request }) {
  const fields = (
    <LeaveFields
      id={id}
      form={state.form}
      update={state.update}
      errors={state.errors}
      choices={state.choices}
      preset={Boolean(state.preset)}
      editing={state.editing}
      help={preview.help}
      hours={preview.hours}
      lines={preview.lines}
      lockedPerson={request?.user ?? null}
    />
  );
  if (!request) return fields;
  return (
    <ApproveBody reason={request.reason} error={state.errors._}>
      {fields}
    </ApproveBody>
  );
}

/** Delete leave? (editing only, after Delete leave): back to the form, or closed once deleted. */
function DeleteStep({ open, entry, state, onClose }) {
  if (!entry) return null;
  return (
    <LeaveDeleteDialog
      open={open && state.deleting}
      entry={entry}
      onCancel={() => state.setDeleting(false)}
      onDeleted={() => {
        state.setDeleting(false);
        onClose();
      }}
    />
  );
}

/**
 * The live preview's lines, the part's help and the From and To row (CONTRACT 32: the times go
 * to the preview once the person's shift is known and the dialog's own check passes; the
 * preview's or the save's error on a time shows under it), for the form (none while deleting).
 */
function useLeaveLines({ open, state, entry }) {
  const { form, deleting, choices, errors } = state;
  const personName = choices.find((item) => String(item.id) === form.userId)?.name ?? '';
  const timesOf = (known, invalid) =>
    hoursFieldsOf({ form, ...known, self: false, name: personName, invalid });
  const query = (known) =>
    open && !deleting
      ? previewQuery(form, {
          excludeId: entry?.id,
          hours: { ok: timesOf(known).ok, shiftKnown: Boolean(known.shift) },
        })
      : null;
  const { status, preview, split, shift, invalid } = useLeavePreview({
    query,
    userId: form.userId,
  });
  const fields = timesOf({ shift, split }, { ...invalid, ...errors });
  const today = state.today;
  const lines = previewLines({ status, preview, form, personName, today, hoursOk: fields.ok });
  return { ...lines, help: partHelp(form, split), hours: { fields, shift } };
}

/**
 * @param {{ open: boolean, onClose: () => void, entry?: object | null,
 *   person?: { id: number, name: string } | null, date?: string | null,
 *   people?: Array<{ id: number, name: string }> | null, today?: string | null,
 *   request?: { id: number, user: { id: number, name: string }, fromDate: string,
 *     toDate: string, part: string, leaveType: string, reason: string | null } | null,
 *   onDone?: () => void }} props
 *   entry = a LeaveEntry to edit; person = preset from an Attendance row (with `date`, the row's
 *   day); people and today from the Leave page (the card leaves them out: the dialog asks
 *   GET /api/leave/people); today also writes the days with their year outside today's (the
 *   Attendance row and the Leave requests card pass it too); request = a waiting leave request
 *   to approve, with onDone after the approval or when the request is out of date (the caller
 *   closes, refreshes and moves focus)
 */
export default function LeaveDialog({
  open,
  onClose,
  entry = null,
  person = null,
  date,
  people,
  today,
  request = null,
  onDone,
}) {
  const id = useId();
  const state = useLeaveForm({ open, entry, person, date, people, today, request });
  const save = useLeaveSave({ state, entry, request, onClose, onDone });
  const preview = useLeaveLines({ open, state, entry });
  const words = wordsFor({ editing: state.editing, request, entry });
  const close = () => (save.busy ? null : onClose());
  const footer = (
    <LeaveFooter
      state={state}
      busy={save.busy}
      blocked={preview.blocked}
      confirm={words.confirm}
      onCancel={close}
    />
  );
  return (
    <>
      <Dialog
        open={open && !state.deleting}
        onClose={close}
        title={words.title}
        description={words.description}
        width={520}
        onSubmit={save.submit}
        footer={footer}
      >
        <FormFields id={id} state={state} preview={preview} request={request} />
      </Dialog>
      <DeleteStep open={open} entry={entry} state={state} onClose={onClose} />
    </>
  );
}
