// One line of a report (CONTRACT 30, Daily reports page, 4): its author's status, the title with
// its extras ("First reported Mon, 8 Dec", "Marked done on Thu, 12 Nov"), the project (By person)
// or the person (By project), and the linked priority task as a link (44 px hit area). Server
// component.
import Link from 'next/link';
import Avatar from '@/components/Avatar';
import PriorityTag from '@/components/PriorityTag';
import StatusCell from '@/components/StatusCell';
import ProjectName from './ProjectName';
import styles from './ReportsCard.module.css';

/**
 * @param {{ line: import('@/modules/dashboard/dailyReports').ReportLineView,
 *   kind: 'person' | 'project' }} props kind: the group's kind (By project shows the person)
 */
export default function ReportLine({ line, kind }) {
  return (
    <li className={styles.line}>
      <StatusCell status={line.status} size="cellCompact" as="span" className={styles.status} />
      <span className={styles.main}>
        <span className={styles.title}>{line.title}</span>
        {line.extras.map((extra) => (
          <span key={extra} className={styles.extra}>
            {extra}
          </span>
        ))}
      </span>
      {kind === 'project' ? (
        <span className={styles.side}>
          <Avatar user={line.person} size={22} />
          <Link href={line.person.href} className={styles.person}>
            {line.person.name}
          </Link>
        </span>
      ) : (
        <span className={styles.side}>
          <ProjectName project={line.project} size="sm" />
        </span>
      )}
      {line.task ? (
        <Link href={line.task.href} className={styles.task} aria-label={line.task.label}>
          <PriorityTag priority={line.task.priority} size="sm" aria-hidden="true" />
        </Link>
      ) : (
        <span className={styles.task} aria-hidden="true" />
      )}
    </li>
  );
}
