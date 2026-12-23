// An amount of leave as the screens show it (CONTRACT 32, Look, "The comma of an amount"):
// "2 days, 3h". In the heading font's tabular figures a comma takes a digit's width, so the ", "
// sits in a span with plain figures; each part ("1 day," and "15h 30m") stays whole, so a long
// amount breaks only after the comma. The text reads "2 days, 3h" to screen readers. Used by the
// month KPI, the month table's Leave cell and the person page's Leave stat.
import { Fragment } from 'react';
import styles from './AmountValue.module.css';

/**
 * @param {{ text: string, className?: string }} props text = formatAmount()'s words, or any
 *   number text ("—", "0") shown as it is
 */
export default function AmountValue({ text, className }) {
  const parts = String(text ?? '').split(', ');
  const last = parts.length - 1;
  return (
    <span className={[styles.amount, className].filter(Boolean).join(' ')}>
      {parts.map((part, index) => (
        <Fragment key={`${index}-${part}`}>
          {index > 0 ? ' ' : null}
          <span className={styles.part}>
            {part}
            {index < last ? <span className={styles.comma}>,</span> : null}
          </span>
        </Fragment>
      ))}
    </span>
  );
}
