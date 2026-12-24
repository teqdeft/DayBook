// My leave's numbers (CONTRACT 33, Words and Look "My leave", Q8 and Q9): Taken this year, Coming
// up and Waiting as three number cards in one row (also on a phone, where they are compact); a
// past year has one, Taken in 2025. Amounts as formatAmount says them ("4 days, 2h", "0").
import Kpi from '@/components/Kpi';
import AmountValue from '@/app/(app)/attendance/AmountValue';
import { askWords } from '@/app/(app)/today/leaveAskOptions';
import { formatAmount, NO_LEAVE } from '@/modules/attendance/leaveHours';
import { formatDayRange } from '@/modules/attendance/wording';
import styles from './page.module.css';

/** "4 days, 2h" (whole parts kept together) or "0". */
const valueOf = (amount) => <AmountValue text={formatAmount(amount ?? NO_LEAVE)} />;

/** "1 request waiting for HR", "2 requests waiting for an Admin", "Nothing waiting". */
function waitingFooter(count, approver) {
  if (!count) return 'Nothing waiting';
  const who = askWords(approver).who;
  return `${count} ${count === 1 ? 'request' : 'requests'} waiting for ${who}`;
}

/** "Next: Thu, 31 Dec" (a day of another year with its year) or "Nothing planned". */
function nextFooter(next, year) {
  return next ? `Next: ${formatDayRange(next, next, `${year}-01-01`)}` : 'Nothing planned';
}

/**
 * @param {{ numbers: { taken: object, comingUp: object | null, waiting: object | null,
 *   next: string | null, waitingCount: number }, year: number, isCurrent: boolean,
 *   approver: 'hr' | 'admin' | 'other-admin' | null }} props getLeavePage's numbers and year
 */
export default function LeaveNumbers({ numbers, year, isCurrent, approver }) {
  if (!isCurrent) {
    return (
      <div className={styles.numbers}>
        <Kpi
          label={`Taken in ${year}`}
          value={valueOf(numbers.taken)}
          footer={`1 Jan – 31 Dec ${year}`}
        />
      </div>
    );
  }
  return (
    <div className={styles.numbers}>
      <Kpi label="Taken this year" value={valueOf(numbers.taken)} footer="Since 1 Jan" />
      <Kpi
        label="Coming up"
        value={valueOf(numbers.comingUp)}
        footer={nextFooter(numbers.next, year)}
      />
      <Kpi
        label="Waiting"
        value={valueOf(numbers.waiting)}
        footer={waitingFooter(numbers.waitingCount, approver)}
      />
    </div>
  );
}
