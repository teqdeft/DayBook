// Shared pieces for tests/services/migration022.test.js (CONTRACT 30, "Data"): what migration 022
// must create, read back from information_schema in a way MySQL 8.4 and MariaDB 10.4 both answer
// alike, and the leave entries and requests the tests write (inserted directly: the migration never
// reads them, and the leave request service is LS's). Since 023 (CONTRACT 32) leave_requests also
// has from_time and to_time at its end once knex lists 023 as run (expectSchema checks them too).
import { db } from '@/lib/db';
import { constraintsOf, foreignKeysOf, indexesOf, tablesOf } from './migration018Kit.js';

export const MIGRATION = '022_leave_requests.js';
export const MIGRATION_023 = '023_leave_hours.js';
export const TABLE = 'leave_requests';
export const STAMP = new Date('2026-12-10T04:30:00Z');

const BIG = 'bigint unsigned';
const TEXT = 'utf8mb4_unicode_ci';
const NOW = 'current_timestamp';
const PARTS = "enum('full','first_half','second_half')";

/** Every column: [type, nullable, default, collation] as columnsOf() reads them on both servers. */
export const COLUMNS = {
  id: [BIG, 'NO', null, null],
  user_id: [BIG, 'NO', null, null],
  from_date: ['date', 'NO', null, null],
  to_date: ['date', 'NO', null, null],
  part: [PARTS, 'NO', 'full', TEXT],
  leave_type: ["enum('casual','sick','other')", 'NO', null, TEXT],
  reason: ['varchar(500)', 'YES', null, TEXT],
  status: ["enum('waiting','approved','declined','cancelled')", 'NO', 'waiting', TEXT],
  decided_by: [BIG, 'YES', null, null],
  decided_at: ['datetime', 'YES', null, null],
  reply: ['varchar(300)', 'YES', null, TEXT],
  leave_entry_id: [BIG, 'YES', null, null],
  created_at: ['datetime', 'NO', NOW, null],
  updated_at: ['datetime', 'NO', `${NOW} on update`, null],
};

/** What 023 adds to leave_requests (CONTRACT 32, Data), after updated_at. */
export const COLUMNS_023 = {
  from_time: ['time', 'YES', null, null],
  to_time: ['time', 'YES', null, null],
};

/** The columns leave_requests has now: 022's, and 023's once knex lists 023 as run. */
async function expectedColumns() {
  const [completed] = await db.migrate.list();
  const ran = completed.some((entry) => (entry.name ?? entry) === MIGRATION_023);
  return ran ? { ...COLUMNS, ...COLUMNS_023 } : COLUMNS;
}

// The first key serves the user_id foreign key; InnoDB adds the decided_by and leave_entry_id keys
// itself, named after their constraints (as 019 and 020).
export const INDEXES = {
  leave_requests_user_id_status_from_date_index: [false, ['user_id', 'status', 'from_date']],
  leave_requests_status_from_date_index: [false, ['status', 'from_date']],
  leave_requests_decided_by_foreign: [false, ['decided_by']],
  leave_requests_leave_entry_id_foreign: [false, ['leave_entry_id']],
};

/** [column, referenced table, ON DELETE]; NO ACTION reads as RESTRICT (018Kit's foreignKeysOf). */
export const FOREIGN_KEYS = {
  leave_requests_user_id_foreign: ['user_id', 'users', 'CASCADE'],
  leave_requests_decided_by_foreign: ['decided_by', 'users', 'RESTRICT'],
  leave_requests_leave_entry_id_foreign: ['leave_entry_id', 'leave_entries', 'SET NULL'],
};

// 018's down refused while leave_requests points at leave_entries: MariaDB 10.4 answers 1217 (or
// 1451), MySQL 8.4 3730.
export const PARENT_IN_USE = [1217, 1451, 3730];

/** MariaDB writes display widths ("bigint(20) unsigned"), MySQL 8.4 doesn't. */
const plainType = (type) =>
  type.toLowerCase().replace(/\b(bigint|int|smallint|mediumint)\(\d+\)/g, '$1');

/**
 * One default as both servers mean it (019Kit's rule): MariaDB quotes strings ("'full'") and
 * writes a nullable column's NULL as 'NULL' and "current_timestamp()"; MySQL 8.4 writes none of it.
 */
function plainDefault(value, extra) {
  if (value === null || value === 'NULL') return null;
  const text = String(value).replace(/^'(.*)'$/, '$1');
  if (!/^current_timestamp(\(\))?$/i.test(text)) return text;
  return /on update/i.test(extra ?? '') ? `${NOW} on update` : NOW;
}

const rowsOf = async (sql, bindings) => (await db.raw(sql, bindings))[0];

/** { column: [type, nullable, default, collation] } of leave_requests, in table order. */
export async function columnsOf() {
  const rows = await rowsOf(
    'SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, ' +
      'COLUMN_DEFAULT AS fallback, EXTRA AS extra, COLLATION_NAME AS collation ' +
      'FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ' +
      'ORDER BY ORDINAL_POSITION',
    [TABLE],
  );
  return Object.fromEntries(
    rows.map((row) => [
      row.name,
      [
        plainType(row.type),
        row.nullable,
        plainDefault(row.fallback, row.extra),
        row.collation ?? null,
      ],
    ]),
  );
}

/** The primary key's columns and whether id counts itself up. */
async function primaryKeyOf() {
  const keys = await rowsOf(
    'SELECT COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE ' +
      "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY' " +
      'ORDER BY ORDINAL_POSITION',
    [TABLE],
  );
  const [id] = await rowsOf(
    'SELECT EXTRA AS extra FROM information_schema.COLUMNS ' +
      "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'id'",
    [TABLE],
  );
  return { columns: keys.map((row) => row.col), autoIncrement: /auto_increment/i.test(id.extra) };
}

/** Every part of 022 is there (asserted with `expect`), with 023's two columns once it ran. */
export async function expectSchema(expect) {
  expect(await tablesOf([TABLE])).toEqual({ [TABLE]: { collation: TEXT, engine: 'InnoDB' } });
  const columns = await expectedColumns();
  expect(await columnsOf()).toEqual(columns);
  expect(Object.keys(await columnsOf())).toEqual(Object.keys(columns));
  expect(await primaryKeyOf()).toEqual({ columns: ['id'], autoIncrement: true });
  expect(await indexesOf(TABLE)).toEqual(INDEXES);
  expect(await foreignKeysOf(TABLE)).toEqual(FOREIGN_KEYS);
  const constraints = await constraintsOf(TABLE);
  expect(constraints.PRIMARY).toBe('PRIMARY KEY');
  for (const name of Object.keys(FOREIGN_KEYS)) expect(constraints[name], name).toBe('FOREIGN KEY');
  for (const name of [TABLE, ...Object.keys(INDEXES), ...Object.keys(FOREIGN_KEYS)]) {
    expect(name.length, name).toBeLessThan(64);
  }
}

/** Nothing of 022 is left. */
export async function expectNoTable(expect) {
  expect(await tablesOf([TABLE])).toEqual({});
}

/**
 * Rows for the tests: leave entries (018) and leave requests (022) of `people`, inserted directly.
 * @param {{ hr: { id: number } }} people the HR person who decides and marks leave
 */
export function leaveRows({ hr }) {
  return {
    /** One leave entry as HR marks it; returns its id. */
    async addEntry(user, fromDate, toDate, fields = {}) {
      const [id] = await db('leaveEntries').insert({
        userId: user.id,
        fromDate,
        toDate,
        leaveType: 'casual',
        createdBy: hr.id,
        updatedBy: hr.id,
        createdAt: STAMP,
        updatedAt: STAMP,
        ...fields,
      });
      return id;
    },
    /** One leave request (waiting unless `fields` say otherwise); returns its id. */
    async addRequest(user, fromDate, toDate, fields = {}) {
      const [id] = await db('leaveRequests').insert({
        userId: user.id,
        fromDate,
        toDate,
        leaveType: 'casual',
        ...fields,
      });
      return id;
    },
    /** Every request, oldest first, with the columns the tests compare. */
    requests: () =>
      db('leaveRequests')
        .orderBy('id')
        .select('id', 'userId', 'status', 'part', 'leaveType', 'decidedBy', 'leaveEntryId'),
    /** Every leave entry, oldest first. */
    entries: () =>
      db('leaveEntries')
        .orderBy('id')
        .select('id', 'userId', 'fromDate', 'toDate', 'part', 'paid', 'leaveType', 'note'),
  };
}

/** The names of the migrations still to run. */
export async function pendingNames() {
  const [, pending] = await db.migrate.list();
  return pending.map((entry) => entry.file ?? entry.name ?? entry);
}

/**
 * Two leave entries and four requests, one per status: Vishal's waiting one, Simran's approved one
 * linked to her entry, her declined half day with HR's reply, Vishal's cancelled half day.
 * @returns {Promise<Record<string, number>>} the ids by name
 */
export async function addSampleRows(rows, { hr, simran, vishal }) {
  const decided = (by) => ({ decidedBy: by.id, decidedAt: STAMP });
  const approvedEntry = await rows.addEntry(simran, '2026-12-21', '2026-12-22', {
    leaveType: 'sick',
  });
  return {
    approvedEntry,
    keptEntry: await rows.addEntry(vishal, '2026-12-03', '2026-12-03', { paid: false }),
    waiting: await rows.addRequest(vishal, '2026-12-14', '2026-12-16', { reason: 'Family' }),
    approved: await rows.addRequest(simran, '2026-12-21', '2026-12-23', {
      leaveType: 'sick',
      status: 'approved',
      ...decided(hr),
      leaveEntryId: approvedEntry,
    }),
    declined: await rows.addRequest(simran, '2026-12-28', '2026-12-28', {
      part: 'first_half',
      status: 'declined',
      ...decided(hr),
      reply: 'Release week. Can you take the 2nd?',
    }),
    cancelled: await rows.addRequest(vishal, '2027-01-04', '2027-01-04', {
      part: 'second_half',
      leaveType: 'other',
      status: 'cancelled',
      ...decided(vishal),
    }),
  };
}
