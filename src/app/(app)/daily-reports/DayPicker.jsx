// The day picker (CONTRACT 30, Daily reports page, 1): a plain GET form to /daily-reports, so it
// works without JavaScript. The date input uses defaultValue (a server-rendered `value` would be
// read-only) with `key={date}`, so after an arrow it shows the new date; the current group and
// filters ride along as hidden inputs (only those that aren't defaults). Server component.
import Button from '@/components/Button';
import Input from '@/components/Input';
import { DAILY_REPORTS_PATH } from '@/modules/dashboard/dailyReportsKeys';
import styles from './DayPicker.module.css';

/**
 * @param {{ date: string, today: string, state: { group: 'person' | 'project', mine: boolean,
 *   blocked: boolean } }} props
 */
export default function DayPicker({ date, today, state }) {
  return (
    <form action={DAILY_REPORTS_PATH} method="get" className={styles.form}>
      <label htmlFor="daily-reports-date" className="visually-hidden">
        Pick a date
      </label>
      <Input
        key={date}
        id="daily-reports-date"
        type="date"
        name="date"
        defaultValue={date}
        max={today}
        className={styles.input}
      />
      {state.group !== 'person' ? <input type="hidden" name="group" value={state.group} /> : null}
      {state.mine ? <input type="hidden" name="mine" value="1" /> : null}
      {state.blocked ? <input type="hidden" name="blocked" value="1" /> : null}
      <Button type="submit" variant="secondary" className={styles.show}>
        Show
      </Button>
    </form>
  );
}
