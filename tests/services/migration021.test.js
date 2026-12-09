// Migration 021 (CONTRACT 29, "Data" and "Deploy before migrate") on a fresh test database: up,
// down, up, down; the three columns, the two keys and the foreign key with their names; the key
// InnoDB generated for created_by gives way to 021's and down puts a created_by key back first, so
// it never stops with errno 1553; a second up skips; a rerun whose check came too early (1060) and
// a down stopped after its first or second step run again; with tasks and hand statuses, down
// keeps every task and up again reads every task as never set. Then migration021.js against the
// server's real error. .github/workflows/migration-check.yml runs this file on MySQL 8.4 too, so
// it reads information_schema the way both servers answer and uses only DB_NAME.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { guardPlanRead } from '@/modules/projectPlan/migrationGuard';
import {
  guard021Read,
  guard021Write,
  isMissing021,
  resetMigration021WarningForTests,
} from '@/modules/projectTasks/migration021';
import * as migration021 from '../../db/migrations/021_task_work_status.js';
import { createUser, resetDatabase } from '../helpers/db.js';
import { checkedTooEarly } from './migration019Kit.js';
import { sqlDuring } from './migration020Kit.js';
import {
  CREATED_BY_KEY,
  createdByKeys,
  expectNoSchema,
  expectSchema,
  handsOf,
  MIGRATION,
  STAMP,
  TABLE,
  tasksOf,
  WORK_STATUS_BY_FK,
} from './migration021Kit.js';

const GIVEN_KEY = 'project_tasks_created_by_status_done_at_index';

let pm;
let simran;
let project;

/** One task of the project; returns its id. */
async function addTask(title, fields = {}) {
  const [id] = await db('projectTasks').insert({
    projectId: project.id,
    title,
    createdBy: pm.id,
    ...fields,
  });
  return id;
}

/** Down, as the migrate line runs it (knex records it). */
const down = () => db.migrate.down({ name: MIGRATION });

beforeAll(async () => {
  await resetDatabase();
  pm = await createUser({ role: 'pm', name: 'Riya Kapoor' });
  simran = await createUser({ name: 'Simran Kaur' });
  const client = await db('clients').first('id');
  const [projectId] = await db('projects').insert({
    name: 'acme-store',
    clientId: client.id,
    pmId: pm.id,
    createdBy: pm.id,
  });
  project = { id: projectId };
});

afterAll(async () => {
  // Leave the test database migrated for the next file, whatever a failed case left behind.
  await migration021.up(db);
  await db.migrate.latest();
});

describe('migration 021: the columns, keys and foreign key', () => {
  it('adds the three columns, the two keys and the foreign key, with their names', async () => {
    await expectSchema(expect);
  });

  it("drops InnoDB's created_by key; the created_by foreign key stays, served by 021's key", async () => {
    expect(await createdByKeys()).toEqual([GIVEN_KEY]);
    await expect(addTask('Nobody made this', { createdBy: 999999 })).rejects.toMatchObject({
      errno: 1452,
    });
  });

  it('down puts a created_by key back, keeps 1.13 as it was, and never stops with 1553', async () => {
    await down();
    await expectNoSchema(expect);
    expect(await createdByKeys()).toEqual([CREATED_BY_KEY]);
    const [, pending] = await db.migrate.list();
    expect(pending.map((entry) => entry.file ?? entry.name ?? entry)).toEqual([MIGRATION]);
  });

  it('up, down, up, down: each up adds it all again and each down takes it away', async () => {
    await db.migrate.latest();
    // The created_by key down put back is a key of its own now, not one InnoDB generated, so it
    // stays beside 021's key (harmless: one small key). On the live database 021 runs once, from
    // 1.13, where InnoDB drops its generated key.
    await expectSchema(expect, { createdByKey: true });
    await down();
    await expectNoSchema(expect);
    await db.migrate.latest();
    await expectSchema(expect, { createdByKey: true });
    await down();
    await expectNoSchema(expect);
    await db.migrate.latest();
    const [, pending] = await db.migrate.list();
    expect(pending).toEqual([]);
  });

  it('a second up skips: work_status is there, no ALTER is sent', async () => {
    const sql = await sqlDuring(() => migration021.up(db));
    expect(sql.some((text) => /alter table/i.test(text))).toBe(false);
    expect(sql.some((text) => /lock_wait_timeout = 30/.test(text))).toBe(true);
  });

  it('a rerun whose check answered before the stopped ALTER committed (1060) goes on', async () => {
    const sql = await sqlDuring(() => migration021.up(checkedTooEarly(db)));
    expect(sql.filter((text) => /alter table/i.test(text))).toHaveLength(1);
    await expectSchema(expect, { createdByKey: true });
  });

  it('a down stopped after its first step (the foreign key dropped) runs again cleanly', async () => {
    await db.raw(`ALTER TABLE \`${TABLE}\` DROP FOREIGN KEY \`${WORK_STATUS_BY_FK}\``);
    await migration021.down(db);
    await expectNoSchema(expect);
    await migration021.up(db);
  });

  it('a down stopped after its second step (the created_by key back) runs again cleanly', async () => {
    await db.raw(`ALTER TABLE \`${TABLE}\` DROP FOREIGN KEY \`${WORK_STATUS_BY_FK}\``);
    const keys = await createdByKeys();
    if (!keys.includes(CREATED_BY_KEY)) {
      await db.raw(`ALTER TABLE \`${TABLE}\` ADD KEY \`${CREATED_BY_KEY}\` (\`created_by\`)`);
    }
    await migration021.down(db);
    await expectNoSchema(expect);
    await migration021.down(db); // and once more: nothing is left to do
    await expectNoSchema(expect);
    await migration021.up(db);
    await expectSchema(expect, { createdByKey: true });
  });
});

describe('migration 021 with tasks and hand statuses', () => {
  let ids;
  let before;

  beforeAll(async () => {
    const vishal = await createUser({ name: 'Vishal Saini' });
    ids = {
      login: await addTask('Login page', { assigneeId: simran.id }),
      payment: await addTask('Payment settings page', { assigneeId: vishal.id, priority: 'p1' }),
      anyone: await addTask('Product image zoom'),
      done: await addTask('Contact page', {
        assigneeId: simran.id,
        status: 'done',
        doneAt: new Date('2026-12-05T10:00:00Z'),
        doneBy: pm.id,
      }),
    };
    const hand = (status, by) => ({ workStatus: status, workStatusAt: STAMP, workStatusBy: by });
    await db('projectTasks').where({ id: ids.login }).update(hand('blocked', simran.id));
    await db('projectTasks').where({ id: ids.anyone }).update(hand('pending', pm.id));
    await db('projectTasks').where({ id: ids.done }).update(hand('done', simran.id));
  });

  it('keeps each hand status with its setter and time (RESTRICT on the setter)', async () => {
    const hands = await handsOf(Object.values(ids));
    expect(hands[ids.login]).toEqual({
      workStatus: 'blocked',
      workStatusAt: STAMP,
      workStatusBy: simran.id,
    });
    expect(hands[ids.payment]).toEqual({
      workStatus: null,
      workStatusAt: null,
      workStatusBy: null,
    });
    // A setter whose only row is the hand status: users are never deleted.
    const meera = await createUser({ role: 'admin', name: 'Meera Pillai' });
    const payment = db('projectTasks').where({ id: ids.payment });
    await payment.clone().update({ workStatusBy: meera.id });
    await expect(db('users').where({ id: meera.id }).del()).rejects.toMatchObject({ errno: 1451 });
    await expect(payment.clone().update({ workStatusBy: 999999 })).rejects.toMatchObject({
      errno: 1452,
    });
    await payment.clone().update({ workStatusBy: null });
  });

  it('down keeps every task as it was and puts the created_by key back', async () => {
    before = await tasksOf(project.id);
    await down();
    await expectNoSchema(expect);
    expect(await tasksOf(project.id)).toEqual(before);
    expect(await createdByKeys()).toEqual([CREATED_BY_KEY]);
  });

  it('up again: every task is there and reads as never set', async () => {
    await db.migrate.latest();
    await expectSchema(expect, { createdByKey: true });
    expect(await tasksOf(project.id)).toEqual(before);
    const hands = await handsOf(Object.values(ids));
    for (const id of Object.values(ids)) {
      expect(hands[id], `task ${id}`).toEqual({
        workStatus: null,
        workStatusAt: null,
        workStatusBy: null,
      });
    }
  });

  it('down and up again with a hand status set after the first up', async () => {
    await db('projectTasks')
      .where({ id: ids.payment })
      .update({ workStatus: 'in_progress', workStatusAt: STAMP, workStatusBy: pm.id });
    const now = await tasksOf(project.id);
    await down();
    expect(await tasksOf(project.id)).toEqual(now);
    await db.migrate.latest();
    expect(await tasksOf(project.id)).toEqual(now);
    expect((await handsOf([ids.payment]))[ids.payment].workStatus).toBeNull();
  });
});

describe('deploy before migrate, with the server error (migration021.js)', () => {
  const readHands = (trx = db) =>
    trx('projectTasks as pt').where('pt.projectId', project.id).select('pt.id', 'pt.workStatus');
  let warn;

  beforeAll(async () => {
    warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    await down();
  });

  afterAll(async () => {
    warn.mockRestore();
    await db.migrate.latest();
  });

  beforeEach(() => {
    resetMigration021WarningForTests();
    warn.mockClear();
  });

  it("tells the server's missing 021 column from another missing column", async () => {
    const missing = await readHands().catch((error) => error);
    expect(missing).toMatchObject({ errno: 1054 });
    expect(isMissing021(missing)).toBe(true);
    const other = await db('projectTasks')
      .select('noSuchColumn')
      .catch((error) => error);
    expect(other).toMatchObject({ errno: 1054 });
    expect(isMissing021(other)).toBe(false);
  });

  it('reads answer never set and writes UPDATE_NEEDED; a transaction goes on', async () => {
    await db.transaction(async (trx) => {
      expect(
        await guard021Read(
          () => readHands(trx),
          () => [],
        ),
      ).toEqual([]);
      const task = await trx('projectTasks')
        .where({ projectId: project.id })
        .orderBy('id')
        .first('title');
      expect(task).toEqual({ title: 'Login page' });
    });
    const write = () =>
      db('projectTasks').where({ projectId: project.id }).update({ workStatus: 'done' });
    await expect(guard021Write(write)).rejects.toMatchObject({
      code: 'UPDATE_NEEDED',
      status: 503,
      message: 'This needs the latest database update. Ask an Admin.',
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("inside 015's guard the 021 fallback answers, never 015's", async () => {
    const read = () =>
      guard021Read(
        () => readHands(),
        () => 'never set',
      );
    expect(await guardPlanRead(read, () => 'the 015 fallback')).toBe('never set');
  });

  it('caches nothing: once migrated the same read answers the hand statuses', async () => {
    await db.migrate.latest();
    const rows = await guard021Read(
      () => readHands(),
      () => 'never set',
    );
    expect(rows).toHaveLength(4);
    expect(warn).not.toHaveBeenCalled();
    await down();
  });
});
