// Today's Priority tasks order (CONTRACT 30, DECIDED 3b): overdue rows first, then the rows due
// today, then the rest, each band keeping the order listOpenForUser gives (P1, P2, P3, then oldest
// first), so an overdue P3 isn't hidden below the six rows shown. A Reported done row (work status
// done: the person already said it's done) and a row without a due date are never lifted. Pure
// and safe in the browser; priorityRows.js sorts on the server, over rows already read.

/**
 * The row's band: 0 overdue, 1 due today, 2 the rest; a Reported done row (work status done) is
 * never lifted.
 * @param {{ dueDate?: string | null, workStatus?: { status?: string } | null }} row
 * @param {string | null} today the company's date, 'YYYY-MM-DD'
 * @returns {0 | 1 | 2}
 */
export function bandOf(row, today) {
  if (!today || !row?.dueDate || row.workStatus?.status === 'done') return 2;
  if (row.dueDate < today) return 0;
  return row.dueDate === today ? 1 : 2;
}

/**
 * Today's order: overdue, then due today, then the rest, each in the given order. A new array;
 * the input isn't changed.
 * @template T
 * @param {T[]} rows
 * @param {string | null} today the company's date
 * @returns {T[]}
 */
export function todayOrder(rows, today) {
  return rows
    .map((row, index) => ({ row, index, band: bandOf(row, today) }))
    .sort((a, b) => a.band - b.band || a.index - b.index)
    .map(({ row }) => row);
}
