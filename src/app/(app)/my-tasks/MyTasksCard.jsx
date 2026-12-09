'use client';
// The My tasks card on the PM's /team and the Admin's /overview (CONTRACT 29, Home cards): "My
// tasks" and "8 open", at the right "Reported done (2)" (a link to Given by me's Reported done tab
// when tasks the viewer gave are said to be done; nothing at 0; under the title on a phone), then
// the first 6 open tasks by date under the headings of their groups ("Overdue 1" in red, "Today
// 1", …), each with its chip (In progress, Blocked, Reported done; nothing for Pending), and a foot
// with "2 more" and "See all my tasks (8)". A manager of the task's project ticks it done here:
// the check draws, the chip turns "Completed", after 600 ms the row leaves; "Marked done." with
// "Find it in My tasks, in the Completed tab." and Undo. A refresh never animates.
import { Fragment, useId, useRef } from 'react';
import Link from 'next/link';
import Card from '@/components/Card';
import { TaskWindowProvider } from '@/components/task/TaskWindowProvider';
import { TaskUndoProvider } from '@/app/(app)/projects/[id]/TaskUndoProvider';
import MyTaskRow from './MyTaskRow';
import { CARD_ROWS, cardRows, placeOf } from './myTasksView';
import { useMineTick } from './useMineTick';
import styles from './MyTasksCard.module.css';

/** The empty card's sentence. */
export const NO_TASKS = 'No tasks for you. Use Assign to me on any task to see it here.';

/** The link to Given by me's Reported done tab. */
export const REPORTED_DONE_HREF = '/my-tasks?view=given&tab=reported-done';

function CardRows({ groups, today, onTick }) {
  return groups.map((group) => (
    <Fragment key={group.key}>
      <li
        className={[styles.group, group.tone === 'red' ? styles.red : null]
          .filter(Boolean)
          .join(' ')}
        data-flip={`mine-group:${group.key}`}
      >
        {group.label} <span className={styles.groupCount}>{group.count}</span>
      </li>
      {group.rows.map((row) => (
        <MyTaskRow key={row.id} row={row} today={today} onTick={onTick} />
      ))}
    </Fragment>
  ));
}

/** "Reported done (2)", for tasks the viewer gave; nothing at 0. */
function ReportedDoneLink({ count }) {
  if (!(count > 0)) return null;
  return (
    <Link href={REPORTED_DONE_HREF} className={styles.reported}>
      <span className={styles.dot} aria-hidden="true" />
      Reported done ({count})<span className="visually-hidden">, tasks you gave</span>
    </Link>
  );
}

function CardBody({ mine }) {
  const headingId = useId();
  const rootRef = useRef(null);
  const ticks = useMineTick({
    rows: mine.tasks,
    today: mine.today,
    viewerId: mine.viewerId,
    rootRef,
  });
  const open = ticks.rows.filter((row) => placeOf(row).status !== 'done');
  const { groups, total, more } = cardRows(open, CARD_ROWS, mine.today);
  return (
    <Card
      as="section"
      padding="none"
      aria-labelledby={headingId}
      className={styles.card}
      ref={rootRef}
      data-mine-root=""
    >
      <div className={styles.head}>
        <div className={styles.heading}>
          <h2 id={headingId} className={styles.title}>
            My tasks <span className={styles.open}>{total} open</span>
          </h2>
          <p className={styles.sub}>Tasks you took or were given, on all your projects</p>
        </div>
        <ReportedDoneLink count={mine.reportedDone} />
      </div>
      {total > 0 ? (
        <>
          <ul className={styles.list} aria-label="My tasks by date" data-mine-list="" tabIndex={-1}>
            <CardRows groups={groups} today={mine.today} onTick={ticks.tick} />
          </ul>
          <div className={styles.foot} data-flip="mine-foot">
            <span>{more > 0 ? `${more} more` : ''}</span>
            <Link href="/my-tasks" className={styles.seeAll}>
              See all my tasks ({total})
            </Link>
          </div>
        </>
      ) : (
        <p className={styles.empty}>{NO_TASKS}</p>
      )}
    </Card>
  );
}

/**
 * @param {{ mine: { tasks: object[], total: number, reportedDone: number, today: string,
 *   viewerId: number } }} props mine: loadMyTasksCard's answer (myTasksData.js)
 */
export default function MyTasksCard({ mine }) {
  return (
    <TaskUndoProvider undoBody="Find it in My tasks, in the Completed tab.">
      <TaskWindowProvider mode="mine" viewerId={mine.viewerId} today={mine.today}>
        <CardBody mine={mine} />
      </TaskWindowProvider>
    </TaskUndoProvider>
  );
}
