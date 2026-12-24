// One waiting request on Requests (artboard 08, CONTRACT 33 Q35): who, the tags (New, the kind,
// the day), what they want, a correction's detail, their reason, when it was sent and who else
// has seen it, and the kind's 1.15 action buttons (children). The words come from
// requestCards.requestCardView. The card is `<article id="request-<kind>-<id>"
// data-request-key="<kind>-<id>">` and its title takes the focus after a decision (focusAfter.js).
import Avatar from '@/components/Avatar';
import Card from '@/components/Card';
import Tag from '@/components/Tag';
import styles from './RequestCard.module.css';

/**
 * @param {{ view: ReturnType<typeof import('./requestCards').requestCardView>,
 *   person: { name: string, designation?: string, initials?: string, avatarUrl?: string | null },
 *   children: import('react').ReactNode }} props children = the kind's action buttons
 */
export default function RequestCard({ view, person, children }) {
  const tags = 1 + (view.isNew ? 1 : 0) + (view.dayTag ? 1 : 0);
  return (
    <Card
      as="article"
      className={styles.card}
      id={view.id}
      data-request-key={view.key}
      aria-labelledby={view.titleId}
    >
      <div className={tags > 1 ? `${styles.head} ${styles.headWrap}` : styles.head}>
        <Avatar user={person} size={34} />
        <div className={styles.person}>
          <p className={styles.name}>{person.name}</p>
          {person.designation ? <p className={styles.designation}>{person.designation}</p> : null}
        </div>
        <div className={styles.tags}>
          {view.isNew ? (
            <Tag tone="primary" size="sm" solid dot>
              New
            </Tag>
          ) : null}
          <Tag tone={view.tag.tone} size="md" padX={11} className={styles.tag}>
            {view.tag.label}
          </Tag>
          {view.dayTag ? (
            <Tag tone={view.dayTag.tone} size="md" padX={11} className={styles.tag}>
              {view.dayTag.label}
            </Tag>
          ) : null}
        </div>
      </div>
      <h2 id={view.titleId} className={styles.title} tabIndex={-1}>
        {view.title}
      </h2>
      {view.detail ? <p className={styles.detail}>{view.detail}</p> : null}
      {view.reason ? <p className={styles.reason}>{view.reason}</p> : null}
      <div className={styles.foot}>
        <p className={styles.sent}>{view.seenBy ? `${view.sent} · ${view.seenBy}` : view.sent}</p>
        {children}
      </div>
    </Card>
  );
}
