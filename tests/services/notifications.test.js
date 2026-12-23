import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { notifications } from '@/modules/notifications';
import { createUser, resetDatabase } from '../helpers/db.js';

let alice;
let bob;

beforeAll(async () => {
  await resetDatabase();
  alice = await createUser({ name: 'Alice Example' });
  bob = await createUser({ name: 'Bob Example' });
});

describe('notifications', () => {
  it('notify skips empty ids, drops duplicates and writes one row per person', async () => {
    setNowForTests('2026-09-30T04:00:00Z');
    // No recipients returns before the type check (CONTRACT 26), so any type is fine here.
    expect(await notifications.notify({ userIds: [], type: 'test', title: 'Nobody' })).toBe(0);
    expect(
      await notifications.notify({ userIds: [null, undefined, 0], type: 'test', title: 'Nobody' }),
    ).toBe(0);

    const count = await notifications.notify({
      userIds: [alice.id, bob.id, alice.id, String(bob.id)],
      type: 'project.urgent',
      title: 'internal-tool is urgent',
      body: 'Client demo on Friday',
      link: '/today',
    });
    expect(count).toBe(2);
    const rows = await db('notifications').orderBy('id');
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.userId).sort()).toEqual([alice.id, bob.id].sort());
    expect(rows[0]).toMatchObject({
      type: 'project.urgent',
      body: 'Client demo on Friday',
      link: '/today',
      readAt: null,
    });
  });

  it('notify runs inside the caller transaction', async () => {
    await expect(
      db.transaction(async (trx) => {
        await notifications.notify(
          { userIds: [alice.id], type: 'system.test', title: 'Rolled back' },
          trx,
        );
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect(await db('notifications').where({ title: 'Rolled back' }).first()).toBeUndefined();
  });

  it('cuts long text to the column sizes instead of failing', async () => {
    await notifications.notify({
      userIds: [bob.id],
      type: 'system.test',
      title: 'x'.repeat(250),
      body: 'y'.repeat(600),
    });
    const row = await db('notifications').where({ userId: bob.id, type: 'system.test' }).first();
    expect(row.title).toHaveLength(200);
    expect(row.body).toHaveLength(500);
  });

  it('listForUser returns the newest first, 20 by default', async () => {
    for (let i = 1; i <= 22; i += 1) {
      setNowForTests(`2026-09-30T05:${String(i).padStart(2, '0')}:00Z`);
      await notifications.notify({
        userIds: [alice.id],
        type: 'report.reminder',
        title: `Reminder ${i}`,
      });
    }
    const list = await notifications.listForUser(alice.id);
    expect(list).toHaveLength(20);
    expect(list[0].title).toBe('Reminder 22');
    expect(list[1].title).toBe('Reminder 21');
    expect(Object.keys(list[0]).sort()).toEqual([
      'body',
      'createdAt',
      'id',
      'link',
      'readAt',
      'title',
      'type',
    ]);
    expect(list[0].createdAt).toBeInstanceOf(Date);
    expect(await notifications.listForUser(alice.id, { limit: 5 })).toHaveLength(5);
    expect(await notifications.listForUser(bob.id)).toHaveLength(2);
  });

  it('counts unread and marks all as read for one person only', async () => {
    expect(await notifications.unreadCount(alice.id)).toBe(23);
    expect(await notifications.unreadCount(bob.id)).toBe(2);
    setNowForTests('2026-09-30T06:00:00Z');
    expect(await notifications.markAllRead(alice.id)).toBe(23);
    expect(await notifications.unreadCount(alice.id)).toBe(0);
    expect(await notifications.unreadCount(bob.id)).toBe(2);
    const [latest] = await notifications.listForUser(alice.id, { limit: 1 });
    expect(latest.readAt).toEqual(new Date('2026-09-30T06:00:00Z'));
    expect(await notifications.markAllRead(alice.id)).toBe(0);
  });

  it('deleteOldRead removes only read notifications read before the cutoff', async () => {
    const deleted = await notifications.deleteOldRead(new Date('2026-09-30T06:00:01Z'));
    expect(deleted).toBe(23);
    expect(await notifications.listForUser(alice.id)).toHaveLength(0);
    expect(await notifications.unreadCount(bob.id)).toBe(2);
    expect(await notifications.deleteOldRead(new Date('2030-01-01T00:00:00Z'))).toBe(0);
  });
});

describe('notifyEach (CONTRACT 30: many people, each with their own words)', () => {
  const DUE = 'project_task.due';
  const MISSED = 'report.missing_yesterday';
  let carol;

  /** The SQL statements sent while `run` runs. */
  async function statementsDuring(run) {
    const sql = [];
    const listen = (query) => sql.push(query.sql);
    db.on('query', listen);
    try {
      return { result: await run(), sql };
    } finally {
      db.removeListener('query', listen);
    }
  }

  /** How many notification rows there are. */
  const countRows = async () =>
    Number((await db('notifications').count({ count: '*' }).first()).count);

  beforeAll(async () => {
    carol = await createUser({ name: 'Carol Example' });
    await db('notifications').del();
  });

  it('writes one row per item with its own title, body and link, all at one time', async () => {
    setNowForTests('2026-12-10T04:00:00Z');
    const { result, sql } = await statementsDuring(() =>
      notifications.notifyEach([
        { userId: alice.id, type: DUE, title: 'Due today: Go live', body: 'On acme-store.' },
        {
          userId: bob.id,
          type: DUE,
          title: '2 tasks overdue, 1 due today',
          body: 'Overdue: Login page and Stock sync. Due today: Go live.',
          link: '/my-tasks',
        },
        { userId: carol.id, type: MISSED, title: "Your report for Tue, 9 Dec isn't in." },
      ]),
    );
    expect(result).toBe(3);
    expect(sql.filter((text) => /^insert/i.test(text))).toHaveLength(1);
    const rows = await db('notifications').orderBy('id');
    expect(
      rows.map(({ userId, type, title, body, link }) => ({ userId, type, title, body, link })),
    ).toEqual([
      {
        userId: alice.id,
        type: DUE,
        title: 'Due today: Go live',
        body: 'On acme-store.',
        link: null,
      },
      {
        userId: bob.id,
        type: DUE,
        title: '2 tasks overdue, 1 due today',
        body: 'Overdue: Login page and Stock sync. Due today: Go live.',
        link: '/my-tasks',
      },
      {
        userId: carol.id,
        type: MISSED,
        title: "Your report for Tue, 9 Dec isn't in.",
        body: null,
        link: null,
      },
    ]);
    const at = new Date('2026-12-10T04:00:00Z');
    for (const row of rows) {
      expect(row).toMatchObject({ createdAt: at, updatedAt: at, readAt: null, pushedAt: null });
    }
    // The same rows as notify: the bell's live check and the desktop push read them alike.
    const live = await notifications.listAfter(carol.id, { after: 0 });
    expect(live.items.map((item) => item.type)).toEqual([MISSED]);
  });

  it('drops bad ids and keeps the first item per person and type', async () => {
    await db('notifications').del();
    const count = await notifications.notifyEach([
      null,
      { userId: null, type: DUE, title: 'Nobody' },
      { userId: 0, type: DUE, title: 'Nobody' },
      { userId: -4, type: DUE, title: 'Nobody' },
      { userId: 2.5, type: DUE, title: 'Nobody' },
      { userId: 'abc', type: DUE, title: 'Nobody' },
      { type: DUE, title: 'Nobody' },
      { userId: alice.id, type: DUE, title: 'Due today: Go live' },
      { userId: String(alice.id), type: DUE, title: 'Overdue: Login page' },
      { userId: alice.id, type: MISSED, title: "Your report for Tue, 9 Dec isn't in." },
      { userId: bob.id, type: DUE, title: '3 tasks due today' },
      { userId: bob.id, type: DUE, title: '2 tasks overdue' },
    ]);
    expect(count).toBe(3);
    const rows = await db('notifications').orderBy('id').select('userId', 'type', 'title');
    expect(rows).toEqual([
      { userId: alice.id, type: DUE, title: 'Due today: Go live' },
      { userId: alice.id, type: MISSED, title: "Your report for Tue, 9 Dec isn't in." },
      { userId: bob.id, type: DUE, title: '3 tasks due today' },
    ]);
  });

  it('cuts long words to the column sizes, as notify', async () => {
    await db('notifications').del();
    await notifications.notifyEach([
      {
        userId: bob.id,
        type: DUE,
        title: 'x'.repeat(250),
        body: 'y'.repeat(600),
        link: '/z'.repeat(200),
      },
    ]);
    const row = await db('notifications').where({ userId: bob.id }).first();
    expect(row.title).toHaveLength(200);
    expect(row.body).toHaveLength(500);
    expect(row.link).toHaveLength(300);
  });

  it('throws under Vitest for an unlisted type and writes nothing', async () => {
    await db('notifications').del();
    await expect(
      notifications.notifyEach([
        { userId: alice.id, type: DUE, title: 'Due today: Go live' },
        { userId: bob.id, type: 'made.up', title: 'Nothing' },
      ]),
    ).rejects.toThrow(
      'Notification type "made.up" has no alert level. Add it to ALERT_TYPES (CONTRACT 26).',
    );
    expect(await countRows()).toBe(0);
  });

  it('answers 0 and sends no query for no items', async () => {
    for (const empty of [[], undefined, null, [null, { userId: 0, type: DUE, title: 'x' }]]) {
      const { result, sql } = await statementsDuring(() => notifications.notifyEach(empty));
      expect(result).toBe(0);
      expect(sql).toEqual([]);
    }
  });

  it("runs inside the caller's transaction (a rollback leaves no row)", async () => {
    await db('notifications').del();
    await expect(
      db.transaction(async (trx) => {
        await notifications.notifyEach(
          [{ userId: alice.id, type: DUE, title: 'Rolled back' }],
          trx,
        );
        throw new Error('roll back');
      }),
    ).rejects.toThrow('roll back');
    expect(await db('notifications').where({ title: 'Rolled back' }).first()).toBeUndefined();
  });

  it('writes 1,200 items in three INSERT statements of at most 500 rows', async () => {
    await db('notifications').del();
    const department = await db('departments').first('id');
    const people = Array.from({ length: 400 }, (_, i) => ({
      name: `Many ${i + 1}`,
      email: `many${i + 1}@example.com`,
      designation: 'Developer',
      departmentId: department.id,
      role: 'employee',
      tracksAttendance: true,
      status: 'active',
    }));
    await db('users').insert(people);
    const ids = (await db('users').where('email', 'like', 'many%').select('id')).map((u) => u.id);
    expect(ids).toHaveLength(400);
    const types = [DUE, MISSED, 'project_task.blocked'];
    const items = ids.flatMap((userId) =>
      types.map((type) => ({ userId, type, title: `${type} for ${userId}` })),
    );
    const { result, sql } = await statementsDuring(() => notifications.notifyEach(items));
    expect(result).toBe(1200);
    expect(sql.filter((text) => /^insert/i.test(text))).toHaveLength(3);
    expect(sql).toHaveLength(3);
    expect(await countRows()).toBe(1200);
    const sample = await db('notifications').where({ userId: ids[399], type: MISSED }).first();
    expect(sample.title).toBe(`${MISSED} for ${ids[399]}`);
  });
});
