'use client';
// The Daily reports toolbar (CONTRACT 30, Daily reports page, 2): "Group by" with By person and By
// project, then the Filters group: "My projects" (PMs only) and "Blocked only (3)". A press shows
// at once and asks the server for the new lists (ReportsUrlProvider); the controls keep their keys,
// so focus stays on the pressed one through the navigation.
import Segmented from '@/components/Segmented';
import FilterToggle from './FilterToggle';
import { useReportsUrl } from './ReportsUrlProvider';
import styles from './ReportsToolbar.module.css';

const GROUPS = [
  { value: 'person', label: 'By person' },
  { value: 'project', label: 'By project' },
];

/**
 * @param {{ canMine: boolean, blockedCount: number }} props canMine: the viewer is a PM;
 *   blockedCount: the date's blocked lines after My projects (the pill's number)
 */
export default function ReportsToolbar({ canMine, blockedCount }) {
  const { state, update } = useReportsUrl();
  return (
    <div className={styles.toolbar}>
      <div className={styles.groupBy}>
        {/* The Segmented group is named "Group by" too, so screen readers hear it once. */}
        <span className={styles.label} aria-hidden="true">
          Group by
        </span>
        <Segmented
          items={GROUPS}
          value={state.group}
          label="Group by"
          onChange={(group) => update({ group })}
          className={styles.segmented}
        />
      </div>
      <div role="group" aria-label="Filters" className={styles.filters}>
        {canMine ? (
          <FilterToggle pressed={state.mine} onToggle={() => update({ mine: !state.mine })}>
            My projects
          </FilterToggle>
        ) : null}
        <FilterToggle pressed={state.blocked} onToggle={() => update({ blocked: !state.blocked })}>
          Blocked only ({blockedCount})
        </FilterToggle>
      </div>
    </div>
  );
}
