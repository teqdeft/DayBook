'use client';
// Handled on Requests for HR and Admins (CONTRACT 33, Q33): the requests decided or cancelled in
// the last 30 days, newest decided first, as one card of rows ("Harsh Vardhan, leave for Fri,
// 1 Jan 2027" / "Declined by Neha, yesterday at 11:35" and the pill). 20 show, then Show more adds
// 20 here in the browser ("Showing 20 of 34"); the focus moves to the first row it added, as the
// button may go.
import { useEffect, useRef, useState } from 'react';
import Avatar from '@/components/Avatar';
import Button from '@/components/Button';
import Card, { CardHeader } from '@/components/Card';
import StatusCell from '@/components/StatusCell';
import { handledRowView, requestCount } from './requestCards';
import styles from './HandledList.module.css';
import page from './page.module.css';

/** Rows shown at first, and added by each Show more. */
export const PAGE_SIZE = 20;

const rowIdOf = (key) => `handled-${key}`;

/** Show more's limit, and moving the focus to the first row it added. */
function useMore(items) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const next = useRef(null);
  useEffect(() => {
    const key = next.current;
    if (!key) return;
    next.current = null;
    document.getElementById(rowIdOf(key))?.focus();
  }, [limit]);
  function more() {
    next.current = items[limit]?.key ?? null;
    setLimit(limit + PAGE_SIZE);
  }
  return { limit, more };
}

/**
 * @param {{ items: object[], total: number, tz: string, today: string, viewerId: number,
 *   emptyText: string }} props items = clientItem(RequestItem) of the view and type, in order;
 *   total = how many there are (the header); emptyText = emptyWords(...).title
 */
export default function HandledList({ items, total, tz, today, viewerId, emptyText }) {
  const { limit, more } = useMore(items);
  const shown = items.slice(0, limit);
  return (
    <div className={page.list}>
      <Card padding="none" className={styles.card}>
        <CardHeader
          title="Handled in the last 30 days"
          actions={total > 0 ? requestCount(total) : null}
          divider
          className={styles.header}
        />
        {shown.length > 0 ? (
          <ul className={styles.list}>
            {shown.map((item) => {
              const row = handledRowView(item, { tz, today, viewerId });
              return (
                <li key={item.key} id={rowIdOf(item.key)} tabIndex={-1} className={styles.row}>
                  <Avatar user={item.person} size={30} />
                  <span className={styles.text}>
                    {row.text}
                    <span className={styles.line}>{row.line}</span>
                  </span>
                  <StatusCell
                    status={row.pill.status}
                    label={row.pill.label}
                    size="pill"
                    className={styles.status}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.empty}>{emptyText}</p>
        )}
      </Card>
      {shown.length < items.length ? (
        <div className={page.more}>
          <Button variant="secondary" onClick={more}>
            Show more
          </Button>
          <span className={page.showing}>{`Showing ${shown.length} of ${items.length}`}</span>
        </div>
      ) : null}
    </div>
  );
}
