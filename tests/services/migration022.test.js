// Migration 022 (CONTRACT 30, "Data" and "Deploy before migrate") on a fresh test database: up,
// down, up, down, up; the table's columns (type, null, default, collation), its keys and the three
// foreign keys with their ON DELETE rules and names under 64 characters; a second up skips; a rerun
// whose check came before the stopped CREATE committed (1050) goes on; a down run twice (the table
// already gone) is fine. With rows in leave_requests and leave_entries: every foreign key rule, and
// down drops only the requests while every leave entry stays. 018's down is refused while
// leave_requests points at leave_entries and works once 022 is down (why every test and the
// workflow roll 022 back first). Then migration022.js against the server's real error. Since 023
// (CONTRACT 32) every down here goes through rollBackTo, which takes 023 down first.
// .github/workflows/migration-check.yml runs this file on MySQL 8.4 too, so it reads
// information_schema the way both servers answer and uses only DB_NAME.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import {
  guard022Read,
  guard022Write,
  isMissing022,
  resetMigration022WarningForTests,
} from '@/modules/attendance/migration022';
import * as migration018 from '../../db/migrations/018_hr_tools.js';
import * as migration022 from '../../db/migrations/022_leave_requests.js';
import * as migration023 from '../../db/migrations/023_leave_hours.js';
import { createUser, resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import { NEW_TABLES as TABLES_018, tablesOf } from './migration018Kit.js';
import { checkedTooEarly } from './migration019Kit.js';
import { sqlDuring } from './migration020Kit.js';
import {
  addSampleRows,
  expectNoTable,
  expectSchema,
  leaveRows,
  MIGRATION,
  MIGRATION_023,
  PARENT_IN_USE,
  pendingNames,
  STAMP,
} from './migration022Kit.js';

// 018's down and up copy attendance and attendance_breaks (ALGORITHM=COPY): small here.
const MIGRATE_MS = 120_000;

let hr;
let simran;
let vishal;
let rows;

/** Down, as the migrate line runs it (knex records it): 023 first, then 022 (rollBackTo). */
const down = () => rollBackTo(db, MIGRATION);

beforeAll(async () => {
  await resetDatabase();
  hr = await createUser({ role: 'hr', name: 'Neha Gupta' });
  simran = await createUser({ name: 'Simran Kaur' });
  vishal = await createUser({ name: 'Vishal Saini' });
  rows = leaveRows({ hr });
});

afterAll(async () => {
  // Leave the test database migrated for the next file, whatever a failed case left behind.
  await db.migrate.latest();
  await migration022.up(db);
}, MIGRATE_MS);

describe('migration 022: the table, its keys and foreign keys', () => {
  it('creates leave_requests as InnoDB with utf8mb4_unicode_ci, every column and key', async () => {
    await expectSchema(expect);
    expect(await pendingNames()).toEqual([]);
  });

  it('writes the defaults itself: full day, waiting, created and updated times', async () => {
    const id = await rows.addRequest(simran, '2026-12-14', '2026-12-16');
    const row = await db('leaveRequests').where({ id }).first();
    expect(row).toMatchObject({
      userId: simran.id,
      fromDate: '2026-12-14',
      toDate: '2026-12-16',
      part: 'full',
      leaveType: 'casual',
      reason: null,
      status: 'waiting',
      decidedBy: null,
      decidedAt: null,
      reply: null,
      leaveEntryId: null,
    });
    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
    await db('leaveRequests').where({ id }).del();
  });

  it('up, down, up, down, up: each up makes it again and each down takes it away', async () => {
    for (let round = 1; round <= 2; round += 1) {
      await down();
      await expectNoTable(expect);
      // 024 (CONTRACT 33) and any later migration are taken down after it too: the list starts so.
      expect((await pendingNames()).slice(0, 2)).toEqual([MIGRATION, MIGRATION_023]);
      await db.migrate.latest();
      await expectSchema(expect);
    }
    expect(await pendingNames()).toEqual([]);
  });

  it('a second up skips: the table is there, no CREATE is sent', async () => {
    const sql = await sqlDuring(() => migration022.up(db));
    expect(sql.some((text) => /create table/i.test(text))).toBe(false);
    expect(sql.some((text) => /lock_wait_timeout = 30/.test(text))).toBe(true);
    await expectSchema(expect);
  });

  it('a rerun whose check answered before the stopped CREATE committed (1050) goes on', async () => {
    const sql = await sqlDuring(() => migration022.up(checkedTooEarly(db)));
    expect(sql.filter((text) => /create table/i.test(text))).toHaveLength(1);
    await expectSchema(expect);
  });

  it('a down run twice (the table already gone) is fine, and up again', async () => {
    await migration022.down(db);
    await expectNoTable(expect);
    await migration022.down(db);
    await expectNoTable(expect);
    await migration022.up(db);
    // knex still lists 023 as run: its up again puts the two times back on the new table.
    await migration023.up(db);
    await expectSchema(expect);
  });
});

describe('migration 022 with leave requests and leave entries', () => {
  let ids;

  beforeAll(async () => {
    ids = await addSampleRows(rows, { hr, simran, vishal });
  });

  it('never points at a person or leave entry that is not there', async () => {
    await expect(rows.addRequest({ id: 999999 }, '2026-12-14', '2026-12-14')).rejects.toMatchObject(
      { errno: 1452 },
    );
    await expect(
      rows.addRequest(simran, '2026-12-14', '2026-12-14', { decidedBy: 999999 }),
    ).rejects.toMatchObject({ errno: 1452 });
    await expect(
      rows.addRequest(simran, '2026-12-14', '2026-12-14', { leaveEntryId: 999999 }),
    ).rejects.toMatchObject({ errno: 1452 });
  });

  it('keeps a person who decided a request (users are never deleted: RESTRICT)', async () => {
    const admin = await createUser({ role: 'admin', name: 'Arvind Menon' });
    await db('leaveRequests').where({ id: ids.waiting }).update({ decidedBy: admin.id });
    await expect(db('users').where({ id: admin.id }).del()).rejects.toMatchObject({ errno: 1451 });
    await db('leaveRequests').where({ id: ids.waiting }).update({ decidedBy: null });
    await db('users').where({ id: admin.id }).del();
  });

  it("a person's requests go with them (CASCADE, as leave_entries)", async () => {
    const priya = await createUser({ name: 'Priya Sharma' });
    await rows.addRequest(priya, '2026-12-14', '2026-12-14');
    await rows.addEntry(priya, '2026-12-15', '2026-12-15');
    await db('users').where({ id: priya.id }).del();
    expect(await db('leaveRequests').where({ userId: priya.id })).toEqual([]);
    expect(await db('leaveEntries').where({ userId: priya.id })).toEqual([]);
  });

  it('HR removing the approved leave keeps the request approved, with no entry (SET NULL)', async () => {
    const entry = await rows.addEntry(vishal, '2027-01-11', '2027-01-11');
    const request = await rows.addRequest(vishal, '2027-01-11', '2027-01-11', {
      status: 'approved',
      decidedBy: hr.id,
      decidedAt: STAMP,
      leaveEntryId: entry,
    });
    await db('leaveEntries').where({ id: entry }).del();
    expect(
      await db('leaveRequests').where({ id: request }).first('status', 'leaveEntryId'),
    ).toEqual({ status: 'approved', leaveEntryId: null });
    await db('leaveRequests').where({ id: request }).del();
  });

  it('up, down, up, down, up: down drops only the requests; every leave entry stays', async () => {
    const entries = await rows.entries();
    expect(entries.map((entry) => entry.id)).toEqual([ids.approvedEntry, ids.keptEntry]);
    expect(await rows.requests()).toHaveLength(4);
    for (let round = 1; round <= 2; round += 1) {
      await down();
      await expectNoTable(expect);
      expect(await rows.entries()).toEqual(entries);
      await db.migrate.latest();
      await expectSchema(expect);
      expect(await rows.requests()).toEqual([]);
      expect(await rows.entries()).toEqual(entries);
      // Requests work again and link to the entries that stayed.
      await rows.addRequest(simran, '2026-12-21', '2026-12-22', {
        status: 'approved',
        decidedBy: hr.id,
        decidedAt: STAMP,
        leaveEntryId: ids.approvedEntry,
      });
      await rows.addRequest(vishal, '2026-12-14', '2026-12-16');
    }
    const requests = await rows.requests();
    expect(
      requests.map(({ userId, status, leaveEntryId }) => [userId, status, leaveEntryId]),
    ).toEqual([
      [simran.id, 'approved', ids.approvedEntry],
      [vishal.id, 'waiting', null],
    ]);
  });
});

describe(
  'migration 018 and 022 (the foreign key to leave_entries)',
  { timeout: MIGRATE_MS },
  () => {
    let warn;

    beforeAll(() => {
      warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    });

    afterAll(() => warn.mockRestore());

    it("018's down is refused while leave_requests points at leave_entries, and works once 022 is down", async () => {
      const entries = await rows.entries();
      expect(entries.length).toBeGreaterThan(0);
      // Straight to 018's down (not through knex, so its log is unchanged): it stops at
      // leave_entries, which keeps its rows.
      const error = await migration018.down(db).catch((caught) => caught);
      expect(PARENT_IN_USE).toContain(error?.errno);
      expect(await rows.entries()).toEqual(entries);
      // 022 first, then 018's down runs again (it checks each object first).
      await down();
      await db.migrate.down({ name: '018_hr_tools.js' });
      expect(await tablesOf([...TABLES_018, 'leave_requests'])).toEqual({});
    });

    it("the server's missing leave_entries is 018's, never 022's; a missing leave_requests is 022's", async () => {
      const entries = await db('leaveEntries')
        .select('id')
        .catch((caught) => caught);
      expect(entries).toMatchObject({ errno: 1146 });
      expect(isMissing022(entries)).toBe(false);
      const requests = await db('leaveRequests')
        .select('id')
        .catch((caught) => caught);
      expect(requests).toMatchObject({ errno: 1146 });
      expect(isMissing022(requests)).toBe(true);
    });

    it('latest brings both back, 018 first', async () => {
      expect((await pendingNames()).slice(0, 3)).toEqual([
        '018_hr_tools.js',
        MIGRATION,
        MIGRATION_023,
      ]);
      await db.migrate.latest();
      await expectSchema(expect);
      expect(Object.keys(await tablesOf(TABLES_018)).sort()).toEqual([...TABLES_018].sort());
      expect(await pendingNames()).toEqual([]);
    });
  },
);

describe('deploy before migrate, with the server error (migration022.js)', () => {
  const readRequests = (trx = db) =>
    trx('leaveRequests').where({ status: 'waiting' }).orderBy('fromDate').select('id', 'userId');
  let warn;
  let entry;

  beforeAll(async () => {
    warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    entry = await rows.addEntry(simran, '2027-01-18', '2027-01-18');
    await down();
  });

  afterAll(async () => {
    warn.mockRestore();
    await db.migrate.latest();
  });

  beforeEach(() => {
    resetMigration022WarningForTests();
    warn.mockClear();
  });

  it("tells the server's missing leave_requests, also in a join with leave_entries", async () => {
    expect(isMissing022(await readRequests().catch((error) => error))).toBe(true);
    const joined = await db('leaveRequests as lr')
      .leftJoin('leaveEntries as le', 'le.id', 'lr.leaveEntryId')
      .select('lr.id', 'le.fromDate')
      .catch((error) => error);
    expect(joined).toMatchObject({ errno: 1146 });
    expect(isMissing022(joined)).toBe(true);
  });

  it('a read answers "no requests" and the transaction goes on (Mark leave)', async () => {
    await db.transaction(async (trx) => {
      expect(await guard022Read(() => readRequests(trx), [])).toEqual([]);
      expect(await guard022Read(() => trx('leaveRequests').where({ userId: 1 }).del(), 0)).toBe(0);
      // MySQL and MariaDB roll back only the failed statement: the leave entry is still read.
      const kept = await trx('leaveEntries').where({ id: entry }).first('id');
      expect(kept).toEqual({ id: entry });
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('a write answers UPDATE_NEEDED (503) with the sentence and nothing is written', async () => {
    const write = () =>
      guard022Write(() =>
        db('leaveRequests').insert({
          userId: simran.id,
          fromDate: '2027-01-25',
          toDate: '2027-01-25',
          leaveType: 'sick',
        }),
      );
    await expect(write()).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: 'This needs the latest database update. Ask an Admin.',
    });
    expect(warn.mock.calls).toEqual([
      ['The 1.15 database update is missing (run the migrate line); leave requests are off'],
    ]);
  });

  it('caches nothing: once migrated the same read and write work without a restart', async () => {
    await db.migrate.latest();
    const id = await guard022Write(() => rows.addRequest(simran, '2027-01-25', '2027-01-25'));
    expect(await guard022Read(() => readRequests(), [])).toEqual(
      expect.arrayContaining([{ id, userId: simran.id }]),
    );
    expect(warn).not.toHaveBeenCalled();
  });
});
