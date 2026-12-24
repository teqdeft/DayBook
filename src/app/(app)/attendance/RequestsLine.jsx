// The line under Attendance's numbers for HR and Admins (CONTRACT 33, Q39, Q44): how many
// requests wait for the viewer (the Requests badge's number) and a link to Requests, where the
// leave, work from home and correction cards moved. It keeps the old card ids, so the 1.15 bells'
// /attendance#leave-requests and /attendance#wfh land on it: `id="leave-requests"` on the line
// and `<span id="wfh">` inside, both focusable by script (tabIndex -1, as the 1.15 cards were).
import { Inbox } from 'lucide-react';
import Button from '@/components/Button';
import Card from '@/components/Card';
import styles from './RequestsLine.module.css';

/** Words, Attendance: one, more than one, or none waiting. */
export function requestsLineText(count) {
  if (count === 1) return '1 request is waiting for you.';
  if (count > 1) return `${count} requests are waiting for you.`;
  return 'Leave, work from home and correction requests are on Requests.';
}

/** @param {{ count: number }} props count = getNavBadges(user).requests */
export default function RequestsLine({ count }) {
  return (
    <Card as="p" padding="compact" className={styles.line} id="leave-requests" tabIndex={-1}>
      <Inbox size={18} strokeWidth={1.8} className={styles.icon} aria-hidden="true" />
      <span id="wfh" tabIndex={-1}>
        {requestsLineText(Number(count) || 0)}
      </span>
      <Button variant="text" href="/requests" className={styles.link}>
        Open Requests
      </Button>
    </Card>
  );
}
