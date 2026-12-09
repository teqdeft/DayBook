'use client';
// The /my-tasks page under its TopBar (CONTRACT 29, My tasks page): the status tabs, the toolbar,
// then the panel (`#mt-panel`) with the rows of the selected tab in groups (a table or a stacked
// list by the panel's own width), "Showing the first 200 tasks." when cut, or the empty state; and
// a visually hidden live region ("8 tasks shown."). A tab switch, and new data after a view,
// project or period change, crossfade the panel; a refresh by itself just shows. The tick, Mark
// complete, Reopen and Undo hold and move their row (useMineTick), with the toasts of the page's
// TaskUndoProvider ("Find it in the Completed tab.").
import { useEffect, useRef, useState } from 'react';
import Card from '@/components/Card';
import { TaskWindowProvider } from '@/components/task/TaskWindowProvider';
import { crossfade } from '@/lib/motion/animate';
import { TaskUndoProvider } from '@/app/(app)/projects/[id]/TaskUndoProvider';
import { focusView } from './MineViewSwitch';
import MyTasksStack from './MyTasksStack';
import MyTasksTable from './MyTasksTable';
import MyTasksTabs, { tabId } from './MyTasksTabs';
import MyTasksToolbar from './MyTasksToolbar';
import { useMineTick } from './useMineTick';
import { useMineUrl } from './useMineUrl';
import {
  cutGroups,
  emptyText,
  groupsFor,
  searchMatches,
  shownWords,
  showsActions,
  tabRows,
} from './myTasksView';
import styles from './MyTasks.module.css';

/** The data's own key: a new one (view, project, period) crossfades in; a refresh doesn't. */
const dataKey = (mine) => `${mine.view}|${mine.projectId ?? ''}|${mine.state?.period ?? ''}`;

/**
 * What the panel draws: the data and the tab, swapped by a crossfade when the data's key or the
 * tab changes (the newest change wins), at once when only the refresh brought new data.
 */
function useShown(mine, tab, panelRef) {
  const key = dataKey(mine);
  const [shown, setShown] = useState({ mine, key, tab });
  const same = shown.key === key && shown.tab === tab;
  if (same && shown.mine !== mine) setShown({ mine, key, tab });
  useEffect(() => {
    if (same) return;
    crossfade(
      () => panelRef.current,
      () => setShown({ mine, key, tab }),
    );
  }, [same, mine, key, tab, panelRef]);
  return { ...shown, swapping: !same, newData: shown.key !== key };
}

/**
 * The live region's words: 400 ms after the search stops changing, and once new data (a view,
 * project or period change) has drawn.
 */
function useLiveWords(count, query, key) {
  const latest = useRef(count);
  const typed = useRef(false);
  const [words, setWords] = useState('');
  const [seenKey, setSeenKey] = useState(key);
  if (seenKey !== key) {
    setSeenKey(key);
    setWords(shownWords(count));
  }
  useEffect(() => {
    latest.current = count;
  });
  useEffect(() => {
    if (!typed.current) {
      typed.current = true;
      return undefined;
    }
    const timer = setTimeout(() => setWords(shownWords(latest.current)), 400);
    return () => clearTimeout(timer);
  }, [query]);
  return words;
}

/** The panel's rows: the tab's, searched, in groups, at most 200. */
function listOf({ rows, data, tab, group, query }) {
  const view = data.view;
  const onTab = tabRows(rows, tab);
  const matched = onTab.filter((row) => searchMatches(row, query, { view }));
  const { groups, cut, count } = cutGroups(groupsFor(matched, { by: group, today: data.today }));
  const searching = query.trim() !== '';
  const newest = data.completedMore && (tab === 'all' || tab === 'completed');
  // A chosen project hides rows only when the tab has rows in another project; a tab empty in
  // every project shows its own sentence (CONTRACT 29, Empty states).
  const elsewhere = ((data.countsAllProjects ?? data.counts)?.[tab] ?? 0) > 0;
  const filtered = (searching && onTab.length > 0) || (Boolean(data.projectId) && elsewhere);
  const openHits = matched.some((row) => row.status !== 'done');
  const empty = emptyText({
    view,
    tab,
    period: data.state?.period,
    filtered,
    newest: newest && searching && !openHits,
  });
  return { groups, count, cut: cut || (newest && !searching), empty };
}

function Empty({ empty, onGiven }) {
  const link = 'Given by me.';
  return (
    <Card padding="none">
      <div className={styles.empty}>
        <p>{empty.text}</p>
        {empty.second ? (
          <p className={styles.emptySecond}>
            {empty.givenLink ? (
              <>
                {empty.second.slice(0, -link.length)}
                <button type="button" className={styles.textButton} onClick={onGiven}>
                  Given by me
                </button>
                .
              </>
            ) : (
              empty.second
            )}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

/** The panel's data: what useShown draws, with the ticks' holds, as the tab's groups. */
function useMineList(mine, url, query, panelRef) {
  const shown = useShown(mine, url.tab, panelRef);
  const data = shown.mine;
  const ticks = useMineTick({
    rows: data.rows,
    counts: data.counts,
    tab: shown.tab,
    today: data.today,
    viewerId: data.viewerId,
    rootRef: panelRef,
    scope: shown.key,
  });
  const list = listOf({ rows: ticks.rows, data, tab: shown.tab, group: url.group, query });
  const rowsOf = {
    view: data.view,
    today: data.today,
    viewerId: data.viewerId,
    stamp: ticks.stamp,
    fileCounts: data.fileCounts,
    moves: ticks,
  };
  return { shown, data, ticks, list, rowsOf, acts: showsActions(data.view, shown.tab) };
}

function MinePanel({ panelRef, url, shown, list, rowsOf, acts }) {
  return (
    <section
      ref={panelRef}
      id="mt-panel"
      role="tabpanel"
      aria-labelledby={tabId(url.tab)}
      aria-busy={url.pending || shown.swapping || undefined}
      className={styles.panel}
      data-mine-root=""
    >
      <div className={styles.panelBody} data-slow={url.busy || shown.newData ? '' : undefined}>
        {list.count > 0 ? (
          <>
            <MyTasksTable groups={list.groups} acts={acts} list={rowsOf} />
            <MyTasksStack groups={list.groups} list={rowsOf} />
            {list.cut ? <p className={styles.more}>Showing the first 200 tasks.</p> : null}
          </>
        ) : (
          <Empty
            empty={list.empty}
            onGiven={() => {
              url.setView('given');
              focusView('given'); // the text button goes with this view
            }}
          />
        )}
      </div>
    </section>
  );
}

function MineBody({ mine }) {
  const url = useMineUrl();
  const panelRef = useRef(null);
  const [query, setQuery] = useState('');
  const { shown, data, ticks, list, rowsOf, acts } = useMineList(mine, url, query, panelRef);
  const words = useLiveWords(list.count, query, shown.key);
  return (
    <>
      <MyTasksTabs
        tab={url.tab}
        counts={ticks.counts}
        period={data.state?.period}
        stamp={ticks.stamp}
        onPick={url.setTab}
      />
      <MyTasksToolbar projects={data.projects} query={query} onQuery={setQuery} />
      <MinePanel
        panelRef={panelRef}
        url={url}
        shown={shown}
        list={list}
        rowsOf={rowsOf}
        acts={acts}
      />
      <p role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {words}
      </p>
    </>
  );
}

/**
 * @param {{ mine: object }} props mine: loadMyTasks' answer (myTasksData.js): listMine's
 *   MineList with `fileCounts`, `today`, `viewerId` and `state` (the address as read)
 */
export default function MyTasksView({ mine }) {
  return (
    <TaskUndoProvider undoBody="Find it in the Completed tab.">
      <TaskWindowProvider mode="mine" deepLink viewerId={mine.viewerId} today={mine.today}>
        <MineBody mine={mine} />
      </TaskWindowProvider>
    </TaskUndoProvider>
  );
}
