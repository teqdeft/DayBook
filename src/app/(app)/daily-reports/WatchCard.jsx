'use client';
// Tasks to watch across the team (CONTRACT 30, Daily reports page, 3), today only: blocked lines
// first, then the stuck in-progress ones, oldest first. The first 8 rows show; one text button
// ("Show 4 more" / "Show fewer", aria-expanded, focus stays on it) opens the rest in place. The
// new rows fade in (--dur-in, --ease-decelerate; the fade alone with reduce motion); "Show fewer"
// takes them away at once. Nothing animates on load or on the minute's refresh.
import { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Link from 'next/link';
import Avatar from '@/components/Avatar';
import Button from '@/components/Button';
import Card, { CardHeader } from '@/components/Card';
import EmptyState from '@/components/EmptyState';
import Tag from '@/components/Tag';
import { play } from '@/lib/motion/animate';
import { EASE, duration } from '@/lib/motion/tokens';
import ProjectName from './ProjectName';
import styles from './WatchCard.module.css';

/** How many rows show before "Show N more" (watchLines.js WATCH_SHOWN). */
const SHOWN = 8;

function WatchRow({ item, extra }) {
  const { person } = item;
  return (
    <li className={styles.row} data-more={extra ? '' : undefined}>
      <span className={styles.tag}>
        <Tag tone={item.tag.tone} size="lg">
          {item.tag.label}
        </Tag>
      </span>
      <span className={styles.main}>
        <Link href={item.href} className={styles.title}>
          {item.title}
        </Link>
        <span className={styles.meta}>{item.meta}</span>
      </span>
      <span className={styles.person}>
        <Avatar user={person} size={24} />
        {person.linked ? (
          <Link href={person.href} className={styles.name}>
            {person.name}
          </Link>
        ) : (
          <span className={styles.name}>{person.name}</span>
        )}
      </span>
      <span className={styles.project}>
        <ProjectName project={item.project} size="sm" />
      </span>
    </li>
  );
}

/**
 * @param {{ watch: { items: object[], subtitle: string, countText: string, emptyBody: string,
 *   capped: boolean } }} props DailyReportsData.watch (watchLines.js items)
 */
export default function WatchCard({ watch }) {
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  const listRef = useRef(null);
  const { items } = watch;
  const hidden = Math.max(items.length - SHOWN, 0);
  const rows = showAll ? items : items.slice(0, SHOWN);

  const toggle = () => {
    if (showAll) {
      setShowAll(false);
      return;
    }
    flushSync(() => setShowAll(true));
    const fresh = listRef.current?.querySelectorAll('[data-more]') ?? [];
    for (const row of fresh) {
      play(row, [{ opacity: 0 }, { opacity: 1 }], {
        duration: duration('in'),
        easing: EASE.decelerate,
        id: 'watch-more',
      });
    }
  };

  return (
    <Card as="section" padding="none" aria-label="Tasks to watch" className={styles.card}>
      <CardHeader
        title="Tasks to watch"
        subtitle={watch.subtitle}
        actions={watch.countText || null}
        className={styles.head}
      />
      {items.length ? (
        <ul id={listId} ref={listRef} className={styles.list}>
          {rows.map((item, index) => (
            <WatchRow key={item.id} item={item} extra={index >= SHOWN} />
          ))}
        </ul>
      ) : (
        <EmptyState compact title="Nothing to watch." body={watch.emptyBody} />
      )}
      {hidden > 0 ? (
        <div className={styles.more}>
          <Button
            variant="text"
            size="compact"
            className={styles.hit}
            aria-expanded={showAll}
            aria-controls={listId}
            onClick={toggle}
          >
            {showAll ? 'Show fewer' : `Show ${hidden} more`}
          </Button>
        </div>
      ) : null}
      {watch.capped && (showAll || hidden === 0) ? (
        <p className={styles.capped}>Showing the oldest 500.</p>
      ) : null}
    </Card>
  );
}
