// Company request (CONTRACT 29, Daybook 1.14): My tasks with status, Given by me and the work
// status set by hand. Three nullable columns on project_tasks hold the hand status (NULL = never
// set; the task's work status is the newer of it and the latest counted report line), plus two
// keys for Given by me and the Completed tab. ONE SQL statement (raw DDL, as 018 to 020), so on
// MySQL 8.4 and MariaDB 10.4 it either happens or it doesn't; a run the host stopped part way
// ("Aborted") runs again and skips it when work_status is there, also when the stopped run left
// the ALTER finishing on the server (1060, 1061 or 1826, then checked again).
// - work_status_by RESTRICT: users are never deleted; InnoDB adds its key itself (as 019, 020).
// - (created_by, status, done_at) serves Given by me (open, and Completed in a period);
//   (assignee_id, status, done_at) Mine's Completed part. (assignee_id, status) stays (008).
// - project_tasks_created_by_foreign goes: it is the key InnoDB generated for 008's created_by
//   foreign key (008 adds none of its own on created_by), and both servers drop a generated key
//   silently when a new key starts with the same column. The new key then serves that foreign
//   key. Nothing else is dropped.
// - Adding a foreign key rebuilds the table (a few thousand rows at most): well under a second.
// No backfill (every task starts "never set"), no generated column, no CHECK. The app writes the
// three columns together (work_status_at UTC, nowDate()). 1.13 never reads them, and 1.14 reads
// them only through projectTasks/migration021.js, so the code can ship before this runs.

export const config = { transaction: false };

// duplicate column name, duplicate key name, duplicate foreign key name (MySQL 8)
const ALREADY_THERE = new Set([1060, 1061, 1826]);
const TABLE = 'project_tasks';
const COLUMNS = ['work_status', 'work_status_at', 'work_status_by'];
const GIVEN_KEY = 'project_tasks_created_by_status_done_at_index';
const MINE_KEY = 'project_tasks_assignee_id_status_done_at_index';
const WORK_STATUS_BY_FK = 'project_tasks_work_status_by_foreign';
const CREATED_BY_KEY = 'project_tasks_created_by_foreign'; // the one InnoDB generated in 008

const ADD_WORK_STATUS = [
  `ALTER TABLE \`${TABLE}\``,
  "  ADD COLUMN `work_status` ENUM('pending','in_progress','blocked','done') NULL,",
  '  ADD COLUMN `work_status_at` DATETIME NULL,',
  '  ADD COLUMN `work_status_by` BIGINT UNSIGNED NULL,',
  `  ADD KEY \`${GIVEN_KEY}\` (\`created_by\`, \`status\`, \`done_at\`),`,
  `  ADD KEY \`${MINE_KEY}\` (\`assignee_id\`, \`status\`, \`done_at\`),`,
  `  ADD CONSTRAINT \`${WORK_STATUS_BY_FK}\` FOREIGN KEY (\`work_status_by\`) ` +
    'REFERENCES `users` (`id`)',
].join('\n');

/**
 * Runs one schema statement unless `isThere()` says it already ran (020's, copied). The host
 * stopping a migrate ("Aborted") doesn't stop its ALTER on the server, which finishes it on its
 * own; a rerun that checked before it committed sends the same statement, which waits for it and
 * then fails with 1060, 1061 or 1826. Checked again, that is "already there", and the run goes on.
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
    // A blocked ALTER fails with 1205 after 30 s instead of queueing every request behind it.
    await ddl.raw('SET SESSION lock_wait_timeout = 30');
    try {
      await run(ddl);
    } finally {
      await ddl.raw('SET SESSION lock_wait_timeout = DEFAULT');
    }
  });
}

const rowsOf = async (ddl, sql, bindings) => (await ddl.raw(sql, bindings))[0];

/** True when the foreign key is there. */
async function hasForeignKey(ddl, name) {
  const rows = await rowsOf(
    ddl,
    'SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() ' +
      "AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'",
    [TABLE, name],
  );
  return rows.length > 0;
}

/** The names of project_tasks' keys whose first column is `column`. */
async function keysStartingWith(ddl, column) {
  const rows = await rowsOf(
    ddl,
    'SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS ' +
      'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? AND SEQ_IN_INDEX = 1',
    [TABLE, column],
  );
  return rows.map((row) => row.name);
}

/** Which of the two 021 keys are there. */
async function keysThere(ddl) {
  const rows = await rowsOf(
    ddl,
    'SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS ' +
      'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME IN (?, ?)',
    [TABLE, GIVEN_KEY, MINE_KEY],
  );
  return rows.map((row) => row.name);
}

export async function up(knex) {
  await onPinnedConnection(knex, (ddl) =>
    runUnlessThere(ddl, () => ddl.schema.hasColumn(TABLE, 'work_status'), ADD_WORK_STATUS),
  );
}

/**
 * Three steps, each checked first, so a down stopped part way runs again: (1) the work_status_by
 * foreign key; (2) a key on created_by again when only 021's starts with it, or (3) fails with
 * errno 1553 ("needed in a foreign key constraint"); (3) one statement dropping the three columns
 * and whichever 021 keys are there. The hand statuses are lost; every task stays.
 */
export async function down(knex) {
  await onPinnedConnection(knex, async (ddl) => {
    if (await hasForeignKey(ddl, WORK_STATUS_BY_FK)) {
      await ddl.raw(`ALTER TABLE \`${TABLE}\` DROP FOREIGN KEY \`${WORK_STATUS_BY_FK}\``);
    }
    const createdBy = await keysStartingWith(ddl, 'created_by');
    if (!createdBy.some((name) => name !== GIVEN_KEY)) {
      await ddl.raw(`ALTER TABLE \`${TABLE}\` ADD KEY \`${CREATED_BY_KEY}\` (\`created_by\`)`);
    }
    const drops = [];
    for (const column of COLUMNS) {
      if (await ddl.schema.hasColumn(TABLE, column)) drops.push(`DROP COLUMN \`${column}\``);
    }
    for (const name of await keysThere(ddl)) drops.push(`DROP KEY \`${name}\``);
    if (drops.length > 0) await ddl.raw(`ALTER TABLE \`${TABLE}\` ${drops.join(', ')}`);
  });
}
