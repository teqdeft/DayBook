// The Company overview's "Pending requests" card (CONTRACT 23, CONTRACT 33 Q42): what waits for
// the viewer, all five kinds, and Requests, where every one of them is decided. Pure: getOverview
// (overview.js) does the counting (requestCounts.js).
import { plural } from '@/lib/text';
import { kindsFor } from '@/modules/requests/kinds';
import { percent } from './shared';

/** The five kinds in their tie order, with the card's words. */
const WAITING = [
  ['leave', 'leave request', 'leave requests'],
  ['wfh', 'work from home request', 'work from home requests'],
  ['corrections', 'fix', 'fixes'],
  ['edits', 'edit', 'edits'],
  ['projects', 'new project', 'new projects'],
];
/** The sub text names at most this many kinds, then "and N more requests". */
const NAMED = 2;

/**
 * The card's sub text: at most two kinds, the biggest first (ties in WAITING's order), then the
 * rest as " and N more requests" (" and 1 more request"); zeros left out.
 * @param {{ leave?: number, wfh?: number, corrections?: number, edits?: number,
 *   projects?: number }} counts
 * @returns {string} '3 leave requests, 2 fixes and 3 more requests', '1 work from home request',
 *   '2 edits, 1 new project' or 'Nothing waiting'
 */
export function requestsSub(counts) {
  const waiting = WAITING.map(([key, one, many], order) => ({
    count: Number(counts[key] ?? 0),
    order,
    one,
    many,
  }))
    .filter((kind) => kind.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order);
  if (waiting.length === 0) return 'Nothing waiting';
  const named = waiting
    .slice(0, NAMED)
    .map(({ count, one, many }) => `${count} ${plural(count, one, many)}`)
    .join(', ');
  const rest = waiting.slice(NAMED).reduce((sum, kind) => sum + kind.count, 0);
  return rest > 0 ? `${named} and ${rest} more ${plural(rest, 'request')}` : named;
}

/**
 * Where the card goes: '/requests' whenever the viewer decides any kind of request (kindsFor),
 * also when nothing waits; undefined otherwise, so the card is not a link.
 * @param {object} counts unused (kept for the 1.15 signature)
 * @param {object} viewer the signed-in person
 * @returns {'/requests' | undefined}
 */
export function requestsHref(counts, viewer) {
  return kindsFor(viewer).length > 0 ? '/requests' : undefined;
}

/**
 * "Pending requests": the five kinds waiting for this viewer. The bar is the share still waiting
 * of those plus the ones handled this month, counted in the same scope.
 * @param {{ leave?: number, wfh?: number, corrections?: number, edits?: number,
 *   projects?: number, leaveHandled?: number, wfhHandled?: number, correctionsHandled?: number,
 *   editsHandled?: number, projectsHandled?: number }} counts
 * @param {object} viewer the signed-in person
 * @returns {{ key: 'requests', label: string, value: string, sub: string, percent: number,
 *   color: 'violet', href?: string }} `href` only when the card is a link
 */
export function requestsKpi(counts, viewer) {
  const sum = (suffix) =>
    WAITING.reduce((total, [key]) => total + Number(counts[`${key}${suffix}`] ?? 0), 0);
  const pending = sum('');
  const handled = sum('Handled');
  const href = requestsHref(counts, viewer);
  return {
    key: 'requests',
    label: 'Pending requests',
    value: String(pending),
    sub: requestsSub(counts),
    percent: percent(pending, pending + handled),
    color: 'violet',
    ...(href ? { href } : {}),
  };
}
