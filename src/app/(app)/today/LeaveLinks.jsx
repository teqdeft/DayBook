'use client';
// Today's help box (CONTRACT 30, L13 and Screens, the help lines): "Taking leave? Ask HR" (or Ask
// an Admin, Ask another Admin: who really decides), then one line per leave request: waiting with
// Cancel, approved, declined with the decider's reply. After a send or a cancel the page refreshes;
// a dropped focus comes back to the Ask button (the WfhLinks pattern). A line that wasn't there
// before the person's own send fades in (play(), never on load or the minute's refresh).
import { useLayoutEffect, useRef, useState } from 'react';
import Button from '@/components/Button';
import { play } from '@/lib/motion/animate';
import { EASE, duration } from '@/lib/motion/tokens';
import LeaveAskCancelDialog from './LeaveAskCancelDialog';
import LeaveAskDialog from './LeaveAskDialog';
import { askWords } from './leaveAskOptions';
import { useRefreshFocus } from './useRefreshFocus';
import styles from './LeaveLinks.module.css';
import page from './page.module.css';

/** Each line of the help box: the page's help text, laid out for its button. */
const LINE = `${page.helpText} ${styles.line}`;

const ENTER = [
  { opacity: 0, transform: 'translateY(4px)' },
  { opacity: 1, transform: 'translateY(0)' },
];

/**
 * The entry fade: after the person's own send (armed), each line whose id wasn't drawn before
 * fades in. Runs before paint, so a new line never flashes at full strength first.
 */
function useLineEntrance(lines) {
  const nodes = useRef(new Map());
  const known = useRef(null);
  const armed = useRef(false);
  useLayoutEffect(() => {
    const ids = lines.map((line) => line.id);
    if (known.current && armed.current) {
      armed.current = false;
      for (const id of ids) {
        if (known.current.has(id)) continue;
        play(nodes.current.get(id), ENTER, {
          duration: duration('in'),
          easing: EASE.decelerate,
          id: 'leave-line',
        });
      }
    }
    known.current = new Set(ids);
  }, [lines]);
  const bind = (id) => (node) => {
    if (node) nodes.current.set(id, node);
    else nodes.current.delete(id);
  };
  const arm = () => {
    armed.current = true;
  };
  return { bind, arm };
}

/** "Taking leave?" and the Ask button, named for who really decides. */
function AskLink({ words, buttonRef, onAsk }) {
  return (
    <p className={LINE}>
      Taking leave?{' '}
      <Button
        ref={buttonRef}
        id="leave-ask-button"
        variant="text"
        size="small"
        className={styles.hit}
        aria-label={words.askLabel}
        onClick={onAsk}
      >
        {words.ask}
      </Button>{' '}
      or{' '}
      <Button variant="text" size="small" href="/leave" className={styles.hit}>
        see all your leave
      </Button>
    </p>
  );
}

/** One request line: its words, and Cancel while it waits. */
function AskLine({ line, lineRef, onCancel }) {
  return (
    <p ref={lineRef} className={LINE}>
      <span className={styles.text}>{line.text}</span>
      {line.cancelLabel ? (
        <Button
          variant="text"
          size="small"
          className={styles.hit}
          aria-label={line.cancelLabel}
          onClick={() => onCancel(line)}
        >
          Cancel
        </Button>
      ) : null}
    </p>
  );
}

/**
 * @param {import('./todayLeave').LeaveAsk} props the whole `loadLeaveAsk` answer, spread by
 *   page.js: `{ today, approver, nextDay, lines, sickToday, askedToday, split }`
 */
export default function LeaveLinks({ today, approver, nextDay, lines = [], split }) {
  const words = askWords(approver);
  const [asking, setAsking] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const askRef = useRef(null);
  // A dropped focus (a cancelled line went away) comes back to the Ask button.
  const refresh = useRefreshFocus(askRef, lines);
  const { bind, arm } = useLineEntrance(lines);

  function sent() {
    setAsking(false);
    arm();
    refresh();
  }

  return (
    <>
      <AskLink words={words} buttonRef={askRef} onAsk={() => setAsking(true)} />
      {lines.map((line) => (
        <AskLine key={line.id} line={line} lineRef={bind(line.id)} onCancel={setCancelling} />
      ))}
      <LeaveAskDialog
        open={asking}
        onClose={() => setAsking(false)}
        onSent={sent}
        today={today}
        nextDay={nextDay}
        approver={approver}
        split={split}
      />
      <LeaveAskCancelDialog
        line={cancelling}
        approver={approver}
        onClose={() => setCancelling(null)}
        onDone={() => refresh()}
      />
    </>
  );
}
