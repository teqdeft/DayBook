'use client';
// The task window's Status (CONTRACT 29, Task window: the Status control), the rail item right after
// Assigned to. A done task: the green "Completed" tag and "Sat, 5 Dec by Arvind Menon". An open
// task the viewer may set (the server's `canSetWorkStatus`, once migration 021 is in): a labelled
// group of four toggle buttons in a 2 × 2 grid, "Pending", "In progress", "Blocked", "Done", the
// current one pressed in its tone with a check, 600 weight and a strong border (never its fill
// alone); a press posts the work-status route (useWorkStatus), the pressed button busy (BusyButton's
// spinner) and the others aria-disabled until the answer; pressing the pressed one does nothing.
// Otherwise the chip alone (Pending as a neutral tag). Under it the muted lines of workStatusView:
// the source, the waiting line, the hint, the Anyone line. After a press that changes the source
// line it crossfades (Motion, `--dur-tag`): the old line, laid over the new one and hidden from
// screen readers, fades out as the new one fades in; a first source line only fades in, and one
// that reads as before doesn't move. Never on load.
import { Check, LoaderCircle } from 'lucide-react';
import Tag from '@/components/Tag';
import busyStyles from '@/app/(app)/projects/[id]/BusyButton.module.css';
import { useWorkStatus } from './useWorkStatus';
import WorkStatusChip from './WorkStatusChip';
import { STATUS_BUTTONS, sourceOf, statusPart } from './workStatusView';
import styles from './TaskWindowStatus.module.css';

/**
 * The source line crossfading after a press: the old one (if any) fades out over it as it fades
 * in; `end` once the fade has played.
 */
function SwapLine({ line, from, end }) {
  return (
    <p className={`${styles.line} ${styles.swap}`}>
      {from ? (
        <span className={styles.lineOut} aria-hidden="true" onAnimationEnd={end}>
          {from}
        </span>
      ) : null}
      <span className={styles.lineIn} onAnimationEnd={from ? undefined : end}>
        {line}
      </span>
    </p>
  );
}

/** The muted lines under the control; `swap`: the source line's crossfade after a press. */
function Lines({ lines, source, swap }) {
  return lines.map((line) =>
    swap && line === source ? (
      <SwapLine key={line} line={line} from={swap.from} end={swap.end} />
    ) : (
      <p key={line} className={styles.line}>
        {line}
      </p>
    ),
  );
}

/**
 * The crossfade of the source line after a press, while it plays: `{ from, end }` (from: the old
 * line, null when there was none), or null when the line reads as before or has changed since.
 */
function swapOf(swap, source, words) {
  if (!swap || !source || sourceOf(swap.to, words) !== source) return null;
  const from = sourceOf(swap.from, words);
  return from === source ? null : { from, end: swap.end };
}

/** One toggle button: pressed in its tone with the check, or busy with the spinner. */
function StatusButton({ status, word, pressed, busy, waiting, onPress }) {
  let mark = null;
  if (busy) {
    mark = (
      <LoaderCircle className={busyStyles.spinner} size={12} strokeWidth={1.8} aria-hidden="true" />
    );
  } else if (pressed) {
    mark = <Check size={14} strokeWidth={1.8} aria-hidden="true" />;
  }
  return (
    <button
      type="button"
      className={styles.button}
      data-status={status}
      aria-pressed={pressed}
      aria-busy={busy || undefined}
      aria-disabled={(waiting && !busy) || undefined}
      onClick={() => {
        if (!pressed && !waiting) onPress(status);
      }}
    >
      {mark}
      {word}
    </button>
  );
}

/** The four buttons, the pressed one the status being saved while a press waits for its answer. */
function Buttons({ current, busyStatus, onPress }) {
  return (
    <div className={styles.group} role="group" aria-labelledby="tw-status-label">
      {STATUS_BUTTONS.map(({ status, word }) => (
        <StatusButton
          key={status}
          status={status}
          word={word}
          pressed={(busyStatus ?? current) === status}
          busy={busyStatus === status}
          waiting={Boolean(busyStatus)}
          onPress={onPress}
        />
      ))}
    </div>
  );
}

/**
 * @param {{ task: object, mode: string, viewerId?: number | null, today?: string }} props task:
 *   TaskDetails (`workStatus`, `workStatusReady`, `canSetWorkStatus`, `done`); mode: the window's;
 *   today: the company's date (a day in another year shows its year)
 */
export default function TaskWindowStatus({ task, mode, viewerId = null, today }) {
  const [busyStatus, set, answered, swap] = useWorkStatus(task);
  const part = statusPart(task, { mode, viewerId, today, workStatus: answered });
  const words = { viewerId, today };
  let control;
  if (part.kind === 'completed') {
    control = (
      <Tag tone="green" size="md" className={styles.completed}>
        <Check size={14} strokeWidth={2.4} aria-hidden="true" />
        Completed
      </Tag>
    );
  } else if (part.kind === 'buttons') {
    control = <Buttons current={part.current} busyStatus={busyStatus} onPress={set} />;
  } else {
    control = (
      <WorkStatusChip
        task={{ status: 'open', workStatus: part.workStatus }}
        pending="tag"
        today={today}
      />
    );
  }
  const done = part.kind === 'completed';
  const lines = done ? [part.line].filter(Boolean) : part.lines;
  const source = done ? null : sourceOf(part.workStatus, words);
  return (
    <div className={styles.status}>
      <dt id="tw-status-label">Status</dt>
      <dd className={styles.value}>
        {control}
        <Lines lines={lines} source={source} swap={done ? null : swapOf(swap, source, words)} />
      </dd>
    </div>
  );
}
