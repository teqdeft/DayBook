// A toggle pill (CONTRACT 30, Daily reports toolbar): a real button with aria-pressed and the
// FilterPills look (36 px, pill radius, --line-strong border; pressed: --ink fill, --surface text,
// 600). "My projects" and "Blocked only (3)". Used by the client ReportsToolbar.
import styles from './FilterToggle.module.css';

/**
 * @param {{ pressed: boolean, onToggle: () => void, children: import('react').ReactNode,
 *   className?: string }} props
 */
export default function FilterToggle({ pressed, onToggle, children, className }) {
  return (
    <button
      type="button"
      aria-pressed={pressed ? 'true' : 'false'}
      className={[styles.pill, className].filter(Boolean).join(' ')}
      onClick={onToggle}
    >
      {children}
    </button>
  );
}
