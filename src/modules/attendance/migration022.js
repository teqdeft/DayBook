// Deploy before migrate (CONTRACT 30): until the migrate line has run migration 022, the
// leave_requests table is missing (errno 1146 naming `leave_requests`). Every read answers "no
// requests" and every write answers one plain sentence (`UPDATE_NEEDED`, 503), with one warning in
// the log per process. Nothing caches "missing", so leave requests work once migrated, without a
// restart (the projectTasks/migration021.js pattern).
//
// 018's guard (migration018.js) takes every 1146 as its own migration missing. So no 022 read sits
// inside a 018 guard, and where a write touches both, this guard sits inside:
// guard018Write('calendar', () => guard022Write(() => repo.transaction(…))). It catches only a 1146
// that names `leave_requests`; a missing leave_entries (1146) or any 1054 passes through untouched.
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

const NO_SUCH_TABLE = 1146;
const TABLE = 'leave_requests';

/** The sentence a 1.15 leave request write answers before migration 022 (`UPDATE_NEEDED`, 503). */
export const UPDATE_NEEDED_MESSAGE = 'This needs the latest database update. Ask an Admin.';

let warned = false;

/** Logs "the 1.15 update is missing" once per process. */
function warnMissing() {
  if (warned) return;
  warned = true;
  logger.warn('The 1.15 database update is missing (run the migrate line); leave requests are off');
}

/**
 * True only when the error says the table of migration 022 doesn't exist yet: errno 1146 whose
 * server message names `leave_requests`. The server's own message (`sqlMessage`) is read first,
 * because knex may put the whole statement in `message`, which can name leave_requests while the
 * missing table is another (018's leave_entries in a join).
 * @param {unknown} error
 * @returns {boolean}
 */
export function isMissing022(error) {
  if (error?.errno !== NO_SUCH_TABLE) return false;
  const text = error.sqlMessage ?? error.message;
  return typeof text === 'string' && text.includes(TABLE);
}

/** The error a 1.15 leave request write (or a read route whose module answered null) throws. */
export function updateNeededError() {
  return new AppError('UPDATE_NEEDED', { status: 503, message: UPDATE_NEEDED_MESSAGE });
}

/**
 * Runs a read of leave_requests; before migration 022 it answers the fallback instead (one warning
 * per process). Every other error throws, so a 018 guard around a caller still sees its own. Safe
 * inside a transaction: MySQL and MariaDB roll back only the failed statement, so the caller's
 * transaction goes on (Mark leave's covered-request step).
 * @template T
 * @param {() => Promise<T>} read
 * @param {(() => T) | T} fallback a function (called) or the value itself (`[]`, `0`, `null`)
 * @returns {Promise<T>}
 */
export async function guard022Read(read, fallback) {
  try {
    return await read();
  } catch (error) {
    if (!isMissing022(error)) throw error;
    warnMissing();
    return typeof fallback === 'function' ? fallback() : fallback;
  }
}

/**
 * Runs a write of leave_requests; before migration 022 it throws `UPDATE_NEEDED` (503, "This needs
 * the latest database update. Ask an Admin.") instead of a database error. Other errors pass
 * through.
 * @template T
 * @param {() => Promise<T>} write
 * @returns {Promise<T>}
 * @throws UPDATE_NEEDED (503)
 */
export async function guard022Write(write) {
  try {
    return await write();
  } catch (error) {
    if (!isMissing022(error)) throw error;
    warnMissing();
    throw updateNeededError();
  }
}

/** Tests only: lets the next missing-022 read or write warn again. */
export function resetMigration022WarningForTests() {
  warned = false;
}
