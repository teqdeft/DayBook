// The order of the Requests lists (CONTRACT 33, Q32, Q33), pure: HR and Admins see the soonest
// day first (as 1.15's leave card did), ties oldest sent first; the PM keeps 1.15's newest sent
// first (RequestsView.jsx, edits before projects on a tie); Handled is newest decided first.
import { REQUEST_KINDS } from './kinds';

export { dayOf } from './items';

const time = (at) => (at ? new Date(at).getTime() : 0);
const kindRank = (kind) => REQUEST_KINDS.indexOf(kind);

/** Ties: the kinds' filter order, then the newer id first (1.15). */
const byKindThenId = (a, b) => kindRank(a.kind) - kindRank(b.kind) || b.id - a.id;

/**
 * Q32: HR and Admin order (soonest day, then oldest sent); the PM's 1.15 newest sent first.
 * @param {Array<{ kind: string, id: number, day: string, createdAt: Date }>} items RequestItems
 * @param {{ role: string, tz?: string }} viewer
 * @returns {object[]} a new array
 */
export function orderWaiting(items, { role }) {
  if (role === 'pm') {
    return [...items].sort((a, b) => time(b.createdAt) - time(a.createdAt) || byKindThenId(a, b));
  }
  return [...items].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      time(a.createdAt) - time(b.createdAt) ||
      kindRank(a.kind) - kindRank(b.kind) ||
      a.id - b.id,
  );
}

/**
 * Q33: handled requests, newest decided first (then the newer id).
 * @param {Array<{ kind: string, id: number, decidedAt: Date | null }>} items RequestItems
 * @returns {object[]} a new array
 */
export function orderHandled(items) {
  return [...items].sort((a, b) => time(b.decidedAt) - time(a.decidedAt) || byKindThenId(a, b));
}
