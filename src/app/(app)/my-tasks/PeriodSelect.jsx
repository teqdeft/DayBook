'use client';
// The period of the completed tasks (CONTRACT 29, My tasks page, Toolbar): a visible muted label
// "Completed" tied to a select "Last 7 days", "Last 30 days", "Last 90 days", "All time", so it
// reads "Completed, Last 30 days" and never seems to limit open tasks. It shows on All and
// Completed; on the other tabs its place is kept (hidden and inert) from 641 px up, so the
// toolbar never changes height between tabs, and it is gone on a phone.
import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import Select from '@/components/Select';
import { useMineUrl } from './useMineUrl';
import styles from './MyTasksToolbar.module.css';

export const PERIOD_CHOICES = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

/** @param {{ on: boolean }} props on: the tab is All or Completed */
export default function PeriodSelect({ on }) {
  const id = useId();
  const { period, setPeriod } = useMineUrl();
  return (
    <div className={styles.period} data-off={on ? undefined : ''} inert={!on}>
      <label htmlFor={id} className={styles.label}>
        Completed
      </label>
      <div className={`${styles.pick} ${styles.periodPick}`}>
        <Select
          id={id}
          compact
          options={PERIOD_CHOICES}
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
        />
        <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
      </div>
    </div>
  );
}
