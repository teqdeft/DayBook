'use client';
// The view switch in the My tasks TopBar (CONTRACT 29, My tasks page): "Mine" | "Given by me", a
// group of two pressed-state buttons named "Whose tasks", no counts. It shows the new view at
// once while the list waits for the server (MineUrlProvider); focus stays on the button, and the
// empty state's "Given by me" puts it there too (focusView). On a phone it wraps under the title,
// full width, two 44 px halves.
import Segmented from '@/components/Segmented';
import { useMineUrl } from './useMineUrl';
import styles from './MineViewSwitch.module.css';

const VIEWS = [
  { value: 'mine', label: 'Mine' },
  { value: 'given', label: 'Given by me' },
];

/**
 * Puts focus on the switch's button for a view (CONTRACT 29, Focus: a view switch keeps it on its
 * button): the empty state's "Given by me" text button goes away with the view it switches from.
 * @param {'mine' | 'given'} view
 */
export function focusView(view) {
  const at = VIEWS.findIndex((item) => item.value === view);
  document.querySelectorAll('[data-mine-views] button')[at]?.focus();
}

export default function MineViewSwitch() {
  const { view, setView } = useMineUrl();
  return (
    <Segmented
      items={VIEWS}
      value={view}
      onChange={setView}
      label="Whose tasks"
      className={styles.switch}
      data-mine-views=""
    />
  );
}
