// The missed-report strip at the top of Today, after TodayDayNotice (CONTRACT 30, item 5; the
// prototype's `.mstrip`): "Your report for Tue, 9 Dec isn't in. It locks at 12:00 PM." with
// "Write it now", which opens that day's report. A compact card with a marigold FileClock icon and
// role="status", as the day notice. Server Component: it comes and goes with a page render
// (the minute's refresh, a submit, the lock), so nothing animates.
import { FileClock } from 'lucide-react';
import Button from '@/components/Button';
import Card from '@/components/Card';
import styles from './MissedReportStrip.module.css';

/**
 * @param {{ missed: { date: string, locksAt: Date, text: string, href: string,
 *   hiddenText: string } }} props `missed` = reports.missedReportFor's answer (page.js renders
 *   the strip only when there is one); hiddenText follows the button's visible words, so its
 *   name reads "Write it now: your report for Tue, 9 Dec"
 */
export default function MissedReportStrip({ missed }) {
  if (!missed) return null;
  // The hidden words are absolutely positioned, so browsers join them to the visible ones with a
  // space ("Write it now : your…"); the aria-label gives the name exactly, visible words first.
  const name = `Write it now${missed.hiddenText}`;
  return (
    <Card padding="compact" className={styles.strip} role="status">
      <FileClock size={18} strokeWidth={1.8} aria-hidden="true" className={styles.icon} />
      <p className={styles.text}>{missed.text}</p>
      <Button
        variant="marigold"
        size="small"
        href={missed.href}
        className={styles.button}
        aria-label={name}
      >
        Write it now<span className="visually-hidden">{missed.hiddenText}</span>
      </Button>
    </Card>
  );
}
