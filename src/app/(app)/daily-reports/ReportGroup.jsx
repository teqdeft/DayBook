// One group of the Reports card (CONTRACT 30, Daily reports page, 4): By person, the person's head
// (avatar, name, designation, the day's total and "Submitted 6:42 PM") and their hours per
// project; By project, the project's head (its label, the total and "3 people") and the hours per
// person. Then the lines (ReportLine), or "No tasks in this report.". Server component.
import Link from 'next/link';
import Avatar from '@/components/Avatar';
import ProjectLabel from '@/components/ProjectLabel';
import Tag from '@/components/Tag';
import ProjectName from './ProjectName';
import ReportLine from './ReportLine';
import styles from './ReportsCard.module.css';

function Totals({ group }) {
  return (
    <span className={styles.right}>
      <span className={styles.total}>{group.total}</span>
      {group.meta || group.edited ? (
        <span className={styles.sub}>
          {group.meta}
          {group.edited ? (
            <Tag size="sm" tone="violet">
              Edited
            </Tag>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

function PersonHead({ group, headingId }) {
  const { person } = group;
  return (
    <div className={styles.head}>
      <Avatar user={person} size={36} tone={person.inactive ? 'grey' : undefined} />
      <span className={styles.who}>
        <h3 className={styles.name} id={headingId}>
          <Link href={group.href}>{person.name}</Link>
          {person.inactive ? (
            <Tag size="sm" tone="neutral" className={styles.nameTag}>
              Deactivated
            </Tag>
          ) : null}
        </h3>
        {person.designation ? <span className={styles.role}>{person.designation}</span> : null}
      </span>
      <Totals group={group} />
    </div>
  );
}

function ProjectHead({ group, headingId }) {
  const { project } = group;
  return (
    <div className={`${styles.head} ${styles.projectHead}`}>
      <h3 className={styles.name} id={headingId}>
        {group.href ? (
          <Link href={group.href} className={styles.projectLink}>
            <ProjectLabel project={project} size="md" />
          </Link>
        ) : (
          <ProjectName project={project} size="md" />
        )}
      </h3>
      <Totals group={group} />
    </div>
  );
}

function Hours({ group }) {
  return (
    <ul className={styles.hours}>
      {group.parts.map((part) => (
        <li key={part.key}>
          {group.kind === 'person' ? (
            <ProjectName project={part.label} size="sm" />
          ) : (
            <>
              <Avatar user={part.label} size={22} />
              <span>{part.label.name}</span>
            </>
          )}
          <span className={styles.muted}>{part.hours}</span>
        </li>
      ))}
    </ul>
  );
}

/** @param {{ group: import('@/modules/dashboard/dailyReports').ReportGroupView }} props */
export default function ReportGroup({ group }) {
  const headingId = `daily-${group.key}`;
  return (
    <section aria-labelledby={headingId} className={styles.group}>
      {group.kind === 'person' ? (
        <PersonHead group={group} headingId={headingId} />
      ) : (
        <ProjectHead group={group} headingId={headingId} />
      )}
      <Hours group={group} />
      {group.lines.length ? (
        <ul className={styles.lines}>
          {group.lines.map((line) => (
            <ReportLine key={line.id} line={line} kind={group.kind} />
          ))}
        </ul>
      ) : null}
      {group.noLines ? <p className={styles.none}>No tasks in this report.</p> : null}
    </section>
  );
}
