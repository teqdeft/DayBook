'use client';
// The Update ready tab (CONTRACT 31, U8, Look, Accessibility): hangs from the top edge, centred on
// the main column, after Later (in every old tab of this browser), Go back, Keep working or a
// failed try. Pressing it opens the pop-up again. While it shows, <html data-update-tab> is set, so
// AppShell gives the page 40 px more at the top below 1024 px. First in the tab order after the
// skip link (AppShell's `notice` slot).
import { useEffect } from 'react';
import { CircleArrowUp } from 'lucide-react';
import { UPDATE_WORDS } from './updateWords';
import styles from './UpdateTab.module.css';

export const TAB_ATTRIBUTE = 'data-update-tab';

/** The tab's hidden words: which update, and the pause on a page that refreshes itself. */
export function tabHiddenText({ kind, version, refreshes }) {
  const what =
    kind === 'version' && version ? UPDATE_WORDS.tabVersion(version) : UPDATE_WORDS.tabFix;
  return refreshes ? `${what}${UPDATE_WORDS.tabPaused}` : what;
}

/**
 * @param {{ update: { kind: 'version' | 'fix' | null, version: string | null,
 *   refreshes?: boolean }, onOpen: () => void, ref?: object }} props
 */
export default function UpdateTab({ update, onOpen, ref }) {
  const hidden = tabHiddenText(update);
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute(TAB_ATTRIBUTE, '');
    return () => html.removeAttribute(TAB_ATTRIBUTE);
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      className={styles.tab}
      onClick={onOpen}
      // The name in one piece: Chrome puts a space before a visually hidden (absolute) span.
      aria-label={`${UPDATE_WORDS.tab}${hidden}`}
      data-update-tab-button=""
    >
      <CircleArrowUp size={15} strokeWidth={2} aria-hidden="true" className={styles.icon} />
      <span>{UPDATE_WORDS.tab}</span>
      <span className="visually-hidden">{hidden}</span>
    </button>
  );
}
