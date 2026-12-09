// A task's status chip (CONTRACT 29, Board cards and the Table): "Completed" (green, with a check)
// on a done task, else its work status, "In progress", "Blocked" or "Reported done", with the day
// it was said in its title and in visually hidden text when the viewer may see it. Pending is muted
// text (`pending="text"`, rows and the Table), a neutral tag (`"tag"`, the task window) or nothing
// (`"none"`, board cards and home cards). Server-safe.
import { Check } from 'lucide-react';
import Tag from '@/components/Tag';
import { COMPLETED_LOOK, lookOf, statusDay } from './workStatusLook';
import styles from './WorkStatusChip.module.css';

/**
 * @param {{ task: { status: 'open' | 'done', workStatus?: { status: string, on: string | null }
 *   | null }, pending?: 'text' | 'tag' | 'none', size?: 'sm' | 'md', today?: string }} props
 *   today: the company's date ('YYYY-MM-DD'), so a day in another year shows its year
 */
export default function WorkStatusChip({ task, pending = 'text', size = 'sm', today }) {
  if (task?.status === 'done') {
    return (
      <Tag tone={COMPLETED_LOOK.tone} size={size} padX={8} className={styles.completed}>
        <Check size={14} strokeWidth={2.4} aria-hidden="true" />
        {COMPLETED_LOOK.word}
      </Tag>
    );
  }
  const look = lookOf(task);
  const status = task?.workStatus?.status ?? 'pending';
  if (status === 'pending') {
    if (pending === 'none') return null;
    if (pending === 'tag') {
      return (
        <Tag tone={look.tone} size={size}>
          {look.word}
        </Tag>
      );
    }
    return <span className={styles.pending}>{look.word}</span>;
  }
  const on = task.workStatus.on;
  const day = on ? statusDay(on, today) : null;
  return (
    <Tag tone={look.tone} size={size} padX={8} title={day ?? undefined}>
      {look.word}
      {day ? <span className="visually-hidden">, {day}</span> : null}
    </Tag>
  );
}
