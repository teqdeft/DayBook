// Migration 024 (CONTRACT 33, "Data" and "Between versions") on a fresh test database: up creates
// request_views (InnoDB, utf8mb4_unicode_ci) with its columns, the unique key and the viewer_id
// foreign key (CASCADE), names under 64 characters; up, down, up, down, up, fresh and again with
// rows; a second up skips (no CREATE); a rerun whose check came before the stopped CREATE committed
// (1050) goes on; a down run twice is fine; a deleted person takes their rows; isMissing024 only
// for `request_views`; rollBackTo(db, '024_request_views.js') takes only 024 down. Then the guard
// (requests/migration024.js) against the server's real error. .github/workflows/migration-check.yml
// runs this file on MySQL 8.4 too, so it reads information_schema the way both servers answer.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import {
  guard024Read,
  guard024Write,
  isMissing024,
  resetMigration024WarningForTests,
} from '@/modules/requests/migration024';
import * as migration024 from '../../db/migrations/024_request_views.js';
import { createUser, resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import { constraintsOf, foreignKeysOf, indexesOf, tablesOf } from './migration018Kit.js';
import { checkedTooEarly } from './migration019Kit.js';
import { sqlDuring } from './migration020Kit.js';

const MIGRATION = '024_request_views.js';
const TABLE = 'request_views';
const BIG = 'bigint unsigned';
const TEXT = 'utf8mb4_unicode_ci';
const SEEN = new Date('2026-12-23T04:42:00Z');

/** Every column: [type, nullable, collation], as both servers answer. */
const COLUMNS = {
  id: [BIG, 'NO', null],
  request_type: ['varchar(20)', 'NO', TEXT],
  request_id: [BIG, 'NO', null],
  viewer_id: [BIG, 'NO', null],
  seen_at: ['datetime', 'NO', null],
};
const UNIQUE = 'request_views_request_type_request_id_viewer_id_unique';
const FOREIGN = 'request_views_viewer_id_foreign';
// The unique key serves every read; InnoDB adds the viewer_id key for the foreign key itself.
const INDEXES = {
  [UNIQUE]: [true, ['request_type', 'request_id', 'viewer_id']],
  [FOREIGN]: [false, ['viewer_id']],
};

const rowsOf = async (sql, bindings) => (await db.raw(sql, bindings))[0];
/** MariaDB writes display widths ("bigint(20) unsigned"), MySQL 8.4 doesn't. */
const plainType = (type) => type.toLowerCase().replace(/\bbigint\(\d+\)/g, 'bigint');

async function columnsOf() {
  const rows = await rowsOf(
    'SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, ' +
      'COLLATION_NAME AS collation FROM information_schema.COLUMNS ' +
      'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
    [TABLE],
  );
  return Object.fromEntries(
    rows.map((row) => [row.name, [plainType(row.type), row.nullable, row.collation ?? null]]),
  );
}

async function expectSchema() {
  expect(await tablesOf([TABLE])).toEqual({ [TABLE]: { collation: TEXT, engine: 'InnoDB' } });
  const columns = await columnsOf();
  expect(columns).toEqual(COLUMNS);
  expect(Object.keys(columns)).toEqual(Object.keys(COLUMNS));
  expect(await indexesOf(TABLE)).toEqual(INDEXES);
  expect(await foreignKeysOf(TABLE)).toEqual({ [FOREIGN]: ['viewer_id', 'users', 'CASCADE'] });
  const constraints = await constraintsOf(TABLE);
  expect(constraints).toMatchObject({
    PRIMARY: 'PRIMARY KEY',
    [UNIQUE]: 'UNIQUE',
    [FOREIGN]: 'FOREIGN KEY',
  });
  for (const name of [TABLE, UNIQUE, FOREIGN]) expect(name.length, name).toBeLessThan(64);
  const [auto] = await rowsOf(
    'SELECT EXTRA AS extra FROM information_schema.COLUMNS ' +
      "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'id'",
    [TABLE],
  );
  expect(auto.extra).toMatch(/auto_increment/i);
}

async function expectNoTable() {
  expect(await tablesOf([TABLE])).toEqual({});
}

const completedNames = async () =>
  (await db.migrate.list())[0].map((item) => (typeof item === 'string' ? item : item.name));

let neha;
let anjali;
let harsh;

beforeAll(async () => {
  await resetDatabase();
  neha = await createUser({ role: 'hr', name: 'Neha Gupta' });
  anjali = await createUser({ role: 'hr', name: 'Anjali Bose' });
  harsh = await createUser({ name: 'Harsh Vardhan' });
});

afterAll(async () => {
  // Leave the test database migrated for the next file, whatever a failed case left behind.
  await db.migrate.latest();
  await migration024.up(db);
});

/** One view row; returns its id. */
async function addView(viewer, requestId, fields = {}) {
  const [id] = await db('requestViews').insert({
    requestType: 'leave',
    requestId,
    viewerId: viewer.id,
    seenAt: SEEN,
    ...fields,
  });
  return id;
}

describe('migration 024: the table, its keys and its foreign key', () => {
  it('creates request_views as InnoDB with utf8mb4_unicode_ci, every column and key', async () => {
    await expectSchema();
    expect(await completedNames()).toContain(MIGRATION);
  });

  it('keeps one row per kind, request and person; another kind or person is its own row', async () => {
    await addView(neha, 41);
    const again = await addView(neha, 41).catch((caught) => caught);
    expect(again).toMatchObject({ errno: 1062 });
    await addView(neha, 41, { requestType: 'wfh' });
    await addView(anjali, 41);
    expect(await db('requestViews').count({ n: '*' }).first()).toMatchObject({ n: 3 });
    await db('requestViews').del();
  });

  it('up, down, up, down, up (fresh): each up makes it again and each down takes it away', async () => {
    for (let round = 1; round <= 2; round += 1) {
      expect(await rollBackTo(db, MIGRATION)).toEqual([MIGRATION]);
      await expectNoTable();
      await db.migrate.latest();
      await expectSchema();
    }
  });

  it('up, down, up, down, up with rows: down drops them, up makes an empty table', async () => {
    for (let round = 1; round <= 2; round += 1) {
      await addView(neha, 41);
      await addView(anjali, 42, { requestType: 'correction' });
      await rollBackTo(db, MIGRATION);
      await expectNoTable();
      // Nothing else changed: the people are all still there.
      expect(await db('users').whereIn('id', [neha.id, anjali.id, harsh.id])).toHaveLength(3);
      await db.migrate.latest();
      await expectSchema();
      expect(await db('requestViews')).toEqual([]);
    }
  });

  it('a second up skips: the table is there, no CREATE is sent', async () => {
    const sql = await sqlDuring(() => migration024.up(db));
    expect(sql.some((text) => /create table/i.test(text))).toBe(false);
    expect(sql.some((text) => /lock_wait_timeout = 30/.test(text))).toBe(true);
    expect(sql.some((text) => /lock_wait_timeout = DEFAULT/.test(text))).toBe(true);
    await expectSchema();
  });

  it('a rerun whose check answered before the stopped CREATE committed (1050) goes on', async () => {
    const sql = await sqlDuring(() => migration024.up(checkedTooEarly(db)));
    expect(sql.filter((text) => /create table/i.test(text))).toHaveLength(1);
    await expectSchema();
  });

  it('a down run twice (the table already gone) is fine, and up again', async () => {
    await migration024.down(db);
    await expectNoTable();
    await migration024.down(db);
    await expectNoTable();
    await migration024.up(db);
    await expectSchema();
  });

  it('a deleted person takes their rows (CASCADE)', async () => {
    const gone = await createUser({ role: 'hr', name: 'Gone Person' });
    await addView(gone, 41);
    await addView(neha, 41);
    await db('users').where({ id: gone.id }).del();
    expect(await db('requestViews').select('viewerId')).toEqual([{ viewerId: neha.id }]);
    await db('requestViews').del();
  });

  it('rollBackTo(db, 024) takes only 024 down and leaves 023 run', async () => {
    expect(await rollBackTo(db, MIGRATION)).toEqual([MIGRATION]);
    expect((await completedNames()).at(-1)).toBe('023_leave_hours.js');
    await db.migrate.latest();
    await expectSchema();
  });
});

describe('deploy before migrate, with the server error (migration024.js)', () => {
  let warn;

  beforeAll(async () => {
    await rollBackTo(db, MIGRATION);
  });

  afterAll(async () => {
    await db.migrate.latest();
  });

  beforeEach(() => {
    resetMigration024WarningForTests();
    warn?.mockRestore();
    warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  });

  it('isMissing024 is true only for the 1146 that names request_views', async () => {
    const views = await db('requestViews')
      .select('id')
      .catch((caught) => caught);
    expect(views).toMatchObject({ errno: 1146 });
    expect(isMissing024(views)).toBe(true);
    const other = await db('noSuchTable')
      .select('id')
      .catch((caught) => caught);
    expect(other).toMatchObject({ errno: 1146 });
    expect(isMissing024(other)).toBe(false);
    expect(isMissing024({ errno: 1054, sqlMessage: "Unknown column 'request_views.x'" })).toBe(
      false,
    );
    expect(isMissing024(null)).toBe(false);
  });

  it('a read answers its fallback and a write answers false, with one warning', async () => {
    const read = () => db('requestViews').select('id');
    expect(await guard024Read(read, null)).toBeNull();
    expect(await guard024Read(read, () => 'off')).toBe('off');
    const write = () => db('requestViews').insert({ requestType: 'leave', requestId: 1 });
    expect(await guard024Write(write)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe(
      'The 1.16 database update is missing (run the migrate line); Seen is off',
    );
  });

  it('any other error passes through untouched', async () => {
    const other = () => db('noSuchTable').select('id');
    await expect(guard024Read(other, [])).rejects.toMatchObject({ errno: 1146 });
    await expect(guard024Write(other)).rejects.toMatchObject({ errno: 1146 });
    expect(warn).not.toHaveBeenCalled();
  });

  it('once migrated a write answers true and a read its rows, without a restart', async () => {
    await db.migrate.latest();
    const write = () =>
      db('requestViews').insert({
        requestType: 'leave',
        requestId: 9,
        viewerId: harsh.id,
        seenAt: SEEN,
      });
    expect(await guard024Write(write)).toBe(true);
    const rows = await guard024Read(() => db('requestViews').select('requestId'), null);
    expect(rows).toEqual([{ requestId: 9 }]);
    await db('requestViews').del();
  });
});
