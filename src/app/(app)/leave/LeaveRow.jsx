'use client';
// One row of My leave (CONTRACT 33, Look "My leave" and Accessibility): an article named by its
// title and its status pill ("Thu, 24 Dec, 2:00 PM to 4:00 PM, Waiting"), the kind line, the
// person's own reason, the steps (an ordered list: Sent, Seen, then the decision with its lines
// and the reply), and on the right the pill with Cancel under it while the request waits. The
// title takes focus from a deep link or after a cancel (tabIndex -1, never a tab stop). Below
// 640 px the pill and Cancel sit on one row above the title.
import Button from '@/components/Button';
import StatusCell from '@/components/StatusCell';
import styles from './LeaveRow.module.css';

/** The decision step: its words, then the Asked, Also, Part of or Removed lines and the reply. */
function Decision({ view }) {
  const { decision, lines, reply } = view;
  return (
    <li className={`${styles.step} ${styles.decision} ${styles[decision.tone] ?? ''}`}>
      {decision.text}
      {lines.map((line) => (
        <span key={line} className={styles.line}>
          {line}
        </span>
      ))}
      {reply ? <span className={styles.reply}>{reply}</span> : null}
    </li>
  );
}

/**
 * @param {{ view: ReturnType<import('./leaveRowView').leaveRowView>, headingLevel?: 3 | 4,
 *   highlight?: boolean, onCancel: (line: { id: number, days: string }, key: string) => void }}
 *   props headingLevel: 4 under a group heading, else 3; highlight: the deep-linked row's tint
 */
export default function LeaveRow({ view, headingLevel = 3, highlight = false, onCancel }) {
  const Title = headingLevel === 4 ? 'h4' : 'h3';
  return (
    <article
      id={view.id}
      className={highlight ? `${styles.row} ${styles.target}` : styles.row}
      aria-labelledby={`${view.titleId} ${view.pill.id}`}
      data-leave-key={view.key}
    >
      <div className={styles.main}>
        <Title id={view.titleId} className={styles.title} tabIndex={-1}>
          {view.title}
        </Title>
        <p className={styles.kind}>{view.kind}</p>
        {view.reason ? <p className={styles.reason}>{view.reason}</p> : null}
        <ol className={styles.steps} aria-label="Steps">
          {view.steps.map((step) => (
            <li key={step.key} className={styles.step}>
              {step.text}
            </li>
          ))}
          <Decision view={view} />
        </ol>
      </div>
      <div className={styles.side}>
        <StatusCell
          size="pill"
          status={view.pill.status}
          label={view.pill.label}
          id={view.pill.id}
        />
        {view.cancelLine ? (
          <Button
            variant="secondary"
            size="small"
            className={styles.cancel}
            aria-label={view.cancelLabel}
            onClick={() => onCancel(view.cancelLine, view.key)}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </article>
  );
}
