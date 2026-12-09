'use client';
// The parts of a My tasks row (CONTRACT 29, My tasks page and Home cards), shared by the page's
// table, its stacked list and the home card: the tick (a box on rows the viewer manages; a plain
// green check on a Completed project's completed rows), the title button that opens the task
// window (`data-task-title`, where a window opened by a link returns focus), the status chip (its
// crossfade after the viewer's own change), the line under the title ("Completed 5 Dec by Arvind",
// "Simran says it is done · Mon, 7 Dec"), the person (Given by me), the project with its state,
// the phase and the paperclip. The default export is the home card's row (52 px, the chip after
// the title, nothing for Pending). A click on a row anywhere but a control opens its task.
import { Check, Paperclip } from 'lucide-react';
import Avatar from '@/components/Avatar';
import PriorityTag from '@/components/PriorityTag';
import ProjectLabel from '@/components/ProjectLabel';
import Tag from '@/components/Tag';
import WorkStatusChip from '@/components/task/WorkStatusChip';
import { linkedReturn, useTaskWindow } from '@/components/task/TaskWindowProvider';
import { plural } from '@/lib/text';
import DueTag from '@/app/(app)/projects/[id]/DueTag';
import TaskCheck from '@/app/(app)/projects/[id]/TaskCheck';
import { AnyoneCircle } from '@/app/(app)/projects/[id]/_board/CardFace';
import tickStyles from '@/app/(app)/projects/[id]/_board/TaskTick.module.css';
import { completedLine, firstName, phaseName, rowControls, saysDoneLine } from './myTasksView';
import styles from './MyTaskRow.module.css';

const join = (...names) => names.filter(Boolean).join(' ');

/** The paperclip and count ("2 files" to screen readers); nothing at 0. */
export function MineClip({ count }) {
  if (!(count > 0)) return null;
  const words = `${count} ${plural(count, 'file')}`;
  return (
    <span className={styles.clip} role="img" aria-label={words} title={words}>
      <Paperclip size={14} strokeWidth={1.8} aria-hidden="true" />
      <span aria-hidden="true">{count}</span>
    </span>
  );
}

/**
 * The tick: TaskCheck ("Done: Login page") on rows the viewer manages, checked on completed ones
 * (unticking reopens, or is the Undo while the toast shows); a plain check on a Completed
 * project's completed rows; an empty cell otherwise.
 */
export function MineTick({ row, view = 'mine', onTick, className }) {
  const { tick } = rowControls(row, view);
  if (tick === 'check') {
    return (
      <span className={join(styles.plainCheck, className)}>
        <Check size={16} strokeWidth={2.2} aria-hidden="true" />
      </span>
    );
  }
  if (tick !== 'box') return <span className={join(styles.noTick, className)} />;
  return (
    <TaskCheck
      taskId={row.id}
      title={row.title}
      done={row.status === 'done'}
      className={join(tickStyles.tick, className)}
      onChange={(next, saved, options) => onTick?.(row, next, saved, options)}
    />
  );
}

/**
 * The row's `data-ticking` (CONTRACT 29, Motion: "the check draws"): set on a row the viewer has
 * just marked done while it keeps its place, so TaskTick's drawn check plays once; a row loaded
 * done, or drawn again in its new place (no `chipFrom` after its move), shows the check at once.
 */
export const tickingOf = (row) => (row.chipFrom && row.status === 'done' ? '' : undefined);

/** The title, a button that opens the task window (`mine`). */
export function MineTitle({ row, className }) {
  const taskWindow = useTaskWindow();
  return (
    <button
      type="button"
      className={join(styles.title, row.status === 'done' ? styles.doneTitle : null, className)}
      data-mine-title=""
      data-task-title={row.id}
      onClick={(event) => {
        const list = event.currentTarget.closest('[data-mine-list]');
        taskWindow?.open(row.id, {
          origin: event.currentTarget,
          title: row.title,
          returnFocus: () => linkedReturn(row.id) ?? (list?.isConnected ? list : null),
        });
      }}
    >
      {row.title}
    </button>
  );
}

/** The status chip; after the viewer's own change the old one fades out as the new fades in. */
export function MineChip({ row, pending = 'text', today }) {
  const chip = <WorkStatusChip task={row} pending={pending} today={today} />;
  if (!row.chipFrom) return chip;
  return (
    <span className={styles.chipSwap}>
      <span className={styles.chipOut} aria-hidden="true">
        <WorkStatusChip task={row.chipFrom} pending={pending} today={today} />
      </span>
      <span className={styles.chipIn}>{chip}</span>
    </span>
  );
}

/**
 * The 13 px line under the title: "Completed 5 Dec by Arvind" on a completed row (fading in after
 * the viewer's own tick), "Simran says it is done · Mon, 7 Dec" on Given by me's Reported done.
 */
export function MineLine({ row, view, today, viewerId }) {
  const text =
    row.status === 'done'
      ? completedLine(row.done, { viewerId, today })
      : view === 'given'
        ? saysDoneLine(row.workStatus, { viewerId, today })
        : null;
  if (!text) return null;
  return <span className={join(styles.line, row.chipFrom ? styles.lineIn : null)}>{text}</span>;
}

const AWAY = { off_project: 'Not on the project', deactivated: 'Deactivated' };

/** Given by me's person: the face and first name (the full name in title), or Anyone. */
export function MinePerson({ row, small = false }) {
  const person = row.assignee;
  if (!person) {
    return (
      <span className={join(styles.person, small ? styles.personSmall : null)}>
        <AnyoneCircle />
        <span>Anyone</span>
      </span>
    );
  }
  const away = AWAY[person.away] ?? null;
  return (
    <span
      className={join(styles.person, small ? styles.personSmall : null, away ? styles.away : null)}
      title={person.name}
    >
      <Avatar user={person} size={small ? 20 : 24} />
      <span aria-hidden="true">{firstName(person.name)}</span>
      <span className="visually-hidden">{person.name}</span>
      {away ? <span className={styles.awayText}>{away}</span> : null}
    </span>
  );
}

/** The project's label, with a neutral "On hold" or "Completed" tag. */
export function MineProject({ row }) {
  const state = { on_hold: 'On hold', completed: 'Completed' }[row.project?.status];
  return (
    <span className={styles.project}>
      <ProjectLabel project={row.project} size="sm" />
      {state ? <Tag tone="neutral">{state}</Tag> : null}
    </span>
  );
}

/** The phase's name, muted. */
export function MinePhase({ row, className }) {
  return <span className={join(styles.phase, className)}>{phaseName(row.phase)}</span>;
}

/** A click on a row (not on a control) opens its task, as its title does (a mouse shortcut). */
export function openFromRow(event) {
  const { target } = event;
  if (!(target instanceof Element) || target.closest('button, a, input, label, select')) return;
  target.closest('[data-flip^="mine:"]')?.querySelector('[data-mine-title]')?.click();
}

/**
 * The home card's row: the tick, the title and its chip (In progress, Blocked, Reported done;
 * nothing for Pending), then the project, phase, due tag, P tag and paperclip.
 * @param {{ row: object, today: string, onTick: Function }} props
 */
export default function MyTaskRow({ row, today, onTick }) {
  return (
    <li
      className={styles.row}
      data-flip={`mine:${row.id}`}
      data-ticking={tickingOf(row)}
      onClick={openFromRow}
    >
      <MineTick row={row} onTick={onTick} />
      <span className={styles.titleCell}>
        <MineTitle row={row} className={styles.rowTitle} />
        <MineChip row={row} pending="none" today={today} />
      </span>
      <span className={styles.meta}>
        <MineProject row={row} />
        <MinePhase row={row} className={styles.rowPhase} />
        <DueTag dueDate={row.dueDate} today={today} done={row.status === 'done'} />
        <PriorityTag priority={row.priority} />
        <span className={styles.rowClip}>
          <MineClip count={row.fileCount} />
        </span>
      </span>
    </li>
  );
}
