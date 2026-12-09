'use client';
// My tasks as a stacked list (CONTRACT 29, Rows in the stacked list): used whenever the list is
// narrower than 1,000 px (a container query, not the window). The groups as `h3` headings ("Overdue
// 1", red for Overdue), then a card per group with rows of at least 64 px: line 1 the tick (Mine)
// and the title with "#88" at its end; line 2 the status chip (or "Completed 5 Dec by Arvind"), in
// Given by me the person, the project with its state, the phase, the due tag, the P tag and the
// paperclip; line 3 the 44 px "Mark complete" or "Reopen" when the row has one.
import PriorityTag from '@/components/PriorityTag';
import DueTag from '@/app/(app)/projects/[id]/DueTag';
import CountSwap from './CountSwap';
import MineActions from './MineActions';
import {
  MineChip,
  MineClip,
  MineLine,
  MinePerson,
  MinePhase,
  MineProject,
  MineTick,
  MineTitle,
  openFromRow,
  tickingOf,
} from './MyTaskRow';
import { rowControls } from './myTasksView';
import styles from './MyTasks.module.css';
import own from './MyTasksStack.module.css';

const join = (...names) => names.filter(Boolean).join(' ');

/**
 * A group's words: its label (red for Overdue) and how many rows it shows (crossfading). The space
 * between them makes the heading's text and its name for screen readers "Overdue 1".
 */
export function GroupWords({ group, stamp }) {
  return (
    <>
      <span className={group.tone === 'red' ? styles.red : undefined}>{group.label}</span>{' '}
      <CountSwap value={group.rows.length} stamp={stamp} className={styles.groupCount} />
    </>
  );
}

function StackRow({ row, list }) {
  const { view, today, viewerId, fileCounts, moves } = list;
  const { tick, action } = rowControls(row, view);
  const done = row.status === 'done';
  const boxed = view === 'mine' && tick;
  return (
    <div
      className={join(own.stackRow, boxed ? own.hasTick : null, done ? styles.done : null)}
      data-flip={`mine:${row.id}`}
      data-ticking={tickingOf(row)}
      onClick={openFromRow}
    >
      <div className={own.line1}>
        {boxed ? (
          <MineTick row={row} view={view} onTick={moves?.tick} className={own.stackTick} />
        ) : null}
        <MineTitle row={row} className={own.stackTitle} />
        <span className={join(styles.number, own.stackNumber)}>#{row.id}</span>
      </div>
      <div className={own.line2}>
        {done ? (
          <MineLine row={row} view={view} today={today} viewerId={viewerId} />
        ) : (
          <MineChip row={row} today={today} />
        )}
        {view === 'given' ? <MinePerson row={row} small /> : null}
        <MineProject row={row} />
        <MinePhase row={row} className={own.stackPhase} />
        <DueTag dueDate={row.dueDate} today={today} done={done} />
        <PriorityTag priority={row.priority} />
        <MineClip count={fileCounts?.[row.id]} />
      </div>
      {action ? (
        <div className={own.line3}>
          <MineActions row={row} view={view} moves={moves} tall />
        </div>
      ) : null}
    </div>
  );
}

/**
 * @param {{ groups: Array<{ key: string, label: string, tone: 'red' | null, rows: object[] }>,
 *   list: { view: 'mine' | 'given', today: string, viewerId: number, stamp: number,
 *   fileCounts: Record<number, number>, moves: object } }} props list: what every row reads
 */
export default function MyTasksStack({ groups, list }) {
  return (
    <div className={styles.stack} data-mine-list="" tabIndex={-1}>
      {groups.map((group) => (
        <section key={group.key} className={own.stackGroup}>
          <h3 className={own.stackHead} data-flip={`mine-group:${group.key}`}>
            <GroupWords group={group} stamp={list.stamp} />
          </h3>
          <div className={own.stackCard}>
            {group.rows.map((row) => (
              <StackRow key={row.id} row={row} list={list} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
