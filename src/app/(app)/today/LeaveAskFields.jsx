'use client';
// The Ask dialog's fields (CONTRACT 30, Screens, the Ask dialog): First day (today or later) and
// Last day (follows First day until picked) side by side, Part of the day (halves for one day
// only, with the split's help), Type, and an optional reason only HR and Admins see. Each error
// shows under its field; the dialog holds the form, the preview and the send. Leave by hours
// (CONTRACT 32): the fourth part, Hours, and From and To under the part's help (LeaveTimes).
import Field from '@/components/Field';
import Input from '@/components/Input';
import Segmented from '@/components/Segmented';
import Select from '@/components/Select';
import Textarea from '@/components/Textarea';
import { TYPE_OPTIONS } from '@/app/(app)/attendance/leaveForm';
import { withHoursChange } from '@/app/(app)/attendance/leaveHoursForm';
import LeaveTimes from '@/app/(app)/attendance/LeaveTimes';
import { ASK_REASON_MAX, partItems, withFromDate, withToDate } from './leaveAskForm';
import styles from './LeaveAskDialog.module.css';

/** First day (gets the focus first) and Last day. */
function AskDays({ id, form, update, errors, today }) {
  return (
    <div className={styles.row}>
      <Field label="First day" htmlFor={`${id}-from`} error={errors.fromDate}>
        <Input
          id={`${id}-from`}
          type="date"
          min={today}
          value={form.fromDate}
          required
          data-autofocus
          onChange={(event) => update((current) => withFromDate(current, event.target.value))}
        />
      </Field>
      <Field label="Last day" htmlFor={`${id}-to`} error={errors.toDate}>
        <Input
          id={`${id}-to`}
          type="date"
          min={form.fromDate || today}
          value={form.toDate}
          onChange={(event) => update((current) => withToDate(current, event.target.value))}
        />
      </Field>
    </div>
  );
}

/** Part of the day, its help (when there is no error) tied to the control; Hours once the shift
 * is known (CONTRACT 32). */
function AskPart({ id, form, update, errors, help, hours }) {
  const helpId = help && !errors.part ? `${id}-part-help` : undefined;
  return (
    <Field
      label="Part of the day"
      error={errors.part}
      help={helpId ? <span id={helpId}>{help}</span> : null}
    >
      <Segmented
        label="Part of the day"
        className={styles.parts}
        items={partItems(form, { shiftKnown: Boolean(hours.shift) })}
        value={form.part}
        onChange={(value) =>
          update((current) => withHoursChange(current, { field: 'part', value }, hours.shift))
        }
        aria-describedby={helpId}
      />
    </Field>
  );
}

/** Type, then the optional reason with who sees it. */
function AskDetails({ id, form, update, errors, reasonHelp }) {
  return (
    <>
      <Field label="Type" htmlFor={`${id}-type`} error={errors.leaveType}>
        <Select
          id={`${id}-type`}
          value={form.leaveType}
          options={TYPE_OPTIONS}
          onChange={(event) => update((current) => ({ ...current, leaveType: event.target.value }))}
        />
      </Field>
      <Field
        label={
          <>
            Reason <span className={styles.optional}>(optional)</span>
          </>
        }
        htmlFor={`${id}-reason`}
        error={errors.reason}
        help={errors.reason ? null : reasonHelp}
      >
        <Textarea
          id={`${id}-reason`}
          rows={3}
          maxLength={ASK_REASON_MAX}
          value={form.reason}
          onChange={(event) => update((current) => ({ ...current, reason: event.target.value }))}
        />
      </Field>
    </>
  );
}

/** From and To for Hours (CONTRACT 32), under the part's help. */
function AskTimes({ id, form, update, hours }) {
  return (
    <LeaveTimes
      fields={hours.fields}
      form={form}
      idPrefix={id}
      onChange={(change) => update((current) => withHoursChange(current, change, hours.shift))}
    />
  );
}

/**
 * @param {{ id: string, form: object, update: (change: (form: object) => object) => void,
 *   errors: Record<string, string>, today: string, help: string | null,
 *   hours: { fields: object, shift: object | null }, reasonHelp: string }} props form: the Ask
 *   form (leaveAskForm.js); errors: the shown errors by field; help: Part of the day's help
 *   (partHelp); hours: hoursFieldsOf() and the person's shift; reasonHelp: who sees the reason
 *   (askWords().help)
 */
export default function LeaveAskFields(props) {
  return (
    <>
      <AskDays {...props} />
      <AskPart {...props} />
      <AskTimes {...props} />
      <AskDetails {...props} />
    </>
  );
}
