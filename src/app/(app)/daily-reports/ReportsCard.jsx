// The Reports card (CONTRACT 30, Daily reports page, 4): "Reports" with its subtitle ("21 reports
// · 3 blocked tasks"), then one section per group (ReportGroup), or the empty state the date and
// the filters call for. Server component.
import { ClipboardList } from 'lucide-react';
import Button from '@/components/Button';
import Card, { CardHeader } from '@/components/Card';
import EmptyState from '@/components/EmptyState';
import ReportGroup from './ReportGroup';
import styles from './ReportsCard.module.css';

/**
 * @param {{ data: { subtitle: string, groups: object[], capped: boolean,
 *   empty: { title: string, body: string, action: { label: string, href: string } | null }
 *   | null }, className?: string }} props the page's DailyReportsData
 */
export default function ReportsCard({ data, className }) {
  const { empty } = data;
  return (
    <Card
      as="section"
      padding="none"
      aria-label="Reports"
      className={[styles.card, className].filter(Boolean).join(' ')}
    >
      <CardHeader title="Reports" subtitle={data.subtitle} divider className={styles.head} />
      {data.groups.map((group) => (
        <ReportGroup key={group.key} group={group} />
      ))}
      {empty ? (
        <EmptyState
          title={empty.title}
          body={empty.body}
          icon={<ClipboardList size={20} strokeWidth={1.8} />}
          className={styles.empty}
          action={
            empty.action ? (
              <Button variant="secondary" href={empty.action.href}>
                {empty.action.label}
              </Button>
            ) : null
          }
        />
      ) : null}
      {data.capped ? (
        <p className={styles.capped}>Showing the first 3,000 tasks of this day.</p>
      ) : null}
    </Card>
  );
}
