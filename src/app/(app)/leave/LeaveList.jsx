'use client';
// My leave's list (CONTRACT 33, Look "My leave", Rules Q10 to Q17): the Status pills with their
// counts, then one card titled "Your leave" (or the filter's word) with the rows, grouped Waiting,
// Coming up and Earlier in the current year's All view; 20 rows, then Show more adds 20. With no
// leave at all only the empty state shows, with no button. Cancel on a waiting row opens the 1.15
// cancel dialog; a deep link (`?request=`, `?entry=`) reveals, scrolls to, focuses and tints its
// row.
import { useState } from 'react';
import { CalendarCheck } from 'lucide-react';
import Button from '@/components/Button';
import Card, { CardHeader } from '@/components/Card';
import EmptyState from '@/components/EmptyState';
import FilterPills from '@/components/FilterPills';
import LeaveAskCancelDialog from '@/app/(app)/today/LeaveAskCancelDialog';
import LeaveRow from './LeaveRow';
import { leaveRowView } from './leaveRowView';
import {
  PAGE_SIZE,
  filterItems,
  groupRows,
  listKey,
  listWords,
  pageGroups,
  revealLimit,
  shownStatus,
  showingText,
} from './leaveListView';
import { LIST_TITLE_ID, useCancelFocus, useDeepLink, useMoreFocus } from './useLeaveFocus';
import styles from './page.module.css';

/** The list card's title: focusable from code (after a cancel), never a tab stop. */
function ListTitle({ className, children }) {
  return (
    <h2 id={LIST_TITLE_ID} tabIndex={-1} className={`${className ?? ''} ${styles.listTitle}`}>
      {children}
    </h2>
  );
}

/** One group: its heading (h3, rows h4 under it), or the rows alone (h3). */
function Group({ group, viewOf, tinted, onCancel }) {
  const rows = group.rows.map((row) => (
    <LeaveRow
      key={row.key}
      view={viewOf(row)}
      headingLevel={group.heading ? 4 : 3}
      highlight={row.key === tinted}
      onCancel={onCancel}
    />
  ));
  if (!group.heading) return rows;
  const id = `leave-group-${group.group}`;
  return (
    <section className={styles.group} aria-labelledby={id}>
      <h3 id={id} className={styles.groupHeading}>
        {group.heading}
      </h3>
      {rows}
    </section>
  );
}

/** Words, the empty state of the whole year (no pills, no card header, no button). */
function YearEmpty({ words }) {
  return (
    <Card padding="none">
      <EmptyState
        icon={<CalendarCheck size={20} strokeWidth={1.8} />}
        title={words.emptyTitle}
        body={words.emptyText}
      />
    </Card>
  );
}

/** The card: its title, the groups, or one filter's empty sentence. */
function ListCard({ words, paged, viewOf, tinted, onCancel }) {
  return (
    <Card as="section" padding="none" className={styles.list} aria-labelledby={LIST_TITLE_ID}>
      <CardHeader title={words.title} titleAs={ListTitle} divider className={styles.listHead} />
      {paged.total === 0 ? <p className={styles.listEmpty}>{words.emptyText}</p> : null}
      {paged.groups.map((group) => (
        <Group
          key={group.group ?? 'rows'}
          group={group}
          viewOf={viewOf}
          tinted={tinted}
          onCancel={onCancel}
        />
      ))}
    </Card>
  );
}

/** Q12: Show more, beside "Showing 20 of 34". */
function ShowMore({ paged, onMore }) {
  if (paged.shown >= paged.total) return null;
  return (
    <div className={styles.more}>
      <Button variant="secondary" onClick={onMore}>
        Show more
      </Button>
      <span className={styles.showing}>{showingText(paged.shown, paged.total)}</span>
    </div>
  );
}

/** A row's words, with its request's Seen (Q25 to Q27). */
function viewsOf(props) {
  const ctx = {
    tz: props.tz,
    today: props.today,
    approver: props.approver,
    seenSince: props.seenSince,
    seenReady: Boolean(props.seen?.ready),
  };
  return (row) => leaveRowView(row, { ...ctx, seen: props.seen?.byId?.[row.requestId] ?? null });
}

/**
 * The list under the pills: the card, Show more and the Cancel dialog. Keyed by the year, the
 * filter and the deep link (listKey), so a new view starts at 20 rows with its own deep link and
 * Cancel, while the pills above stay and keep the keyboard focus on the one pressed.
 */
function ListBody(props) {
  const { rows, isCurrent, status, target, words } = props;
  const groups = groupRows(rows, { status, isCurrent });
  const keys = groups.flatMap((group) => group.rows.map((row) => row.key));
  const [limit, setLimit] = useState(() => revealLimit(groups, target));
  const tinted = useDeepLink(target);
  const cancel = useCancelFocus(rows);
  const markMore = useMoreFocus(keys, limit);
  const paged = pageGroups(groups, limit);
  const more = () => {
    markMore();
    setLimit(limit + PAGE_SIZE);
  };
  return (
    <>
      <ListCard
        words={words}
        paged={paged}
        viewOf={viewsOf(props)}
        tinted={tinted}
        onCancel={cancel.open}
      />
      <ShowMore paged={paged} onMore={more} />
      <LeaveAskCancelDialog
        line={cancel.line}
        approver={props.approver}
        onClose={cancel.close}
        onDone={cancel.done}
      />
    </>
  );
}

/**
 * The Status pills, then the list (ListBody). The pills sit outside the keyed part: a pressed pill
 * survives its navigation, so the focus stays on it, as on Requests.
 * @param {{ rows: object[], counts: object, status: string, year: number, isCurrent: boolean,
 *   target: string | null, tz: string, today: string, approver: string | null,
 *   seen: { ready: boolean, byId: object }, seenSince: string | null }} props getLeavePage's
 *   rows (the chosen filter's, ordered), counts, status, year and target; approver = the words'
 *   approver (wordsApprover); seen = requests.seenForPerson for the waiting rows; seenSince =
 *   requests.seenSinceOf()
 */
export default function LeaveList(props) {
  const { rows, counts, year, isCurrent, target } = props;
  const status = shownStatus(props.status, isCurrent);
  const words = listWords({ status, year, isCurrent });
  if (status === 'all' && (counts?.all ?? 0) === 0 && rows.length === 0) {
    return <YearEmpty words={words} />;
  }
  return (
    <>
      <FilterPills
        label="Status"
        items={filterItems(counts, { status, year, isCurrent })}
        value={status}
      />
      <ListBody key={listKey({ year, status, target })} {...props} status={status} words={words} />
    </>
  );
}
