// My leave while it loads (CONTRACT 33, Loading).
import LeaveSkeleton from './LeaveSkeleton';
import styles from './page.module.css';

export default function Loading() {
  return (
    <div className={styles.skeletonPage} aria-busy="true" aria-live="polite">
      <LeaveSkeleton />
    </div>
  );
}
