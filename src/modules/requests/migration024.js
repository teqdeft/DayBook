// Deploy before migrate (CONTRACT 33, Q27): until the migrate line has run migration 024, the
// request_views table is missing (errno 1146 naming `request_views`). Every Seen read answers "off"
// (its fallback, `ready: false` above it) and every Seen write stores nothing and answers false,
// never an error, with one warning in the log per process. Nothing caches "missing", so Seen works
// once migrated, without a restart (the attendance/migration022.js pattern).
//
// 018's guard (attendance/migration018.js) takes every 1146 and every 1054 as its own migration
// missing, so no 024 read or write ever sits inside a 018 guard. This guard catches only a 1146
// that names `request_views`; anything else passes through untouched.
import { logger } from '@/lib/logger';

const NO_SUCH_TABLE = 1146;
const TABLE = 'request_views';

let warned = false;

/** Logs "the 1.16 update is missing" once per process. */
function warnMissing() {
  if (warned) return;
  warned = true;
  logger.warn('The 1.16 database update is missing (run the migrate line); Seen is off');
}

/**
 * True only when the error says the table of migration 024 doesn't exist yet: errno 1146 whose
 * server message names `request_views`. The server's own message (`sqlMessage`) is read first,
 * because knex may put the whole statement in `message`.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isMissing024(error) {
  if (error?.errno !== NO_SUCH_TABLE) return false;
  const text = error.sqlMessage ?? error.message;
  return typeof text === 'string' && text.includes(TABLE);
}

/**
 * Runs a Seen read; before migration 024 it answers the fallback instead (one warning per
 * process). Every other error throws. Never inside a 018 guard.
 * @template T
 * @param {() => Promise<T>} read
 * @param {(() => T) | T} fallback a function (called) or the value itself
 * @returns {Promise<T>}
 */
export async function guard024Read(read, fallback) {
  try {
    return await read();
  } catch (error) {
    if (!isMissing024(error)) throw error;
    warnMissing();
    return typeof fallback === 'function' ? fallback() : fallback;
  }
}

/**
 * Runs a Seen write; before migration 024 it resolves false (nothing stored, no error), else
 * true. Other errors pass through.
 * @param {() => Promise<unknown>} write
 * @returns {Promise<boolean>}
 */
export async function guard024Write(write) {
  try {
    await write();
    return true;
  } catch (error) {
    if (!isMissing024(error)) throw error;
    warnMissing();
    return false;
  }
}

/** Tests only: lets the next missing-024 read or write warn again. */
export function resetMigration024WarningForTests() {
  warned = false;
}
