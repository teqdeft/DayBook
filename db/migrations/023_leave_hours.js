// Company request (CONTRACT 32, Daybook 1.15): leave by hours. Two nullable TIME columns,
// from_time and to_time, on leave_entries (018) and leave_requests (022): an hours leave or request
// stores its times there and, in `part`, the half holding most of its minutes, so a 1.14 server
// reads it as that half day (never as a full day) and ignores the columns. ONE SQL statement per
// table (raw DDL, as 018 to 022), leave_entries first; a run the host stopped part way ("Aborted")
// runs again and adds what is missing: a table whose from_time is there is skipped (one ALTER adds
// both columns), also when the stopped run left the ALTER finishing on the server (1060, then
// checked again). A table that isn't there is skipped with a log line. hasTable runs before
// hasColumn, because Knex's hasColumn runs SHOW COLUMNS, which fails with 1146 on a missing table.
// No ENUM change, no default, no index, no CHECK, no generated column, no ALGORITHM clause: the
// columns go at the end, so MySQL 8.4 and MariaDB 10.4 add them in place without copying the table,
// and the 30 s lock wait bounds a busy moment. 1.14 names its columns on insert (they stay NULL),
// and 1.15 reads and writes them only through attendance/migration023.js, so the code can ship
// before this runs. Roll 023 down before 022 and 018: their downs drop the two tables, and a 023
// still recorded as run would never add its columns to the tables they create again (the service
// tests' rollBackTo and .github/workflows/migration-check.yml do so).

export const config = { transaction: false };

const ALREADY_THERE = new Set([1060]); // duplicate column name
const NOT_THERE = new Set([1091]); // can't DROP: the column (or key) isn't there
const TABLES = ['leave_entries', 'leave_requests'];
const COLUMNS = ['from_time', 'to_time'];

/** The one statement that adds both columns to `table`. */
const addTimes = (table) =>
  [
    `ALTER TABLE \`${table}\``,
    '  ADD COLUMN `from_time` TIME NULL,',
    '  ADD COLUMN `to_time` TIME NULL',
  ].join('\n');

/** The one statement that drops `columns` (those still there) from `table`. */
const dropTimes = (table, columns) =>
  `ALTER TABLE \`${table}\` ${columns.map((column) => `DROP COLUMN \`${column}\``).join(', ')}`;

/**
 * Runs one schema statement unless `isThere()` says it already ran (020's, copied). The host
 * stopping a migrate ("Aborted") doesn't stop its ALTER on the server, which finishes it on its
 * own; a rerun that checked before it committed sends the same statement, which waits for it and
 * then fails with 1060. Checked again, that is "already there", and the run goes on.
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

/** Adds both columns to `table` unless it is missing or has them. */
async function addTo(ddl, table) {
  if (!(await ddl.schema.hasTable(table))) {
    console.log(`023: ${table} isn't there, skipped`);
    return;
  }
  await runUnlessThere(ddl, () => ddl.schema.hasColumn(table, 'from_time'), addTimes(table));
}

/** The time columns still on `table`. */
async function columnsThere(ddl, table) {
  const there = [];
  for (const column of COLUMNS) {
    if (await ddl.schema.hasColumn(table, column)) there.push(column);
  }
  return there;
}

/**
 * Drops the time columns still on `table` in one statement (as 021's down). A 1091 means a
 * stopped run's DROP finished first: checked again, what is left (if anything) is dropped.
 */
async function dropFrom(ddl, table) {
  if (!(await ddl.schema.hasTable(table))) return;
  const there = await columnsThere(ddl, table);
  if (there.length === 0) return;
  try {
    await ddl.raw(dropTimes(table, there));
  } catch (error) {
    if (!NOT_THERE.has(error?.errno)) throw error;
    const left = await columnsThere(ddl, table);
    if (left.length > 0) await ddl.raw(dropTimes(table, left));
  }
}

export async function up(knex) {
  await onPinnedConnection(knex, async (ddl) => {
    for (const table of TABLES) await addTo(ddl, table);
  });
}

// The times are lost; every row stays as its carrier half, which is what 1.14 reads. Each step is
// checked first, so a down stopped part way runs again, and it is a no-op on a table that is gone.
export async function down(knex) {
  await onPinnedConnection(knex, async (ddl) => {
    for (const table of [...TABLES].reverse()) await dropFrom(ddl, table);
  });
}
