// Deploy before migrate (CONTRACT 29): until the migrate line has run migration 021, the three
// work status columns of project_tasks are missing (errno 1054 naming `work_status`,
// `work_status_at` or `work_status_by`). Every read answers "never set" (the chips come from daily
// reports alone, as 1.13) and every write answers one plain sentence (`UPDATE_NEEDED`, 503), with
// one warning in the log per process. Nothing caches "missing", so the work status works once
// migrated, without a restart (the projectFiles/migration019.js pattern).
//
// 015's guard (projectPlan/migrationGuard.js) and 019's take every 1054 as their own migration
// missing (map.md T1). So no 1.13 query gains a 021 column: the hand statuses are read in their own
// query through guard021Read, which sits inside those guards and catches only a 1054 that names
// `work_status`; any other 1054 (`phase`, `due_date`) passes through to them untouched.
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

const NO_SUCH_COLUMN = 1054;
const COLUMN = 'work_status'; // also the start of work_status_at and work_status_by

/** The sentence a 1.14 write answers before migration 021 (`UPDATE_NEEDED`, 503; the 1.12 one). */
export const UPDATE_NEEDED_MESSAGE = 'This needs the latest database update. Ask an Admin.';

let warned = false;

/** Logs "the 1.14 update is missing" once per process. */
function warnMissing() {
  if (warned) return;
  warned = true;
  logger.warn('The 1.14 database update is missing (run the migrate line); work status is off');
}

/**
 * True only when the error says a column of migration 021 doesn't exist yet: errno 1054 whose
 * server message names `work_status`. The server's own message (`sqlMessage`) is read first,
 * because knex may put the whole statement in `message`, which can name a 021 column while the
 * missing one is another (015's `phase` or `due_date`).
 * @param {unknown} error
 * @returns {boolean}
 */
export function isMissing021(error) {
  if (error?.errno !== NO_SUCH_COLUMN) return false;
  const text = error.sqlMessage ?? error.message;
  return typeof text === 'string' && text.includes(COLUMN);
}

/** The error a 1.14 write throws before migration 021. */
export function updateNeededError() {
  return new AppError('UPDATE_NEEDED', { status: 503, message: UPDATE_NEEDED_MESSAGE });
}

/**
 * Runs a read of the 021 columns; before migration 021 it answers `fallback()` instead (one
 * warning per process). Every other error throws, so a 015 or 019 guard around it still sees its
 * own. Safe inside a transaction: MySQL and MariaDB roll back only the failed statement, so the
 * caller's transaction goes on.
 * @template T
 * @param {() => Promise<T>} read
 * @param {() => T} fallback
 * @returns {Promise<T>}
 */
export async function guard021Read(read, fallback) {
  try {
    return await read();
  } catch (error) {
    if (!isMissing021(error)) throw error;
    warnMissing();
    return fallback();
  }
}

/**
 * Runs a write of the 021 columns; before migration 021 it throws `UPDATE_NEEDED` (503, "This
 * needs the latest database update. Ask an Admin.") instead of a database error. Other errors
 * pass through.
 * @template T
 * @param {() => Promise<T>} write
 * @returns {Promise<T>}
 * @throws UPDATE_NEEDED (503)
 */
export async function guard021Write(write) {
  try {
    return await write();
  } catch (error) {
    if (!isMissing021(error)) throw error;
    warnMissing();
    throw updateNeededError();
  }
}

/** Tests only: lets the next missing-021 read or write warn again. */
export function resetMigration021WarningForTests() {
  warned = false;
}
