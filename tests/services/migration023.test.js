// Migration 023 (CONTRACT 32, Data) on a fresh test database: up adds from_time and to_time (TIME
// NULL, at the end) to leave_entries and leave_requests; up again sends no ALTER; with only
// leave_entries altered by hand up adds leave_requests' and goes on; a missing table is skipped with
// a log line; a 1060 race (hasColumn answering false once) is taken as done; down drops them and
// runs twice; down with only to_time left drops it; a 1091 race on down (hasColumn answering true
// once) is taken as done; down after 022's down; rollBackTo takes 023 and 022 down and leaves 021
// run; an hours row written by 1.15 reads in 1.14's shape (its carrier half) and, after down, as
// that half. .github/workflows/migration-check.yml runs this file on MySQL 8.4 too, so it reads
// information_schema the way both servers answer and uses only DB_NAME.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { setNowForTests } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { resetMigration023WarningForTests } from '@/modules/attendance/migration023';
import * as migration022 from '../../db/migrations/022_leave_requests.js';
import * as migration023 from '../../db/migrations/023_leave_hours.js';
import { createUser, resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import { sqlDuring } from './migration020Kit.js';

const MIGRATION = '023_leave_hours.js';
const TABLES = ['leave_entries', 'leave_requests'];
const TIMES = { from_time: ['time', 'YES', null], to_time: ['time', 'YES', null] };
const MON = '2026-12-14';

const rowsOf = async (sql, bindings) => (await db.raw(sql, bindings))[0];

/** { column: [type, nullable, default] } of a table, in table order (both servers alike). */
async function columnsOf(table) {
  const rows = await rowsOf(
    'SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, ' +
      'COLUMN_DEFAULT AS fallback FROM information_schema.COLUMNS ' +
      'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
    [table],
  );
  // MariaDB writes a nullable column's NULL default as 'NULL'; MySQL 8.4 as null.
  const plain = (value) => (value === null || value === 'NULL' ? null : String(value));
  return Object.fromEntries(
    rows.map((row) => [row.name, [row.type.toLowerCase(), row.nullable, plain(row.fallback)]]),
  );
}

/** The time columns of each table, and that they are the table's last two. */
async function timesOf(table) {
  const columns = await columnsOf(table);
  const names = Object.keys(columns);
  const times = Object.fromEntries(
    names.filter((name) => name in TIMES).map((n) => [n, columns[n]]),
  );
  return { times, last: names.slice(-2) };
}

async function expectTimes(table) {
  expect(await timesOf(table), table).toEqual({ times: TIMES, last: ['from_time', 'to_time'] });
}

async function expectNoTimes(table) {
  expect((await timesOf(table)).times, table).toEqual({});
}

const completedNames = async () =>
  (await db.migrate.list())[0].map((item) => (typeof item === 'string' ? item : item.name));

/**
 * knex whose migration transactions answer `hasColumn(table, column)` with `answer` once (a race:
 * the stopped run's ALTER finished between the check and the statement), then for real.
 */
function hasColumnOnce(base, { table, column, answer }) {
  let asked = false;
  const wrap = (trx) =>
    new Proxy(trx, {
      get(target, prop) {
        if (prop !== 'schema') return Reflect.get(target, prop);
        const schema = target.schema;
        return {
          hasTable: (name) => schema.hasTable(name),
          hasColumn: (name, col) => {
            if (!asked && name === table && col === column) {
              asked = true;
              return Promise.resolve(answer);
            }
            return target.schema.hasColumn(name, col);
          },
        };
      },
    });
  return new Proxy(base, {
    get(target, prop) {
      if (prop !== 'transaction') return Reflect.get(target, prop);
      return (run, ...rest) => target.transaction((trx) => run(wrap(trx)), ...rest);
    },
  });
}

const alters = (sql) => sql.filter((text) => /^alter table/i.test(text.trim()));

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-12-10T04:30:00Z');
});

afterAll(async () => {
  setNowForTests(null);
  // Leave the test database migrated for the next file, whatever a failed case left behind.
  await migration023.up(db);
  await db.migrate.latest();
});

describe('migration 023 up', () => {
  it('adds from_time and to_time (TIME NULL, no default) at the end of both tables', async () => {
    for (const table of TABLES) await expectTimes(table);
    expect(await completedNames()).toContain(MIGRATION);
  });

  it('up again changes nothing: no ALTER, the 30 s lock wait set', async () => {
    const sql = await sqlDuring(() => migration023.up(db));
    expect(alters(sql)).toEqual([]);
    expect(sql.some((text) => /lock_wait_timeout = 30/.test(text))).toBe(true);
  });

  it('with only leave_entries altered by hand, up adds leave_requests and goes on', async () => {
    await migration023.down(db);
    await db.raw(
      'ALTER TABLE `leave_entries` ADD COLUMN `from_time` TIME NULL, ADD COLUMN `to_time` TIME NULL',
    );
    const sql = await sqlDuring(() => migration023.up(db));
    expect(alters(sql)).toHaveLength(1);
    expect(alters(sql)[0]).toMatch(/^ALTER TABLE `leave_requests`/);
    for (const table of TABLES) await expectTimes(table);
  });

  it('a 1060 race (hasColumn false once) is taken as done', async () => {
    const racing = hasColumnOnce(db, {
      table: 'leave_entries',
      column: 'from_time',
      answer: false,
    });
    const sql = await sqlDuring(() => migration023.up(racing));
    expect(alters(sql)).toHaveLength(1); // sent, failed with 1060, checked again
    for (const table of TABLES) await expectTimes(table);
  });
});

describe('migration 023 down', () => {
  it('drops both columns from both tables, leave_requests first, and runs twice', async () => {
    const sql = await sqlDuring(() => migration023.down(db));
    expect(alters(sql).map((text) => /`(\w+)`/.exec(text)[1])).toEqual([
      'leave_requests',
      'leave_entries',
    ]);
    expect(alters(sql)[0]).toBe(
      'ALTER TABLE `leave_requests` DROP COLUMN `from_time`, DROP COLUMN `to_time`',
    );
    for (const table of TABLES) await expectNoTimes(table);
    expect(alters(await sqlDuring(() => migration023.down(db)))).toEqual([]);
    await migration023.up(db);
  });

  it('with only to_time left on a table (dropped by hand), drops it and goes on', async () => {
    await db.raw('ALTER TABLE `leave_requests` DROP COLUMN `from_time`');
    const sql = await sqlDuring(() => migration023.down(db));
    expect(alters(sql)[0]).toBe('ALTER TABLE `leave_requests` DROP COLUMN `to_time`');
    for (const table of TABLES) await expectNoTimes(table);
    await migration023.up(db);
  });

  it('a 1091 race (hasColumn true once) is taken as done', async () => {
    await migration023.down(db);
    const racing = hasColumnOnce(db, { table: 'leave_entries', column: 'from_time', answer: true });
    const sql = await sqlDuring(() => migration023.down(racing));
    expect(alters(sql)).toEqual(['ALTER TABLE `leave_entries` DROP COLUMN `from_time`']);
    for (const table of TABLES) await expectNoTimes(table);
    await migration023.up(db);
  });

  it("after 022's down: skips the missing leave_requests (a log line on up) and goes on", async () => {
    await migration022.down(db);
    await migration023.down(db);
    await expectNoTimes('leave_entries');
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await migration023.up(db);
      expect(log.mock.calls).toEqual([["023: leave_requests isn't there, skipped"]]);
    } finally {
      log.mockRestore();
    }
    await expectTimes('leave_entries');
    await migration022.up(db);
    await migration023.up(db);
    for (const table of TABLES) await expectTimes(table);
  });

  it('rollBackTo(db, 022) takes 023 and 022 down and leaves 021 run', async () => {
    // Later migrations (024, CONTRACT 33) go down first: the list ends with 023, 022.
    expect((await rollBackTo(db, '022_leave_requests.js')).slice(-2)).toEqual([
      MIGRATION,
      '022_leave_requests.js',
    ]);
    expect((await completedNames()).at(-1)).toBe('021_task_work_status.js');
    await expectNoTimes('leave_entries');
    await db.migrate.latest();
    for (const table of TABLES) await expectTimes(table);
  });
});

describe('an hours leave across 023', () => {
  it("reads in 1.14's shape as its carrier half, and after down as that half", async () => {
    const hr = await createUser({ role: 'hr', name: 'Neha Gupta' });
    const harsh = await createUser({ name: 'Harsh Vardhan' });
    const marked = await attendance.createLeave({
      actor: hr,
      userId: harsh.id,
      fromDate: MON,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
    });
    expect(marked).toMatchObject({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
    // What 1.14 reads (it names its columns): the half holding most of the minutes.
    const old = await db('leaveEntries')
      .where({ id: marked.id })
      .first('part', 'fromDate', 'toDate');
    expect(old).toEqual({ part: 'first_half', fromDate: MON, toDate: MON });
    const raw = await db('leaveEntries').where({ id: marked.id }).first('fromTime', 'toTime');
    expect(raw).toEqual({ fromTime: '09:30:00', toTime: '11:30:00' });

    await rollBackTo(db, MIGRATION);
    resetMigration023WarningForTests();
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    try {
      const { items } = await attendance.listLeave({ viewer: hr, from: MON, to: MON });
      expect(items[0]).toMatchObject({ part: 'first_half', fromTime: null, toTime: null });
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      await db.migrate.latest();
    }
    const after = await db('leaveEntries').where({ id: marked.id }).first('part', 'fromTime');
    expect(after).toEqual({ part: 'first_half', fromTime: null });
  });
});
