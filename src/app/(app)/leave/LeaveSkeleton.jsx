// My leave while it loads (CONTRACT 33, Loading): the top bar, three number blocks, a pills row
// and one card with three row blocks, the sizes of the real page so nothing jumps.
import Card from '@/components/Card';
import Skeleton from '@/components/Skeleton';
import styles from './page.module.css';

const NUMBERS = [0, 1, 2];
const PILLS = [70, 92, 104, 92];
const ROWS = [0, 1, 2];

export default function LeaveSkeleton() {
  return (
    <>
      <span className="visually-hidden">Loading your leave</span>
      <div className={styles.skeletonTop}>
        <div className={styles.skeletonHeading}>
          <Skeleton width={140} height={30} radius={8} />
          <Skeleton width={210} height={16} />
        </div>
        <div className={styles.skeletonActions}>
          <Skeleton width={150} height={44} radius={10} />
          <Skeleton width={150} height={44} radius={10} />
        </div>
      </div>
      <div className={styles.numbers}>
        {NUMBERS.map((index) => (
          <div key={index} className={styles.skeletonKpi}>
            <Skeleton width="50%" height={14} />
            <Skeleton width="40%" height={30} radius={8} />
            <Skeleton width="60%" height={14} />
          </div>
        ))}
      </div>
      <div className={styles.skeletonPills}>
        {PILLS.map((width, index) => (
          <Skeleton key={index} width={width} height={36} radius={18} />
        ))}
      </div>
      <Card padding="none">
        <div className={styles.skeletonHead}>
          <Skeleton width={110} height={20} />
        </div>
        {ROWS.map((row) => (
          <div key={row} className={styles.skeletonRow}>
            <Skeleton width={180} height={18} />
            <Skeleton width={140} height={14} />
            <Skeleton width="60%" height={14} />
          </div>
        ))}
      </Card>
    </>
  );
}
