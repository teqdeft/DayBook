// "Recently handled": for a PM the last 10 decisions on report edits and project requests (1.15,
// CONTRACT 33 Q37); for HR and Admins the 5 newest handled requests of their kinds beside Waiting
// (Q33), each "Harsh Vardhan, leave for Fri, 1 Jan 2027" with its Handled pill.
import Avatar from '@/components/Avatar';
import Card, { CardHeader } from '@/components/Card';
import StatusCell from '@/components/StatusCell';
import { formatDayMonthShort } from '@/lib/time';
import { handledRowView } from './requestCards';
import styles from './page.module.css';

const LIMIT = 10;

function toItems(edits, projectRequests) {
  const items = [
    ...edits.map((request) => ({
      key: `edit-${request.id}`,
      person: request.requester,
      text: `${request.requester?.name}, report for ${formatDayMonthShort(request.workDate)}`,
      status: request.status === 'approved' ? 'approved' : 'declined',
      handledAt: request.handledAt,
    })),
    ...projectRequests.map((request) => ({
      key: `project-${request.id}`,
      person: request.requester,
      text: `${request.requester?.name}, project ${request.projectName ?? request.name}`,
      status: request.status === 'approved' ? 'created' : 'declined',
      handledAt: request.handledAt,
    })),
  ];
  return items
    .sort((a, b) => new Date(b.handledAt ?? 0) - new Date(a.handledAt ?? 0))
    .slice(0, LIMIT);
}

/** HR and Admins: listFor's `recent` RequestItems as rows. */
function fromRecent(recent, ctx) {
  return recent.map((item) => {
    const row = handledRowView(item, ctx);
    return {
      key: item.key,
      person: item.person,
      text: row.text,
      status: row.pill.status,
      label: row.pill.label,
    };
  });
}

/**
 * @param {{ edits?: object[], projectRequests?: object[], recent?: object[] | null, tz?: string,
 *   today?: string, viewerId?: number }} props a PM's 1.15 reads (edits, projectRequests), or
 *   HR's and Admins' `recent` (requests.listFor) with the company's zone and day and the viewer
 */
export default function RecentlyHandled({
  edits = [],
  projectRequests = [],
  recent = null,
  tz,
  today,
  viewerId,
}) {
  const items = recent
    ? fromRecent(recent, { tz, today, viewerId })
    : toItems(edits, projectRequests);
  return (
    <Card className={styles.handledCard}>
      <CardHeader title="Recently handled" className={styles.handledHeader} />
      {items.length > 0 ? (
        <ul className={styles.handledList}>
          {items.map((item) => (
            <li key={item.key} className={styles.handledRow}>
              <Avatar user={item.person} size={30} />
              <span className={styles.handledText}>{item.text}</span>
              <StatusCell
                status={item.status}
                label={item.label}
                size="pill"
                className={styles.handledStatus}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.handledEmpty}>Your decisions on requests show up here.</p>
      )}
    </Card>
  );
}
