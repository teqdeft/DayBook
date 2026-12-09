'use client';
// My tasks as a table (CONTRACT 29, My tasks page): used when the list is at least 1,000 px wide,
// with the Phase column from 1,120 px (container queries, MyTasks.module.css). "My tasks" or
// "Tasks you gave", a 40 px header, a 40 px group row per group ("Overdue 1" with the word in red,
// …, "Completed 8"), 54 px rows: the tick (Mine), #, the task with its line, Status, Person (Given
// by me), Project, Phase, Due, Priority, Files and the row's button (Actions: All and Completed in
// Mine, always in Given by me). Fixed column widths; no sideways scroll. The stacked list is
// MyTasksStack.jsx; both are drawn and CSS shows one.
import PriorityTag from '@/components/PriorityTag';
import DueTag from '@/app/(app)/projects/[id]/DueTag';
import MineActions from './MineActions';
import { GroupWords } from './MyTasksStack';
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
import styles from './MyTasks.module.css';

const join = (...names) => names.filter(Boolean).join(' ');

/**
 * The columns of a view: [key, width or null (the rest), class]. Phase's 112 px come from the CSS
 * (only from 1,120 px of list).
 */
export function columnsFor(view, acts) {
  const given = view === 'given';
  return [
    given ? null : ['tick', 44, styles.tickCell],
    ['number', 48, null],
    ['task', null, null],
    ['status', 124, null],
    given ? ['person', 132, null] : null,
    ['project', 140, null],
    ['phase', 112, styles.phaseCell],
    ['due', 104, styles.dueCell],
    ['priority', 44, styles.priCell],
    ['files', 44, styles.filesCell],
    acts ? ['actions', 140, styles.actionCell] : null,
  ].filter(Boolean);
}

const HEAD = {
  tick: <span className="visually-hidden">Done</span>,
  number: '#',
  task: 'Task',
  status: 'Status',
  person: 'Person',
  project: 'Project',
  phase: 'Phase',
  due: 'Due',
  priority: 'Priority',
  files: 'Files',
  actions: <span className="visually-hidden">Actions</span>,
};

/** One row's cells, by column. */
function cellsOf(row, list) {
  const { view, today, viewerId, fileCounts, moves } = list;
  const done = row.status === 'done';
  return {
    tick: <MineTick row={row} view={view} onTick={moves?.tick} />,
    number: <span className={styles.number}>#{row.id}</span>,
    task: (
      <>
        <MineTitle row={row} className={styles.title} />
        <MineLine row={row} view={view} today={today} viewerId={viewerId} />
      </>
    ),
    status: <MineChip row={row} today={today} />,
    person: <MinePerson row={row} />,
    project: <MineProject row={row} />,
    phase: <MinePhase row={row} className={styles.phase} />,
    due: <DueTag dueDate={row.dueDate} today={today} done={done} />,
    priority: <PriorityTag priority={row.priority} />,
    files: <MineClip count={fileCounts?.[row.id]} />,
    actions: <MineActions row={row} view={view} moves={moves} />,
  };
}

function TableRow({ row, columns, list }) {
  const cells = cellsOf(row, list);
  return (
    <tr
      className={join(styles.row, row.status === 'done' ? styles.done : null)}
      data-flip={`mine:${row.id}`}
      data-ticking={tickingOf(row)}
      onClick={openFromRow}
    >
      {columns.map(([key, , className]) => (
        <td key={key} className={className ?? undefined}>
          {cells[key]}
        </td>
      ))}
    </tr>
  );
}

/**
 * @param {{ groups: Array<{ key: string, label: string, tone: 'red' | null, rows: object[] }>,
 *   acts: boolean, list: { view: 'mine' | 'given', today: string, viewerId: number,
 *   stamp: number, fileCounts: Record<number, number>, moves: object } }} props acts: the
 *   Actions column shows
 */
export default function MyTasksTable({ groups, acts, list }) {
  const columns = columnsFor(list.view, acts);
  return (
    <div className={styles.tableWrap}>
      <table
        className={styles.table}
        aria-label={list.view === 'given' ? 'Tasks you gave' : 'My tasks'}
        tabIndex={-1}
        data-mine-list=""
      >
        <colgroup>
          {columns.map(([key, width, className]) => (
            <col
              key={key}
              className={className ?? undefined}
              style={width && key !== 'phase' ? { width } : undefined}
            />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map(([key, , className]) => (
              <th key={key} scope="col" className={className ?? undefined}>
                {HEAD[key]}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.key}>
            <tr className={styles.groupRow} data-flip={`mine-group:${group.key}`}>
              <th scope="rowgroup" colSpan={columns.length}>
                <GroupWords group={group} stamp={list.stamp} />
              </th>
            </tr>
            {group.rows.map((row) => (
              <TableRow key={row.id} row={row} columns={columns} list={list} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
