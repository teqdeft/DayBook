// Not in yet (CONTRACT 30, Daily reports page, 4): people who checked in on the date and haven't
// submitted its report, A to Z, each with "Due 6:30 PM" or "Draft" before the report time and
// "Missing" from it (and on past dates). Never filtered. Server component.
import Link from 'next/link';
import Avatar from '@/components/Avatar';
import Card, { CardHeader } from '@/components/Card';
import Tag from '@/components/Tag';
import styles from './NotInYetCard.module.css';

/**
 * @param {{ notInYet: { subtitle: string, count: string | null, items: Array<{ id: number,
 *   name: string, initials: string, avatarUrl: string | null, href: string,
 *   tag: { label: string, tone: 'neutral' | 'red' } }>, emptyText: string },
 *   className?: string }} props DailyReportsData.notInYet
 */
export default function NotInYetCard({ notInYet, className }) {
  const { items } = notInYet;
  return (
    <Card
      as="section"
      padding="none"
      aria-label="Not in yet"
      className={[styles.card, className].filter(Boolean).join(' ')}
    >
      <CardHeader
        title="Not in yet"
        subtitle={notInYet.subtitle || null}
        actions={notInYet.count}
        className={styles.head}
      />
      {items.length ? (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.id} className={styles.row}>
              <Avatar user={item} size={30} />
              <Link href={item.href} className={styles.name}>
                {item.name}
              </Link>
              <Tag size="md" tone={item.tag.tone}>
                {item.tag.label}
              </Tag>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>{notInYet.emptyText}</p>
      )}
    </Card>
  );
}
