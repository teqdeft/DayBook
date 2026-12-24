// Company request (CONTRACT 33, Daybook 1.16): who has seen a request. A handler who has a waiting
// request on the Requests page for 2 seconds, or presses Approve or Decline on it, gets one row
// here; the first time stays. One table for the five kinds: `request_type` is one of
// REQUEST_KINDS (leave, wfh, correction, edit, project), checked by the app (no ENUM, so a later
// kind needs no migration), and `request_id` has no foreign key (it points at five tables, the
// audit_logs entity pattern of 005).
// ONE SQL statement (raw DDL, as 022), so on MySQL 8.4 and MariaDB 10.4 it either happens or it
// doesn't; a run the host stopped part way ("Aborted") runs again and skips the table when it is
// already there, also when the stopped run left the CREATE finishing on the server (1050, then
// checked again).
// - viewer_id CASCADE: a deleted person takes their rows (Daybook never deletes users). InnoDB
//   adds the viewer_id key for the foreign key itself.
// - The unique key (request_type, request_id, viewer_id) keeps one row per person and request and
//   serves every read (`request_type = ? AND request_id IN (…)`).
// No generated columns, no CHECK, no JSON. seen_at is UTC, written by the app (nowDate()). Rows
// stay after a decision. Nothing points at this table, so 024 rolls down on its own. 1.15 never
// names the table, and 1.16 reads it only through requests/migration024.js, so the code can ship
// before this runs (Seen is off until then).

export const config = { transaction: false };

const ALREADY_THERE = new Set([1050]); // table already exists
const TABLE = 'request_views';

const CREATE_VIEWS = [
  `CREATE TABLE \`${TABLE}\` (`,
  '  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,',
  '  `request_type` VARCHAR(20) NOT NULL,',
  '  `request_id` BIGINT UNSIGNED NOT NULL,',
  '  `viewer_id` BIGINT UNSIGNED NOT NULL,',
  '  `seen_at` DATETIME NOT NULL,',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `request_views_request_type_request_id_viewer_id_unique` ' +
    '(`request_type`, `request_id`, `viewer_id`),',
  '  CONSTRAINT `request_views_viewer_id_foreign` FOREIGN KEY (`viewer_id`) ' +
    'REFERENCES `users` (`id`) ON DELETE CASCADE',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

/**
 * Runs one schema statement unless `isThere()` says it already ran (022's, copied). The host
 * stopping a migrate ("Aborted") doesn't stop its CREATE on the server, which finishes it on its
 * own; a rerun that checked before it committed sends the same statement, which waits for it and
 * then fails with 1050. Checked again, that is "already there", and the run goes on.
 */
async function runUnlessThere(ddl, isThere, sql) {
  if (await isThere()) return;
  try {
    await ddl.raw(sql);
  } catch (error) {
    if (!ALREADY_THERE.has(error?.errno) || !(await isThere())) throw error;
  }
}

/** On one pinned connection (022's, copied: the transaction only pins it; DDL commits itself). */
async function onPinnedConnection(knex, run) {
  await knex.transaction(async (ddl) => {
    // A blocked CREATE fails with 1205 after 30 s instead of queueing every request behind it.
    await ddl.raw('SET SESSION lock_wait_timeout = 30');
    try {
      await run(ddl);
    } finally {
      await ddl.raw('SET SESSION lock_wait_timeout = DEFAULT');
    }
  });
}

export async function up(knex) {
  await onPinnedConnection(knex, (ddl) =>
    runUnlessThere(ddl, () => ddl.schema.hasTable(TABLE), CREATE_VIEWS),
  );
}

// Who saw which request is lost (Seen is off again); every request stays. Nothing else points at
// the table. Safe to run again (IF EXISTS).
export async function down(knex) {
  await onPinnedConnection(knex, (ddl) => ddl.raw(`DROP TABLE IF EXISTS \`${TABLE}\``));
}
