// Company request (CONTRACT 30, Daybook 1.15): leave requests. A person who checks in asks for
// leave from Today (or taps Sick today); HR or the Admins approve or decline it on Attendance. One
// row is one request as the person asked for it; what HR approved lives in the linked leave entry.
// ONE SQL statement (raw DDL, as 018 to 021), so on MySQL 8.4 and MariaDB 10.4 it either happens or
// it doesn't; a run the host stopped part way ("Aborted") runs again and skips the table when it is
// already there, also when the stopped run left the CREATE finishing on the server (1050, then
// checked again).
// - user_id CASCADE, as leave_entries; decided_by RESTRICT: users are never deleted.
// - leave_entry_id SET NULL: HR removing the approved leave later keeps the request approved, with
//   no entry (Today's approved line then goes away).
// - (user_id, status, from_date) serves the overlap read with its gap lock, the person's own list
//   and the user_id foreign key; (status, from_date) the HR card, the badge, the check-in reminder
//   skip and the morning jobs. InnoDB adds the decided_by and leave_entry_id keys itself (as 019).
// No generated columns, no CHECK, no JSON. decided_at is UTC, written by the app (nowDate()).
// Roll 022 back before 018: 018's down can't drop leave_entries while leave_requests points at it
// (MySQL 8.4 errno 3730, after it has already dropped 018's columns and two tables). The service
// tests and .github/workflows/migration-check.yml do so. 1.14 never reads this table, and 1.15
// reads it only through attendance/migration022.js, so the code can ship before this runs.

export const config = { transaction: false };

const ALREADY_THERE = new Set([1050]); // table already exists
const TABLE = 'leave_requests';

const CREATE_REQUESTS = [
  `CREATE TABLE \`${TABLE}\` (`,
  '  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,',
  '  `user_id` BIGINT UNSIGNED NOT NULL,',
  '  `from_date` DATE NOT NULL,',
  '  `to_date` DATE NOT NULL,',
  "  `part` ENUM('full','first_half','second_half') NOT NULL DEFAULT 'full',",
  "  `leave_type` ENUM('casual','sick','other') NOT NULL,",
  '  `reason` VARCHAR(500) NULL,',
  "  `status` ENUM('waiting','approved','declined','cancelled') NOT NULL DEFAULT 'waiting',",
  '  `decided_by` BIGINT UNSIGNED NULL,',
  '  `decided_at` DATETIME NULL,',
  '  `reply` VARCHAR(300) NULL,',
  '  `leave_entry_id` BIGINT UNSIGNED NULL,',
  '  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,',
  '  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,',
  '  PRIMARY KEY (`id`),',
  '  KEY `leave_requests_user_id_status_from_date_index` (`user_id`, `status`, `from_date`),',
  '  KEY `leave_requests_status_from_date_index` (`status`, `from_date`),',
  '  CONSTRAINT `leave_requests_user_id_foreign` FOREIGN KEY (`user_id`) ' +
    'REFERENCES `users` (`id`) ON DELETE CASCADE,',
  '  CONSTRAINT `leave_requests_decided_by_foreign` FOREIGN KEY (`decided_by`) ' +
    'REFERENCES `users` (`id`),',
  '  CONSTRAINT `leave_requests_leave_entry_id_foreign` FOREIGN KEY (`leave_entry_id`) ' +
    'REFERENCES `leave_entries` (`id`) ON DELETE SET NULL',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

/**
 * Runs one schema statement unless `isThere()` says it already ran (020's, copied). The host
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

/** On one pinned connection (020's, copied: the transaction only pins it; DDL commits itself). */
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
    runUnlessThere(ddl, () => ddl.schema.hasTable(TABLE), CREATE_REQUESTS),
  );
}

// The requests are lost; every leave entry HR approved stays. Nothing else points at the table.
// Safe to run again (IF EXISTS).
export async function down(knex) {
  await onPinnedConnection(knex, (ddl) => ddl.raw(`DROP TABLE IF EXISTS \`${TABLE}\``));
}
