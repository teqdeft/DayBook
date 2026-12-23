// The Daily reports skeleton (CONTRACT 30): the top bar (title, subtitle, the switcher and the
// picker), the toolbar, a full-width card of three rows (Tasks to watch), then the grid in the
// page's DOM order: the side card first (Not in yet), then the Reports card with three groups.
import Card from '@/components/Card';
import Skeleton from '@/components/Skeleton';
import styles from './loading.module.css';

function Rows({ count }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index} className={styles.row}>
      <Skeleton width="28%" height={16} />
      <Skeleton width="48%" height={16} />
    </div>
  ));
}

function Group() {
  return (
    <div className={styles.group}>
      <Skeleton width={36} height={36} radius={18} />
      <div className={styles.groupBody}>
        <Skeleton width="40%" height={16} />
        <Skeleton width="25%" height={12} className={styles.gapSmall} />
        <Skeleton width="90%" height={12} className={styles.gapLarge} />
        <Skeleton width="80%" height={12} className={styles.gap} />
        <Skeleton width="60%" height={12} className={styles.gap} />
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <div className={styles.page} aria-busy="true" aria-live="polite">
      <span className="visually-hidden">Loading daily reports</span>
      <div className={styles.topbar}>
        <div className={styles.heading}>
          <Skeleton width={250} height={30} radius={8} />
          <Skeleton width={240} height={16} />
        </div>
        <div className={styles.actions}>
          <Skeleton width={180} height={44} radius={10} className={styles.switcher} />
          <Skeleton width={150} height={44} radius={10} className={styles.picker} />
          <Skeleton width={70} height={44} radius={10} />
        </div>
      </div>
      <div className={styles.toolbar}>
        <Skeleton width={220} height={44} radius={10} />
        <Skeleton width={110} height={36} radius={18} />
        <Skeleton width={110} height={36} radius={18} />
      </div>
      <Card>
        <Rows count={3} />
      </Card>
      <div className={styles.grid}>
        <Card className={styles.side}>
          <Rows count={4} />
        </Card>
        <Card className={styles.reports}>
          <Group />
          <Group />
          <Group />
        </Card>
      </div>
    </div>
  );
}
