// A card's top line (CONTRACT 28, Cards and the card menu): the task number "#34", its P tag and
// the status chip, the task's work status since 1.14 (CONTRACT 29): "In progress", "Blocked" or
// "Reported done", with the day it was said in its title and in visually hidden text when the
// viewer may see it. Pending shows no chip, and a done card has none (it is folded and ticked).
// Server-safe.
import PriorityTag from '@/components/PriorityTag';
import WorkStatusChip from '@/components/task/WorkStatusChip';
import styles from './TaskCard.module.css';

/**
 * @param {{ task: object, today?: string }} props task: a board row (phasesView.toBoardTask);
 *   today: the company's date, so a day in another year shows its year (without it, no year)
 */
export default function CardTop({ task, today }) {
  return (
    <div className={styles.top}>
      <span className={styles.number}>#{task.id}</span>
      <PriorityTag priority={task.priority} />
      {task.status === 'done' ? null : <WorkStatusChip task={task} pending="none" today={today} />}
    </div>
  );
}
