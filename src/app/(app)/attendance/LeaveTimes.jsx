'use client';
// From and To of a leave by hours (CONTRACT 32, Look and Accessibility), shared by Mark leave,
// Edit leave, Approve leave and Ask for leave: two native selects side by side with visible
// labels, then the help under the row. The model is hoursFieldsOf (leaveHoursForm.js): while the
// help shows, both selects point at it; while a field shows its error, it points at that error
// only (Field adds it, with aria-invalid) and the other drops the hidden help. The row keeps its
// elements across changes, so focus stays on the select that had it.
import Field from '@/components/Field';
import Select from '@/components/Select';
import styles from './LeaveTimes.module.css';

/** One time select (From or To) in its Field, its error under it. */
function TimeField({ field, label, options, fields, form, onChange, idPrefix, helpId }) {
  const error = fields.errors[field];
  return (
    <Field label={label} htmlFor={`${idPrefix}-${field}`} error={error}>
      <Select
        id={`${idPrefix}-${field}`}
        value={form[field] ?? ''}
        options={options}
        disabled={fields.disabled}
        aria-describedby={error ? undefined : helpId}
        onChange={(event) => onChange({ field, value: event.target.value })}
      />
    </Field>
  );
}

/**
 * @param {{ fields: ReturnType<typeof import('./leaveHoursForm').hoursFieldsOf>,
 *   form: { fromTime: string, toTime: string }, onChange: (change: { field: 'fromTime' |
 *   'toTime', value: string }) => void, idPrefix: string }} props fields = hoursFieldsOf();
 *   onChange gets the change for withHoursChange
 */
export default function LeaveTimes({ fields, form, onChange, idPrefix }) {
  if (!fields.show) return null;
  const helpId = fields.help ? `${idPrefix}-times-help` : undefined;
  const shared = { fields, form, onChange, idPrefix, helpId };
  return (
    <div>
      <div className={styles.pair}>
        <TimeField field="fromTime" label="From" options={fields.fromOptions} {...shared} />
        <TimeField field="toTime" label="To" options={fields.toOptions} {...shared} />
      </div>
      {fields.help ? (
        <p className={styles.timesHelp} id={helpId}>
          {fields.help}
        </p>
      ) : null}
    </div>
  );
}
