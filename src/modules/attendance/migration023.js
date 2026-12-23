// Deploy before migrate (CONTRACT 32, Between versions): until the migrate line has run migration
// 023, the leave tables have no from_time and to_time (errno 1054 naming one of them). A read that
// names them runs again without them (no hours rows can exist then), with one warning in the log
// per process; a full day or half saves without them; only a save with hours answers one plain
// sentence (UPDATE_NEEDED, 503). Nothing caches "missing", so leave by hours works once migrated,
// without a restart (the migration022.js pattern).
//
// 018's guard (migration018.js) takes every 1054 as its own migration missing, so the 023 guard
// always sits inside it, right around the statement: guard018Read('calendar', () => read023(…)).
// It catches only a 1054 that names from_time or to_time; any other error passes through.
import { logger } from '@/lib/logger';
import { partOfRow } from './leaveHours';
import { updateNeededError } from './migration018';

const NO_SUCH_COLUMN = 1054;
const TIME_COLUMN = /\b(?:from_time|to_time)\b/;

let warned = false;

/** Logs "the 1.15 hours update is missing" once per process. */
function warnMissing() {
  if (warned) return;
  warned = true;
  logger.warn('The 1.15 database update for leave by hours is missing (run the migrate line)');
}

/**
 * True for errno 1054 naming from_time or to_time: 023 hasn't run. The server's own message
 * (`sqlMessage`) is read first, as isMissing022 does.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isMissing023(error) {
  if (error?.errno !== NO_SUCH_COLUMN) return false;
  const text = error.sqlMessage ?? error.message;
  return typeof text === 'string' && TIME_COLUMN.test(text);
}

/**
 * A read that names the time columns: run(true); before 023, a warning once per process and
 * run(false) (no hours rows can exist then). Call it inside guard018's read, so 018's 1054 rule
 * never sees 023's error first. Safe inside a transaction: MySQL and MariaDB roll back only the
 * failed statement.
 * @template T
 * @param {(withTimes: boolean) => Promise<T>} run
 * @returns {Promise<T>}
 */
export async function read023(run) {
  try {
    return await run(true);
  } catch (error) {
    if (!isMissing023(error)) throw error;
    warnMissing();
    return run(false);
  }
}

/**
 * A write (H9): run(true) writes both time columns, null unless hours. Before 023 (1054 on a time
 * column): an hours write throws UPDATE_NEEDED (503); any other write warns once and runs
 * run(false), without the columns. MySQL keeps the transaction after a failed statement.
 * @template T
 * @param {(withTimes: boolean) => Promise<T>} run
 * @param {{ hours: boolean }} options hours = the write stores times
 * @returns {Promise<T>}
 * @throws UPDATE_NEEDED (503) for an hours write before 023
 */
export async function write023(run, { hours }) {
  try {
    return await run(true);
  } catch (error) {
    if (!isMissing023(error)) throw error;
    warnMissing();
    if (hours) throw updateNeededError();
    return run(false);
  }
}

/**
 * ['<alias>.from_time as fromTime', '<alias>.to_time as toTime']; with a prefix,
 * `timeColumns('e', 'entry')` gives entryFromTime and entryToTime (`requestRows`). No alias: the
 * bare columns.
 * @param {string} [alias]
 * @param {string} [prefix]
 * @returns {string[]}
 */
export function timeColumns(alias = '', prefix = '') {
  const column = (name) => (alias ? `${alias}.${name}` : name);
  const as = (name) => (prefix ? `${prefix}${name[0].toUpperCase()}${name.slice(1)}` : name);
  return [`${column('from_time')} as ${as('fromTime')}`, `${column('to_time')} as ${as('toTime')}`];
}

/**
 * A stored row as every module above the repositories sees it (H10): 'hours' with 'HH:mm' times
 * when it is one, else its part with null times (`partOfRow`). Rows read without the columns
 * (before 023) get null times.
 * @template {{ part: string, fromDate: string, toDate: string }} R
 * @param {R} row
 * @returns {R & { part: string, fromTime: string | null, toTime: string | null }}
 */
export function withHoursPart(row) {
  return row && { ...row, ...partOfRow(row) };
}

/** The columns of a write without the two times (before 023). */
export function withoutTimes(record) {
  const rest = { ...record };
  delete rest.fromTime;
  delete rest.toTime;
  return rest;
}

/** Tests only: lets the next missing-023 read or write warn again. */
export function resetMigration023WarningForTests() {
  warned = false;
}
