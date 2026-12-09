'use client';
// A count that changed after the viewer's own action (CONTRACT 29, Motion: "A tab count changes"):
// the old number fades out while the new one fades in (`--dur-fade` each, never a count-up). After
// a refresh, or a view, project or period change, the number just changes: only a new `stamp`
// (useMineTick's, one per own change) plays the crossfade. The old number is aria-hidden.
import { useState } from 'react';
import styles from './CountSwap.module.css';

/**
 * @param {{ value: number, stamp?: number, className?: string }} props
 */
export default function CountSwap({ value, stamp = 0, className }) {
  const [seen, setSeen] = useState({ value, stamp, from: null });
  if (seen.value !== value || seen.stamp !== stamp) {
    const own = seen.stamp !== stamp && seen.value !== value;
    setSeen({ value, stamp, from: own ? seen.value : null });
  }
  const from = seen.value === value ? seen.from : null;
  if (from === null || from === undefined) return <span className={className}>{value}</span>;
  return (
    <span className={[styles.swap, className].filter(Boolean).join(' ')}>
      <span key={`out-${stamp}`} className={styles.out} aria-hidden="true">
        {from}
      </span>
      <span key={`in-${stamp}`} className={styles.in}>
        {value}
      </span>
    </span>
  );
}
