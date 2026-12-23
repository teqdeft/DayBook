'use client';
// The lists while a toolbar press waits (CONTRACT 30, Motion and Look and accessibility): they stay
// as they are with aria-busy, fade to 0.6 after 200 ms of waiting (--dur-fade, --ease-out) and
// come back to 1 when the new page arrives. The live region says what the press shows ("21
// reports shown.") once the new page is drawn, after the viewer's own press only: never on load,
// a date change or the minute's refresh. Each press puts its words in a new node (keyed by the
// press), so words the same as the last press's ("2 blocked tasks shown." By person, then By
// project) are still said; a page the viewer didn't press for (a date change) empties it.
import { useEffect, useState } from 'react';
import { useReportsUrl } from './ReportsUrlProvider';
import styles from './page.module.css';

/** After this long, a press that still waits fades the lists. */
export const SLOW_MS = 200;

/** True once a press has waited SLOW_MS. */
function useSlow(pending) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [pending]);
  return pending && slow;
}

/**
 * The words for the viewer's last own press, set once its page has drawn, with the press's id
 * (the live node's key); emptied when the lists on screen were read for another address.
 */
function useLiveWords(liveText, { pending, press, serverHref }) {
  const [said, setSaid] = useState({ id: 0, words: '', href: null });
  if (press && !pending && press.id !== said.id && press.href === serverHref) {
    setSaid({ id: press.id, words: liveText, href: serverHref });
  } else if (said.words && !pending && said.href !== serverHref) {
    setSaid({ ...said, words: '', href: serverHref });
  }
  return said;
}

/**
 * @param {{ liveText: string, children: import('react').ReactNode }} props liveText:
 *   DailyReportsData.liveText of the page on screen
 */
export default function ReportsBusy({ liveText, children }) {
  const url = useReportsUrl();
  const slow = useSlow(url.pending);
  const said = useLiveWords(liveText, url);
  return (
    <>
      <div
        className={[styles.busy, slow ? styles.slow : null].filter(Boolean).join(' ')}
        aria-busy={url.pending ? 'true' : undefined}
      >
        {children}
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {said.words ? <span key={said.id}>{said.words}</span> : null}
      </p>
    </>
  );
}
