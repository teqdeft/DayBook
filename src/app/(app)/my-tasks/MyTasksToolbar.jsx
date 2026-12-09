'use client';
// The My tasks toolbar (CONTRACT 29, My tasks page, Toolbar): "Group by" with When | Project |
// Status (pressed-state buttons), the project select ("All projects", then the view's projects A
// to Z, "(Completed)" and "(On hold)" after their names), the search ("Search my tasks" or "Search
// tasks you gave") and, at the right end, the period of the completed tasks (PeriodSelect). Group
// changes at once; the project and the period ask the server (MineUrlProvider). On a phone: Group
// by on its own row, the project select, the period (All and Completed only), then the search.
import { useId } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import Input from '@/components/Input';
import Segmented from '@/components/Segmented';
import Select from '@/components/Select';
import PeriodSelect from './PeriodSelect';
import { useMineUrl } from './useMineUrl';
import { ALL_PROJECTS, projectChoices } from './myTasksView';
import styles from './MyTasksToolbar.module.css';

const GROUP_BY = [
  { value: 'when', label: 'When' },
  { value: 'project', label: 'Project' },
  { value: 'status', label: 'Status' },
];

/** "Group by" and its When | Project | Status buttons. */
function GroupBy({ id }) {
  const { group, setGroup } = useMineUrl();
  return (
    <div className={styles.groupBy}>
      <span id={id} className={styles.label}>
        Group by
      </span>
      <Segmented
        items={GROUP_BY}
        value={group}
        onChange={setGroup}
        aria-labelledby={id}
        className={styles.segmented}
      />
    </div>
  );
}

/** The project select, its new value shown at once. */
function ProjectPick({ id, projects }) {
  const { projectId, setProject } = useMineUrl();
  return (
    <div className={`${styles.pick} ${styles.projectPick}`}>
      <label className="visually-hidden" htmlFor={id}>
        Project
      </label>
      <Select
        id={id}
        compact
        options={projectChoices(projects)}
        value={projectId ? String(projectId) : ALL_PROJECTS}
        onChange={(event) =>
          setProject(event.target.value === ALL_PROJECTS ? null : event.target.value)
        }
      />
      <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
    </div>
  );
}

/** The search, with its icon inside. */
function MineSearch({ id, words, query, onQuery }) {
  return (
    <div className={styles.search}>
      <Search size={16} strokeWidth={1.8} aria-hidden="true" />
      <label className="visually-hidden" htmlFor={id}>
        {words}
      </label>
      <Input
        id={id}
        type="search"
        compact
        className={styles.searchInput}
        placeholder={words}
        autoComplete="off"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
      />
    </div>
  );
}

/**
 * @param {{ projects: Array<{ id: number, name: string, status: string }>, query: string,
 *   onQuery: (query: string) => void }} props projects: listMine's `projects`
 */
export default function MyTasksToolbar({ projects, query, onQuery }) {
  const id = useId();
  const { view, tab } = useMineUrl();
  const words = view === 'given' ? 'Search tasks you gave' : 'Search my tasks';
  return (
    <div className={styles.toolbar}>
      <GroupBy id={`${id}-by`} />
      <ProjectPick id={`${id}-project`} projects={projects} />
      <MineSearch id={`${id}-search`} words={words} query={query} onQuery={onQuery} />
      <PeriodSelect on={tab === 'all' || tab === 'completed'} />
    </div>
  );
}
