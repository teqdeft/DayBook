'use client';
// The Decline dialog of a correction request (CONTRACT 33, Q50): "Decline correction", the
// person's reason as its description and the note they receive (required, 300 characters).
// CorrectionActions holds its state (useCorrectionDecision); it can't close while a send runs.
import { useId } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import Field from '@/components/Field';
import Textarea from '@/components/Textarea';

/**
 * @param {{ open: boolean, name: string, title: string, note: string, error: string | null,
 *   busy: string | null, onNote: (note: string) => void, onSubmit: (event) => void,
 *   onClose: () => void }} props title = their reason
 */
export default function CorrectionDeclineDialog({
  open,
  name,
  title,
  note,
  error,
  busy,
  onNote,
  onSubmit,
  onClose,
}) {
  const fieldId = useId();
  return (
    <Dialog
      open={open}
      onClose={() => (busy ? null : onClose())}
      title="Decline correction"
      description={`${name}: ${title}`}
      onSubmit={onSubmit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={busy === 'decline'}>
            Decline
          </Button>
        </>
      }
    >
      <Field
        label="Note for them"
        htmlFor={`${fieldId}-note`}
        error={error}
        help={error ? null : 'They see this with the decision.'}
      >
        <Textarea
          id={`${fieldId}-note`}
          rows={3}
          maxLength={300}
          value={note}
          onChange={(event) => onNote(event.target.value)}
          placeholder="For example: the door log shows 6:10 PM"
          required
        />
      </Field>
    </Dialog>
  );
}
